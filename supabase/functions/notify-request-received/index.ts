// Supabase Edge Function: notify-request-received
// Sends branded Resend confirmation to the signed-in customer and alerts BesideShop staff
// after a sourcing request is created in Postgres.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface NotifyRequestBody {
  requestId?: string;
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

    const body = (await req.json()) as NotifyRequestBody;
    if (!body.requestId) {
      return new Response(JSON.stringify({ error: 'Missing requestId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Caller-scoped query enforces RLS so a customer can only trigger notifications for their own request
    const { data: requestRow, error: reqErr } = await supabase
      .from('requests')
      .select('id, reference, category, title, description, delivery_city, delivery_address, target_date, user_id')
      .eq('id', body.requestId)
      .maybeSingle();

    if (reqErr || !requestRow) {
      return new Response(JSON.stringify({ error: 'Request not found or not accessible' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const [{ data: items }, { data: profile }, { count: attachmentCount }] = await Promise.all([
      supabase
        .from('request_items')
        .select('item_name, quantity, unit, currency, specifications')
        .eq('request_id', requestRow.id),
      supabase
        .from('profiles')
        .select('full_name, email, phone')
        .eq('id', authData.user.id)
        .maybeSingle(),
      supabase
        .from('attachments')
        .select('id', { count: 'exact', head: true })
        .eq('request_id', requestRow.id),
    ]);

    const itemList = items ?? [];
    const firstItem = itemList[0];
    const customerEmail = profile?.email || authData.user.email || '';
    const customerName = profile?.full_name?.trim() || customerEmail.split('@')[0] || 'Customer';
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const adminNotifyEmail = (Deno.env.get('ADMIN_NOTIFY_EMAIL') || DEFAULT_REPLY_TO_EMAIL).trim();
    const fromEmail = (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim();
    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');

    const quantityValue =
      itemList.length > 1
        ? `${itemList.length} line items (${itemList
            .slice(0, 3)
            .map((it) => `${it.item_name} x ${it.quantity}`)
            .join(', ')}${itemList.length > 3 ? `, +${itemList.length - 3} more` : ''})`
        : firstItem
        ? firstItem.unit === 'spreadsheet list'
          ? 'Excel / CSV item list'
          : `${firstItem.quantity.toLocaleString('en-US')} ${firstItem.unit}`
        : '';

    const rows = [
      { label: 'Reference', value: requestRow.reference },
      { label: 'Category', value: requestRow.category },
      { label: 'Product', value: requestRow.title },
      ...(firstItem
        ? [
            {
              label: itemList.length > 1 ? 'Items' : 'Quantity',
              value: quantityValue,
            },
            { label: 'Preferred quote currency', value: firstItem.currency },
          ]
        : []),
      {
        label: 'Delivery city',
        value: requestRow.delivery_address
          ? `${requestRow.delivery_city} (${requestRow.delivery_address})`
          : requestRow.delivery_city,
      },
      ...(requestRow.target_date ? [{ label: 'Needed by', value: requestRow.target_date }] : []),
      { label: 'Attached files', value: String(attachmentCount ?? 0) },
      ...(requestRow.description ? [{ label: 'Notes', value: requestRow.description }] : []),
    ];

    const customerHtml = renderBesideShopEmailHtml({
      badge: 'Request Received',
      heading: `Sourcing request ${requestRow.reference} received`,
      intro: `Hi ${customerName}, your sourcing request is now in our queue. Our sourcing agents will review your brief and prepare an itemised written quote with fixed and estimated cost lines.`,
      rows,
      ctaLabel: 'View Request in Portal',
      ctaUrl: `${siteUrl}/app/requests/${encodeURIComponent(requestRow.reference)}`,
      noteTitle: 'What happens next',
      noteBody:
        'You do not need to pay anything yet. Once we prepare your written quotation, you will be notified so you can compare options and decide whether to accept.',
    });

    const adminRows = [
      { label: 'Customer', value: `${customerName} (${customerEmail})` },
      ...(profile?.phone ? [{ label: 'Customer phone', value: profile.phone }] : []),
      ...rows,
    ];

    const adminHtml = renderBesideShopEmailHtml({
      badge: 'New Customer Request',
      heading: `${requestRow.reference}: ${requestRow.title}`,
      intro: 'A signed-in customer has submitted a new sourcing request in the portal.',
      rows: adminRows,
      ctaLabel: 'Open Request Queue',
      ctaUrl: `${siteUrl}/admin`,
    });

    const plainText = rows.map((r) => `${r.label}: ${r.value}`).join('\n');

    const [customerMail, adminMail] = await Promise.all([
      customerEmail
        ? sendResendEmail({
            apiKey: resendApiKey,
            from: fromEmail,
            to: customerEmail,
            replyTo: DEFAULT_REPLY_TO_EMAIL,
            subject: `BesideShop request ${requestRow.reference} received`,
            html: customerHtml,
            text: `Hi ${customerName},\n\nYour sourcing request ${requestRow.reference} has been received.\n\n${plainText}\n\nBesideShop, a product of the BesideBanq group.`,
          })
        : Promise.resolve({ sent: false, skipped: true }),
      sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: adminNotifyEmail,
        replyTo: customerEmail || DEFAULT_REPLY_TO_EMAIL,
        subject: `[BesideShop Request ${requestRow.reference}] ${requestRow.title}`,
        html: adminHtml,
        text: `New customer sourcing request (${requestRow.reference}) from ${customerName} (${customerEmail}):\n\n${plainText}`,
      }),
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        reference: requestRow.reference,
        customerEmailSent: customerMail.sent,
        adminEmailSent: adminMail.sent,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send request notification';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
