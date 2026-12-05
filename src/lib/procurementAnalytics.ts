import type {
  OrderRow,
  PaymentRow,
  QuoteOptionRow,
  RequestItemRow,
  RequestRow,
  SupplierQuoteCostRow,
  SupplierRow,
} from './database.types.ts';

export interface CurrencyAmount {
  currency: string;
  amountMinor: number;
}

export interface CurrencySavings {
  currency: string;
  targetTotalMinor: number;
  actualProductMinor: number;
  savedMinor: number;
  verifiedSavingsMinor: number;
  ordersBeatingTarget: number;
  ordersAboveInitialEstimate: number;
  matchedOrders: number;
}

export interface CompetitiveQuoteSavings {
  currency: string;
  savedVsMedianMinor: number;
  comparedOrders: number;
}

export interface CategorySpendEntry {
  category: string;
  currency: string;
  orderCount: number;
  totalMinor: number;
}

export interface LogisticsStageSnapshot {
  awaitingPayment: number;
  inProductionOrPurchase: number;
  atOriginWarehouse: number;
  inTransit: number;
  inCustomsOrDispatch: number;
  delivered: number;
}

export interface ProcurementMetrics {
  totalRequests: number;
  totalOrders: number;
  deliveredOrders: number;
  conversionRatePercent: number;
  confirmedSpend: CurrencyAmount[];
  committedOrderValue: CurrencyAmount[];
  savingsVsTarget: CurrencySavings[];
  competitiveQuoteSavings: CompetitiveQuoteSavings[];
  spendByCategory: CategorySpendEntry[];
  logistics: LogisticsStageSnapshot;
}

export interface SupplierPerformanceRow {
  supplierId: string;
  supplierCode?: string;
  name: string;
  country: string;
  categories: string[];
  quotesLogged: number;
  ordersWon: number;
  deliveredOrders: number;
  loggedCostByCurrency: CurrencyAmount[];
}

