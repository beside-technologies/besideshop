import { z } from 'zod';
import { StaffRole } from './database.types.ts';

export const OTP_CODE_LENGTH = 6;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const MIN_PASSWORD_LENGTH = 10;

const PENDING_EMAIL_KEY = 'besideshop_pending_otp_email';
const COOLDOWN_UNTIL_KEY = 'besideshop_otp_cooldown_until';

export const emailRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.')
    .max(254, 'Email address is too long.'),
  website: z.string().max(0, 'Automated submission blocked.').optional().default(''),
});

export const passwordSignInSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.')
    .max(254, 'Email address is too long.'),
  password: z.string().min(1, 'Enter your password.').max(128, 'Password is too long.'),
  website: z.string().max(0, 'Automated submission blocked.').optional().default(''),
});

export const setPasswordSchema = z
  .object({
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`)
      .max(128, 'Password is too long.')
      .regex(/[A-Za-z]/, 'Include at least one letter in your password.')
      .regex(/\d/, 'Include at least one number in your password.'),
    confirmPassword: z.string().min(1, 'Confirm your new password.'),
  })
  .superRefine((val, ctx) => {
    if (val.password !== val.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Passwords do not match.',
      });
    }
  });

export const otpVerifySchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter the email address you requested the code for.'),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the exact 6-digit code from your email.'),
});

/**
 * Lightweight 2-step onboarding:
 * Only accountType is compulsory; every other detail is optional and skippable
 * so users reach their dashboard immediately.
 */
export const onboardingSchema = z
  .object({
    accountType: z.enum(['individual', 'business'], {
      message: 'Select whether you are signing up as an Individual or a Business.',
    }),
    fullName: z.string().trim().max(120, 'Name is too long.').optional().default(''),
    phone: z.string().trim().max(30, 'Phone number is too long.').optional().default(''),
    businessLegalName: z.string().trim().max(160, 'Business name is too long.').optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.fullName && val.fullName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fullName'],
        message: 'Enter at least 2 characters for your name, or leave it blank for now.',
      });
    }
    if (val.phone && val.phone.length < 7) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'Enter a valid phone number, or leave it blank for now.',
      });
    }
    if (val.accountType === 'business' && val.businessLegalName && val.businessLegalName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['businessLegalName'],
        message: 'Enter at least 2 characters for your business name, or leave it blank for now.',
      });
    }
  });

/**
 * Full profile and organisation settings inside /app/account.
 * Account type is always set; optional profile/delivery fields can be filled progressively.
 */
export const accountSettingsSchema = z
  .object({
    accountType: z.enum(['individual', 'business']),
    fullName: z.string().trim().max(120, 'Name is too long.').optional().default(''),
    phone: z.string().trim().max(30, 'Phone number is too long.').optional().default(''),
    whatsappPhone: z.string().trim().max(30, 'WhatsApp number is too long.').optional().default(''),
    defaultCity: z.string().trim().max(80, 'City name is too long.').optional().default(''),
    defaultAddress: z.string().trim().max(300, 'Delivery address is too long.').optional().default(''),
    businessLegalName: z.string().trim().max(160, 'Business name is too long.').optional().default(''),
    businessTradingName: z.string().trim().max(160, 'Trading name is too long.').optional().default(''),
    billingAddress: z.string().trim().max(300, 'Billing address is too long.').optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.fullName && val.fullName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fullName'],
        message: 'Full name must be at least 2 characters.',
      });
    }
    if (val.phone && val.phone.length < 7) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'Enter a valid phone number.',
      });
    }
    if (val.whatsappPhone && val.whatsappPhone.length < 7) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['whatsappPhone'],
        message: 'Enter a valid WhatsApp number.',
      });
    }
    if (val.defaultCity && val.defaultCity.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['defaultCity'],
        message: 'Enter a valid city name.',
      });
    }
    if (val.accountType === 'business' && val.businessLegalName && val.businessLegalName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['businessLegalName'],
        message: 'Business name must be at least 2 characters.',
      });
    }
  });

export const staffRoleValues: [StaffRole, ...StaffRole[]] = [
  'owner',
  'admin',
  'sourcing_agent',
  'finance',
  'compliance',
  'support',
];

export const staffMemberFormSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter the team member email address.'),
  fullName: z.string().trim().min(2, 'Enter the team member full name.').max(120),
  role: z.enum(staffRoleValues),
  isActive: z.boolean().default(true),
});

export const paymentAccountFormSchema = z.object({
  label: z.string().trim().min(2, 'Enter a short label (for example, Main Naira Settlement).').max(80),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code such as NGN or USD.'),
  bankName: z.string().trim().min(2, 'Enter the bank name.').max(120),
  accountName: z.string().trim().min(2, 'Enter the exact bank account name.').max(160),
  accountNumber: z
    .string()
    .trim()
    .min(6, 'Enter a valid bank account number.')
    .max(34, 'Account number is too long.'),
  routingOrSwift: z.string().trim().max(40).optional().default(''),
  instructions: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().default(true),
  isDefault: z.boolean().default(true),
});

export const pricingTierFormSchema = z
  .object({
    sortOrder: z
      .number()
      .int('Sort order must be a whole number.')
      .min(1, 'Sort order must be at least 1.')
      .max(999, 'Sort order is too large.'),
    label: z
      .string()
      .trim()
      .min(2, 'Enter a clear tier label (for example, Up to NGN 100,000).')
      .max(120, 'Label is too long.'),
    minValueNaira: z
      .number()
      .int('Minimum product value must be a whole Naira amount.')
      .min(0, 'Minimum product value cannot be negative.'),
    maxValueNaira: z
      .number()
      .int('Maximum product value must be a whole Naira amount.')
      .min(0, 'Maximum product value cannot be negative.')
      .nullable(),
    isCustom: z.boolean().default(false),
    feeNaira: z
      .number()
      .int('Service fee must be a whole Naira amount.')
      .min(0, 'Service fee cannot be negative.')
      .nullable(),
    isActive: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.maxValueNaira !== null && val.maxValueNaira < val.minValueNaira) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxValueNaira'],
        message: 'Maximum product value must be greater than or equal to the minimum value.',
      });
    }
    if (!val.isCustom && val.feeNaira === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['feeNaira'],
        message: 'Enter a fixed service fee in Naira, or mark this tier as Custom quote.',
      });
    }
  });

export function sanitizeOtpInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, OTP_CODE_LENGTH);
}

export function getCooldownRemainingSeconds(cooldownUntilMs: number | null, nowMs = Date.now()): number {
  if (!cooldownUntilMs || cooldownUntilMs <= nowMs) return 0;
  return Math.ceil((cooldownUntilMs - nowMs) / 1000);
}

export function storePendingOtpEmail(email: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_EMAIL_KEY, email.trim().toLowerCase());
  } catch {
    // Ignore storage unavailability in restricted browsing modes.
  }
}

export function readPendingOtpEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(PENDING_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function clearPendingOtpEmail(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_EMAIL_KEY);
    window.sessionStorage.removeItem(COOLDOWN_UNTIL_KEY);
  } catch {
    // Ignore storage unavailability.
  }
}

export function storeOtpCooldownUntil(untilMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(COOLDOWN_UNTIL_KEY, String(untilMs));
  } catch {
    // Ignore storage unavailability.
  }
}

export function readOtpCooldownUntil(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(COOLDOWN_UNTIL_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function formatAuthError(error: unknown, fallback = 'We could not complete that request. Please try again.'): string {
  const message =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message
        : '';

  const lower = message.toLowerCase();
  if (!lower) return fallback;

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. If you have not set a password yet, switch to the Email code tab to sign in with a 6-digit code.';
  }
  if (lower.includes('new password should be different')) {
    return 'Choose a new password that is different from your current password.';
  }
  if (lower.includes('weak password') || lower.includes('password should be at least')) {
    return `Choose a stronger password with at least ${MIN_PASSWORD_LENGTH} characters, including letters and numbers.`;
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('for security purposes')) {
    return 'Too many code requests in a short time. Please wait a minute and try again.';
  }
  if (lower.includes('expired') || lower.includes('invalid') || lower.includes('token')) {
    return 'That 6-digit code is incorrect or has expired. Check your latest email or request a new code.';
  }
  if (lower.includes('signups not allowed') || lower.includes('user not found')) {
    return 'We could not find an account for that email. Please check the address and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network connection interrupted. Check your internet connection and try again.';
  }
  return message;
}
