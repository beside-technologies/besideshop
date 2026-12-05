// Supabase Edge Function: submit-inquiry
// Accepts unauthenticated public website inquiries (QuickInquiryModal & /contact),
// enforces validation, honeypot bot protection, and per-IP/email rate limiting,
// persists to public.public_inquiries via service_role, and sends Resend notifications.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface SubmitInquiryBody {
  source?: 'quick_modal' | 'contact_page';
  fullName?: string;
  email?: string;
  phone?: string;
  category?: string;
  productName?: string;
  quantityText?: string;
  deliveryCity?: string;
  preferredCountry?: string;
  notes?: string;
  // Anti-spam fields
  website?: string;
  elapsedMs?: number;
  turnstileToken?: string;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_PER_HOUR = 5;
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

async function verifyTurnstileToken(
  secret: string,
  token: string,
  remoteIp: string
): Promise<boolean> {
  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp && remoteIp !== 'unknown') {
    form.set('remoteip', remoteIp);
  }

  const res = await fetch(TURNSTILE_VERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });

  if (!res.ok) return false;
  const payload = (await res.json()) as { success?: boolean };
  return payload.success === true;
}

async function hashText(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown';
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
    const body = (await req.json()) as SubmitInquiryBody;

    // 1. Honeypot & bot-timing check (silently drop bot spam without leaking details)
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Unable to process this submission.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (typeof body.elapsedMs === 'number' && body.elapsedMs >= 0 && body.elapsedMs < 1200) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Please take a moment to review your inquiry before submitting.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1b. Optional Cloudflare Turnstile verification (enforced whenever TURNSTILE_SECRET_KEY is configured)
    const turnstileSecret = (Deno.env.get('TURNSTILE_SECRET_KEY') ?? '').trim();
    if (turnstileSecret) {
      const token = typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : '';
      if (!token) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'Security verification is required. Please wait a moment and submit again.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const verified = await verifyTurnstileToken(turnstileSecret, token, getClientIp(req));
      if (!verified) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'Security verification expired or failed. Please try submitting again.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // 2. Field validation
    const source = body.source === 'contact_page' ? 'contact_page' : 'quick_modal';
    const fullName = String(body.fullName ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = String(body.phone ?? '').trim();
    const category = String(body.category ?? 'General').trim() || 'General';
    const productName = String(body.productName ?? '').trim();
    const quantityText = String(body.quantityText ?? '').trim();
    const deliveryCity = String(body.deliveryCity ?? '').trim();
    const preferredCountry = String(body.preferredCountry ?? '').trim();
    const notes = String(body.notes ?? '').trim();

    if (fullName.length < 2 || fullName.length > 120) {
      return new Response(JSON.stringify({ error: 'Please enter your full name (2 to 120 characters).' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!EMAIL_RE.test(email) || email.length > 200) {
      return new Response(JSON.stringify({ error: 'Please enter a valid email address.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (productName.length < 2 || productName.length > 180) {
      return new Response(JSON.stringify({ error: 'Please specify the product or topic (2 to 180 characters).' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (notes.length > 4000) {
      return new Response(JSON.stringify({ error: 'Notes cannot exceed 4,000 characters.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Inquiry service is not configured.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    // 3. Rate limit check (per IP hash & per email in the last 60 minutes)
    const ipHash = await hashText(`besideshop-inq:${getClientIp(req)}`);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const [{ count: ipCount }, { count: emailCount }] = await Promise.all([
      adminClient
        .from('public_inquiries')
        .select('id', { count: 'exact', head: true })
        .eq('ip_hash', ipHash)
        .gte('created_at', oneHourAgo),
      adminClient
        .from('public_inquiries')
        .select('id', { count: 'exact', head: true })
        .ilike('email', email)
        .gte('created_at', oneHourAgo),
    ]);

    if ((ipCount ?? 0) >= MAX_PER_HOUR || (emailCount ?? 0) >= MAX_PER_HOUR) {
      return new Response(
        JSON.stringify({
          error: 'Too many inquiries submitted recently. Please wait an hour or email sales@besideshop.org directly.',
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Persist inquiry in Postgres
    const { data: inserted, error: insertErr } = await adminClient
      .from('public_inquiries')
      .insert({
        source,
        full_name: fullName,
        email,
        phone: phone || null,
        category: category.slice(0, 100),
        product_name: productName,
        quantity_text: quantityText.slice(0, 120),
        delivery_city: deliveryCity.slice(0, 120),
        preferred_country: preferredCountry ? preferredCountry.slice(0, 80) : null,
        notes,
        status: 'new',
        ip_hash: ipHash,
      })
      .select('id, reference, created_at')
      .single();

    if (insertErr || !inserted) {
      return new Response(
        JSON.stringify({ error: insertErr?.message || 'Unable to save your inquiry right now.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Send branded Resend confirmation to visitor + internal alert to BesideShop team
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const adminNotifyEmail = (Deno.env.get('ADMIN_NOTIFY_EMAIL') || DEFAULT_REPLY_TO_EMAIL).trim();
    const fromEmail = (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim();
    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');

    const summaryRows = [
      { label: 'Inquiry reference', value: inserted.reference },
      { label: 'Name', value: fullName },
      { label: 'Email', value: email },
      ...(phone ? [{ label: 'Phone / WhatsApp', value: phone }] : []),
      { label: 'Product / Topic', value: productName },
      ...(quantityText ? [{ label: 'Target quantity', value: quantityText }] : []),
      ...(deliveryCity ? [{ label: 'Delivery city', value: deliveryCity }] : []),
      ...(preferredCountry ? [{ label: 'Preferred sourcing country', value: preferredCountry }] : []),
      ...(notes ? [{ label: 'Details & notes', value: notes }] : []),
    ];

    const customerHtml = renderBesideShopEmailHtml({
      badge: 'Inquiry Received',
      heading: `We received your inquiry (${inserted.reference})`,
      intro: `Hi ${fullName}, thank you for contacting BesideShop. Our sourcing team has logged your inquiry and will reply by email or phone shortly.`,
      rows: summaryRows,
      ctaLabel: 'Open Customer Portal',
      ctaUrl: `${siteUrl}/app/sign-in`,
      noteTitle: 'Want full quote & file tracking',
      noteBody:
        'You can sign in to the BesideShop customer portal with your email at any time to attach specification sheets, compare written quotes, and track orders.',
    });

    const adminHtml = renderBesideShopEmailHtml({
      badge: source === 'contact_page' ? 'New Contact Message' : 'New Quick Inquiry',
      heading: `Website inquiry ${inserted.reference}: ${productName}`,
      intro: 'A new unauthenticated website inquiry was submitted and saved to the Admin Request Queue under Website Inquiries.',
      rows: summaryRows,
      ctaLabel: 'Review in Admin Console',
      ctaUrl: `${siteUrl}/admin`,
    });

    const plainSummary = summaryRows.map((r) => `${r.label}: ${r.value}`).join('\n');

    const [customerMail, adminMail] = await Promise.all([
      sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: email,
        replyTo: DEFAULT_REPLY_TO_EMAIL,
        subject: `BesideShop inquiry received (${inserted.reference})`,
        html: customerHtml,
        text: `Hi ${fullName},\n\nWe received your inquiry (${inserted.reference}).\n\n${plainSummary}\n\nBesideShop, a product of the BesideBanq group.`,
      }),
      sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: adminNotifyEmail,
        replyTo: email,
        subject: `[BesideShop Inquiry ${inserted.reference}] ${productName}`,
        html: adminHtml,
        text: `New website inquiry (${inserted.reference}):\n\n${plainSummary}`,
      }),
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        id: inserted.id,
        reference: inserted.reference,
        customerEmailSent: customerMail.sent,
        adminEmailSent: adminMail.sent,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to submit inquiry';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
