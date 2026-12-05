// Supabase Edge Function: notify-milestone-event
// Sends branded Resend emails when staff record customer-visible milestones,
// open a sample approval round, or mark an order Delivered.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface NotifyMilestoneBody {
  orderId?: string;
  stage?: string;
  title?: string;
  summary?: string;
}

const STAGE_LABELS: Record<string, string> = {
  purchasing: 'Purchasing with supplier',
  sample_approval: 'Sample approval needed',
  production: 'In production',
  origin_warehouse: 'Received at origin warehouse',
  inspection: 'Pre-shipment inspection',
  shipping: 'In transit to Nigeria',
  customs: 'Nigerian customs clearing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  disputed: 'Order issue under review',
  cancelled: 'Cancelled',
};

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

    const { data: staffRow } = await supabase
      .from('staff')
      .select('role, is_active')
      .eq('user_id', authData.user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (!staffRow || !['owner', 'admin', 'sourcing_agent'].includes(staffRow.role)) {
      return new Response(JSON.stringify({ error: 'Staff role cannot send milestone notifications' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as NotifyMilestoneBody;
    if (!body.orderId || !body.stage || !body.title) {
      return new Response(JSON.stringify({ error: 'Missing orderId, stage, or title' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: orderRow } = await supabase
      .from('orders')
      .select('id, reference, user_id, delivery_city, shipping_mode')
      .eq('id', body.orderId)
      .maybeSingle();

    if (!orderRow) {
      return new Response(JSON.stringify({ error: 'Order not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: profileRow } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', orderRow.user_id)
      .maybeSingle();

    const customerEmail = profileRow?.email || '';
    if (!customerEmail) {
      return new Response(JSON.stringify({ ok: true, emailSent: false }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const customerName = profileRow?.full_name?.trim() || customerEmail.split('@')[0] || 'Customer';
    const stageLabel = STAGE_LABELS[body.stage] || body.stage.replace(/_/g, ' ');
    const isDelivered = body.stage === 'delivered';
    const isSample = body.stage === 'sample_approval';
    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');
    const orderUrl = `${siteUrl}/app/orders/${encodeURIComponent(orderRow.reference)}`;

    const rows = [
      { label: 'Order reference', value: orderRow.reference },
      { label: 'Current stage', value: stageLabel },
      { label: 'Update', value: body.title },
      ...(body.summary ? [{ label: 'Details', value: body.summary }] : []),
      { label: 'Delivery city', value: orderRow.delivery_city },
    ];

    const html = renderBesideShopEmailHtml({
      badge: isDelivered ? 'Order Delivered' : isSample ? 'Action Needed: Sample Approval' : 'Order Milestone Update',
      heading: isDelivered
        ? `Order ${orderRow.reference} has been delivered`
        : `${orderRow.reference}: ${body.title}`,
      intro: isDelivered
        ? `Hi ${customerName}, your BesideShop order ${orderRow.reference} has been delivered to ${orderRow.delivery_city}. You can view your delivery proof or place a one-tap reorder anytime inside your portal.`
        : isSample
        ? `Hi ${customerName}, dated sample evidence is ready for your review on ${orderRow.reference}. Open your portal to approve the sample or request adjustments before bulk production starts.`
        : `Hi ${customerName}, there is a new milestone update on your BesideShop order ${orderRow.reference}.`,
      rows,
      ctaLabel: isSample ? 'Review & Approve Sample' : 'Open Order Timeline',
      ctaUrl: orderUrl,
    });

    const plain = rows.map((r) => `${r.label}: ${r.value}`).join('\n');
    const res = await sendResendEmail({
      apiKey: Deno.env.get('RESEND_API_KEY'),
      from: (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim(),
      to: customerEmail,
      replyTo: DEFAULT_REPLY_TO_EMAIL,
      subject: isDelivered
        ? `BesideShop order ${orderRow.reference} delivered`
        : `BesideShop update on ${orderRow.reference}: ${body.title}`,
      html,
      text: `Hi ${customerName},\n\nUpdate on order ${orderRow.reference}:\n\n${plain}\n\nOpen order: ${orderUrl}\n\nBesideShop, a product of the BesideBanq group.`,
    });

    return new Response(JSON.stringify({ ok: true, emailSent: res.sent }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send milestone email';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
