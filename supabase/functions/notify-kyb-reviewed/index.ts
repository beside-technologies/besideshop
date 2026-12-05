// Supabase Edge Function: notify-kyb-reviewed
// Sends a branded Resend email to the business account owner when Compliance approves or rejects a KYB submission.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';
import {
  DEFAULT_FROM_EMAIL,
  DEFAULT_REPLY_TO_EMAIL,
  renderBesideShopEmailHtml,
  sendResendEmail,
} from '../_shared/email.ts';

interface NotifyKybReviewedBody {
  submissionId?: string;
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

    // Strict RBAC check (owner, admin, compliance only)
    const { data: staffRow } = await supabase
      .from('staff')
      .select('role, is_active')
      .eq('user_id', authData.user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (!staffRow || !['owner', 'admin', 'compliance'].includes(staffRow.role)) {
      return new Response(JSON.stringify({ error: 'Staff role cannot send KYB decision emails' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as NotifyKybReviewedBody;
    if (!body.submissionId) {
      return new Response(JSON.stringify({ error: 'Missing submissionId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: submission, error: subErr } = await supabase
      .from('kyb_submissions')
      .select('id, organization_id, submitted_by, cac_number, tin, signatory_name, status, review_notes')
      .eq('id', body.submissionId)
      .maybeSingle();

    if (subErr || !submission) {
      return new Response(JSON.stringify({ error: 'KYB submission not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (submission.status !== 'approved' && submission.status !== 'rejected') {
      return new Response(JSON.stringify({ error: 'KYB submission has not been finalized yet' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const [{ data: orgRow }, { data: profileRow }] = await Promise.all([
      supabase
        .from('organizations')
        .select('legal_name, trading_name')
        .eq('id', submission.organization_id)
        .maybeSingle(),
      supabase
        .from('profiles')
        .select('full_name, email')
        .eq('id', submission.submitted_by)
        .maybeSingle(),
    ]);

    const customerEmail = (profileRow?.email ?? '').trim();
    if (!customerEmail) {
      return new Response(JSON.stringify({ ok: true, emailSent: false, reason: 'No customer email' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const customerName =
      profileRow?.full_name?.trim() || submission.signatory_name?.trim() || customerEmail.split('@')[0];
    const orgName = orgRow?.legal_name || 'Your Business';
    const isApproved = submission.status === 'approved';
    const siteUrl = (Deno.env.get('SITE_URL') || 'https://besideshop.org').replace(/\/$/, '');
    const verificationUrl = `${siteUrl}/app/verification`;

    const rows = [
      { label: 'Business legal name', value: orgName },
      { label: 'CAC registration number', value: submission.cac_number },
      ...(submission.tin ? [{ label: 'Tax ID (TIN)', value: submission.tin }] : []),
      { label: 'Verification status', value: isApproved ? 'Verified' : 'Updates required' },
      ...(submission.review_notes ? [{ label: 'Compliance notes', value: submission.review_notes }] : []),
    ];

    const html = renderBesideShopEmailHtml({
      badge: isApproved ? 'Business Verified' : 'Verification Update Needed',
      heading: isApproved
        ? `${orgName} is now verified on BesideShop`
        : `Updates needed for ${orgName} verification`,
      intro: isApproved
        ? `Hi ${customerName}, our Compliance team has approved your Nigerian business verification (KYB) documents. Your corporate account now carries a Verified Business badge and verified Tax ID details on official Tax Invoices.`
        : `Hi ${customerName}, our Compliance team reviewed your business verification submission for ${orgName} and needs updated documents before approval. Review the feedback below and re-submit inside your portal.`,
      rows,
      ctaLabel: isApproved ? 'Open Business Verification' : 'Update & Re-submit Documents',
      ctaUrl: verificationUrl,
    });

    const plainText = rows.map((r) => `${r.label}: ${r.value}`).join('\n');

    const result = await sendResendEmail({
      apiKey: Deno.env.get('RESEND_API_KEY'),
      from: (Deno.env.get('RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim(),
      to: customerEmail,
      replyTo: DEFAULT_REPLY_TO_EMAIL,
      subject: isApproved
        ? `BesideShop business verification approved (${orgName})`
        : `Action needed: BesideShop business verification (${orgName})`,
      html,
      text: `Hi ${customerName},\n\n${
        isApproved
          ? `Your business verification for ${orgName} has been approved.`
          : `Our Compliance team needs updated documents for ${orgName}.`
      }\n\n${plainText}\n\nOpen portal: ${verificationUrl}\n\nBesideShop, a product of the BesideBanq group.`,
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
    const message = err instanceof Error ? err.message : 'Unable to send KYB review email';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