function mapToSortedCurrencies(record: Map<string, number>): CurrencyAmount[] {
  return Array.from(record.entries())
    .map(([currency, amountMinor]) => ({ currency, amountMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeProcurementMetrics(input: {
  requests: RequestRow[];
  requestItems: RequestItemRow[];
  orders: OrderRow[];
  payments: PaymentRow[];
  quoteOptions?: QuoteOptionRow[];
}): ProcurementMetrics {
  const { requests, requestItems, orders, payments, quoteOptions = [] } = input;
  const requestById = new Map<string, RequestRow>();
  for (const r of requests) requestById.set(r.id, r);

  const itemsByRequest = new Map<string, RequestItemRow[]>();
  for (const item of requestItems) {
    const list = itemsByRequest.get(item.request_id) ?? [];
    list.push(item);
    itemsByRequest.set(item.request_id, list);
  }

  const confirmedByCurrency = new Map<string, number>();
  for (const p of payments) {
    if (
      (p.status === 'confirmed' || p.status === 'part_paid' || p.status === 'overpaid') &&
      typeof p.confirmed_amount_minor === 'number' &&
      p.confirmed_amount_minor > 0
    ) {
      confirmedByCurrency.set(
        p.currency,
        (confirmedByCurrency.get(p.currency) ?? 0) + p.confirmed_amount_minor
      );
    }
  }

  const committedByCurrency = new Map<string, number>();
  const categoryMap = new Map<string, CategorySpendEntry>();
  const savingsMap = new Map<string, CurrencySavings>();
  const competitiveMap = new Map<string, CompetitiveQuoteSavings>();

  const optionsByQuoteId = new Map<string, QuoteOptionRow[]>();
  for (const opt of quoteOptions) {
    const list = optionsByQuoteId.get(opt.quote_id) ?? [];
    list.push(opt);
    optionsByQuoteId.set(opt.quote_id, list);
  }
  const logistics: LogisticsStageSnapshot = {
    awaitingPayment: 0,
    inProductionOrPurchase: 0,
    atOriginWarehouse: 0,
    inTransit: 0,
    inCustomsOrDispatch: 0,
    delivered: 0,
  };

  let activeOrders = 0;
  let deliveredOrders = 0;

  for (const ord of orders) {
    if (ord.status === 'cancelled') continue;
    activeOrders += 1;

    committedByCurrency.set(
      ord.currency,
      (committedByCurrency.get(ord.currency) ?? 0) + ord.snapshot_total_minor
    );

    if (ord.status === 'awaiting_payment' || ord.status === 'payment_review') {
      logistics.awaitingPayment += 1;
    } else if (
      ord.status === 'paid' ||
      ord.status === 'purchasing' ||
      ord.status === 'sample_approval' ||
      ord.status === 'production'
    ) {
      logistics.inProductionOrPurchase += 1;
    } else if (ord.status === 'origin_warehouse' || ord.status === 'inspection') {
      logistics.atOriginWarehouse += 1;
    } else if (ord.status === 'shipping') {
      logistics.inTransit += 1;
    } else if (ord.status === 'customs' || ord.status === 'out_for_delivery') {
      logistics.inCustomsOrDispatch += 1;
    } else if (ord.status === 'delivered') {
      logistics.delivered += 1;
      deliveredOrders += 1;
    }

    const req = requestById.get(ord.request_id);
    const category = req?.category || 'General Sourcing';
    const catKey = `${category}::${ord.currency}`;
    const existingCat = categoryMap.get(catKey);
    if (existingCat) {
      existingCat.orderCount += 1;
      existingCat.totalMinor += ord.snapshot_total_minor;
    } else {
      categoryMap.set(catKey, {
        category,
        currency: ord.currency,
        orderCount: 1,
        totalMinor: ord.snapshot_total_minor,
      });
    }

    // Savings vs customer target budget (strictly same currency only)
    const items = itemsByRequest.get(ord.request_id) ?? [];
    let targetMinor = 0;
    let hasMatchingTarget = false;
    for (const item of items) {
      if (
        item.target_unit_price_minor !== null &&
        item.target_unit_price_minor > 0 &&
        item.currency === ord.currency
      ) {
        targetMinor += item.target_unit_price_minor * Math.max(1, item.quantity);
        hasMatchingTarget = true;
      }
    }

    if (hasMatchingTarget) {
      const productLinesMinor = (ord.snapshot_lines ?? [])
        .filter((l) => l.line_type === 'product' && l.currency === ord.currency)
        .reduce((acc, l) => acc + l.amount_minor, 0);

      if (productLinesMinor > 0) {
        const cur = savingsMap.get(ord.currency) ?? {
          currency: ord.currency,
          targetTotalMinor: 0,
          actualProductMinor: 0,
          savedMinor: 0,
          verifiedSavingsMinor: 0,
          ordersBeatingTarget: 0,
          ordersAboveInitialEstimate: 0,
          matchedOrders: 0,
        };
        const delta = targetMinor - productLinesMinor;
        cur.targetTotalMinor += targetMinor;
        cur.actualProductMinor += productLinesMinor;
        cur.savedMinor += delta;
        if (delta > 0) {
          cur.verifiedSavingsMinor += delta;
          cur.ordersBeatingTarget += 1;
        } else if (delta < 0) {
          cur.ordersAboveInitialEstimate += 1;
        }
        cur.matchedOrders += 1;
        savingsMap.set(ord.currency, cur);
      }
    }

    // CIPS Level-3 Cost Avoidance: compare chosen option vs MEDIAN alternative quote option in same currency
    const quoteOpts = optionsByQuoteId.get(ord.quote_id) ?? [];
    const altTotals = quoteOpts
      .filter((o) => o.id !== ord.quote_option_id && o.currency === ord.currency && o.total_minor > 0)
      .map((o) => o.total_minor);
    if (altTotals.length > 0) {
      const medianAlt = computeMedian(altTotals);
      const avoided = medianAlt - ord.snapshot_total_minor;
      if (avoided > 0) {
        const comp = competitiveMap.get(ord.currency) ?? {
          currency: ord.currency,
          savedVsMedianMinor: 0,
          comparedOrders: 0,
        };
        comp.savedVsMedianMinor += avoided;
        comp.comparedOrders += 1;
        competitiveMap.set(ord.currency, comp);
      }
    }
  }

  const conversionRatePercent =
    requests.length > 0 ? Math.round((activeOrders / requests.length) * 100) : 0;

  return {
    totalRequests: requests.length,
    totalOrders: activeOrders,
    deliveredOrders,
    conversionRatePercent,
    confirmedSpend: mapToSortedCurrencies(confirmedByCurrency),
    committedOrderValue: mapToSortedCurrencies(committedByCurrency),
    savingsVsTarget: Array.from(savingsMap.values()).sort((a, b) =>
      a.currency.localeCompare(b.currency)
    ),
    competitiveQuoteSavings: Array.from(competitiveMap.values()).sort((a, b) =>
      a.currency.localeCompare(b.currency)
    ),
    spendByCategory: Array.from(categoryMap.values()).sort((a, b) => b.totalMinor - a.totalMinor),
    logistics,
  };
}

export function computeSupplierPerformance(input: {
  suppliers: SupplierRow[];
  supplierCosts: SupplierQuoteCostRow[];
  orders: OrderRow[];
}): SupplierPerformanceRow[] {
  const { suppliers, supplierCosts, orders } = input;
  const orderByOptionId = new Map<string, OrderRow>();
  const orderByRequestId = new Map<string, OrderRow>();
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    orderByOptionId.set(o.quote_option_id, o);
    orderByRequestId.set(o.request_id, o);
  }

  const statsMap = new Map<
    string,
    {
      quotesLogged: number;
      wonOrderIds: Set<string>;
      deliveredOrderIds: Set<string>;
      costByCurrency: Map<string, number>;
    }
  >();

  for (const cost of supplierCosts) {
    if (!cost.supplier_id) continue;
    const entry = statsMap.get(cost.supplier_id) ?? {
      quotesLogged: 0,
      wonOrderIds: new Set<string>(),
      deliveredOrderIds: new Set<string>(),
      costByCurrency: new Map<string, number>(),
    };
    entry.quotesLogged += 1;
    entry.costByCurrency.set(
      cost.currency,
      (entry.costByCurrency.get(cost.currency) ?? 0) + cost.supplier_cost_minor
    );

    const matchedOrder =
      (cost.quote_option_id ? orderByOptionId.get(cost.quote_option_id) : undefined) ??
      orderByRequestId.get(cost.request_id);

    if (matchedOrder) {
      entry.wonOrderIds.add(matchedOrder.id);
      if (matchedOrder.status === 'delivered') {
        entry.deliveredOrderIds.add(matchedOrder.id);
      }
    }

    statsMap.set(cost.supplier_id, entry);
  }

  return suppliers
    .map((sup) => {
      const s = statsMap.get(sup.id);
      return {
        supplierId: sup.id,
        supplierCode: sup.supplier_code,
        name: sup.name,
        country: sup.country,
        categories: sup.categories ?? [],
        quotesLogged: s?.quotesLogged ?? 0,
        ordersWon: s?.wonOrderIds.size ?? 0,
        deliveredOrders: s?.deliveredOrderIds.size ?? 0,
        loggedCostByCurrency: s ? mapToSortedCurrencies(s.costByCurrency) : [],
      };
    })
    .sort((a, b) => b.ordersWon - a.ordersWon || b.quotesLogged - a.quotesLogged);
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildProcurementHistoryCsv(
  orders: OrderRow[],
  requestById: Map<string, RequestRow>
): string {
  const headers = [
    'Order Reference',
    'Date Created',
    'Category',
    'Product Title',
    'Status',
    'Origin Country',
    'Origin Warehouse',
    'Shipping Mode',
    'Carrier',
    'Tracking Number',
    'Delivery City',
    'Currency',
    'Order Total',
  ];

  const rows = orders.map((o) => {
    const req = requestById.get(o.request_id);
    const major = (o.snapshot_total_minor / 100).toFixed(2);
    return [
      o.reference,
      o.created_at.slice(0, 10),
      req?.category ?? '',
      req?.title ?? '',
      o.status,
      o.origin_country ?? '',
      o.origin_warehouse_location ?? '',
      o.shipping_mode,
      o.carrier_name ?? '',
      o.tracking_number ?? '',
      o.delivery_city,
      o.currency,
      major,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}
