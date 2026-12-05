import { z } from 'zod';
import type { PaymentRow, PaymentStatus } from './database.types.ts';
import type { StatusTone } from '../components/ui/StatusBadge.tsx';

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: StatusTone }> = {
  pending_proof: { label: 'Awaiting proof', tone: 'neutral' },
  under_review: { label: 'Under Finance review', tone: 'info' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  part_paid: { label: 'Part paid', tone: 'warning' },
  overpaid: { label: 'Overpaid', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'danger' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

export const INVOICE_STATUS_META: Record<'issued' | 'paid' | 'void', { label: string; tone: StatusTone }> = {
  issued: { label: 'Issued (Unpaid)', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

export interface OrderPaymentSummary {
  orderTotalMinor: number;
  confirmedMinor: number;
  underReviewMinor: number;
  remainingMinor: number;
  overpaidMinor: number;
  isFullyPaid: boolean;
}

/**
 * Pure integer-minor settlement calculator.
 * Only payments explicitly confirmed by Finance ('confirmed', 'part_paid', 'overpaid')
 * count toward settled funds. Uploaded proofs ('under_review') or 'rejected' proofs
 * NEVER mark an order paid.
 */
export function computeOrderPaymentSummary(
  orderTotalMinor: number,
  payments: Array<
    Pick<PaymentRow, 'status' | 'submitted_amount_minor' | 'confirmed_amount_minor'>
  >
): OrderPaymentSummary {
  const safeTotal = Math.max(0, Math.trunc(orderTotalMinor));
  let confirmedMinor = 0;
  let underReviewMinor = 0;

  for (const p of payments) {
    if (p.status === 'confirmed' || p.status === 'part_paid' || p.status === 'overpaid') {
      confirmedMinor += Math.max(0, Math.trunc(p.confirmed_amount_minor ?? 0));
    } else if (p.status === 'under_review') {
      underReviewMinor += Math.max(0, Math.trunc(p.submitted_amount_minor ?? 0));
    }
  }

  const remainingMinor = Math.max(0, safeTotal - confirmedMinor);
  const overpaidMinor = Math.max(0, confirmedMinor - safeTotal);

  return {
    orderTotalMinor: safeTotal,
    confirmedMinor,
    underReviewMinor,
    remainingMinor,
    overpaidMinor,
    isFullyPaid: safeTotal > 0 && confirmedMinor >= safeTotal,
  };
}

export const paymentProofFormSchema = z.object({
  submittedAmountMinor: z
    .number()
    .int('Amount must be stored as an exact integer in minor units.')
    .positive('Transfer amount must be greater than zero.'),
  transferReference: z
    .string()
    .trim()
    .min(3, 'Enter your bank transfer reference or narration (at least 3 characters).')
    .max(120, 'Transfer reference cannot exceed 120 characters.'),
});

export const confirmPaymentFormSchema = z
  .object({
    decision: z.enum(['confirmed', 'rejected']),
    confirmedAmountMinor: z.number().int().nullable(),
    providerEventId: z.string().trim().max(160).default(''),
    notes: z.string().trim().max(1000).default(''),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'confirmed') {
      if (data.confirmedAmountMinor === null || data.confirmedAmountMinor <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter the exact cleared amount received on the bank statement.',
          path: ['confirmedAmountMinor'],
        });
      }
      if (data.providerEventId.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter the unique bank statement or NIP session reference (at least 3 characters).',
          path: ['providerEventId'],
        });
      }
    } else if (data.notes.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide a clear reason explaining why this payment proof is rejected.',
        path: ['notes'],
      });
    }
  });
