import type {
  ExpenditureCurrency,
  ExpenditurePaymentRow,
  ExpenditureRequestRow,
  OrderRow,
  PayoutCategory,
  PaymentRow,
  SupplierQuoteCostRow,
  WhtCategory,
} from './database.types.ts';

export const DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR = 100_000_000; // NGN 1,000,000
export const SMALL_BUSINESS_MONTHLY_WHT_CAP_NGN_MINOR = 200_000_000; // NGN 2,000,000
export const FX_SCALE = 10_000;

export const ORDER_LINKED_PAYOUT_CATEGORIES: readonly PayoutCategory[] = [
  'factory_deposit',
  'factory_balance',
  'air_sea_freight',
  'customs_clearing',
  'local_delivery',
  'inspection_qc',
] as const;

export const PAYOUT_CATEGORY_META: Record<
  PayoutCategory,
  { label: string; requiresOrder: boolean }
> = {
  factory_deposit: { label: 'Factory Deposit (30% / Initial)', requiresOrder: true },
  factory_balance: { label: 'Factory Balance (70% / Final)', requiresOrder: true },
  air_sea_freight: { label: 'Air / Sea Freight Bill', requiresOrder: true },
  customs_clearing: { label: 'Customs Duty & Clearing', requiresOrder: true },
  local_delivery: { label: 'Local Haulage / Delivery', requiresOrder: true },
  inspection_qc: { label: 'QC Inspection & Testing', requiresOrder: true },
  staff_reimbursement: { label: 'Staff Reimbursement', requiresOrder: false },
  office_operations: { label: 'Office & Operations', requiresOrder: false },
  marketing_spend: { label: 'Marketing & Outreach', requiresOrder: false },
  tax_remittance: { label: 'Tax / Regulatory Remittance', requiresOrder: false },
  other: { label: 'Other Expenditure', requiresOrder: false },
};

export interface WhtCategoryMeta {
  id: WhtCategory;
  label: string;
  baseRateBps: number;
  isDomesticTaxable: boolean;
  summary: string;
}

export const WHT_CATEGORY_OPTIONS: readonly WhtCategoryMeta[] = [
  {
    id: 'foreign_supplier_import',
    label: 'Foreign Supplier / Import Goods (0%)',
    baseRateBps: 0,
    isDomesticTaxable: false,
    summary: 'Cross-border merchandise purchase paid to overseas factory or international carrier.',
  },
  {
    id: 'direct_manufacturer_goods',
    label: 'Direct Manufacturer Supply - Nigeria (0% Exempt)',
    baseRateBps: 0,
    isDomesticTaxable: false,
    summary: 'Exempt under 2024/2025 WHT Regulations when goods are supplied directly by the manufacturer.',
  },
  {
    id: 'third_party_goods_supply',
    label: 'Third-Party Supply of Goods - Resident (2%)',
    baseRateBps: 200,
    isDomesticTaxable: true,
    summary: '2% WHT on local distributors/traders (doubles to 4% if payee TIN is missing).',
  },
  {
    id: 'general_services_resident',
    label: 'General Services / Clearing / Logistics - Resident (2%)',
    baseRateBps: 200,
    isDomesticTaxable: true,
    summary: '2% WHT on resident service providers (doubles to 4% if payee TIN is missing).',
  },
  {
    id: 'professional_consultancy_resident',
    label: 'Professional / Consultancy / Technical - Resident (5%)',
    baseRateBps: 500,
    isDomesticTaxable: true,
    summary: '5% statutory resident rate (doubles to 10% if payee TIN is missing).',
  },
  {
    id: 'professional_consultancy_non_resident',
    label: 'Professional / Technical Services - Non-Resident (10%)',
    baseRateBps: 1000,
    isDomesticTaxable: false,
    summary: '10% WHT on foreign technical/consultancy services.',
  },
  {
    id: 'staff_reimbursement',
    label: 'Staff Expense Reimbursement (0%)',
    baseRateBps: 0,
    isDomesticTaxable: false,
    summary: 'Verified out-of-pocket staff reimbursement supported by receipts.',
  },
  {
    id: 'exempt_small_business_under_2m',
    label: 'Small Business Payer Exemption <= NGN 2M/mo (0%)',
    baseRateBps: 0,
    isDomesticTaxable: false,
    summary: 'Allowed only if company turnover <= NGN 25M, vendor has TIN, and monthly total <= NGN 2M.',
  },
] as const;

