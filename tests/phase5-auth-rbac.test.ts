import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import {
  accountSettingsSchema,
  emailRequestSchema,
  formatAuthError,
  getCooldownRemainingSeconds,
  onboardingSchema,
  otpVerifySchema,
  passwordSignInSchema,
  paymentAccountFormSchema,
  pricingTierFormSchema,
  sanitizeOtpInput,
  setPasswordSchema,
  staffMemberFormSchema,
} from '../src/lib/authValidation.ts';
import { canAccessAdminRoute, hasAdminPermission } from '../src/lib/rbac.ts';
import {
  calculateServiceFeeWithTiers,
  koboToNaira,
  mapPricingTierRowsToTiers,
  nairaToKobo,
} from '../src/lib/pricing.ts';

const ROOT = process.cwd();

describe('Phase 5 Email OTP, optional password, onboarding, pricing tiers, and RBAC guards', () => {
  it('validates email OTP requests, rejects honeypot bots, and enforces exact 6-digit codes', () => {
    const okEmail = emailRequestSchema.safeParse({ email: '  Founder@BesideShop.org  ', website: '' });
    expect(okEmail.success).toBe(true);
    if (okEmail.success) {
      expect(okEmail.data.email).toBe('founder@besideshop.org');
    }

    const badEmail = emailRequestSchema.safeParse({ email: 'not-an-email', website: '' });
    expect(badEmail.success).toBe(false);

    const botAttempt = emailRequestSchema.safeParse({ email: 'bot@example.com', website: 'https://spam.example' });
    expect(botAttempt.success).toBe(false);

    expect(otpVerifySchema.safeParse({ email: 'user@example.com', token: '482910' }).success).toBe(true);
    expect(otpVerifySchema.safeParse({ email: 'user@example.com', token: '48291' }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ email: 'user@example.com', token: '4829101' }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ email: 'user@example.com', token: '48ab10' }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ email: 'user@example.com', token: '' }).success).toBe(false);

    expect(sanitizeOtpInput(' 12-34 5678 ')).toBe('123456');
    expect(sanitizeOtpInput('abc98x7')).toBe('987');
  });

  it('validates optional password sign-in and strong password creation rules', () => {
    expect(
      passwordSignInSchema.safeParse({
        email: 'Buyer@Example.com',
        password: 'MyPassword123',
        website: '',
      }).success
    ).toBe(true);

    expect(
      passwordSignInSchema.safeParse({
        email: 'buyer@example.com',
        password: '',
        website: '',
      }).success
    ).toBe(false);

    expect(
      setPasswordSchema.safeParse({ password: 'short1', confirmPassword: 'short1' }).success
    ).toBe(false);
    expect(
      setPasswordSchema.safeParse({ password: 'onlyletterslong', confirmPassword: 'onlyletterslong' }).success
    ).toBe(false);
    expect(
      setPasswordSchema.safeParse({ password: '123456789012', confirmPassword: '123456789012' }).success
    ).toBe(false);
    expect(
      setPasswordSchema.safeParse({ password: 'BesideShop2026', confirmPassword: 'Different2026' }).success
    ).toBe(false);

    expect(
      setPasswordSchema.safeParse({ password: 'BesideShop2026', confirmPassword: 'BesideShop2026' }).success
    ).toBe(true);

    const badCredsMsg = formatAuthError({ message: 'Invalid login credentials' });
    expect(badCredsMsg.toLowerCase()).toContain('email code');
    expect(badCredsMsg).not.toContain('\u2014');
  });

  it('computes resend cooldown seconds accurately and formats Supabase auth errors without em dashes', () => {
    const now = 1_700_000_000_000;
    expect(getCooldownRemainingSeconds(null, now)).toBe(0);
    expect(getCooldownRemainingSeconds(now - 1000, now)).toBe(0);
    expect(getCooldownRemainingSeconds(now + 12_100, now)).toBe(13);

    const rateMsg = formatAuthError({ message: 'For security purposes, you can only request this after 45 seconds.' });
    expect(rateMsg.toLowerCase()).toContain('wait');
    expect(rateMsg).not.toContain('\u2014');

    const badOtpMsg = formatAuthError({ message: 'Token has expired or is invalid' });
    expect(badOtpMsg.toLowerCase()).toContain('incorrect or has expired');
    expect(badOtpMsg).not.toContain('\u2014');
  });

  it('makes account type compulsory during onboarding while allowing every other field to be skipped', () => {
    // Missing account type must fail
    expect(onboardingSchema.safeParse({ fullName: 'Tunde' }).success).toBe(false);

    // Individual or Business with all optional details skipped must pass immediately
    expect(onboardingSchema.safeParse({ accountType: 'individual' }).success).toBe(true);
    expect(onboardingSchema.safeParse({ accountType: 'business' }).success).toBe(true);

    // Optional fields are validated when filled
    expect(
      onboardingSchema.safeParse({
        accountType: 'individual',
        fullName: 'Tunde Balogun',
        phone: '+2348031234567',
      }).success
    ).toBe(true);

    expect(
      onboardingSchema.safeParse({
        accountType: 'individual',
        phone: '123',
      }).success
    ).toBe(false);

    // Progressive profile updates inside /app/account
    expect(
      accountSettingsSchema.safeParse({
        accountType: 'business',
        fullName: 'Adaeze Okafor',
        defaultCity: 'Abuja',
        businessLegalName: 'Kora Packaging Ltd',
      }).success
    ).toBe(true);

    expect(
      staffMemberFormSchema.safeParse({
        email: 'ops@besideshop.org',
        fullName: 'Ops Lead',
        role: 'finance',
        isActive: true,
      }).success
    ).toBe(true);

    expect(
      staffMemberFormSchema.safeParse({
        email: 'ops@besideshop.org',
        fullName: 'Ops Lead',
        role: 'superadmin',
        isActive: true,
      }).success
    ).toBe(false);

    expect(
      paymentAccountFormSchema.safeParse({
        label: 'Main NGN Settlement',
        currency: 'ngn',
        bankName: 'First Bank',
        accountName: 'BesideBanq Technologies Ltd',
        accountNumber: '2030405060',
        isActive: true,
        isDefault: true,
      }).success
    ).toBe(true);
  });

  it('validates editable pricing tiers and converts accurately between integer Naira and kobo', () => {
    expect(nairaToKobo(25_000)).toBe(2_500_000);
    expect(koboToNaira(2_500_000)).toBe(25_000);

    expect(
      pricingTierFormSchema.safeParse({
        sortOrder: 1,
        label: 'Up to NGN 200,000',
        minValueNaira: 0,
        maxValueNaira: 200_000,
        isCustom: false,
        feeNaira: 15_000,
        isActive: true,
      }).success
    ).toBe(true);

    expect(
      pricingTierFormSchema.safeParse({
        sortOrder: 2,
        label: 'Broken range',
        minValueNaira: 500_000,
        maxValueNaira: 100_000,
        isCustom: false,
        feeNaira: 20_000,
        isActive: true,
      }).success
    ).toBe(false);

    expect(
      pricingTierFormSchema.safeParse({
        sortOrder: 3,
        label: 'Missing fee',
        minValueNaira: 0,
        maxValueNaira: 100_000,
        isCustom: false,
        feeNaira: null,
        isActive: true,
      }).success
    ).toBe(false);

    expect(
      pricingTierFormSchema.safeParse({
        sortOrder: 10,
        label: 'Above NGN 250,000,000',
        minValueNaira: 250_000_001,
        maxValueNaira: null,
        isCustom: true,
        feeNaira: null,
        isActive: true,
      }).success
    ).toBe(true);

    const mapped = mapPricingTierRowsToTiers([
      {
        id: '1',
        sort_order: 2,
        label: 'Hidden tier',
        min_value_minor: 0,
        max_value_minor: nairaToKobo(500_000),
        fee_minor: nairaToKobo(99_000),
        is_custom: false,
        currency: 'NGN',
        is_active: false,
        created_at: '',
        updated_at: '',
      },
      {
        id: '2',
        sort_order: 1,
        label: 'Up to NGN 500,000',
        min_value_minor: 0,
        max_value_minor: nairaToKobo(500_000),
        fee_minor: nairaToKobo(18_000),
        is_custom: false,
        currency: 'NGN',
        is_active: true,
        created_at: '',
        updated_at: '',
      },
      {
        id: '3',
        sort_order: 3,
        label: 'Above NGN 500,000',
        min_value_minor: nairaToKobo(500_001),
        max_value_minor: null,
        fee_minor: null,
        is_custom: true,
        currency: 'NGN',
        is_active: true,
        created_at: '',
        updated_at: '',
      },
    ]);

    expect(mapped).toHaveLength(2);
    const liveResult = calculateServiceFeeWithTiers(300_000, mapped);
    expect(liveResult).toEqual({
      kind: 'fixed',
      feeNaira: 18_000,
      feeKobo: 1_800_000,
      tierLabel: 'Up to NGN 500,000',
    });

    const customResult = calculateServiceFeeWithTiers(900_000, mapped);
    expect(customResult).toEqual({
      kind: 'custom',
      tierLabel: 'Above NGN 500,000',
    });
  });

  it('enforces least-privilege RBAC across all 6 staff roles and blocks unauthenticated users', () => {
    expect(canAccessAdminRoute(null, '/admin')).toBe(false);
    expect(hasAdminPermission(undefined, 'requests:read')).toBe(false);

    expect(hasAdminPermission('owner', 'staff:manage')).toBe(true);
    expect(hasAdminPermission('owner', 'pricing:manage')).toBe(true);
    expect(hasAdminPermission('owner', 'payment_accounts:manage')).toBe(true);
    expect(canAccessAdminRoute('owner', '/admin/payments')).toBe(true);
    expect(canAccessAdminRoute('owner', '/admin/audit-log')).toBe(true);

    expect(hasAdminPermission('admin', 'pricing:manage')).toBe(true);
    expect(hasAdminPermission('admin', 'payments:confirm')).toBe(true);
    expect(hasAdminPermission('admin', 'staff:manage')).toBe(false);
    expect(hasAdminPermission('admin', 'payment_accounts:manage')).toBe(false);

    expect(canAccessAdminRoute('sourcing_agent', '/admin')).toBe(true);
    expect(canAccessAdminRoute('sourcing_agent', '/admin/suppliers')).toBe(true);
    expect(hasAdminPermission('sourcing_agent', 'pricing:manage')).toBe(false);
    expect(canAccessAdminRoute('sourcing_agent', '/admin/payments')).toBe(false);
    expect(canAccessAdminRoute('sourcing_agent', '/admin/verifications')).toBe(false);
    expect(canAccessAdminRoute('sourcing_agent', '/admin/audit-log')).toBe(false);

    expect(canAccessAdminRoute('finance', '/admin/payments')).toBe(true);
    expect(hasAdminPermission('finance', 'payments:confirm')).toBe(true);
    expect(hasAdminPermission('finance', 'pricing:manage')).toBe(false);
    expect(hasAdminPermission('finance', 'payment_accounts:manage')).toBe(false);
    expect(hasAdminPermission('finance', 'staff:manage')).toBe(false);

    expect(canAccessAdminRoute('compliance', '/admin/verifications')).toBe(true);
    expect(canAccessAdminRoute('compliance', '/admin/audit-log')).toBe(true);
    expect(canAccessAdminRoute('compliance', '/admin/payments')).toBe(false);
    expect(canAccessAdminRoute('compliance', '/admin/suppliers')).toBe(false);

    expect(canAccessAdminRoute('support', '/admin')).toBe(true);
    expect(canAccessAdminRoute('support', '/admin/orders')).toBe(true);
    expect(hasAdminPermission('support', 'pricing:manage')).toBe(false);
    expect(canAccessAdminRoute('support', '/admin/payments')).toBe(false);
    expect(canAccessAdminRoute('support', '/admin/verifications')).toBe(false);
    expect(canAccessAdminRoute('support', '/admin/suppliers')).toBe(false);
    expect(canAccessAdminRoute('support', '/admin/audit-log')).toBe(false);
  });

  it('wires branded BesideShop OTP email templates, optional password auth, skippable onboarding, and live pricing edits', () => {
    const confirmTpl = fs.readFileSync(
      path.join(ROOT, 'supabase/email-templates/confirm-signup.html'),
      'utf-8'
    );
    const magicTpl = fs.readFileSync(
      path.join(ROOT, 'supabase/email-templates/magic-link.html'),
      'utf-8'
    );

    for (const tpl of [confirmTpl, magicTpl]) {
      expect(tpl).toContain('{{ .Token }}');
      expect(tpl).toContain('besideshop-a-bag-light_gspet9.png');
      expect(tpl).toContain('#2A238C');
      expect(tpl).toContain('#5149D0');
      expect(tpl).toContain('#31FFFF');
      expect(tpl).toContain('#141418');
      expect(tpl).toContain('BesideBanq');
      expect(tpl).toContain('sales@besideshop.org');
      expect(tpl).not.toContain('\u2014');
      expect(tpl).not.toMatch(/\b(China|Turkey|Vietnam|India)\b/i);
    }

    const configToml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf-8');
    expect(configToml).toContain('supabase/email-templates/confirm-signup.html');
    expect(configToml).toContain('supabase/email-templates/magic-link.html');

    const authCtx = fs.readFileSync(path.join(ROOT, 'src/context/AuthContext.tsx'), 'utf-8');
    expect(authCtx).toContain('!profile?.onboarding_completed_at');
    expect(authCtx).not.toContain('!profile.full_name.trim()');

    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('QueryClientProvider');
    expect(appSrc).toContain('AuthProvider');
    expect(appSrc).toContain('<RequireAuth>');
    expect(appSrc).toContain('<RequireStaff>');

    const authPages = fs.readFileSync(path.join(ROOT, 'src/pages/app/AppAuthPages.tsx'), 'utf-8');
    expect(authPages).toContain('signInWithOtp');
    expect(authPages).toContain('verifyOtp');
    expect(authPages).toContain("type: 'email'");
    expect(authPages).toContain('signInWithPassword');
    expect(authPages).toContain('Skip for now');
    expect(authPages).not.toMatch(/demo login/i);

    const workspacePages = fs.readFileSync(
      path.join(ROOT, 'src/pages/app/AppWorkspacePages.tsx'),
      'utf-8'
    );
    expect(workspacePages).toContain('supabase.auth.updateUser');

    const adminPages = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminPages.tsx'), 'utf-8');
    expect(adminPages).toContain("rpc('manage_staff_member'");
    expect(adminPages).toContain("rpc('upsert_payment_account'");
    expect(adminPages).toContain("hasAdminPermission(staffRole, 'pricing:manage')");
    expect(adminPages).toContain("from('pricing_tiers').update");

    const calcSrc = fs.readFileSync(path.join(ROOT, 'src/components/FeeCalculator.tsx'), 'utf-8');
    expect(calcSrc).toContain("from('pricing_tiers')");
  });
});

const LIVE_URL = process.env.SUPABASE_TEST_URL;
const LIVE_PUBLISHABLE_KEY = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;

describe.skipIf(!LIVE_URL || !LIVE_PUBLISHABLE_KEY)('Phase 5 live Supabase OTP rejection check', () => {
  it('rejects an invalid 6-digit OTP server-side without creating a session', async () => {
    const client = createClient(LIVE_URL!, LIVE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });

    const { data, error } = await client.auth.verifyOtp({
      email: 'invalid-otp-check@example.com',
      token: '000000',
      type: 'email',
    });

    expect(error).not.toBeNull();
    expect(data.session).toBeNull();
  });
});
