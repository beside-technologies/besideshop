import { z } from 'zod';
import {
  calculateServiceFeeWithTiers,
  koboToNaira,
  ServiceFeeTier,
} from './pricing.ts';
import type {
  OrderStatus,
  QuoteLineRow,
  QuoteLineType,
  QuoteOptionRow,
  QuotePricingKind,
  QuoteRow,
  QuoteStatus,
  ShippingMode,
} from './database.types.ts';
import type { StatusTone } from '../components/ui/StatusBadge.tsx';

export const QUOTE_STATUS_META: Record<QuoteStatus, { label: string; tone: StatusTone }> = {
  draft: { label: 'Draft (Staff only)', tone: 'neutral' },
  sent: { label: 'Sent to customer', tone: 'warning' },
  changes_requested: { label: 'Changes requested', tone: 'info' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'danger' },
  expired: { label: 'Expired', tone: 'neutral' },
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: StatusTone }> = {
  awaiting_payment: { label: 'Awaiting payment', tone: 'warning' },
  payment_review: { label: 'Payment under review', tone: 'info' },
  paid: { label: 'Paid', tone: 'success' },
  purchasing: { label: 'Purchasing', tone: 'info' },
  sample_approval: { label: 'Sample approval', tone: 'warning' },
  production: { label: 'In production', tone: 'info' },
  origin_warehouse: { label: 'At origin warehouse', tone: 'info' },
  inspection: { label: 'Inspection', tone: 'info' },
  shipping: { label: 'In transit', tone: 'info' },
  customs: { label: 'Customs clearing', tone: 'warning' },
  out_for_delivery: { label: 'Out for delivery', tone: 'info' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  disputed: { label: 'Disputed', tone: 'danger' },
};

export const SHIPPING_MODE_LABELS: Record<ShippingMode, string> = {
  air: 'Air freight',
  sea: 'Sea freight',
  courier: 'Express courier',
  local: 'Local delivery',
};

export const QUOTE_LINE_TYPE_LABELS: Record<QuoteLineType, string> = {
  product: 'Product cost',
  service_fee: 'BesideShop service fee',
  freight: 'International freight',
  duty_clearing: 'Nigerian duty & clearing',
  delivery: 'Local Nigeria delivery',
  other: 'Other cost',
};

export const PRICING_KIND_LABELS: Record<QuotePricingKind, { label: string; tone: StatusTone }> = {
  fixed: { label: 'Fixed', tone: 'success' },
  estimate: { label: 'Estimate', tone: 'warning' },
};

export interface FullQuoteOption extends QuoteOptionRow {
  lines: QuoteLineRow[];
}

export interface FullQuote extends QuoteRow {
  options: FullQuoteOption[];
}

/**
 * Checks whether a quote is expired either by explicit status or by valid_until timestamp.
 */
export function isQuoteExpired(
  quote: Pick<QuoteRow, 'status' | 'valid_until'>,
  nowMs: number = Date.now()
): boolean {
  if (quote.status === 'expired') return true;
  if (quote.status !== 'sent') return false;
  const expiryMs = Date.parse(quote.valid_until);
  if (Number.isNaN(expiryMs)) return true;
  return expiryMs <= nowMs;
}

export function getEffectiveQuoteStatus(
  quote: Pick<QuoteRow, 'status' | 'valid_until'>,
  nowMs: number = Date.now()
): QuoteStatus {
  if (quote.status === 'sent' && isQuoteExpired(quote, nowMs)) {
    return 'expired';
  }
  return quote.status;
}

/**
 * Sums integer minor amounts strictly within a single currency.
 * Throws if mixed currencies or non-integer / negative amounts are encountered.
 */
export function sumOptionLinesMinor(
  lines: Array<{ amount_minor: number; currency: string }>,
  expectedCurrency: string
): number {
  let total = 0;
  for (const line of lines) {
    if (line.currency !== expectedCurrency) {
      throw new Error(
        `Cannot add different currencies together (${line.currency} vs ${expectedCurrency}).`
      );
    }
    if (!Number.isSafeInteger(line.amount_minor) || line.amount_minor < 0) {
      throw new Error('Line amount must be a non-negative integer in minor units.');
    }
    total += line.amount_minor;
  }
  return total;
}

/**
 * Suggests BesideShop's fixed service fee in integer kobo for an NGN quote
 * based on the product line total and active pricing tiers.
 */
export function suggestServiceFeeMinor(
  productMinor: number,
  currency: string,
  tiers: ServiceFeeTier[]
): { kind: 'fixed'; feeMinor: number; tierLabel: string } | { kind: 'custom'; tierLabel: string } | null {
  if (currency !== 'NGN') return null;
  if (!Number.isSafeInteger(productMinor) || productMinor <= 0) return null;

  const result = calculateServiceFeeWithTiers(koboToNaira(productMinor), tiers);
  if (result.kind === 'fixed') {
    return {
      kind: 'fixed',
      feeMinor: result.feeKobo,
      tierLabel: result.tierLabel,
    };
  }
  return {
    kind: 'custom',
    tierLabel: result.tierLabel,
  };
}

export const quoteLinePayloadSchema = z.object({
  label: z.string().trim().min(2, 'Each line item needs a clear label.').max(160),
  line_type: z.enum(['product', 'service_fee', 'freight', 'duty_clearing', 'delivery', 'other']),
  amount_minor: z.number().int().min(0, 'Line amount cannot be negative.'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code.'),
  pricing_kind: z.enum(['fixed', 'estimate']),
  notes: z.string().trim().max(400).default(''),
});

export const quoteOptionPayloadSchema = z
  .object({
    label: z.string().trim().min(2, 'Each option needs a label (e.g. Air freight).').max(120),
    shipping_mode: z.enum(['air', 'sea', 'courier', 'local']),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code.'),
    delivery_window_note: z.string().trim().max(180).default(''),
    comparison_rationale: z.string().trim().max(1200).default(''),
    quality_tier: z.string().trim().max(80).default(''),
    warranty_note: z.string().trim().max(160).default(''),
    is_recommended: z.boolean().default(false),
    lines: z.array(quoteLinePayloadSchema).min(1, 'Every option needs at least one cost line item.').max(30),
  })
  .superRefine((opt, ctx) => {
    for (let i = 0; i < opt.lines.length; i++) {
      if (opt.lines[i].currency !== opt.currency) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Line "${opt.lines[i].label}" currency must match option currency (${opt.currency}).`,
          path: ['lines', i, 'currency'],
        });
      }
    }
  });

export const supplierCostPayloadSchema = z.object({
  supplier_id: z.string().uuid().nullable().optional().default(null),
  supplier_cost_minor: z.number().int().min(0, 'Supplier cost cannot be negative.'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code.'),
  internal_notes: z.string().trim().max(2000).default(''),
});

export const quoteDraftPayloadSchema = z.object({
  validUntilIso: z
    .string()
    .refine((val) => {
      const parsed = Date.parse(val);
      return !Number.isNaN(parsed) && parsed > Date.now();
    }, 'Quote validity date must be in the future.'),
  customerNotes: z.string().trim().max(3000).default(''),
  options: z.array(quoteOptionPayloadSchema).min(1, 'Add at least one shipping option.').max(6),
  supplierCosts: z.array(supplierCostPayloadSchema).max(20).default([]),
});

export const quoteChangesRequestSchema = z.object({
  notes: z
    .string()
    .trim()
    .min(3, 'Please tell our team what you want changed (at least 3 characters).')
    .max(2000, 'Change request notes cannot exceed 2,000 characters.'),
});

export function formatMinorToEditableMajor(amountMinor: number): string {
  if (!Number.isFinite(amountMinor)) return '0';
  if (amountMinor % 100 === 0) {
    return String(amountMinor / 100);
  }
  return (amountMinor / 100).toFixed(2);
}

export function defaultValidUntilInputValue(daysAhead = 5): string {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function isoToDatetimeLocalValue(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return defaultValidUntilInputValue(5);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
