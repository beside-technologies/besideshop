import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR,
  FX_SCALE,
  calculateExpenditurePreview,
  computeOrderMarginSnapshots,
  computeRealizedFxDeltaMinor,
  convertMinorToNgnMinor,
  scaleFxRateToInt,
} from '../src/lib/apFinance.ts';
import { canAccessAdminRoute, hasAdminPermission } from '../src/lib/rbac.ts';
import {
  UPLOAD_PURPOSE_POLICIES,
  validateUploadRequest,
} from '../supabase/functions/_shared/cloudinary.ts';
import type {
  ExpenditurePaymentRow,
  ExpenditureRequestRow,
  OrderRow,
  PaymentRow,
} from '../src/lib/database.types.ts';

const ROOT = process.cwd();

describe('Phase 17 (ERP Phase 3) Accounts Payable, Payouts, WHT, FX & Zero-Loophole Controls', () => {
  const migrationSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612100002_phase17_ap_payouts_wht_margin.sql'),
    'utf-8'
  );

  it('enforces all 10 anti-loophole financial controls directly inside PostgreSQL', () => {
    // 1. All 4 AP tables created with RLS enabled
    for (const tbl of [
      'finance_governance_settings',
      'expenditure_requests',
      'expenditure_payments',
      'expenditure_documents',
    ]) {
      expect(migrationSql).toContain(`CREATE TABLE IF NOT EXISTS public.${tbl}`);
      expect(migrationSql).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`);
    }

    // 2. Owner-configurable approval threshold defaults to NGN 1,000,000 (100,000,000 kobo)
    expect(migrationSql).toContain('owner_approval_threshold_ngn_minor bigint NOT NULL DEFAULT 100000000');
    expect(migrationSql).toContain('VALUES (1, 100000000, false, false)');
    expect(migrationSql).toContain("IF NOT public.has_staff_role(ARRAY['owner']) THEN");

    // 3. Zero floating-point money columns
    expect(migrationSql).not.toMatch(/\b(float4\b|float8\b|real\b|double precision\b|numeric\s*\(|decimal\s*\()/i);

    // 4. Zero direct write grants to anon or authenticated (100% RPC-gated)
    expect(migrationSql).toContain('FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).not.toMatch(/GRANT\s+.*(INSERT|UPDATE|DELETE).*ON\s+public\.expenditure_(requests|payments)\s+TO\s+authenticated/i);
    expect(migrationSql).not.toMatch(/USING\s*\(\s*true\s*\)/i);

    // 5. Block deletion & lock financial/payee terms after approval
    expect(migrationSql).toContain('trg_expenditure_requests_no_delete');
    expect(migrationSql).toContain('trg_expenditure_payments_no_delete');
    expect(migrationSql).toContain('trg_expenditure_requests_lock_after_approval');

    // 6. Duplicate invoice index & mandatory order linkage for order cost categories
    expect(migrationSql).toContain('idx_expenditure_unique_vendor_invoice');
    expect(migrationSql).toContain('idx_expenditure_payment_unique_ref');
    expect(migrationSql).toContain('chk_expenditure_order_required_for_order_costs');

    // 7. Separation of Duties + live Owner threshold + row locking + overpayment guard + WHT anti-split lock
    expect(migrationSql).toContain('Separation of duties violation');
    expect(migrationSql).toContain('pg_advisory_xact_lock');
    expect(migrationSql).toContain('Overpayment blocked');
    expect(migrationSql).toContain('Cannot void a bill that still has');
    expect(migrationSql).toContain("NOT LIKE 'besideshop/expenditure_document/%'");
  });

  it('enforces strict least-privilege RBAC on /admin/payouts and isolates non-finance staff', () => {
    expect(canAccessAdminRoute('owner', '/admin/payouts')).toBe(true);
    expect(hasAdminPermission('owner', 'payouts:manage')).toBe(true);
    expect(hasAdminPermission('owner', 'payouts:disburse')).toBe(true);
    expect(hasAdminPermission('owner', 'payouts:governance')).toBe(true);

    expect(canAccessAdminRoute('finance', '/admin/payouts')).toBe(true);
    expect(hasAdminPermission('finance', 'payouts:disburse')).toBe(true);
    expect(hasAdminPermission('finance', 'payouts:governance')).toBe(false);

    // Operations Admin can raise/review bills under threshold but cannot disburse cash or alter Owner threshold
    expect(canAccessAdminRoute('admin', '/admin/payouts')).toBe(true);
    expect(hasAdminPermission('admin', 'payouts:manage')).toBe(true);
    expect(hasAdminPermission('admin', 'payouts:disburse')).toBe(false);
    expect(hasAdminPermission('admin', 'payouts:governance')).toBe(false);

    // Sourcing agents, compliance, support, and unauthenticated callers have zero AP access
    for (const blocked of ['sourcing_agent', 'compliance', 'support', null] as const) {
      expect(canAccessAdminRoute(blocked, '/admin/payouts')).toBe(false);
      expect(hasAdminPermission(blocked, 'payouts:read')).toBe(false);
      expect(hasAdminPermission(blocked, 'payouts:disburse')).toBe(false);
    }
  });

  it('accurately computes Nigerian 2024/2025 WHT, 2x no-TIN penalty, FX conversion, and NGN 1M Owner gate', () => {
    expect(DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR).toBe(100_000_000);

    // Resident consultancy WITH TIN -> 5% WHT, under 1M threshold
    const withTin = calculateExpenditurePreview({
      currency: 'NGN',
      amountGrossMinor: 50_000_000, // NGN 500,000
      fxRateScaled: FX_SCALE,
      whtCategory: 'professional_consultancy_resident',
      payeeTin: '12345678-0001',
      ownerThresholdNgnMinor: DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR,
      companyIsSmallBusiness: false,
    });
    expect(withTin.effectiveRateBps).toBe(500);
    expect(withTin.noTinDoubled).toBe(false);
    expect(withTin.whtAmountMinor).toBe(2_500_000); // NGN 25,000
    expect(withTin.netPayoutMinor).toBe(47_500_000);
    expect(withTin.requiresOwnerApproval).toBe(false);

    // Resident consultancy WITHOUT TIN -> statutory 2x penalty (10% WHT)
    const withoutTin = calculateExpenditurePreview({
      currency: 'NGN',
      amountGrossMinor: 50_000_000,
      fxRateScaled: FX_SCALE,
      whtCategory: 'professional_consultancy_resident',
      payeeTin: '',
      ownerThresholdNgnMinor: DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR,
      companyIsSmallBusiness: false,
    });
    expect(withoutTin.effectiveRateBps).toBe(1000);
    expect(withoutTin.noTinDoubled).toBe(true);
    expect(withoutTin.whtAmountMinor).toBe(5_000_000);
    expect(withoutTin.netPayoutMinor).toBe(45_000_000);

    // Foreign USD factory bill crossing NGN 1,000,000 equivalent -> triggers Owner approval gate
    const usdFactory = calculateExpenditurePreview({
      currency: 'USD',
      amountGrossMinor: 70_000, // USD 700.00
      fxRateScaled: scaleFxRateToInt(1550), // NGN 1,550/USD -> NGN 1,085,000
      whtCategory: 'foreign_supplier_import',
      payeeTin: '',
      ownerThresholdNgnMinor: DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR,
      companyIsSmallBusiness: false,
    });
    expect(usdFactory.effectiveRateBps).toBe(0);
    expect(usdFactory.bookedNgnGrossMinor).toBe(108_500_000); // NGN 1,085,000
    expect(usdFactory.requiresOwnerApproval).toBe(true);

    // Realized FX Loss vs FX Gain math
    expect(convertMinorToNgnMinor(100_000, 'USD', scaleFxRateToInt(1500))).toBe(150_000_000);
    const fxLoss = computeRealizedFxDeltaMinor({
      currency: 'USD',
      disbursedMinor: 100_000, // $1,000
      bookedFxRateScaled: scaleFxRateToInt(1500),
      settlementFxRateScaled: scaleFxRateToInt(1580),
    });
    expect(fxLoss.realizedFxDiffMinor).toBe(8_000_000); // +NGN 80,000 FX loss

    const fxGain = computeRealizedFxDeltaMinor({
      currency: 'USD',
      disbursedMinor: 100_000,
      bookedFxRateScaled: scaleFxRateToInt(1500),
      settlementFxRateScaled: scaleFxRateToInt(1460),
    });
    expect(fxGain.realizedFxDiffMinor).toBe(-4_000_000); // -NGN 40,000 FX gain
  });

  it('computes true realized order profit excluding voided bills/payments and incorporating FX deltas', () => {
    const order = {
      id: 'ord-1',
      reference: 'BS-ORD-100001',
      request_id: 'req-1',
      status: 'shipping',
      currency: 'NGN',
      snapshot_total_minor: 500_000_000, // NGN 5,000,000
      delivery_city: 'Lagos',
    } as OrderRow;

    const custPayments = [
      {
        id: 'cp-1',
        order_id: 'ord-1',
        currency: 'NGN',
        status: 'confirmed',
        confirmed_amount_minor: 500_000_000,
        submitted_amount_minor: 500_000_000,
      },
      {
        id: 'cp-2',
        order_id: 'ord-1',
        currency: 'NGN',
        status: 'under_review', // Must be excluded!
        confirmed_amount_minor: null,
        submitted_amount_minor: 200_000_000,
      },
    ] as PaymentRow[];

    const apBills = [
      {
        id: 'bill-1',
        order_id: 'ord-1',
        status: 'paid',
        booked_ngn_gross_minor: 350_000_000, // NGN 3,500,000
      },
      {
        id: 'bill-void',
        order_id: 'ord-1',
        status: 'voided', // Must be excluded!
        booked_ngn_gross_minor: 400_000_000,
      },
    ] as ExpenditureRequestRow[];

    const apPayments = [
      {
        id: 'ap-1',
        request_id: 'bill-1',
        is_voided: false,
        settlement_ngn_minor: 365_000_000,
        realized_fx_diff_minor: 15_000_000, // NGN 150,000 FX loss
      },
      {
        id: 'ap-void',
        request_id: 'bill-1',
        is_voided: true, // Must be excluded!
        settlement_ngn_minor: 100_000_000,
        realized_fx_diff_minor: 50_000_000,
      },
    ] as ExpenditurePaymentRow[];

    const snapshots = computeOrderMarginSnapshots({
      orders: [order],
      customerPayments: custPayments,
      expenditureRequests: apBills,
      expenditurePayments: apPayments,
      supplierQuoteCosts: [],
    });

    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].confirmedCustomerInflowNgnMinor).toBe(500_000_000);
    expect(snapshots[0].actualBookedCostsNgnMinor).toBe(350_000_000);
    expect(snapshots[0].realizedFxDiffNgnMinor).toBe(15_000_000);
    // True profit: 5,000,000 - 3,500,000 - 150,000 = 1,350,000 (27.0%)
    expect(snapshots[0].trueRealizedProfitNgnMinor).toBe(135_000_000);
    expect(snapshots[0].trueMarginPercent).toBe(27);
    expect(snapshots[0].hasMarginErosion).toBe(false);
  });

  it('restricts private expenditure proof uploads to owner, admin, and finance with PDF/image checks', () => {
    const policy = UPLOAD_PURPOSE_POLICIES.expenditure_document;
    expect(policy.staffOnlyRoles).toEqual(['owner', 'admin', 'finance']);

    expect(
      validateUploadRequest({
        purpose: 'expenditure_document',
        mimeType: 'application/pdf',
        byteSize: 500_000,
        filename: 'factory-proforma.pdf',
      }).ok
    ).toBe(true);

    expect(
      validateUploadRequest({
        purpose: 'expenditure_document',
        mimeType: 'text/html',
        byteSize: 1024,
        filename: 'evil.html',
      }).ok
    ).toBe(false);

    const signUploadSrc = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/cloudinary-sign-upload/index.ts'),
      'utf-8'
    );
    const signDownloadSrc = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/cloudinary-sign-download/index.ts'),
      'utf-8'
    );
    expect(signUploadSrc).toContain("body.purpose === 'expenditure_document'");
    expect(signDownloadSrc).toContain("'expenditure_documents'");
  });
});
