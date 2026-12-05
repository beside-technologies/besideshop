import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  TURNSTILE_SCRIPT_URL,
  getTurnstileSiteKey,
  isTurnstileEnabled,
} from '../src/lib/turnstile.ts';

const ROOT = process.cwd();

describe('Cloudflare Turnstile interaction-only anti-bot integration', () => {
  it('activates only when a non-empty public site key is provided', () => {
    expect(isTurnstileEnabled(undefined)).toBe(false);
    expect(isTurnstileEnabled('')).toBe(false);
    expect(isTurnstileEnabled('   ')).toBe(false);
    expect(isTurnstileEnabled('0x4AAAAAAA_demo_public_key')).toBe(true);
    expect(getTurnstileSiteKey('  0x4AAAAAAA_demo  ')).toBe('0x4AAAAAAA_demo');
    expect(TURNSTILE_SCRIPT_URL).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    );
  });

  it('uses interaction-only mode so real visitors see zero CAPTCHA clutter unless flagged', () => {
    const widget = fs.readFileSync(
      path.join(ROOT, 'src/components/ui/TurnstileWidget.tsx'),
      'utf-8'
    );
    expect(widget).toContain("appearance: 'interaction-only'");
    expect(widget).toContain("theme: 'auto'");
    expect(widget).toContain('if (!siteKey) return;');
    expect(widget).not.toContain('TURNSTILE_SECRET_KEY');
  });

  it('wires captchaToken into Auth OTP/Password/Resend and turnstileToken into public inquiries while keeping /track frictionless', () => {
    const authPages = fs.readFileSync(
      path.join(ROOT, 'src/pages/app/AppAuthPages.tsx'),
      'utf-8'
    );
    expect(authPages).toContain('TurnstileWidget');
    expect(authPages).toContain('captchaToken');
    expect(authPages).toContain('action="sign_in_otp"');
    expect(authPages).toContain('action="sign_in_password"');
    expect(authPages).toContain('action="otp_resend"');

    const quickModal = fs.readFileSync(
      path.join(ROOT, 'src/components/QuickInquiryModal.tsx'),
      'utf-8'
    );
    expect(quickModal).toContain('TurnstileWidget');
    expect(quickModal).toContain('turnstileToken');

    const publicPages = fs.readFileSync(
      path.join(ROOT, 'src/pages/public/PublicPages.tsx'),
      'utf-8'
    );
    expect(publicPages).toContain('TurnstileWidget');
    expect(publicPages).toContain('turnstileToken');

    const trackPage = fs.readFileSync(
      path.join(ROOT, 'src/pages/public/TrackShipmentPage.tsx'),
      'utf-8'
    );
    expect(trackPage).not.toContain('TurnstileWidget');
  });

  it('verifies Turnstile tokens server-side in submit-inquiry and allows challenges.cloudflare.com in CSP', () => {
    const submitFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/submit-inquiry/index.ts'),
      'utf-8'
    );
    expect(submitFn).toContain('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(submitFn).toContain("Deno.env.get('TURNSTILE_SECRET_KEY')");
    expect(submitFn).toContain('verifyTurnstileToken');

    const vercelConfig = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf-8');
    expect(vercelConfig).toContain('https://challenges.cloudflare.com');
    expect(vercelConfig).toContain('frame-src https://challenges.cloudflare.com');
    expect(vercelConfig).toContain("frame-ancestors 'none'");
  });
});
