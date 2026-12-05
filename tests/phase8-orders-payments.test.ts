import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeOrderPaymentSummary,
  confirmPaymentFormSchema,
  paymentProofFormSchema,
} from '../src/lib/paymentValidation.ts';
import { canAccessAdminRoute } from '../src/lib/rbac.ts';

const ROOT = process.cwd();

describe('Phase 8 payment settlement rules and validation', () => {
  it('never marks an order paid from unconfirmed or rejected proofs and tracks cumulative part payments accurately', () => {
    const orderTotal = 100_000_000; // NGN 1,000,000 in kobo

    // 1. Customer uploads 100% proof -> still under_review, NOT paid
    const underReview = computeOrderPaymentSummary(orderTotal, [
      { status: 'under_review', submitted_amount_minor: orderTotal, confirmed_amount_minor: null },
    ]);
    expect(underReview.confirmedMinor).toBe(0);
    expect(underReview.underReviewMinor).toBe(orderTotal);
    expect(underReview.remainingMinor).toBe(orderTotal);
    expect(underReview.isFullyPaid).toBe(false);

    // 2. Rejected proof -> still NOT paid
    const rejected = computeOrderPaymentSummary(orderTotal, [
      { status: 'rejected', submitted_amount_minor: orderTotal, confirmed_amount_minor: null },
    ]);
    expect(rejected.confirmedMinor).toBe(0);
    expect(rejected.isFullyPaid).toBe(false);

    // 3. Partial confirmation (40%) -> still NOT fully paid
    const partial = computeOrderPaymentSummary(orderTotal, [
      { status: 'part_paid', submitted_amount_minor: 40_000_000, confirmed_amount_minor: 40_000_000 },
    ]);
    expect(partial.confirmedMinor).toBe(40_000_000);
    expect(partial.remainingMinor).toBe(60_000_000);
    expect(partial.isFullyPaid).toBe(false);

    // 4. Second installment confirmed (60%) -> cumulative 100% -> fully paid
    const full = computeOrderPaymentSummary(orderTotal, [
      { status: 'part_paid', submitted_amount_minor: 40_000_000, confirmed_amount_minor: 40_000_000 },
      { status: 'confirmed', submitted_amount_minor: 60_000_000, confirmed_amount_minor: 60_000_000 },
    ]);
    expect(full.confirmedMinor).toBe(orderTotal);
    expect(full.remainingMinor).toBe(0);
    expect(full.overpaidMinor).toBe(0);
    expect(full.isFullyPaid).toBe(true);

    // 5. Overpayment -> tracks overpaid surplus accurately
    const overpaid = computeOrderPaymentSummary(orderTotal, [
      { status: 'overpaid', submitted_amount_minor: 105_000_000, confirmed_amount_minor: 105_000_000 },
    ]);
    expect(overpaid.overpaidMinor).toBe(5_000_000);
    expect(overpaid.remainingMinor).toBe(0);
    expect(overpaid.isFullyPaid).toBe(true);
  });

  it('validates bank transfer proof submission and Finance confirmation/rejection inputs', () => {
    expect(
      paymentProofFormSchema.safeParse({
        submittedAmountMinor: 5_000_000,
        transferReference: 'BS-ORD-100001',
      }).success
    ).toBe(true);

    expect(
      paymentProofFormSchema.safeParse({
        submittedAmountMinor: 0,
        transferReference: 'BS-ORD-100001',
      }).success
    ).toBe(false);

    expect(
      paymentProofFormSchema.safeParse({
        submittedAmountMinor: 5_000_000,
        transferReference: 'ab',
      }).success
    ).toBe(false);

    // Finance confirm requires cleared amount and unique bank reference
    expect(
      confirmPaymentFormSchema.safeParse({
        decision: 'confirmed',
        confirmedAmountMinor: 5_000_000,
        providerEventId: 'NIP-20261205-001',
        notes: 'Cleared on settlement account',
      }).success
    ).toBe(true);

    expect(
      confirmPaymentFormSchema.safeParse({
        decision: 'confirmed',
        confirmedAmountMinor: 5_000_000,
        providerEventId: '',
        notes: '',
      }).success
    ).toBe(false);

    // Finance rejection requires a clear reason
    expect(
      confirmPaymentFormSchema.safeParse({
        decision: 'rejected',
        confirmedAmountMinor: null,
        providerEventId: '',
        notes: '',
      }).success
    ).toBe(false);

    expect(
      confirmPaymentFormSchema.safeParse({
        decision: 'rejected',
        confirmedAmountMinor: null,
        providerEventId: '',
        notes: 'Credit not found on bank statement yet.',
      }).success
    ).toBe(true);
  });
});