export const WHT_CATEGORY_MAP: Record<WhtCategory, WhtCategoryMeta> = Object.fromEntries(
  WHT_CATEGORY_OPTIONS.map((opt) => [opt.id, opt])
) as Record<WhtCategory, WhtCategoryMeta>;

export function isOrderLinkedCategory(category: PayoutCategory): boolean {
  return ORDER_LINKED_PAYOUT_CATEGORIES.includes(category);
}

export function scaleFxRateToInt(rateDecimal: number): number {
  if (!Number.isFinite(rateDecimal) || rateDecimal <= 0) return 0;
  return Math.round(rateDecimal * FX_SCALE);
}

export function unscaleFxRate(rateScaled: number): number {
  return rateScaled / FX_SCALE;
}

/**
 * Mirrors public.convert_minor_to_ngn_minor() 1:1 using exact integer rounding.
 */
export function convertMinorToNgnMinor(
  amountMinor: number,
  currency: ExpenditureCurrency,
  fxRateScaled: number
): number {
  if (amountMinor <= 0) return 0;
  if (currency === 'NGN') return Math.round(amountMinor);
  if (fxRateScaled <= 0) return 0;
  return Math.max(1, Math.floor((amountMinor * fxRateScaled + 5000) / FX_SCALE));
}

export interface WhtCalculationResult {
  baseRateBps: number;
  effectiveRateBps: number;
  noTinDoubled: boolean;
  whtAmountMinor: number;
  netPayoutMinor: number;
  bookedNgnGrossMinor: number;
  bookedNgnNetMinor: number;
  requiresOwnerApproval: boolean;
  warnings: string[];
}

/**
 * Mirrors server-side create_expenditure_request() WHT, 2x no-TIN penalty, and Owner threshold logic.
 */
export function calculateExpenditurePreview(input: {
  currency: ExpenditureCurrency;
  amountGrossMinor: number;
  fxRateScaled: number;
  whtCategory: WhtCategory;
  payeeTin: string;
  ownerThresholdNgnMinor: number;
  companyIsSmallBusiness: boolean;
}): WhtCalculationResult {
  const warnings: string[] = [];
  const meta = WHT_CATEGORY_MAP[input.whtCategory];
  const cleanTin = input.payeeTin.trim();
  const fx = input.currency === 'NGN' ? FX_SCALE : input.fxRateScaled;
  const bookedNgnGrossMinor = convertMinorToNgnMinor(input.amountGrossMinor, input.currency, fx);

  let effectiveRateBps = meta.baseRateBps;
  let noTinDoubled = false;

  if (meta.isDomesticTaxable && !cleanTin) {
    effectiveRateBps = meta.baseRateBps * 2;
    noTinDoubled = true;
    warnings.push(
      `Missing vendor TIN triggers statutory 2x WHT (${(effectiveRateBps / 100).toFixed(1)}% instead of ${(meta.baseRateBps / 100).toFixed(1)}%).`
    );
  }

  if (input.whtCategory === 'exempt_small_business_under_2m') {
    if (!input.companyIsSmallBusiness) {
      warnings.push('Small-business WHT exemption is currently disabled in Owner Governance Settings.');
    }
    if (!cleanTin) {
      warnings.push('Small-business WHT exemption requires a valid vendor TIN.');
    }
    if (bookedNgnGrossMinor > SMALL_BUSINESS_MONTHLY_WHT_CAP_NGN_MINOR) {
      warnings.push('Bill exceeds the NGN 2,000,000 monthly small-business exemption cap.');
    }
  }

  const whtAmountMinor = Math.floor((input.amountGrossMinor * effectiveRateBps + 5000) / 10_000);
  const netPayoutMinor = Math.max(0, input.amountGrossMinor - whtAmountMinor);
  const bookedNgnNetMinor = convertMinorToNgnMinor(netPayoutMinor, input.currency, fx);
  const requiresOwnerApproval = bookedNgnGrossMinor >= input.ownerThresholdNgnMinor;

  if (requiresOwnerApproval) {
    warnings.push(
      `Meets or exceeds the Owner approval threshold (NGN ${Math.round(input.ownerThresholdNgnMinor / 100).toLocaleString()}). Only the Owner can approve.`
    );
  }

  return {
    baseRateBps: meta.baseRateBps,
    effectiveRateBps,
    noTinDoubled,
    whtAmountMinor,
    netPayoutMinor,
    bookedNgnGrossMinor,
    bookedNgnNetMinor,
    requiresOwnerApproval,
    warnings,
  };
}

