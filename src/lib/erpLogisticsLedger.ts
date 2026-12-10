import type {
  ExpenditureCurrency,
  LandedCostDriver,
  LedgerAccountRow,
  LedgerAccountType,
  LedgerPostingRow,
  MasterShipmentMode,
  MasterShipmentRow,
  MasterShipmentStatus,
  ShipmentOrderAllocationRow,
  SupplierIncoterm,
} from './database.types.ts';

export const MASTER_SHIPMENT_STAGES: ReadonlyArray<{
  id: MasterShipmentStatus;
  label: string;
  orderStageLabel: string;
}> = [
  { id: 'consolidating', label: 'Consolidating at Origin', orderStageLabel: 'Origin Warehouse' },
  { id: 'departed_origin', label: 'Departed Origin', orderStageLabel: 'Shipping' },
  { id: 'in_transit', label: 'In Transit', orderStageLabel: 'Shipping' },
  { id: 'arrived_nigeria', label: 'Arrived Nigeria Port', orderStageLabel: 'Customs' },
  { id: 'customs_clearance', label: 'Import Clearance', orderStageLabel: 'Customs' },
  { id: 'released', label: 'Cleared & Released', orderStageLabel: 'Out for Delivery' },
  { id: 'delivered', label: 'Delivered', orderStageLabel: 'Delivered' },
] as const;

export const SHIPPING_MODE_LABELS: Record<MasterShipmentMode, string> = {
  air: 'Air Freight',
  sea_fcl: 'Sea Freight (FCL)',
  sea_lcl: 'Sea Freight (LCL)',
  courier: 'Express Courier',
};

export const ALLOCATION_DRIVER_LABELS: Record<LandedCostDriver, string> = {
  cbm: 'Volume (CBM)',
  weight: 'Gross Weight (kg)',
  fob_value: 'FOB Value (NGN)',
  equal: 'Equal Split',
};

export const INCOTERM_OPTIONS: readonly SupplierIncoterm[] = [
  'EXW',
  'FOB',
  'CIF',
  'DDP',
  'LOCAL',
] as const;

export interface DemurrageCountdownStatus {
  isAtPort: boolean;
  daysSinceArrival: number | null;
  terminalDaysRemaining: number | null;
  detentionDaysRemaining: number | null;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
  headline: string;
  needsAlert: boolean;
}

/**
 * Evaluates Nigerian port terminal storage and container detention free-day countdowns.
 * Active only when berth_arrival_at is recorded and the shipment is not yet released/delivered.
 */