describe('Phase 8 SQL security, PDF generator, email notifications, and UI wiring', () => {
  it('enforces Finance-only payment confirmation, deduplication, cumulative balances, and non-paid proof uploads in SQL', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612050003_phase8_orders_payments.sql'),
      'utf-8'
    );

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.submit_payment_proof(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.confirm_payment(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.issue_order_invoice(');

    // submit_payment_proof sets under_review & payment_review only (never paid)
    expect(sql).toContain("'under_review'");
    expect(sql).toContain("SET status = 'payment_review'");
    expect(sql).toContain('An official BesideShop invoice must be issued before uploading payment proof');

    // confirm_payment restricts to owner/admin/finance, deduplicates via payment_events, checks cumulative sum
    expect(sql).toContain("public.has_staff_role(ARRAY['owner', 'admin', 'finance'])");
    expect(sql).toContain('INSERT INTO public.payment_events');
    expect(sql).toContain('v_new_total_confirmed >= v_order.snapshot_total_minor');
    expect(sql).toContain("v_next_payment_status := 'part_paid'");
    expect(sql).toContain("v_next_payment_status := 'overpaid'");
    expect(sql).toContain('INSERT INTO public.receipts');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.confirm_payment');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.submit_payment_proof');
    expect(sql).not.toContain('\u2014');
  });

  it('wires server PDF generation and payment email Edge Functions with JWT and RLS checks', () => {
    const pdfFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/generate-order-document/index.ts'),
      'utf-8'
    );
    const notifyFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/notify-payment-event/index.ts'),
      'utf-8'
    );
    const configToml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf-8');

    expect(pdfFn).toContain("npm:pdf-lib@1.17.1");
    expect(pdfFn).toContain('besideshop-a-bag-light_gspet9.png');
    expect(pdfFn).toContain('embedPng');
    expect(pdfFn).toContain('widthOfTextAtSize');
    expect(pdfFn).toContain('darkFooter');
    expect(pdfFn).toContain("authHeader.startsWith('Bearer ')");
    expect(pdfFn).toContain('createSignedUploadPayload');
    expect(pdfFn).toContain('buildCloudinaryPrivateDownloadUrl');
    expect(pdfFn).toContain('BesideShop, a product of the BesideBanq group.');
    expect(pdfFn).not.toContain('\u2014');

    expect(notifyFn).toContain("['owner', 'admin', 'finance']");
    expect(notifyFn).toContain('sendResendEmail');
    expect(notifyFn).not.toContain('\u2014');

    expect(configToml).toContain('[functions.generate-order-document]');
    expect(configToml).toContain('[functions.notify-payment-event]');
  });

  it('wires customer payment proof upload, Finance verification queue, Admin orders, and dynamic order RBAC', () => {
    expect(canAccessAdminRoute('owner', '/admin/orders/BS-ORD-100001')).toBe(true);
    expect(canAccessAdminRoute('finance', '/admin/orders/BS-ORD-100001')).toBe(true);
    expect(canAccessAdminRoute('support', '/admin/orders/BS-ORD-100001')).toBe(true);
    expect(canAccessAdminRoute(null, '/admin/orders/BS-ORD-100001')).toBe(false);

    const customerPanel = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/OrderPaymentPanel.tsx'),
      'utf-8'
    );
    expect(customerPanel).toContain("purpose: 'payment_proof'");
    expect(customerPanel).toContain("rpc('submit_payment_proof'");
    expect(customerPanel).toContain('getOfficialOrderDocumentUrl');
    expect(customerPanel).toContain('getSignedDownloadUrl');

    const financeQueue = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminPaymentsReviewModule.tsx'),
      'utf-8'
    );
    expect(financeQueue).toContain("hasAdminPermission(staffRole, 'payments:confirm')");
    expect(financeQueue).toContain("rpc('confirm_payment'");
    expect(financeQueue).toContain("invoke('notify-payment-event'");

    const adminOrders = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminOrdersModule.tsx'),
      'utf-8'
    );
    expect(adminOrders).toContain("hasAdminPermission(staffRole, 'invoices:issue')");
    expect(adminOrders).toContain("rpc('issue_order_invoice'");
    expect(adminOrders).toContain('getOfficialOrderDocumentUrl');
  });
});
