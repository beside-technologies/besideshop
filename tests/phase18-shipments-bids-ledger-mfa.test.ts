import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { canAccessAdminRoute, hasAdminPermission } from '../src/lib/rbac.ts';
import {
  computeFinancialStatements,
  computeImportClearanceChecklist,
  computeShipmentDemurrageStatus,
  computeTrialBalance,
  previewLandedCostApportionment,
  validateBalancedJournalDraft,
} from '../src/lib/erpLogisticsLedger.ts';
import type { LedgerAccountRow, LedgerPostingRow } from '../src/lib/database.types.ts';

const ROOT = process.cwd();
const MIGRATION_PATH = path.join(
  ROOT,
  'supabase/migrations/202612100003_phase18_shipments_bids_ledger.sql'
);

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full));
    else results.push(full);
  }
  return results;
}

describe('Phase 18 Shipments, Import Clearance, Supplier Bids, Double-Entry GL, and Staff MFA', () => {
  it('enforces integer money, deferred zero-sum GL constraint, append-only immutability, and strict RLS in SQL', () => {
    const sql = fs.readFileSync(MIGRATION_PATH, 'utf-8');

    for (const table of [
      'public.master_shipments',
      'public.shipment_order_allocations',
      'public.supplier_bids',
      'public.ledger_accounts',
      'public.ledger_period_locks',
      'public.ledger_journals',
      'public.ledger_postings',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
      expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`);
    }

    // Zero floating-point / decimal columns anywhere in Phase 18 SQL
    expect(sql).not.toMatch(
      /\b(float4\b|float8\b|real\b|double precision\b|numeric\s*\(|decimal\s*\()/i
    );
    // Zero permissive USING (true) RLS policies
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    // Zero em dashes
    expect(sql).not.toContain('\u2014');

    // Deferred zero-sum constraint trigger + append-only triggers
    expect(sql).toContain('CREATE CONSTRAINT TRIGGER trg_ledger_journal_zero_sum');
    expect(sql).toContain('DEFERRABLE INITIALLY DEFERRED');
    expect(sql).toContain('HAVING sum(p.amount_minor) <> 0');
    expect(sql).toContain('CREATE TRIGGER trg_ledger_journals_append_only');
    expect(sql).toContain('CREATE TRIGGER trg_ledger_postings_append_only');
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON public.ledger_journals');
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON public.ledger_postings');

    // Zero direct writes granted on ledger tables to authenticated
    expect(sql).toContain(
      'GRANT SELECT ON public.ledger_accounts, public.ledger_period_locks, public.ledger_journals, public.ledger_postings TO authenticated;'
    );

    // Pre-seeded multi-currency Chart of Accounts
    for (const code of ['1010-NGN', '1010-USD', '1010-CNY', '4010-NGN', '4090-NGN', '5010-NGN', '5090-NGN']) {
      expect(sql).toContain(`'${code}'`);
    }

    // All 7 SECURITY DEFINER RPCs exist
    for (const fn of [
      'public.advance_master_shipment_stage',
      'public.apportion_shipment_landed_costs',
      'public.select_winning_supplier_bid',
      'public.post_ledger_journal',
      'public.reverse_ledger_journal',
      'public.lock_ledger_period',
      'public.sync_ledger_from_operations',
    ]) {
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION ${fn}`);
    }
  });

  it('enforces strict least-privilege RBAC across all 6 roles for Shipments, General Ledger, and Security MFA', () => {
    // Shipments read vs manage
    for (const role of ['owner', 'admin', 'sourcing_agent', 'finance', 'compliance', 'support'] as const) {
      expect(canAccessAdminRoute(role, '/admin/shipments')).toBe(true);
      expect(canAccessAdminRoute(role, '/admin/security')).toBe(true);
    }
    expect(hasAdminPermission('owner', 'shipments:manage')).toBe(true);
    expect(hasAdminPermission('admin', 'shipments:manage')).toBe(true);
    expect(hasAdminPermission('sourcing_agent', 'shipments:manage')).toBe(true);
    expect(hasAdminPermission('finance', 'shipments:manage')).toBe(false);
    expect(hasAdminPermission('compliance', 'shipments:manage')).toBe(false);
    expect(hasAdminPermission('support', 'shipments:manage')).toBe(false);

    // General Ledger read, post, and Owner-only period locks
    expect(canAccessAdminRoute('owner', '/admin/ledger')).toBe(true);
    expect(canAccessAdminRoute('admin', '/admin/ledger')).toBe(true);
    expect(canAccessAdminRoute('finance', '/admin/ledger')).toBe(true);
    expect(canAccessAdminRoute('sourcing_agent', '/admin/ledger')).toBe(false);
    expect(canAccessAdminRoute('compliance', '/admin/ledger')).toBe(false);
    expect(canAccessAdminRoute('support', '/admin/ledger')).toBe(false);

    expect(hasAdminPermission('owner', 'ledger:post')).toBe(true);
    expect(hasAdminPermission('finance', 'ledger:post')).toBe(true);
    expect(hasAdminPermission('admin', 'ledger:post')).toBe(false);

    expect(hasAdminPermission('owner', 'ledger:lock_period')).toBe(true);
    expect(hasAdminPermission('finance', 'ledger:lock_period')).toBe(false);
    expect(hasAdminPermission('admin', 'ledger:lock_period')).toBe(false);
  });

  it('computes Nigeria port demurrage countdown alerts and import clearance checklists accurately', () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);

    // Not berthed yet
    const inTransit = computeShipmentDemurrageStatus(
      {
        status: 'in_transit',
        berth_arrival_at: null,
        terminal_free_days: 3,
        detention_free_days: 7,
      },
      now
    );
    expect(inTransit.needsAlert).toBe(false);
    expect(inTransit.tone).toBe('neutral');

    // Berthed 2 days ago with 3 terminal free days -> 1 day left -> warning alert
    const warningShip = computeShipmentDemurrageStatus(
      {
        status: 'arrived_nigeria',
        berth_arrival_at: new Date(now - 2 * 86_400_000).toISOString(),
        terminal_free_days: 3,
        detention_free_days: 7,
      },
      now
    );
    expect(warningShip.needsAlert).toBe(true);
    expect(warningShip.tone).toBe('warning');
    expect(warningShip.terminalDaysRemaining).toBe(1);

    // Berthed 5 days ago with 3 terminal free days -> 2 days overdue -> danger alert
    const dangerShip = computeShipmentDemurrageStatus(
      {
        status: 'customs_clearance',
        berth_arrival_at: new Date(now - 5 * 86_400_000).toISOString(),
        terminal_free_days: 3,
        detention_free_days: 7,
      },
      now
    );
    expect(dangerShip.needsAlert).toBe(true);
    expect(dangerShip.tone).toBe('danger');
    expect(dangerShip.headline).toContain('Demurrage accruing');

    // Released -> cleared from port, no alert
    const releasedShip = computeShipmentDemurrageStatus(
      {
        status: 'released',
        berth_arrival_at: new Date(now - 10 * 86_400_000).toISOString(),
        terminal_free_days: 3,
        detention_free_days: 7,
      },
      now
    );
    expect(releasedShip.needsAlert).toBe(false);
    expect(releasedShip.tone).toBe('success');

    // Import clearance checklist
    const partial = computeImportClearanceChecklist({
      form_m_number: 'MF20260001',
      paar_number: '',
      customs_sgd_number: '',
      hs_codes_verified: true,
      ccvo_ready: true,
      marine_insurance_ready: false,
      soncap_status: 'pending',
      nafdac_status: 'not_required',
    });
    expect(partial.completedCount).toBe(4);
    expect(partial.totalCount).toBe(8);
    expect(partial.percent).toBe(50);
    expect(partial.missingItems).toContain('PAAR Document');
    expect(partial.missingItems).toContain('SONCAP Clearance');
  });

  it('apportions freight and customs duty pools across orders with exact zero kobo drift', () => {
    const freightPool = 100_000_007; // prime kobo amount (NGN 1,000,000.07)
    const dutyPool = 43_210_989; // prime kobo amount

    const preview = previewLandedCostApportionment(
      {
        freight_pool_ngn_minor: freightPool,
        duty_clearing_pool_ngn_minor: dutyPool,
        freight_allocation_driver: 'cbm',
        duty_allocation_driver: 'fob_value',
      },
      [
        { id: 'a1', order_id: 'o1', cbm_milli: 300, weight_grams: 50_000, fob_value_ngn_minor: 50_000_000 },
        { id: 'a2', order_id: 'o2', cbm_milli: 700, weight_grams: 120_000, fob_value_ngn_minor: 130_000_000 },
        { id: 'a3', order_id: 'o3', cbm_milli: 1100, weight_grams: 180_000, fob_value_ngn_minor: 190_000_000 },
      ]
    );

    expect(preview).toHaveLength(3);
    const sumFreight = preview.reduce((s, r) => s + r.allocated_freight_ngn_minor, 0);
    const sumDuty = preview.reduce((s, r) => s + r.allocated_duty_clearing_ngn_minor, 0);
    const sumTotal = preview.reduce((s, r) => s + r.allocated_total_ngn_minor, 0);

    expect(sumFreight).toBe(freightPool);
    expect(sumDuty).toBe(dutyPool);
    expect(sumTotal).toBe(freightPool + dutyPool);
    expect(preview[2].allocated_freight_ngn_minor).toBeGreaterThan(preview[0].allocated_freight_ngn_minor);
  });

  it('computes Trial Balance, Income Statement, and Balance Sheet obeying Assets === Liabilities + Equity + Net Income', () => {
    const accounts: LedgerAccountRow[] = [
      { id: 'cash', code: '1010-NGN', name: 'Cash at Bank (NGN)', account_type: 'asset', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
      { id: 'wht', code: '2210-NGN', name: 'WHT Payable (NGN)', account_type: 'liability', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
      { id: 'eq', code: '3010-NGN', name: 'Owner Capital (NGN)', account_type: 'equity', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
      { id: 'rev', code: '4010-NGN', name: 'Procurement Revenue (NGN)', account_type: 'revenue', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
      { id: 'cogs', code: '5010-NGN', name: 'Factory Costs (NGN)', account_type: 'expense', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
      { id: 'fxloss', code: '5090-NGN', name: 'Realized FX Loss (NGN)', account_type: 'expense', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
      { id: 'opex', code: '6010-NGN', name: 'Operating Overhead (NGN)', account_type: 'expense', currency_code: 'NGN', is_system: true, is_active: true, created_at: '', updated_at: '' },
    ];

    const postings: LedgerPostingRow[] = [
      // J1: Owner invests NGN 5,000,000
      { id: 'p1', journal_id: 'j1', account_id: 'cash', currency_code: 'NGN', amount_minor: 500_000_000, line_memo: '', created_at: '', updated_at: '' },
      { id: 'p2', journal_id: 'j1', account_id: 'eq', currency_code: 'NGN', amount_minor: -500_000_000, line_memo: '', created_at: '', updated_at: '' },
      // J2: Customer pays NGN 3,000,000
      { id: 'p3', journal_id: 'j2', account_id: 'cash', currency_code: 'NGN', amount_minor: 300_000_000, line_memo: '', created_at: '', updated_at: '' },
      { id: 'p4', journal_id: 'j2', account_id: 'rev', currency_code: 'NGN', amount_minor: -300_000_000, line_memo: '', created_at: '', updated_at: '' },
      // J3: Factory disbursement booked at NGN 2,000,000 + NGN 50,000 FX loss -> Cash out NGN 2,050,000
      { id: 'p5', journal_id: 'j3', account_id: 'cogs', currency_code: 'NGN', amount_minor: 200_000_000, line_memo: '', created_at: '', updated_at: '' },
      { id: 'p6', journal_id: 'j3', account_id: 'fxloss', currency_code: 'NGN', amount_minor: 5_000_000, line_memo: '', created_at: '', updated_at: '' },
      { id: 'p7', journal_id: 'j3', account_id: 'cash', currency_code: 'NGN', amount_minor: -205_000_000, line_memo: '', created_at: '', updated_at: '' },
      // J4: Office service NGN 200,000 with 2% WHT (NGN 4,000 liability, NGN 196,000 cash)
      { id: 'p8', journal_id: 'j4', account_id: 'opex', currency_code: 'NGN', amount_minor: 20_000_000, line_memo: '', created_at: '', updated_at: '' },
      { id: 'p9', journal_id: 'j4', account_id: 'wht', currency_code: 'NGN', amount_minor: -400_000, line_memo: '', created_at: '', updated_at: '' },
      { id: 'p10', journal_id: 'j4', account_id: 'cash', currency_code: 'NGN', amount_minor: -19_600_000, line_memo: '', created_at: '', updated_at: '' },
    ];

    const tb = computeTrialBalance(accounts, postings, 'NGN');
    expect(tb.isBalanced).toBe(true);
    expect(tb.netDriftMinor).toBe(0);
    expect(tb.totalDebitsMinor).toBe(tb.totalCreditsMinor);

    const st = computeFinancialStatements(accounts, postings, 'NGN');
    expect(st.totalRevenueMinor).toBe(300_000_000);
    expect(st.totalDirectCostsMinor).toBe(205_000_000);
    expect(st.grossProfitMinor).toBe(95_000_000);
    expect(st.totalOperatingExpensesMinor).toBe(20_000_000);
    expect(st.netIncomeMinor).toBe(75_000_000);
    expect(st.totalAssetsMinor).toBe(575_400_000);
    expect(st.totalLiabilitiesMinor).toBe(400_000);
    expect(st.postedEquityMinor).toBe(500_000_000);
    expect(st.totalEquityWithNetIncomeMinor).toBe(575_000_000);
    expect(st.isBalanceSheetBalanced).toBe(true);
    expect(st.balanceSheetGapMinor).toBe(0);
  });

  it('rejects unbalanced multi-currency manual journal drafts and accepts balanced drafts', () => {
    const unbalanced = validateBalancedJournalDraft([
      { accountId: 'a1', currency: 'NGN', side: 'debit', amountMinor: 100_000, memo: '' },
      { accountId: 'a2', currency: 'NGN', side: 'credit', amountMinor: 99_999, memo: '' },
    ]);
    expect(unbalanced.valid).toBe(false);
    expect(unbalanced.error).toContain('NGN');

    const crossCurrencyUnbalanced = validateBalancedJournalDraft([
      { accountId: 'a1', currency: 'NGN', side: 'debit', amountMinor: 100_000, memo: '' },
      { accountId: 'a2', currency: 'USD', side: 'credit', amountMinor: 100_000, memo: '' },
    ]);
    expect(crossCurrencyUnbalanced.valid).toBe(false);

    const balancedMultiCcy = validateBalancedJournalDraft([
      { accountId: 'a1', currency: 'NGN', side: 'debit', amountMinor: 150_000, memo: 'Cash in' },
      { accountId: 'a2', currency: 'NGN', side: 'credit', amountMinor: 150_000, memo: 'Revenue' },
      { accountId: 'u1', currency: 'USD', side: 'debit', amountMinor: 50_000, memo: 'USD Dom' },
      { accountId: 'u2', currency: 'USD', side: 'credit', amountMinor: 50_000, memo: 'USD AP' },
    ]);
    expect(balancedMultiCcy.valid).toBe(true);
    expect(balancedMultiCcy.rpcPayload).toHaveLength(4);
  });

  it('wires all Phase 18 modules into App, AdminLayout, Command Palette, Suppliers, and never uses customs portal slang in UI', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/layouts/AdminLayout.tsx'), 'utf-8');
    const paletteSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/admin/AdminCommandPalette.tsx'),
      'utf-8'
    );
    const suppliersSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminSuppliersModule.tsx'),
      'utf-8'
    );
    const mfaSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminSecurityMfaModule.tsx'),
      'utf-8'
    );

    expect(appSrc).toContain('path="shipments"');
    expect(appSrc).toContain('path="ledger"');
    expect(appSrc).toContain('path="security"');

    expect(layoutSrc).toContain('/admin/shipments');
    expect(layoutSrc).toContain('/admin/ledger');
    expect(layoutSrc).toContain('/admin/security');
    expect(layoutSrc).toContain('Shipments & Customs');
    expect(layoutSrc).toContain('General Ledger');
    expect(layoutSrc).toContain('Security & MFA');

    expect(paletteSrc).toContain('/admin/shipments');
    expect(paletteSrc).toContain('/admin/ledger');
    expect(paletteSrc).toContain('/admin/security');
    expect(paletteSrc).toContain("from('master_shipments')");

    expect(suppliersSrc).toContain('AdminSupplierBidsPanel');

    expect(mfaSrc).toContain('auth.mfa.listFactors');
    expect(mfaSrc).toContain('auth.mfa.enroll');
    expect(mfaSrc).toContain('auth.mfa.challengeAndVerify');
    expect(mfaSrc).toContain('auth.mfa.unenroll');
    expect(mfaSrc).toContain('auth.mfa.getAuthenticatorAssuranceLevel');

    // Verify clean product naming across all src files (never name any UI screen after customs portal slang)
    for (const file of walkFiles(path.join(ROOT, 'src'))) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      const content = fs.readFileSync(file, 'utf-8');
      expect(content).not.toMatch(/b['’]?odogwu/i);
    }
  });
});