export function computeShipmentDemurrageStatus(
  shipment: Pick<
    MasterShipmentRow,
    'status' | 'berth_arrival_at' | 'terminal_free_days' | 'detention_free_days'
  >,
  nowMs: number = Date.now()
): DemurrageCountdownStatus {
  if (shipment.status === 'released' || shipment.status === 'delivered') {
    return {
      isAtPort: false,
      daysSinceArrival: null,
      terminalDaysRemaining: null,
      detentionDaysRemaining: null,
      tone: 'success',
      headline: 'Cleared from port',
      needsAlert: false,
    };
  }

  if (!shipment.berth_arrival_at) {
    return {
      isAtPort: false,
      daysSinceArrival: null,
      terminalDaysRemaining: null,
      detentionDaysRemaining: null,
      tone: 'neutral',
      headline: 'Not yet berthed in Nigeria',
      needsAlert: false,
    };
  }

  const arrivalMs = new Date(shipment.berth_arrival_at).getTime();
  if (!Number.isFinite(arrivalMs)) {
    return {
      isAtPort: false,
      daysSinceArrival: null,
      terminalDaysRemaining: null,
      detentionDaysRemaining: null,
      tone: 'neutral',
      headline: 'Invalid arrival timestamp',
      needsAlert: false,
    };
  }

  const daysSinceArrival = Math.max(0, Math.floor((nowMs - arrivalMs) / 86_400_000));
  const terminalDaysRemaining = shipment.terminal_free_days - daysSinceArrival;
  const detentionDaysRemaining = shipment.detention_free_days - daysSinceArrival;

  if (terminalDaysRemaining < 0 || detentionDaysRemaining < 0) {
    const overdueDays = Math.abs(Math.min(terminalDaysRemaining, detentionDaysRemaining));
    return {
      isAtPort: true,
      daysSinceArrival,
      terminalDaysRemaining,
      detentionDaysRemaining,
      tone: 'danger',
      headline: `Demurrage accruing (${overdueDays}d past free days)`,
      needsAlert: true,
    };
  }

  if (terminalDaysRemaining <= 2 || detentionDaysRemaining <= 2) {
    const minLeft = Math.min(terminalDaysRemaining, detentionDaysRemaining);
    return {
      isAtPort: true,
      daysSinceArrival,
      terminalDaysRemaining,
      detentionDaysRemaining,
      tone: 'warning',
      headline: `${minLeft} free ${minLeft === 1 ? 'day' : 'days'} left before demurrage`,
      needsAlert: true,
    };
  }

  return {
    isAtPort: true,
    daysSinceArrival,
    terminalDaysRemaining,
    detentionDaysRemaining,
    tone: 'success',
    headline: `${terminalDaysRemaining}d terminal / ${detentionDaysRemaining}d detention free`,
    needsAlert: false,
  };
}

export interface ImportClearanceSummary {
  completedCount: number;
  totalCount: number;
  percent: number;
  missingItems: string[];
}

/**
 * Tracks Nigeria Import Clearance readiness across Form M, PAAR, Customs SGD,
 * HS Codes, CCVO, Nigerian Marine Insurance, SONCAP, and NAFDAC.
 */
export function computeImportClearanceChecklist(
  shipment: Pick<
    MasterShipmentRow,
    | 'form_m_number'
    | 'paar_number'
    | 'customs_sgd_number'
    | 'hs_codes_verified'
    | 'ccvo_ready'
    | 'marine_insurance_ready'
    | 'soncap_status'
    | 'nafdac_status'
  >
): ImportClearanceSummary {
  const checks: Array<{ label: string; done: boolean }> = [
    { label: 'Form M Number', done: shipment.form_m_number.trim().length > 0 },
    { label: 'PAAR Document', done: shipment.paar_number.trim().length > 0 },
    { label: 'Customs SGD Entry', done: shipment.customs_sgd_number.trim().length > 0 },
    { label: 'HS Codes Verified', done: shipment.hs_codes_verified },
    { label: 'CCVO Ready', done: shipment.ccvo_ready },
    { label: 'Marine Insurance Certificate', done: shipment.marine_insurance_ready },
    { label: 'SONCAP Clearance', done: shipment.soncap_status !== 'pending' },
    { label: 'NAFDAC Clearance', done: shipment.nafdac_status !== 'pending' },
  ];

  const completedCount = checks.filter((c) => c.done).length;
  const totalCount = checks.length;
  const missingItems = checks.filter((c) => !c.done).map((c) => c.label);

  return {
    completedCount,
    totalCount,
    percent: Math.round((completedCount / totalCount) * 100),
    missingItems,
  };
}

export interface AllocationPreviewRow {
  id: string;
  order_id: string;
  allocated_freight_ngn_minor: number;
  allocated_duty_clearing_ngn_minor: number;
  allocated_total_ngn_minor: number;
}

/**
 * Exact integer landed-cost apportionment mirroring public.apportion_shipment_landed_costs() 1:1.
 * Guarantees SUM(allocated_freight) === freight_pool_ngn_minor and SUM(allocated_duty) === duty_clearing_pool_ngn_minor
 * with zero rounding drift to the exact kobo.
 */
