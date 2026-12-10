// Supabase Edge Function: send-unread-chat-reminders
// Runs hourly via Supabase Cron (pg_cron + pg_net) and can also be triggered on demand by active staff.
// Finds unanswered staff chat messages older than 12 hours (within the last 30 days),
// groups them per request/order thread, sends at most ONE reminder email per thread,
// and marks reminder_email_sent_at ONLY after Resend actually confirms delivery (or customer already replied).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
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
const LOOKBACK_DAYS = 30;
const ALLOWED_STAFF_ROLES = ['owner', 'admin', 'sourcing_agent', 'support'];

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
  const cors = buildCorsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS'));
  const jsonHeaders = { ...cors, 'Content-Type': 'application/json' };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: jsonHeaders,
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const cronSecret = (Deno.env.get('CRON_SECRET') ?? '').trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Reminder service is not configured.' }), {
      status: 500,
      headers: jsonHeaders,
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // Authorize via: (1) x-cron-secret, (2) service_role Bearer token, or (3) active staff user JWT
  const providedCronHeader = (req.headers.get('x-cron-secret') ?? '').trim();
  const authHeader = req.headers.get('Authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const authorizedByCron = Boolean(cronSecret && constantTimeEquals(providedCronHeader, cronSecret));
  const authorizedByServiceRole = constantTimeEquals(bearerToken, serviceRoleKey);

  let authorizedByStaff = false;
  if (!authorizedByCron && !authorizedByServiceRole && bearerToken && anonKey) {
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      auth: { persistSession: false },
    });
    const { data: authData } = await callerClient.auth.getUser();
    const callerId = authData?.user?.id;
    if (callerId) {
      const { data: staffRow } = await adminClient
        .from('staff')
        .select('role, is_active')
        .eq('user_id', callerId)
        .eq('is_active', true)
        .maybeSingle();
      if (staffRow && ALLOWED_STAFF_ROLES.includes(String(staffRow.role))) {
        authorizedByStaff = true;
      }
    }
  }

  if (!authorizedByCron && !authorizedByServiceRole && !authorizedByStaff) {
    return new Response(JSON.stringify({ error: 'Unauthorized cron caller' }), {
      status: 401,
      headers: jsonHeaders,
    });
  }

  try {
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
        headers: jsonHeaders,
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
          failed: 0,
          skippedNoResendKey: false,
          errors: [],
        }),
        { status: 200, headers: jsonHeaders }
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
    let failed = 0;
    let skippedNoResendKey = false;
    const errors: string[] = [];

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

      let customerEmail = (profile?.email ?? '').trim();
      if (!customerEmail) {
        const { data: authUserRes } = await adminClient.auth.admin.getUserById(ownerUserId);
        customerEmail = (authUserRes?.user?.email ?? '').trim();
      }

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

      if (mailRes.sent) {
        // Mark all currently unmarked staff messages in this thread ONLY after confirmed email delivery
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

        emailsSent += 1;
      } else if (mailRes.skipped) {
        skippedNoResendKey = true;
        failed += 1;
        errors.push(`${reference}: RESEND_API_KEY secret is not configured in Supabase Edge Functions.`);
      } else {
        failed += 1;
        errors.push(`${reference}: ${mailRes.error ?? 'Email delivery failed'}`);
      }
    }

    return new Response(
      JSON.stringify({
        ok: failed === 0,
        threadsChecked: threads.size,
        emailsSent,
        alreadyRepliedMarked,
        failed,
        skippedNoResendKey,
        errors,
      }),
      { status: 200, headers: jsonHeaders }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process chat reminders';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: jsonHeaders,
    });
  }
});
