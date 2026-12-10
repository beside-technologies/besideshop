import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Download,
  Package,
  TrendingDown,
  Truck,
  Wallet,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../ui/StateBlock.tsx';
import { Button, LinkButton } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { buildCustomerOwnershipOrFilter } from '../../lib/customerScope.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import { ORDER_STATUS_META, SHIPPING_MODE_LABELS } from '../../lib/quoteValidation.ts';
import {
  buildProcurementHistoryCsv,
  computeProcurementMetrics,
} from '../../lib/procurementAnalytics.ts';
import type {
  OrderRow,
  PaymentRow,
  QuoteOptionRow,
  RequestItemRow,
  RequestRow,
} from '../../lib/database.types.ts';

export const ProcurementAnalyticsModule: React.FC = () => {
  const { user, organization } = useAuth();

  const dataQuery = useQuery({
    queryKey: ['customer-procurement-analytics', user?.id, organization?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const [{ data: requests, error: rErr }, { data: orders, error: oErr }] = await Promise.all([
        supabase
          .from('requests')
          .select('*')
          .or(ownerFilter)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('orders')
          .select('*')
          .or(ownerFilter)
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (rErr) throw new Error(rErr.message);
      if (oErr) throw new Error(oErr.message);

      const ownRequests = (requests as RequestRow[]) ?? [];
      const ownOrders = (orders as OrderRow[]) ?? [];
      const ownRequestIds = ownRequests.map((r) => r.id);
      const ownOrderIds = ownOrders.map((o) => o.id);

      const [riRes, pRes, qRes] = await Promise.all([
        ownRequestIds.length > 0
          ? supabase.from('request_items').select('*').in('request_id', ownRequestIds).limit(500)
          : Promise.resolve({ data: [], error: null }),
        ownOrderIds.length > 0
          ? supabase
              .from('payments')
              .select('*')
              .in('order_id', ownOrderIds)
              .order('created_at', { ascending: false })
              .limit(300)
          : Promise.resolve({ data: [], error: null }),
        ownRequestIds.length > 0
          ? supabase.from('quotes').select('id').in('request_id', ownRequestIds).limit(500)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (riRes.error) throw new Error(riRes.error.message);
      if (pRes.error) throw new Error(pRes.error.message);
      if (qRes.error) throw new Error(qRes.error.message);

      const ownQuoteIds = ((qRes.data as Array<{ id: string }>) ?? []).map((q) => q.id);
      const qoRes =
        ownQuoteIds.length > 0
          ? await supabase.from('quote_options').select('*').in('quote_id', ownQuoteIds).limit(500)
          : { data: [], error: null };

      return {
        requests: ownRequests,
        requestItems: (riRes.data as RequestItemRow[]) ?? [],
        orders: ownOrders,
        payments: (pRes.data as PaymentRow[]) ?? [],
        quoteOptions: (qoRes.data as QuoteOptionRow[]) ?? [],
      };
    },
  });

  const requestById = useMemo(() => {
    const map = new Map<string, RequestRow>();
    for (const r of dataQuery.data?.requests ?? []) map.set(r.id, r);
    return map;
  }, [dataQuery.data?.requests]);

  const metrics = useMemo(() => {
    if (!dataQuery.data) return null;
    return computeProcurementMetrics(dataQuery.data);
  }, [dataQuery.data]);

  const handleExportCsv = () => {
    if (!dataQuery.data) return;
    const csv = buildProcurementHistoryCsv(dataQuery.data.orders, requestById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `besideshop-procurement-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (dataQuery.isLoading) {
    return <LoadingState label="Loading your procurement analytics..." />;
  }

  if (dataQuery.isError) {
    return (
      <ErrorState
        title="Unable to load procurement analytics"
        description={
          dataQuery.error instanceof Error ? dataQuery.error.message : 'Please try again.'
        }
        onRetry={() => void dataQuery.refetch()}
      />
    );
  }

  const orders = dataQuery.data?.orders ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Procurement analytics & logistics overview
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Track confirmed expenditure per currency, live overseas warehouse and shipment stages, savings vs target budget, and full procurement history.
          </p>
        </div>

        {orders.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            onClick={handleExportCsv}
            className="self-start sm:self-auto"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV history</span>
          </Button>
        )}
      </div>

      {!metrics || (metrics.totalRequests === 0 && metrics.totalOrders === 0) ? (
        <EmptyState
          title="No procurement history yet"
          description="Your expenditure summary, savings vs target budget, and live shipment analytics populate automatically as you submit sourcing requests and confirm orders."
          actionNode={
            <LinkButton to="/app/requests/new" variant="primary">
              Start a request
            </LinkButton>
          }
        />
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Wallet className="w-3.5 h-3.5 text-accent" />
                <span>Confirmed spend</span>
              </div>
              {metrics.confirmedSpend.length === 0 ? (
                <div className="font-mono text-lg font-bold text-ink">NGN 0</div>
              ) : (
                <div className="space-y-0.5">
                  {metrics.confirmedSpend.map((c) => (
                    <div key={c.currency} className="font-mono text-lg font-bold text-ink">
                      {formatMinorMoney(c.amountMinor, c.currency)}
                    </div>
                  ))}
                </div>
              )}
              <div className="text-[11px] text-ink-muted">Verified bank transfers only</div>
            </div>

            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Package className="w-3.5 h-3.5 text-accent" />
                <span>Orders & delivery</span>
              </div>
              <div className="font-mono text-2xl font-bold text-ink">
                {metrics.deliveredOrders} / {metrics.totalOrders}
              </div>
              <div className="text-[11px] text-ink-muted">
                Delivered out of {metrics.totalOrders} orders ({metrics.totalRequests} requests)
              </div>
            </div>

            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Truck className="w-3.5 h-3.5 text-accent" />
                <span>Cargo in pipeline</span>
              </div>
              <div className="font-mono text-2xl font-bold text-ink">
                {metrics.logistics.atOriginWarehouse +
                  metrics.logistics.inTransit +
                  metrics.logistics.inCustomsOrDispatch}
              </div>
              <div className="text-[11px] text-ink-muted">
                {metrics.logistics.atOriginWarehouse} at origin warehouse |{' '}
                {metrics.logistics.inTransit} in transit | {metrics.logistics.inCustomsOrDispatch} in customs/dispatch
              </div>
            </div>

            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              {(() => {
                const verifiedBudgetSavings = metrics.savingsVsTarget.filter(
                  (s) => s.verifiedSavingsMinor > 0
                );
                const compSavings = metrics.competitiveQuoteSavings;

                if (verifiedBudgetSavings.length > 0) {
                  const beatCount = verifiedBudgetSavings.reduce(
                    (sum, s) => sum + s.ordersBeatingTarget,
                    0
                  );
                  return (
                    <>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                        <TrendingDown className="w-3.5 h-3.5 text-accent" />
                        <span>Verified savings vs budget</span>
                      </div>
                      <div className="space-y-0.5">
                        {verifiedBudgetSavings.map((s) => (
                          <div
                            key={s.currency}
                            className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400"
                          >
                            +{formatMinorMoney(s.verifiedSavingsMinor, s.currency)}
                          </div>
                        ))}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Across {beatCount} order{beatCount === 1 ? '' : 's'} sourced below target
                      </div>
                    </>
                  );
                }

                if (compSavings.length > 0) {
                  const compCount = compSavings.reduce((sum, s) => sum + s.comparedOrders, 0);
                  return (
                    <>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                        <TrendingDown className="w-3.5 h-3.5 text-accent" />
                        <span>Competitive quote savings</span>
                      </div>
                      <div className="space-y-0.5">
                        {compSavings.map((s) => (
                          <div
                            key={s.currency}
                            className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400"
                          >
                            +{formatMinorMoney(s.savedVsMedianMinor, s.currency)}
                          </div>
                        ))}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Saved vs median alternative quote ({compCount} order
                        {compCount === 1 ? '' : 's'})
                      </div>
                    </>
                  );
                }

                if (metrics.savingsVsTarget.length > 0) {
                  return (
                    <>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                        <TrendingDown className="w-3.5 h-3.5 text-accent" />
                        <span>Verified market pricing</span>
                      </div>
                      <div className="text-sm font-semibold text-ink">
                        {metrics.totalOrders} confirmed order{metrics.totalOrders === 1 ? '' : 's'}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Based on verified factory quotes per currency
                      </div>
                    </>
                  );
                }

                return (
                  <>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                      <TrendingDown className="w-3.5 h-3.5 text-accent" />
                      <span>Verified sourcing savings</span>
                    </div>
                    <div className="text-sm font-semibold text-ink-muted">
                      Add target budgets or compare multi-option quotes to track savings
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Measured strictly per currency
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Live Logistics Pipeline Breakdown */}
          <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Live logistics status across orders</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              {[
                { label: 'Awaiting payment', count: metrics.logistics.awaitingPayment },
                { label: 'Purchasing / Factory', count: metrics.logistics.inProductionOrPurchase },
                { label: 'Origin warehouse', count: metrics.logistics.atOriginWarehouse },
                { label: 'In transit to NG', count: metrics.logistics.inTransit },
                { label: 'Customs / Dispatch', count: metrics.logistics.inCustomsOrDispatch },
                { label: 'Delivered', count: metrics.logistics.delivered },
              ].map((bucket) => (
                <div
                  key={bucket.label}
                  className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1"
                >
                  <div className="text-ink-muted font-semibold">{bucket.label}</div>
                  <div className="font-mono text-xl font-bold text-ink">{bucket.count}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Expenditure by Sourcing Category */}
          {metrics.spendByCategory.length > 0 && (
            <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-accent" />
                <h2 className="text-base font-bold text-ink">
                  Committed expenditure by category
                </h2>
              </div>
              <div className="space-y-3">
                {metrics.spendByCategory.map((row) => {
                  const currencyTotal =
                    metrics.committedOrderValue.find((c) => c.currency === row.currency)
                      ?.amountMinor || 1;
                  const pct = Math.max(4, Math.round((row.totalMinor / currencyTotal) * 100));
                  return (
                    <div key={`${row.category}-${row.currency}`} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                        <span className="font-semibold text-ink">
                          {row.category}{' '}
                          <span className="text-ink-muted font-normal">
                            ({row.orderCount} order{row.orderCount === 1 ? '' : 's'})
                          </span>
                        </span>
                        <span className="font-mono font-bold text-ink">
                          {formatMinorMoney(row.totalMinor, row.currency)}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-surface-subtle rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand rounded-full transition-[width] duration-200 motion-reduce:transition-none"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Procurement History Ledger */}
          <div className="bg-surface rounded-xl border border-line overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">
                Procurement & shipment history ({orders.length})
              </h2>
            </div>
            {orders.length === 0 ? (
              <div className="p-5 text-sm text-ink-muted">
                No accepted orders yet. Once you accept a written quotation, your full shipment and cost history will appear here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                      <th className="py-3 px-4 font-semibold">Order</th>
                      <th className="py-3 px-4 font-semibold">Category & Item</th>
                      <th className="py-3 px-4 font-semibold">Origin / Carrier</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Order Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {orders.map((ord) => {
                      const req = requestById.get(ord.request_id);
                      const meta = ORDER_STATUS_META[ord.status];
                      return (
                        <tr key={ord.id} className="hover:bg-surface-soft transition-colors">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <Link
                              to={`/app/orders/${encodeURIComponent(ord.reference)}`}
                              className="font-mono text-xs font-bold text-accent hover:underline"
                            >
                              {ord.reference}
                            </Link>
                            <div className="text-[11px] text-ink-muted">
                              {ord.created_at.slice(0, 10)}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-ink">
                              {req?.title || 'Sourcing order'}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {req?.category || 'General'} | {SHIPPING_MODE_LABELS[ord.shipping_mode]}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-ink-muted">
                            <div>
                              {ord.origin_warehouse_location || ord.origin_country || 'Pending hub'}
                            </div>
                            {ord.tracking_number && (
                              <div className="font-mono text-[11px] text-ink">
                                {ord.tracking_number}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <StatusBadge tone={meta.tone} label={meta.label} />
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-ink whitespace-nowrap">
                            {formatMinorMoney(ord.snapshot_total_minor, ord.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