export function previewLandedCostApportionment(
  shipment: Pick<
    MasterShipmentRow,
    | 'freight_pool_ngn_minor'
    | 'duty_clearing_pool_ngn_minor'
    | 'freight_allocation_driver'
    | 'duty_allocation_driver'
  >,
  allocations: ReadonlyArray<
    Pick<
      ShipmentOrderAllocationRow,
      'id' | 'order_id' | 'cbm_milli' | 'weight_grams' | 'fob_value_ngn_minor'
    >
  >
): AllocationPreviewRow[] {
  const count = allocations.length;
  if (count === 0) return [];

  const getWeight = (
    item: Pick<ShipmentOrderAllocationRow, 'cbm_milli' | 'weight_grams' | 'fob_value_ngn_minor'>,
    driver: LandedCostDriver
  ): number => {
    if (driver === 'cbm') return Math.max(0, Math.floor(item.cbm_milli));
    if (driver === 'weight') return Math.max(0, Math.floor(item.weight_grams));
    if (driver === 'fob_value') return Math.max(0, Math.floor(item.fob_value_ngn_minor));
    return 1;
  };

  const freightDenom = allocations.reduce(
    (sum, a) => sum + getWeight(a, shipment.freight_allocation_driver),
    0
  );
  const dutyDenom = allocations.reduce(
    (sum, a) => sum + getWeight(a, shipment.duty_allocation_driver),
    0
  );

  let freightRemaining = Math.max(0, Math.floor(shipment.freight_pool_ngn_minor));
  let dutyRemaining = Math.max(0, Math.floor(shipment.duty_clearing_pool_ngn_minor));

  return allocations.map((alloc, index) => {
    const isLast = index === count - 1;
    let freightShare: number;
    let dutyShare: number;

    if (isLast) {
      freightShare = freightRemaining;
      dutyShare = dutyRemaining;
    } else {
      const fWeight = getWeight(alloc, shipment.freight_allocation_driver);
      const dWeight = getWeight(alloc, shipment.duty_allocation_driver);
      freightShare =
        freightDenom > 0
          ? Math.floor((shipment.freight_pool_ngn_minor * fWeight) / freightDenom)
          : Math.floor(shipment.freight_pool_ngn_minor / count);
      dutyShare =
        dutyDenom > 0
          ? Math.floor((shipment.duty_clearing_pool_ngn_minor * dWeight) / dutyDenom)
          : Math.floor(shipment.duty_clearing_pool_ngn_minor / count);
      freightRemaining -= freightShare;
      dutyRemaining -= dutyShare;
    }

    return {
      id: alloc.id,
      order_id: alloc.order_id,
      allocated_freight_ngn_minor: freightShare,
      allocated_duty_clearing_ngn_minor: dutyShare,
      allocated_total_ngn_minor: freightShare + dutyShare,
    };
  });
}

// ===========================================================================
// DOUBLE-ENTRY MULTI-CURRENCY GENERAL LEDGER CALCULATIONS
// ===========================================================================

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: string;
  accountType: LedgerAccountType;
  currency: ExpenditureCurrency;
  debitTotalMinor: number;
  creditTotalMinor: number;
  netSignedMinor: number; // positive = net Debit, negative = net Credit
  normalDisplayMinor: number; // positive when on its normal accounting side
}

export interface TrialBalanceSummary {
  currency: ExpenditureCurrency;
  rows: TrialBalanceRow[];
  totalDebitsMinor: number;
  totalCreditsMinor: number;
  netDriftMinor: number;
  isBalanced: boolean;
}

/**
 * Computes a Trial Balance from immutable signed ledger postings for one currency.
 * Positive posting amount_minor = Debit; negative posting amount_minor = Credit.
 */
