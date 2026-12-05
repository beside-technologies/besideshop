// Supabase Edge Function: notify-quote-sent
// Sends a branded Resend email to the customer when staff send a written quotation.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface NotifyQuoteSentBody {
  quoteId?: string;
}

function formatMinor(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString('en-US')}`;
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS'));

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing bearer token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(JSON.stringify({ error: 'Notification service is not configured.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Staff RBAC verification (owner, admin, sourcing_agent only)
    const { data: staffRow } = await supabase
      .from('staff')
      .select('role, is_active')
      .eq('user_id', authData.user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (!staffRow || !['owner', 'admin', 'sourcing_agent'].includes(staffRow.role)) {
      return new Response(JSON.stringify({ error: 'Staff role cannot send quote emails' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as NotifyQuoteSentBody;
    if (!body.quoteId) {
      return new Response(JSON.stringify({ error: 'Missing quoteId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: quoteRow, error: qErr } = await supabase
      .from('quotes')
      .select('id, request_id, version_number, status, valid_until, customer_notes')
      .eq('id', body.quoteId)
      .maybeSingle();

    if (qErr || !quoteRow) {
      return new Response(JSON.stringify({ error: 'Quote not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const [{ data: reqRow }, { data: options }] = await Promise.all([
      supabase
        .from('requests')
        .select('id, reference, title, user_id')
        .eq('id', quoteRow.request_id)
        .maybeSingle(),
      supabase
        .from('quote_options')
        .select('label, shipping_mode, currency, total_minor, delivery_window_note')
        .eq('quote_id', quoteRow.id)
        .order('created_at', { ascending: true }),
    ]);

    if (!reqRow) {
      return new Response(JSON.stringify({ error: 'Parent request not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: customerProfile } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', reqRow.user_id)
      .maybeSingle();

    const customerEmail = customerProfile?.email || '';
    if (!customerEmail) {
      return new Response(JSON.stringify({ ok: true, emailSent: false, reason: 'No customer email' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const customerName = customerProfile?.full_name?.trim() || customerEmail.split('@')[0] || 'Customer';
    const validUntilLabel = new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(quoteRow.valid_until));

    const optionRows = (options ?? []).map((opt) => ({
      label: opt.label,
      value: `${formatMinor(opt.total_minor, opt.currency)}${
        opt.delivery_window_note ? ` (${opt.delivery_window_note})` : ''
      }`,
    }));

    const rows = [
      { label: 'Request reference', value: reqRow.reference },
      { label: 'Product', value: reqRow.title },
      { label: 'Quote version', value: `Version ${quoteRow.version_number}` },
      { label: 'Valid until', value: validUntilLabel },
      ...optionRows,
      ...(quoteRow.customer_notes ? [{ label: 'Notes from BesideShop', value: quoteRow.customer_notes }] : []),
    ];

    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');
    const html = renderBesideShopEmailHtml({
      badge: `Quote v${quoteRow.version_number} Ready`,
      heading: `Your written quote for ${reqRow.reference} is ready`,
      intro: `Hi ${customerName}, BesideShop has prepared your itemised written quotation for ${reqRow.title}. Review every fixed and estimated cost line and compare shipping options in your portal.`,
      rows,
      ctaLabel: 'Review & Compare Quote',
      ctaUrl: `${siteUrl}/app/requests/${encodeURIComponent(reqRow.reference)}`,
      noteTitle: 'No payment until you decide',
      noteBody:
        'You can accept an option, request changes, or decline inside your portal before the validity window ends. Official bank payment details appear only after you accept.',
    });

    const plainText = rows.map((r) => `${r.label}: ${r.value}`).join('\n');

    const result = await sendResendEmail({
      apiKey: Deno.env.get('RESEND_API_KEY'),
      from: (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim(),
      to: customerEmail,
      replyTo: DEFAULT_REPLY_TO_EMAIL,
      subject: `BesideShop quote v${quoteRow.version_number} ready (${reqRow.reference})`,
      html,
      text: `Hi ${customerName},\n\nYour written quotation for ${reqRow.reference} is ready.\n\n${plainText}\n\nReview in portal: ${siteUrl}/app/requests/${encodeURIComponent(reqRow.reference)}\n\nBesideShop, a product of the BesideBanq group.`,
    });

    return new Response(
      JSON.stringify({
        ok: true,
        emailSent: result.sent,
        skipped: Boolean(result.skipped),
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send quote notification';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
