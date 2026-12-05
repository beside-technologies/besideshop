// Supabase Edge Function: send-unread-chat-reminders
// Designed to run hourly via Supabase Cron (pg_cron + pg_net).
// Finds unanswered staff chat messages older than 12 hours (and within the last 7 days),
// groups them per request/order thread, sends at most ONE reminder email per thread,
// and marks reminder_email_sent_at so reminders are strictly idempotent and never spam customers.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface StaffMessageRow {
  id: string;
  request_id: string | null;
  order_id: string | null;
  body: string;
  created_at: string;
}

const REMINDER_DELAY_HOURS = 12;
const LOOKBACK_DAYS = 7;

function constantTimeEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function truncatePreview(text: string, maxLen = 240): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const cronSecret = (Deno.env.get('CRON_SECRET') ?? '').trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Reminder service is not configured.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Strictly require either CRON_SECRET header or service_role Bearer token (never callable publicly)
  const providedCronHeader = (req.headers.get('x-cron-secret') ?? '').trim();
  const authHeader = req.headers.get('Authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const authorizedByCron = Boolean(cronSecret && constantTimeEquals(providedCronHeader, cronSecret));
  const authorizedByServiceRole = constantTimeEquals(bearerToken, serviceRoleKey);

  if (!authorizedByCron && !authorizedByServiceRole) {
    return new Response(JSON.stringify({ error: 'Unauthorized cron caller' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const now = Date.now();
    const cutoffIso = new Date(now - REMINDER_DELAY_HOURS * 60 * 60 * 1000).toISOString();
    const lookbackIso = new Date(now - LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const markedAtIso = new Date(now).toISOString();

    const { data: pendingRows, error: fetchErr } = await adminClient
      .from('messages')
      .select('id, request_id, order_id, body, created_at')
      .eq('sender_is_staff', true)
      .is('reminder_email_sent_at', null)
      .lte('created_at', cutoffIso)
      .gte('created_at', lookbackIso)
      .order('created_at', { ascending: true })
      .limit(500);

    if (fetchErr) {
      return new Response(JSON.stringify({ error: fetchErr.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const messages = (pendingRows as StaffMessageRow[]) ?? [];
    if (messages.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          threadsChecked: 0,
          emailsSent: 0,
          alreadyRepliedMarked: 0,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Group staff messages by parent thread (order or request)
    const threads = new Map<
      string,
      {
        kind: 'order' | 'request';
        entityId: string;
        messageIds: string[];
        latestMessage: StaffMessageRow;
      }
    >();

    for (const msg of messages) {
      const kind: 'order' | 'request' | null = msg.order_id
        ? 'order'
        : msg.request_id
          ? 'request'
          : null;
      const entityId = msg.order_id ?? msg.request_id;
      if (!kind || !entityId) continue;

      const key = `${kind}:${entityId}`;
      const existing = threads.get(key);
      if (existing) {
        existing.messageIds.push(msg.id);
        if (msg.created_at >= existing.latestMessage.created_at) {
          existing.latestMessage = msg;
        }
      } else {
        threads.set(key, {
          kind,
          entityId,
          messageIds: [msg.id],
          latestMessage: msg,
        });
      }
    }

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const fromEmail = (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim();
    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');

    let emailsSent = 0;
    let alreadyRepliedMarked = 0;

    for (const thread of threads.values()) {
      // Skip if customer already replied after the latest staff message in this thread
      const replyQuery = adminClient
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('sender_is_staff', false)
        .gt('created_at', thread.latestMessage.created_at);

      const { count: customerReplyCount } =
        thread.kind === 'order'
          ? await replyQuery.eq('order_id', thread.entityId)
          : await replyQuery.eq('request_id', thread.entityId);

      if ((customerReplyCount ?? 0) > 0) {
        await adminClient
          .from('messages')
          .update({ reminder_email_sent_at: markedAtIso })
          .in('id', thread.messageIds);
        alreadyRepliedMarked += 1;
        continue;
      }

      // Resolve thread owner and reference
      let reference = '';
      let subjectLabel = '';
      let ownerUserId = '';
      let portalPath = '/app';

      if (thread.kind === 'order') {
        const { data: ord } = await adminClient
          .from('orders')
          .select('reference, user_id')
          .eq('id', thread.entityId)
          .maybeSingle();
        if (!ord) continue;
        reference = ord.reference;
        subjectLabel = `Order ${ord.reference}`;
        ownerUserId = ord.user_id;
        portalPath = `/app/orders/${encodeURIComponent(ord.reference)}`;
      } else {
        const { data: reqRow } = await adminClient
          .from('requests')
          .select('reference, title, user_id')
          .eq('id', thread.entityId)
          .maybeSingle();
        if (!reqRow) continue;
        reference = reqRow.reference;
        subjectLabel = `Request ${reqRow.reference} (${reqRow.title})`;
        ownerUserId = reqRow.user_id;
        portalPath = `/app/requests/${encodeURIComponent(reqRow.reference)}`;
      }

      const { data: profile } = await adminClient
        .from('profiles')
        .select('full_name, email')
        .eq('id', ownerUserId)
        .maybeSingle();

      const customerEmail = (profile?.email ?? '').trim();
      if (!customerEmail) {
        await adminClient
          .from('messages')
          .update({ reminder_email_sent_at: markedAtIso })
          .in('id', thread.messageIds);
        continue;
      }

      const customerName = profile?.full_name?.trim() || customerEmail.split('@')[0] || 'Customer';
      const count = thread.messageIds.length;
      const preview = truncatePreview(thread.latestMessage.body);
      const threadUrl = `${siteUrl}${portalPath}`;

      const rows = [
        { label: thread.kind === 'order' ? 'Order reference' : 'Request reference', value: reference },
        {
          label: 'Waiting messages',
          value: `${count} unanswered message${count === 1 ? '' : 's'} from BesideShop`,
        },
        { label: 'Latest message preview', value: preview },
      ];

      const html = renderBesideShopEmailHtml({
        badge: 'Message Waiting in Portal',
        heading: `Our team left you a message on ${reference}`,
        intro: `Hi ${customerName}, our sourcing team sent you a message regarding ${subjectLabel} over 12 hours ago and is waiting for your reply so we can keep your order moving smoothly.`,
        rows,
        ctaLabel: 'Read & Reply in Portal',
        ctaUrl: threadUrl,
        noteTitle: 'Reply directly inside your portal',
        noteBody:
          'All messages and approvals are kept on your BesideShop order record so specifications stay accurate.',
      });

      const mailRes = await sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: customerEmail,
        replyTo: DEFAULT_REPLY_TO_EMAIL,
        subject: `Reminder: BesideShop message waiting on ${reference}`,
        html,
        text: `Hi ${customerName},\n\nOur sourcing team sent you a message on ${subjectLabel} over 12 hours ago:\n\n"${preview}"\n\nReply in your portal: ${threadUrl}\n\nBesideShop, a product of the BesideBanq group.`,
      });

      if (mailRes.sent || mailRes.skipped) {
        // Mark all currently unmarked staff messages in this thread so back-to-back staff notes never trigger a duplicate reminder
        const markQuery = adminClient
          .from('messages')
          .update({ reminder_email_sent_at: markedAtIso })
          .eq('sender_is_staff', true)
          .is('reminder_email_sent_at', null);

        if (thread.kind === 'order') {
          await markQuery.eq('order_id', thread.entityId);
        } else {
          await markQuery.eq('request_id', thread.entityId);
        }

        if (mailRes.sent) {
          emailsSent += 1;
        }
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        threadsChecked: threads.size,
        emailsSent,
        alreadyRepliedMarked,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process chat reminders';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