export function computeTrialBalance(
  accounts: readonly LedgerAccountRow[],
  postings: readonly LedgerPostingRow[],
  currency: ExpenditureCurrency
): TrialBalanceSummary {
  const currencyAccounts = accounts
    .filter((a) => a.currency_code === currency)
    .sort((a, b) => a.code.localeCompare(b.code));

  const totalsByAccount = new Map<string, { debit: number; credit: number }>();
  for (const p of postings) {
    if (p.currency_code !== currency) continue;
    const entry = totalsByAccount.get(p.account_id) ?? { debit: 0, credit: 0 };
    if (p.amount_minor > 0) {
      entry.debit += p.amount_minor;
    } else if (p.amount_minor < 0) {
      entry.credit += Math.abs(p.amount_minor);
    }
    totalsByAccount.set(p.account_id, entry);
  }

  let totalDebitsMinor = 0;
  let totalCreditsMinor = 0;

  const rows: TrialBalanceRow[] = currencyAccounts.map((acct) => {
    const totals = totalsByAccount.get(acct.id) ?? { debit: 0, credit: 0 };
    const netSignedMinor = totals.debit - totals.credit;
    const isDebitNormal = acct.account_type === 'asset' || acct.account_type === 'expense';
    const normalDisplayMinor = isDebitNormal ? netSignedMinor : -netSignedMinor;

    totalDebitsMinor += totals.debit;
    totalCreditsMinor += totals.credit;

    return {
      accountId: acct.id,
      code: acct.code,
      name: acct.name,
      accountType: acct.account_type,
      currency,
      debitTotalMinor: totals.debit,
      creditTotalMinor: totals.credit,
      netSignedMinor,
      normalDisplayMinor,
    };
  });

  const netDriftMinor = totalDebitsMinor - totalCreditsMinor;

  return {
    currency,
    rows,
    totalDebitsMinor,
    totalCreditsMinor,
    netDriftMinor,
    isBalanced: netDriftMinor === 0,
  };
}

export interface FinancialStatementsSnapshot {
  currency: ExpenditureCurrency;
  // Income Statement (Profit & Loss)
  revenueRows: TrialBalanceRow[];
  directCostRows: TrialBalanceRow[];
  operatingExpenseRows: TrialBalanceRow[];
  totalRevenueMinor: number;
  totalDirectCostsMinor: number;
  grossProfitMinor: number;
  totalOperatingExpensesMinor: number;
  netIncomeMinor: number;
  // Balance Sheet
  assetRows: TrialBalanceRow[];
  liabilityRows: TrialBalanceRow[];
  equityRows: TrialBalanceRow[];
  totalAssetsMinor: number;
  totalLiabilitiesMinor: number;
  postedEquityMinor: number;
  totalEquityWithNetIncomeMinor: number;
  balanceSheetGapMinor: number;
  isBalanceSheetBalanced: boolean;
}

/**
 * Generates live Profit & Loss (Income Statement) and Balance Sheet directly from Trial Balance.
 * Verifies the fundamental accounting equation: Assets === Liabilities + Equity + Net Income.
 */