export function computeRealizedFxDeltaMinor(input: {
  currency: ExpenditureCurrency;
  disbursedMinor: number;
  bookedFxRateScaled: number;
  settlementFxRateScaled: number;
}): {
  bookedNgnShareMinor: number;
  settlementNgnMinor: number;
  realizedFxDiffMinor: number;
} {
  const bookedFx = input.currency === 'NGN' ? FX_SCALE : input.bookedFxRateScaled;
  const settleFx = input.currency === 'NGN' ? FX_SCALE : input.settlementFxRateScaled;
  const bookedNgnShareMinor = convertMinorToNgnMinor(input.disbursedMinor, input.currency, bookedFx);
  const settlementNgnMinor = convertMinorToNgnMinor(input.disbursedMinor, input.currency, settleFx);
  return {
    bookedNgnShareMinor,
    settlementNgnMinor,
    realizedFxDiffMinor: settlementNgnMinor - bookedNgnShareMinor,
  };
}

export interface OrderMarginSnapshot {
  orderId: string;
  orderReference: string;
  orderStatus: string;
  deliveryCity: string;
  quotedOrderTotalNgnMinor: number;
  confirmedCustomerInflowNgnMinor: number;
  quotedSupplierCostNgnMinor: number;
  actualBookedCostsNgnMinor: number;
  actualDisbursedNgnMinor: number;
  realizedFxDiffNgnMinor: number;
  billCount: number;
  trueRealizedProfitNgnMinor: number;
  trueMarginPercent: number | null;
  varianceVsQuotedNgnMinor: number | null;
  hasMarginErosion: boolean;
}

/**
 * Computes true realized order profit in NGN minor units:
 * Confirmed customer NGN inflow - Booked order AP costs - Realized FX loss (or + FX gain).
 * Strictly excludes cancelled orders, unconfirmed proofs, rejected/voided bills, and voided disbursements.
 */
