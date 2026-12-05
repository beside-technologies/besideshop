// Supabase Edge Function: notify-payment-event
// Sends branded Resend emails when a customer submits payment proof or when Finance confirms/rejects payment.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface NotifyPaymentBody {
  paymentId?: string;
  event?: 'proof_submitted' | 'payment_confirmed' | 'payment_rejected';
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

    const body = (await req.json()) as NotifyPaymentBody;
    if (
      !body.paymentId ||
      !body.event ||
      !['proof_submitted', 'payment_confirmed', 'payment_rejected'].includes(body.event)
    ) {
      return new Response(JSON.stringify({ error: 'Invalid payment notification parameters' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Staff-only events must satisfy RBAC
    if (body.event === 'payment_confirmed' || body.event === 'payment_rejected') {
      const { data: staffRow } = await supabase
        .from('staff')
        .select('role, is_active')
        .eq('user_id', authData.user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (!staffRow || !['owner', 'admin', 'finance'].includes(staffRow.role)) {
        return new Response(JSON.stringify({ error: 'Staff role cannot send payment review emails' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // RLS enforces visibility on payment and parent order
    const { data: paymentRow, error: payErr } = await supabase
      .from('payments')
      .select('*')
      .eq('id', body.paymentId)
      .maybeSingle();

    if (payErr || !paymentRow) {
      return new Response(JSON.stringify({ error: 'Payment record not found or not accessible' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const [{ data: orderRow }, { data: profileRow }, { data: receiptRow }] = await Promise.all([
      supabase.from('orders').select('reference, status, currency, snapshot_total_minor').eq('id', paymentRow.order_id).maybeSingle(),
      supabase.from('profiles').select('full_name, email').eq('id', paymentRow.user_id).maybeSingle(),
      supabase.from('receipts').select('receipt_number').eq('payment_id', paymentRow.id).maybeSingle(),
    ]);

    if (!orderRow) {
      return new Response(JSON.stringify({ error: 'Order not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const customerEmail = profileRow?.email || '';
    const customerName = profileRow?.full_name?.trim() || customerEmail.split('@')[0] || 'Customer';
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const adminNotifyEmail = (Deno.env.get('ADMIN_NOTIFY_EMAIL') || DEFAULT_REPLY_TO_EMAIL).trim();
    const fromEmail = (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim();
    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');
    const orderUrl = `${siteUrl}/app/orders/${encodeURIComponent(orderRow.reference)}`;

    if (body.event === 'proof_submitted') {
      const rows = [
        { label: 'Order reference', value: orderRow.reference },
        { label: 'Submitted amount', value: formatMinor(paymentRow.submitted_amount_minor, paymentRow.currency) },
        { label: 'Transfer reference', value: paymentRow.transfer_reference || 'Provided on slip' },
        { label: 'Current status', value: 'Payment under review' },
      ];

      const customerHtml = renderBesideShopEmailHtml({
        badge: 'Payment Proof Received',
        heading: `Bank transfer proof received for ${orderRow.reference}`,
        intro: `Hi ${customerName}, we received your bank transfer proof. Our Finance team will verify cleared funds against the bank statement before purchasing begins.`,
        rows,
        ctaLabel: 'View Order Status',
        ctaUrl: orderUrl,
      });

      const adminHtml = renderBesideShopEmailHtml({
        badge: 'Finance Review Needed',
        heading: `New payment proof on ${orderRow.reference}`,
        intro: `${customerName} (${customerEmail}) uploaded a bank transfer proof awaiting Finance verification.`,
        rows,
        ctaLabel: 'Review in Finance Queue',
        ctaUrl: `${siteUrl}/admin/payments`,
      });

      const plain = rows.map((r) => `${r.label}: ${r.value}`).join('\n');
      const [custRes, admRes] = await Promise.all([
        customerEmail
          ? sendResendEmail({
              apiKey: resendApiKey,
              from: fromEmail,
              to: customerEmail,
              replyTo: DEFAULT_REPLY_TO_EMAIL,
              subject: `BesideShop payment proof received (${orderRow.reference})`,
              html: customerHtml,
              text: `Hi ${customerName},\n\nWe received your bank transfer proof for ${orderRow.reference}.\n\n${plain}\n\nBesideShop, a product of the BesideBanq group.`,
            })
          : Promise.resolve({ sent: false }),
        sendResendEmail({
          apiKey: resendApiKey,
          from: fromEmail,
          to: adminNotifyEmail,
          replyTo: customerEmail || DEFAULT_REPLY_TO_EMAIL,
          subject: `[Finance Review] Payment proof uploaded on ${orderRow.reference}`,
          html: adminHtml,
          text: `Payment proof uploaded on ${orderRow.reference} by ${customerName} (${customerEmail}):\n\n${plain}`,
        }),
      ]);

      return new Response(
        JSON.stringify({ ok: true, customerEmailSent: custRes.sent, adminEmailSent: admRes.sent }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (body.event === 'payment_confirmed') {
      const confirmedAmt = paymentRow.confirmed_amount_minor ?? paymentRow.submitted_amount_minor;
      const isPartPaid = paymentRow.status === 'part_paid';
      const rows = [
        { label: 'Order reference', value: orderRow.reference },
        ...(receiptRow?.receipt_number ? [{ label: 'Official receipt', value: receiptRow.receipt_number }] : []),
        { label: 'Cleared amount confirmed', value: formatMinor(confirmedAmt, paymentRow.currency) },
        { label: 'Order status', value: isPartPaid ? 'Awaiting remaining balance' : 'Paid' },
        ...(paymentRow.review_notes ? [{ label: 'Finance note', value: paymentRow.review_notes }] : []),
      ];

      const html = renderBesideShopEmailHtml({
        badge: isPartPaid ? 'Part Payment Confirmed' : 'Payment Confirmed',
        heading: isPartPaid
          ? `Part payment confirmed for ${orderRow.reference}`
          : `Payment confirmed for ${orderRow.reference}`,
        intro: isPartPaid
          ? `Hi ${customerName}, Finance verified your partial bank transfer and issued an official receipt. Upload proof for the remaining balance to start supplier purchasing.`
          : `Hi ${customerName}, Finance has verified your cleared bank transfer and issued your official BesideShop receipt. Your order is now ready for supplier purchasing.`,
        rows,
        ctaLabel: 'View Order & Download Receipt',
        ctaUrl: orderUrl,
      });

      const plain = rows.map((r) => `${r.label}: ${r.value}`).join('\n');
      const res = customerEmail
        ? await sendResendEmail({
            apiKey: resendApiKey,
            from: fromEmail,
            to: customerEmail,
            replyTo: DEFAULT_REPLY_TO_EMAIL,
            subject: `BesideShop payment confirmed (${orderRow.reference})`,
            html,
            text: `Hi ${customerName},\n\nYour payment on ${orderRow.reference} has been confirmed.\n\n${plain}\n\nView order: ${orderUrl}\n\nBesideShop, a product of the BesideBanq group.`,
          })
        : { sent: false };

      return new Response(JSON.stringify({ ok: true, customerEmailSent: res.sent }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // payment_rejected
    const rows = [
      { label: 'Order reference', value: orderRow.reference },
      { label: 'Submitted amount', value: formatMinor(paymentRow.submitted_amount_minor, paymentRow.currency) },
      { label: 'Reason from Finance', value: paymentRow.review_notes || 'Transfer could not be matched on bank statement.' },
    ];

    const html = renderBesideShopEmailHtml({
      badge: 'Payment Proof Needs Attention',
      heading: `Action needed on payment proof for ${orderRow.reference}`,
      intro: `Hi ${customerName}, our Finance team could not confirm the bank transfer proof uploaded for ${orderRow.reference}. Please check the reason below and upload a clear transfer slip or contact us.`,
      rows,
      ctaLabel: 'Open Order & Upload Updated Proof',
      ctaUrl: orderUrl,
    });

    const plain = rows.map((r) => `${r.label}: ${r.value}`).join('\n');
    const res = customerEmail
      ? await sendResendEmail({
          apiKey: resendApiKey,
          from: fromEmail,
          to: customerEmail,
          replyTo: DEFAULT_REPLY_TO_EMAIL,
          subject: `BesideShop payment proof needs attention (${orderRow.reference})`,
          html,
          text: `Hi ${customerName},\n\nYour payment proof on ${orderRow.reference} needs attention.\n\n${plain}\n\nOpen order: ${orderUrl}`,
        })
      : { sent: false };

    return new Response(JSON.stringify({ ok: true, customerEmailSent: res.sent }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send payment notification';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
