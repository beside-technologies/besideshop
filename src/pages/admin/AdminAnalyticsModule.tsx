import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  Download,
  RefreshCw,
  TrendingDown,
  Truck,
  Wallet,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  buildProcurementHistoryCsv,
  computeProcurementMetrics,
  computeSupplierPerformance,
} from '../../lib/procurementAnalytics.ts';
import type {
  OrderRow,
  PaymentRow,
  RequestItemRow,
  RequestRow,
  SupplierQuoteCostRow,
  SupplierRow,
} from '../../lib/database.types.ts';

export const AdminAnalyticsPage: React.FC = () => {
  const { staffRole } = useAuth();
  const canReadSuppliers = hasAdminPermission(staffRole, 'suppliers:read');

  const analyticsQuery = useQuery({
    queryKey: ['admin-procurement-analytics', staffRole],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [
        { data: requests, error: rErr },
        { data: requestItems, error: riErr },
        { data: orders, error: oErr },
        { data: payments },
        { data: suppliers },
        { data: supplierCosts },
      ] = await Promise.all([
        supabase.from('requests').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('request_items').select('*').limit(1000),
        supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('payments').select('*').limit(500),
        canReadSuppliers
          ? supabase.from('suppliers').select('*').order('name', { ascending: true })
          : Promise.resolve({ data: [] }),
        canReadSuppliers
          ? supabase.from('supplier_quote_costs').select('*').limit(1000)
          : Promise.resolve({ data: [] }),
      ]);

      if (rErr) throw new Error(rErr.message);
      if (riErr) throw new Error(riErr.message);
      if (oErr) throw new Error(oErr.message);

      return {
        requests: (requests as RequestRow[]) ?? [],
        requestItems: (requestItems as RequestItemRow[]) ?? [],
        orders: (orders as OrderRow[]) ?? [],
        payments: (payments as PaymentRow[]) ?? [],
        suppliers: (suppliers as SupplierRow[]) ?? [],
        supplierCosts: (supplierCosts as SupplierQuoteCostRow[]) ?? [],
      };
    },
  });

  const requestById = useMemo(() => {
    const map = new Map<string, RequestRow>();
    for (const r of analyticsQuery.data?.requests ?? []) map.set(r.id, r);
    return map;
  }, [analyticsQuery.data?.requests]);

  const metrics = useMemo(() => {
    if (!analyticsQuery.data) return null;
    return computeProcurementMetrics(analyticsQuery.data);
  }, [analyticsQuery.data]);

  const supplierPerf = useMemo(() => {
    if (!analyticsQuery.data) return [];
    return computeSupplierPerformance({
      suppliers: analyticsQuery.data.suppliers,
      supplierCosts: analyticsQuery.data.supplierCosts,
      orders: analyticsQuery.data.orders,
    });
  }, [analyticsQuery.data]);

  const handleExportCsv = () => {
    if (!analyticsQuery.data) return;
    const csv = buildProcurementHistoryCsv(analyticsQuery.data.orders, requestById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `besideshop-admin-procurement-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (analyticsQuery.isLoading) {
    return <LoadingState label="Computing procurement and supplier analytics..." />;
  }

  if (analyticsQuery.isError) {
    return (
      <ErrorState
        title="Unable to load procurement analytics"
        description={
          analyticsQuery.error instanceof Error ? analyticsQuery.error.message : 'Please try again.'
        }
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Procurement & supplier analytics
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Live expenditure by currency, logistics pipeline volume, savings delivered against customer budgets, and supplier performance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button variant="secondary" onClick={() => void analyticsQuery.refetch()}>
            <RefreshCw className="w-4 h-4" />
            <span>Refresh</span>
          </Button>
          {(analyticsQuery.data?.orders.length ?? 0) > 0 && (
            <Button variant="primary" onClick={handleExportCsv}>
              <Download className="w-4 h-4" />
              <span>Export Ledger CSV</span>
            </Button>
          )}
        </div>
      </div>

      {!metrics ? null : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Wallet className="w-3.5 h-3.5 text-accent" />
                <span>Confirmed cleared volume</span>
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
              <div className="text-[11px] text-ink-muted">Strictly per currency</div>
            </div>

            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <BarChart3 className="w-3.5 h-3.5 text-accent" />
                <span>Quote-to-order conversion</span>
              </div>
              <div className="font-mono text-2xl font-bold text-ink">
                {metrics.conversionRatePercent}%
              </div>
              <div className="text-[11px] text-ink-muted">
                {metrics.totalOrders} orders from {metrics.totalRequests} portal requests
              </div>
            </div>

            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Truck className="w-3.5 h-3.5 text-accent" />
                <span>Active logistics pipeline</span>
              </div>
              <div className="font-mono text-2xl font-bold text-ink">
                {metrics.logistics.atOriginWarehouse +
                  metrics.logistics.inTransit +
                  metrics.logistics.inCustomsOrDispatch}
              </div>
              <div className="text-[11px] text-ink-muted">
                {metrics.logistics.atOriginWarehouse} at warehouse | {metrics.logistics.inTransit}{' '}
                in transit | {metrics.logistics.delivered} delivered
              </div>
            </div>

            <div className="bg-surface rounded-xl border border-line p-5 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <TrendingDown className="w-3.5 h-3.5 text-accent" />
                <span>Client savings vs targets</span>
              </div>
              {metrics.savingsVsTarget.length === 0 ? (
                <div className="text-xs font-semibold text-ink-muted">
                  No orders with target budgets yet
                </div>
              ) : (
                <div className="space-y-0.5">
                  {metrics.savingsVsTarget.map((s) => (
                    <div key={s.currency} className="font-mono text-lg font-bold text-ink">
                      {s.savedMinor >= 0 ? '+' : ''}
                      {formatMinorMoney(s.savedMinor, s.currency)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Supplier Performance Table (Staff-only private intelligence) */}
          {canReadSuppliers && (
            <div className="bg-surface rounded-xl border border-line overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-accent" />
                  <h2 className="text-base font-bold text-ink">
                    Supplier performance ({supplierPerf.length})
                  </h2>
                </div>
                <Link to="/admin/suppliers" className="text-xs font-semibold text-accent hover:underline">
                  Manage supplier directory
                </Link>
              </div>
              {supplierPerf.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title="No suppliers recorded yet"
                    description="Add verified suppliers in the Suppliers tab and link them inside Quote Builder to track quotes won and delivery completion."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                        <th className="py-3 px-4 font-semibold">Supplier</th>
                        <th className="py-3 px-4 font-semibold">Country</th>
                        <th className="py-3 px-4 font-semibold">Quotes logged</th>
                        <th className="py-3 px-4 font-semibold">Orders won</th>
                        <th className="py-3 px-4 font-semibold">Delivered</th>
                        <th className="py-3 px-4 font-semibold text-right">Logged Cost Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {supplierPerf.map((sup) => (
                        <tr key={sup.supplierId} className="hover:bg-surface-soft">
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {sup.supplierCode && (
                                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-surface-soft border border-line text-accent">
                                  {sup.supplierCode}
                                </span>
                              )}
                              <span className="font-bold text-ink">{sup.name}</span>
                            </div>
                            {sup.categories.length > 0 && (
                              <div className="text-[11px] text-ink-muted">
                                {sup.categories.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-ink-muted">{sup.country}</td>
                          <td className="py-3 px-4 font-mono font-semibold text-ink">
                            {sup.quotesLogged}
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-ink">
                            {sup.ordersWon}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge
                              tone={sup.deliveredOrders > 0 ? 'success' : 'neutral'}
                              label={`${sup.deliveredOrders} delivered`}
                            />
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-bold text-ink">
                            {sup.loggedCostByCurrency.length === 0
                              ? 'None logged'
                              : sup.loggedCostByCurrency
                                  .map((c) => formatMinorMoney(c.amountMinor, c.currency))
                                  .join(' | ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Category Expenditure Breakdown */}
          {metrics.spendByCategory.length > 0 && (
            <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-ink">Order volume by category</h2>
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
                          {row.category} ({row.orderCount} order{row.orderCount === 1 ? '' : 's'})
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
        </>
      )}
    </div>
  );
};
