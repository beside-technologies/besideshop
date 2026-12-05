// Supabase Edge Function: notify-order-created
// Sends a branded Order & Bank Transfer Instructions email to the customer (easy to forward to finance/accountants)
// and an internal alert to the BesideShop operations team when a written quotation is accepted.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface NotifyOrderCreatedBody {
  orderId?: string;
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

    const body = (await req.json()) as NotifyOrderCreatedBody;
    if (!body.orderId) {
      return new Response(JSON.stringify({ error: 'Missing orderId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // RLS ensures caller can access this order
    const { data: orderRow, error: orderErr } = await supabase
      .from('orders')
      .select('id, reference, request_id, user_id, currency, snapshot_total_minor, shipping_mode, delivery_city')
      .eq('id', body.orderId)
      .maybeSingle();

    if (orderErr || !orderRow) {
      return new Response(JSON.stringify({ error: 'Order not found or not accessible' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const [{ data: invoiceRow }, { data: requestRow }, { data: profileRow }] = await Promise.all([
      supabase
        .from('invoices')
        .select('invoice_number, total_minor, currency, bank_name, account_name, account_number, payment_reference, vat_amount_minor')
        .eq('order_id', orderRow.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('requests')
        .select('reference, title')
        .eq('id', orderRow.request_id)
        .maybeSingle(),
      supabase
        .from('profiles')
        .select('full_name, email')
        .eq('id', orderRow.user_id)
        .maybeSingle(),
    ]);

    const customerEmail = (profileRow?.email || authData.user.email || '').trim();
    const customerName =
      profileRow?.full_name?.trim() || (customerEmail ? customerEmail.split('@')[0] : 'Customer');

    const totalFormatted = formatMinor(
      invoiceRow?.total_minor ?? orderRow.snapshot_total_minor,
      invoiceRow?.currency ?? orderRow.currency
    );

    const rows = [
      { label: 'Order reference', value: orderRow.reference },
      ...(requestRow ? [{ label: 'Product', value: `${requestRow.title} (${requestRow.reference})` }] : []),
      ...(invoiceRow?.invoice_number ? [{ label: 'Tax invoice number', value: invoiceRow.invoice_number }] : []),
      { label: 'Total payable', value: totalFormatted },
      { label: 'Delivery city', value: orderRow.delivery_city },
      ...(invoiceRow?.bank_name ? [{ label: 'Settlement bank', value: invoiceRow.bank_name }] : []),
      ...(invoiceRow?.account_name ? [{ label: 'Account name', value: invoiceRow.account_name }] : []),
      ...(invoiceRow?.account_number ? [{ label: 'Account number', value: invoiceRow.account_number }] : []),
      ...(invoiceRow?.payment_reference
        ? [{ label: 'Payment reference (narration)', value: invoiceRow.payment_reference }]
        : []),
    ];

    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');
    const orderPortalUrl = `${siteUrl}/app/orders/${encodeURIComponent(orderRow.reference)}`;
    const adminOrderUrl = `${siteUrl}/admin/orders/${encodeURIComponent(orderRow.reference)}`;
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const fromEmail = (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim();
    const adminNotifyEmail = (Deno.env.get('ADMIN_NOTIFY_EMAIL') || DEFAULT_REPLY_TO_EMAIL).trim();

    const customerHtml = renderBesideShopEmailHtml({
      badge: 'Order & Tax Invoice Issued',
      heading: `Order ${orderRow.reference} created and awaiting payment`,
      intro: `Hi ${customerName}, thank you for accepting your BesideShop quotation. Your official order and Tax Invoice are now ready. You can forward the bank transfer details below to your finance officer or download your official Tax Invoice PDF inside the portal.`,
      rows,
      ctaLabel: 'Open Order & Download Invoice PDF',
      ctaUrl: orderPortalUrl,
      noteTitle: 'Next step after transfer',
      noteBody:
        'Include your payment reference in the transfer narration, then upload your transfer receipt inside your order page so our Finance team can verify cleared funds and begin supplier purchasing.',
    });

    const adminHtml = renderBesideShopEmailHtml({
      badge: 'Quote Accepted',
      heading: `New order ${orderRow.reference} (${totalFormatted})`,
      intro: `${customerName} (${customerEmail || 'customer'}) accepted their quotation and created order ${orderRow.reference}.`,
      rows,
      ctaLabel: 'View Order in Admin Console',
      ctaUrl: adminOrderUrl,
    });

    const plainText = rows.map((r) => `${r.label}: ${r.value}`).join('\n');

    const [customerMail, adminMail] = await Promise.all([
      customerEmail
        ? sendResendEmail({
            apiKey: resendApiKey,
            from: fromEmail,
            to: customerEmail,
            replyTo: DEFAULT_REPLY_TO_EMAIL,
            subject: `BesideShop order ${orderRow.reference} & Tax Invoice ready`,
            html: customerHtml,
            text: `Hi ${customerName},\n\nYour BesideShop order ${orderRow.reference} has been created.\n\n${plainText}\n\nOpen order & upload receipt: ${orderPortalUrl}\n\nBesideShop, a product of the BesideBanq group.`,
          })
        : Promise.resolve({ sent: false, skipped: true }),
      sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: adminNotifyEmail,
        replyTo: customerEmail || DEFAULT_REPLY_TO_EMAIL,
        subject: `[BesideShop Order ${orderRow.reference}] Quote accepted (${totalFormatted})`,
        html: adminHtml,
        text: `Quote accepted for order ${orderRow.reference}:\n\n${plainText}\n\nAdmin link: ${adminOrderUrl}`,
      }),
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        customerEmailSent: customerMail.sent,
        adminEmailSent: adminMail.sent,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send order creation email';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
