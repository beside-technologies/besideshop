// Shared Resend transactional email utilities for BesideShop Edge Functions.
// Secrets (RESEND_API_KEY) remain strictly server-side in Supabase Edge Function secrets.

const LOGO_PNG_URL =
  'https://res.cloudinary.com/dgdglgyjj/image/upload/f_png,h_120,q_auto/v1796422910/besideshop-a-bag-light_gspet9.png';

export const DEFAULT_FROM_EMAIL = 'BesideShop <noreply@mail.besideshop.org>';
export const DEFAULT_REPLY_TO_EMAIL = 'sales@besideshop.org';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrandedEmailOptions {
  badge: string;
  heading: string;
  intro: string;
  rows: Array<{ label: string; value: string }>;
  noteTitle?: string;
  noteBody?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export function renderBesideShopEmailHtml(opts: BrandedEmailOptions): string {
  const rowsHtml = opts.rows
    .map(
      (row) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #E2E2EC;font-size:12px;font-weight:700;color:#525266;width:36%;vertical-align:top;">
          ${escapeHtml(row.label)}
        </td>
        <td style="padding:10px 14px;border-bottom:1px solid #E2E2EC;font-size:13px;font-weight:600;color:#1C1C1C;vertical-align:top;word-break:break-word;">
          ${escapeHtml(row.value)}
        </td>
      </tr>`
    )
    .join('');

  const noteHtml =
    opts.noteTitle && opts.noteBody
      ? `
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%"
        style="background-color:#FFFFFF;border:1px solid #E2E2EC;border-left:4px solid #5149D0;border-radius:12px;margin-top:20px;">
        <tr>
          <td style="padding:14px 16px;font-size:13px;line-height:1.55;color:#525266;">
            <strong style="color:#1C1C1C;">${escapeHtml(opts.noteTitle)}:</strong> ${escapeHtml(opts.noteBody)}
          </td>
        </tr>
      </table>`
      : '';

  const ctaHtml =
    opts.ctaLabel && opts.ctaUrl
      ? `
      <div style="margin-top:24px;">
        <a href="${escapeHtml(opts.ctaUrl)}"
          style="display:inline-block;background-color:#2A238C;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:12px;">
          ${escapeHtml(opts.ctaLabel)}
        </a>
      </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(opts.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F6F6FA;color:#1C1C1C;font-family:'Red Hat Display','Plus Jakarta Sans',Arial,Helvetica,sans-serif;-webkit-font-smoothing:antialiased;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F6F6FA;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;background-color:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E2E2EC;">
            <tr>
              <td style="height:5px;line-height:5px;font-size:0;background:#2A238C;background-image:linear-gradient(90deg,#2A238C 0%,#5149D0 55%,#31FFFF 100%);">&nbsp;</td>
            </tr>
            <tr>
              <td style="padding:26px 32px 20px 32px;border-bottom:1px solid #E2E2EC;background-color:#FFFFFF;">
                <img
                  src="${LOGO_PNG_URL}"
                  alt="BesideShop"
                  width="165"
                  height="36"
                  style="display:block;height:36px;width:auto;border:0;outline:none;text-decoration:none;font-family:'Titillium Web',Arial,Helvetica,sans-serif;font-size:22px;font-weight:800;color:#2A238C;"
                />
                <div style="margin-top:8px;font-size:12px;font-weight:500;color:#525266;">
                  Managed international sourcing for Nigeria.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <div style="display:inline-block;background-color:#ECEBF9;color:#2A238C;border:1px solid #C5C5D6;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;padding:5px 12px;border-radius:12px;margin-bottom:16px;">
                  ${escapeHtml(opts.badge)}
                </div>
                <h1 style="margin:0 0 12px 0;font-family:'Titillium Web',Arial,Helvetica,sans-serif;font-size:23px;font-weight:700;line-height:1.25;color:#1C1C1C;">
                  ${escapeHtml(opts.heading)}
                </h1>
                <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#525266;">
                  ${escapeHtml(opts.intro)}
                </p>
                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F6F6FA;border:1px solid #E2E2EC;border-radius:12px;border-collapse:separate;overflow:hidden;">
                  ${rowsHtml}
                </table>
                ${ctaHtml}
                ${noteHtml}
              </td>
            </tr>
            <tr>
              <td style="background-color:#141418;padding:26px 32px;text-align:center;color:#B4B4C6;font-size:12px;line-height:1.6;">
                <div style="margin-bottom:10px;">
                  <a href="mailto:sales@besideshop.org" style="color:#31FFFF;text-decoration:none;font-weight:600;">sales@besideshop.org</a>
                </div>
                <p style="margin:0 0 6px 0;color:#F4F4F8;font-weight:600;">
                  BesideShop, a product of the BesideBanq group.
                </p>
                <p style="margin:0;font-size:11px;color:#B4B4C6;">
                  Managed international sourcing for Nigerian businesses and individuals.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export interface SendResendResult {
  sent: boolean;
  skipped?: boolean;
  id?: string;
  error?: string;
}

export async function sendResendEmail(opts: {
  apiKey: string | undefined;
  from?: string;
  to: string | string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendResendResult> {
  if (!opts.apiKey || !opts.apiKey.trim()) {
    return { sent: false, skipped: true, error: 'RESEND_API_KEY not configured' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey.trim()}`,
        'Content-Type': 'application/json',
        'User-Agent': 'besideshop/1.0',
      },
      body: JSON.stringify({
        from: opts.from || DEFAULT_FROM_EMAIL,
        to: Array.isArray(opts.to) ? opts.to : [opts.to],
        reply_to: opts.replyTo || DEFAULT_REPLY_TO_EMAIL,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        sent: false,
        error: `Resend HTTP ${response.status}${errText ? `: ${errText.slice(0, 180)}` : ''}`,
      };
    }

    const parsed = (await response.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: parsed.id };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Network error sending email',
    };
  }
}