export function computeOrderMarginSnapshots(input: {
  orders: readonly OrderRow[];
  customerPayments: readonly PaymentRow[];
  expenditureRequests: readonly ExpenditureRequestRow[];
  expenditurePayments: readonly ExpenditurePaymentRow[];
  supplierQuoteCosts: readonly SupplierQuoteCostRow[];
}): OrderMarginSnapshot[] {
  const customerPaidByOrder = new Map<string, number>();
  for (const p of input.customerPayments) {
    if (p.status !== 'confirmed' || p.currency !== 'NGN') continue;
    const prev = customerPaidByOrder.get(p.order_id) ?? 0;
    customerPaidByOrder.set(p.order_id, prev + (p.confirmed_amount_minor ?? p.submitted_amount_minor ?? 0));
  }

  const quotedCostByRequest = new Map<string, number>();
  for (const sc of input.supplierQuoteCosts) {
    if (sc.currency !== 'NGN') continue;
    const prev = quotedCostByRequest.get(sc.request_id) ?? 0;
    quotedCostByRequest.set(sc.request_id, prev + sc.supplier_cost_minor);
  }

  const billsByOrder = new Map<string, ExpenditureRequestRow[]>();
  const billById = new Map<string, ExpenditureRequestRow>();
  for (const bill of input.expenditureRequests) {
    billById.set(bill.id, bill);
    if (!bill.order_id || bill.status === 'rejected' || bill.status === 'voided') continue;
    const list = billsByOrder.get(bill.order_id) ?? [];
    list.push(bill);
    billsByOrder.set(bill.order_id, list);
  }

  const disbursedByOrder = new Map<string, { settlementNgn: number; fxDiffNgn: number }>();
  for (const pay of input.expenditurePayments) {
    if (pay.is_voided) continue;
    const bill = billById.get(pay.request_id);
    if (!bill?.order_id || bill.status === 'rejected' || bill.status === 'voided') continue;
    const cur = disbursedByOrder.get(bill.order_id) ?? { settlementNgn: 0, fxDiffNgn: 0 };
    cur.settlementNgn += pay.settlement_ngn_minor;
    cur.fxDiffNgn += pay.realized_fx_diff_minor;
    disbursedByOrder.set(bill.order_id, cur);
  }

  const results: OrderMarginSnapshot[] = [];

  for (const ord of input.orders) {
    if (ord.status === 'cancelled') continue;
    const orderBills = billsByOrder.get(ord.id) ?? [];
    const confirmedInflow = customerPaidByOrder.get(ord.id) ?? 0;
    const quotedTotalNgn = ord.currency === 'NGN' ? ord.snapshot_total_minor : 0;
    const quotedSupplierCost = quotedCostByRequest.get(ord.request_id) ?? 0;
    const actualBookedCosts = orderBills.reduce((acc, b) => acc + b.booked_ngn_gross_minor, 0);
    const disburseStats = disbursedByOrder.get(ord.id) ?? { settlementNgn: 0, fxDiffNgn: 0 };

    // Only include orders with either NGN revenue or actual AP bills linked
    if (confirmedInflow === 0 && actualBookedCosts === 0 && quotedTotalNgn === 0) continue;

    const revenueBase = confirmedInflow > 0 ? confirmedInflow : quotedTotalNgn;
    const totalEffectiveCost = actualBookedCosts + disburseStats.fxDiffNgn;
    const trueProfit = revenueBase - totalEffectiveCost;
    const trueMarginPercent =
      revenueBase > 0 ? Math.round((trueProfit / revenueBase) * 1000) / 10 : null;
    const varianceVsQuoted =
      quotedSupplierCost > 0 ? quotedSupplierCost - totalEffectiveCost : null;
    const hasMarginErosion =
      (trueMarginPercent !== null && trueMarginPercent < 5 && actualBookedCosts > 0) ||
      (varianceVsQuoted !== null && varianceVsQuoted < 0);

    results.push({
      orderId: ord.id,
      orderReference: ord.reference,
      orderStatus: ord.status,
      deliveryCity: ord.delivery_city,
      quotedOrderTotalNgnMinor: quotedTotalNgn,
      confirmedCustomerInflowNgnMinor: confirmedInflow,
      quotedSupplierCostNgnMinor: quotedSupplierCost,
      actualBookedCostsNgnMinor: actualBookedCosts,
      actualDisbursedNgnMinor: disburseStats.settlementNgn,
      realizedFxDiffNgnMinor: disburseStats.fxDiffNgn,
      billCount: orderBills.length,
      trueRealizedProfitNgnMinor: trueProfit,
      trueMarginPercent,
      varianceVsQuotedNgnMinor: varianceVsQuoted,
      hasMarginErosion,
    });
  }

  return results.sort((a, b) => b.actualBookedCostsNgnMinor - a.actualBookedCostsNgnMinor);
}

export function buildIdempotencyKey(requestId: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `pay-${requestId.slice(0, 8)}-${rand}`;
}