export function computeFinancialStatements(
  accounts: readonly LedgerAccountRow[],
  postings: readonly LedgerPostingRow[],
  currency: ExpenditureCurrency
): FinancialStatementsSnapshot {
  const tb = computeTrialBalance(accounts, postings, currency);

  const revenueRows = tb.rows.filter((r) => r.accountType === 'revenue');
  const expenseRows = tb.rows.filter((r) => r.accountType === 'expense');
  const directCostRows = expenseRows.filter((r) => r.code.startsWith('5'));
  const operatingExpenseRows = expenseRows.filter((r) => !r.code.startsWith('5'));

  const totalRevenueMinor = revenueRows.reduce((s, r) => s + r.normalDisplayMinor, 0);
  const totalDirectCostsMinor = directCostRows.reduce((s, r) => s + r.normalDisplayMinor, 0);
  const grossProfitMinor = totalRevenueMinor - totalDirectCostsMinor;
  const totalOperatingExpensesMinor = operatingExpenseRows.reduce(
    (s, r) => s + r.normalDisplayMinor,
    0
  );
  const netIncomeMinor = grossProfitMinor - totalOperatingExpensesMinor;

  const assetRows = tb.rows.filter((r) => r.accountType === 'asset');
  const liabilityRows = tb.rows.filter((r) => r.accountType === 'liability');
  const equityRows = tb.rows.filter((r) => r.accountType === 'equity');

  const totalAssetsMinor = assetRows.reduce((s, r) => s + r.normalDisplayMinor, 0);
  const totalLiabilitiesMinor = liabilityRows.reduce((s, r) => s + r.normalDisplayMinor, 0);
  const postedEquityMinor = equityRows.reduce((s, r) => s + r.normalDisplayMinor, 0);
  const totalEquityWithNetIncomeMinor = postedEquityMinor + netIncomeMinor;
  const balanceSheetGapMinor =
    totalAssetsMinor - (totalLiabilitiesMinor + totalEquityWithNetIncomeMinor);

  return {
    currency,
    revenueRows,
    directCostRows,
    operatingExpenseRows,
    totalRevenueMinor,
    totalDirectCostsMinor,
    grossProfitMinor,
    totalOperatingExpensesMinor,
    netIncomeMinor,
    assetRows,
    liabilityRows,
    equityRows,
    totalAssetsMinor,
    totalLiabilitiesMinor,
    postedEquityMinor,
    totalEquityWithNetIncomeMinor,
    balanceSheetGapMinor,
    isBalanceSheetBalanced: balanceSheetGapMinor === 0,
  };
}

export interface DraftJournalLine {
  accountId: string;
  currency: ExpenditureCurrency;
  side: 'debit' | 'credit';
  amountMinor: number;
  memo: string;
}

export interface JournalValidationResult {
  valid: boolean;
  error: string | null;
  currencyTotals: Record<string, { debits: number; credits: number; diff: number }>;
  rpcPayload: Array<{ account_id: string; amount_minor: number; memo: string }>;
}

/**
 * Validates a multi-line, multi-currency journal draft before posting to post_ledger_journal().
 */
export function validateBalancedJournalDraft(
  lines: readonly DraftJournalLine[]
): JournalValidationResult {
  const currencyTotals: Record<string, { debits: number; credits: number; diff: number }> = {};
  const rpcPayload: Array<{ account_id: string; amount_minor: number; memo: string }> = [];

  if (lines.length < 2) {
    return {
      valid: false,
      error: 'A double-entry journal requires at least 2 posting lines.',
      currencyTotals,
      rpcPayload,
    };
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.accountId) {
      return {
        valid: false,
        error: `Line ${i + 1} is missing an account.`,
        currencyTotals,
        rpcPayload,
      };
    }
    if (!Number.isInteger(line.amountMinor) || line.amountMinor <= 0) {
      return {
        valid: false,
        error: `Line ${i + 1} must have a positive integer minor-unit amount.`,
        currencyTotals,
        rpcPayload,
      };
    }

    const bucket = currencyTotals[line.currency] ?? { debits: 0, credits: 0, diff: 0 };
    const signed = line.side === 'debit' ? line.amountMinor : -line.amountMinor;
    if (line.side === 'debit') {
      bucket.debits += line.amountMinor;
    } else {
      bucket.credits += line.amountMinor;
    }
    bucket.diff = bucket.debits - bucket.credits;
    currencyTotals[line.currency] = bucket;

    rpcPayload.push({
      account_id: line.accountId,
      amount_minor: signed,
      memo: line.memo.trim(),
    });
  }

  for (const [ccy, totals] of Object.entries(currencyTotals)) {
    if (totals.diff !== 0) {
      return {
        valid: false,
        error: `Currency ${ccy} is out of balance (Debits must equal Credits exactly).`,
        currencyTotals,
        rpcPayload,
      };
    }
  }

  return {
    valid: true,
    error: null,
    currencyTotals,
    rpcPayload,
  };
}

export function buildJournalIdempotencyKey(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `manual-jrn-${rand}`;
}
