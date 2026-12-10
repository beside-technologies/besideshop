import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  FX_SCALE,
  convertMinorToNgnMinor,
  scaleFxRateToInt,
  unscaleFxRate,
} from '../../lib/apFinance.ts';
import { INCOTERM_OPTIONS } from '../../lib/erpLogisticsLedger.ts';
import type {
  ExpenditureCurrency,
  RequestRow,
  SupplierBidRow,
  SupplierIncoterm,
  SupplierRow,
} from '../../lib/database.types.ts';

interface AdminSupplierBidsPanelProps {
  suppliers: readonly SupplierRow[];
}

function parseMajorToMinor(raw: string): number {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const n = Number.parseFloat(cleaned);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

export const AdminSupplierBidsPanel: React.FC<AdminSupplierBidsPanelProps> = ({ suppliers }) => {
  const { user, staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasAdminPermission(staffRole, 'suppliers:manage');

  const [selectedRequestId, setSelectedRequestId] = useState<string>('');
  const [supplierId, setSupplierId] = useState<string>('');
  const [currency, setCurrency] = useState<ExpenditureCurrency>('USD');
  const [unitCostText, setUnitCostText] = useState('');
  const [totalCostText, setTotalCostText] = useState('');
  const [fxRateText, setFxRateText] = useState('1600');
  const [moqText, setMoqText] = useState('1');
  const [leadTimeText, setLeadTimeText] = useState('14');
  const [incoterm, setIncoterm] = useState<SupplierIncoterm>('EXW');
  const [qualityTier, setQualityTier] = useState('Standard');
  const [notes, setNotes] = useState('');
  const [savingBid, setSavingBid] = useState(false);
  const [selectingBidId, setSelectingBidId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const bidsQuery = useQuery({
    queryKey: ['admin-supplier-bids'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      const [reqRes, bidRes] = await Promise.all([
        supabase
          .from('requests')
          .select('id, reference, title, category, status, delivery_city, created_at')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('supplier_bids')
          .select('*')
          .order('ngn_equivalent_minor', { ascending: true })
          .limit(500),
      ]);

      const needsMigration = Boolean(
        bidRes.error &&
          /relation .*supplier_bids.* does not exist|schema cache/i.test(bidRes.error.message)
      );

      if (needsMigration) {
        return {
          needsMigration: true,
          requests: (reqRes.data as RequestRow[]) ?? [],
          bids: [] as SupplierBidRow[],
        };
      }

      if (reqRes.error) throw new Error(reqRes.error.message);
      if (bidRes.error) throw new Error(bidRes.error.message);

      return {
        needsMigration: false,
        requests: (reqRes.data as RequestRow[]) ?? [],
        bids: (bidRes.data as SupplierBidRow[]) ?? [],
      };
    },
  });

  const requests = bidsQuery.data?.requests ?? [];
  const bids = bidsQuery.data?.bids ?? [];
  const needsMigration = bidsQuery.data?.needsMigration ?? false;

  const activeRequestId = selectedRequestId || requests[0]?.id || '';

  const supplierById = useMemo(() => {
    const map = new Map<string, SupplierRow>();
    for (const s of suppliers) map.set(s.id, s);
    return map;
  }, [suppliers]);

  const requestById = useMemo(() => {
    const map = new Map<string, RequestRow>();
    for (const r of requests) map.set(r.id, r);
    return map;
  }, [requests]);

  const activeRequest = requestById.get(activeRequestId) ?? null;

  const visibleBids = useMemo(() => {
    return bids
      .filter((b) => (!activeRequestId ? true : b.request_id === activeRequestId))
      .sort((a, b) => a.ngn_equivalent_minor - b.ngn_equivalent_minor);
  }, [activeRequestId, bids]);

  const lowestNgnMinor = visibleBids.length > 0 ? visibleBids[0].ngn_equivalent_minor : null;

  const previewNgnEquivalent = useMemo(() => {
    const totalMinor = parseMajorToMinor(totalCostText);
    const fxScaled =
      currency === 'NGN' ? FX_SCALE : scaleFxRateToInt(Number.parseFloat(fxRateText) || 0);
    return convertMinorToNgnMinor(totalMinor, currency, fxScaled);
  }, [currency, fxRateText, totalCostText]);

  const handleAddBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequestId) {
      setFeedback({ tone: 'danger', text: 'Select a customer sourcing request first.' });
      return;
    }
    if (!supplierId) {
      setFeedback({ tone: 'danger', text: 'Select a supplier from the directory.' });
      return;
    }
    const unitMinor = parseMajorToMinor(unitCostText);
    const totalMinor = parseMajorToMinor(totalCostText);
    const fxScaled =
      currency === 'NGN' ? FX_SCALE : scaleFxRateToInt(Number.parseFloat(fxRateText) || 0);

    if (unitMinor <= 0 || totalMinor <= 0 || fxScaled <= 0) {
      setFeedback({
        tone: 'danger',
        text: 'Enter valid positive numbers for unit cost, total cost, and FX rate.',
      });
      return;
    }

    const ngnEq = convertMinorToNgnMinor(totalMinor, currency, fxScaled);
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingBid(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('supplier_bids').insert({
        request_id: activeRequestId,
        supplier_id: supplierId,
        currency,
        unit_cost_minor: unitMinor,
        total_cost_minor: totalMinor,
        fx_rate_to_ngn_scaled: fxScaled,
        ngn_equivalent_minor: ngnEq,
        moq: Math.max(1, Number.parseInt(moqText, 10) || 1),
        lead_time_days: Math.max(1, Math.min(365, Number.parseInt(leadTimeText, 10) || 14)),
        incoterm,
        quality_tier: qualityTier.trim() || 'Standard',
        notes: notes.trim(),
        created_by: user?.id ?? null,
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-supplier-bids'] });
      setUnitCostText('');
      setTotalCostText('');
      setNotes('');
      setFeedback({
        tone: 'success',
        text: 'Supplier bid added to the side-by-side comparison matrix.',
      });
    } finally {
      setSavingBid(false);
    }
  };

  const handleSelectWinner = async (bidId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSelectingBidId(bidId);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('select_winning_supplier_bid', {
        p_bid_id: bidId,
      });
      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-supplier-bids'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setFeedback({
        tone: 'success',
        text: 'Winning factory bid selected and recorded into staff-only supplier quote costs.',
      });
    } finally {
      setSelectingBidId(null);
    }
  };

  const handleDeleteBid = async (bidId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from('supplier_bids').delete().eq('id', bidId);
    if (error) {
      setFeedback({ tone: 'danger', text: error.message });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['admin-supplier-bids'] });
  };

  if (bidsQuery.isLoading) {
    return <LoadingState rows={3} label="Loading supplier bid comparison matrix..." />;
  }

  if (bidsQuery.isError) {
    return (
      <ErrorState
        title="Could not load Supplier Bids"
        description={
          bidsQuery.error instanceof Error ? bidsQuery.error.message : 'Please refresh and try again.'
        }
        onRetry={() => void bidsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {needsMigration && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-bold text-ink">Phase 18 database migration required</div>
            <p className="text-xs text-ink-muted mt-0.5">
              Run{' '}
              <code className="font-mono text-ink">
                supabase/migrations/202612100003_phase18_shipments_bids_ledger.sql
              </code>{' '}
              in Supabase SQL Editor to activate the Staff-Only Supplier Bid Comparison Matrix.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === 'danger' ? 'alert' : 'status'}
          className={`${
            feedback.tone === 'danger' ? 'status-danger' : 'status-success'
          } rounded-xl border px-4 py-3 text-xs sm:text-sm`}
        >
          {feedback.text}
        </div>
      )}

      {/* Request Picker Header */}
      <div className="bg-surface rounded-2xl border border-line p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex-1 space-y-1">
          <label className="block text-xs font-bold uppercase tracking-wider text-accent">
            Compare Factory Bids for Sourcing Request
          </label>
          <select
            value={activeRequestId}
            onChange={(e) => setSelectedRequestId(e.target.value)}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
          >
            {requests.length === 0 && <option value="">No sourcing requests yet</option>}
            {requests.map((r) => (
              <option key={r.id} value={r.id}>
                {r.reference} - {r.title} ({r.status})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {activeRequest && (
            <Link
              to={`/admin/requests/${activeRequest.reference}`}
              className="px-3 py-2 rounded-xl border border-line bg-surface-soft text-xs font-bold text-accent hover:underline"
            >
              Open {activeRequest.reference}
            </Link>
          )}
          <Button
            variant="secondary"
            onClick={() => void bidsQuery.refetch()}
            className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Add Bid Form */}
      {canManage && !needsMigration && activeRequestId && (
        <form
          onSubmit={handleAddBid}
          className="bg-surface rounded-2xl border border-line-strong p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">Log Factory / Supplier Bid (Staff-Only)</h2>
              <p className="text-xs text-ink-muted">
                Compare multiple quotes side by side in NGN equivalent before choosing the winning factory cost. Never visible to customers.
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-ink-muted">NGN Equivalent Preview</div>
              <div className="text-sm font-mono font-extrabold text-accent">
                {formatMinorMoney(previewNgnEquivalent, 'NGN')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink mb-1">
                Supplier (Anonymized Code & Alias)
              </label>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
              >
                <option value="">Select supplier...</option>
                {suppliers
                  .filter((s) => s.is_active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.supplier_code ? `${s.supplier_code} - ` : ''}
                      {s.name} ({s.country})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => {
                  const next = e.target.value as ExpenditureCurrency;
                  setCurrency(next);
                  if (next === 'NGN') setFxRateText('1');
                  else if (next === 'CNY') setFxRateText('225');
                  else if (next === 'USD') setFxRateText('1600');
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-bold text-ink"
              >
                <option value="USD">USD</option>
                <option value="CNY">CNY</option>
                <option value="NGN">NGN</option>
                <option value="GBP">GBP</option>
                <option value="EUR">EUR</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                FX Rate to NGN {currency === 'NGN' ? '(Fixed 1.0)' : ''}
              </label>
              <input
                type="text"
                inputMode="decimal"
                disabled={currency === 'NGN'}
                value={currency === 'NGN' ? '1' : fxRateText}
                onChange={(e) => setFxRateText(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Unit Cost ({currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={unitCostText}
                onChange={(e) => setUnitCostText(e.target.value)}
                placeholder="e.g. 12.50"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Total Bid ({currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={totalCostText}
                onChange={(e) => setTotalCostText(e.target.value)}
                placeholder="e.g. 2500.00"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Incoterm</label>
              <select
                value={incoterm}
                onChange={(e) => setIncoterm(e.target.value as SupplierIncoterm)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-semibold text-ink"
              >
                {INCOTERM_OPTIONS.map((term) => (
                  <option key={term} value={term}>
                    {term}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">MOQ</label>
                <input
                  type="number"
                  min={1}
                  value={moqText}
                  onChange={(e) => setMoqText(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Lead (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={leadTimeText}
                  onChange={(e) => setLeadTimeText(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Quality Tier</label>
              <input
                type="text"
                value={qualityTier}
                onChange={(e) => setQualityTier(e.target.value)}
                placeholder="Premium / OEM / Standard"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-ink mb-1">Internal Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Warranty, packaging inclusion, sample fee..."
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              disabled={savingBid}
              className="!min-h-[36px] !px-4 !py-1.5 !text-xs"
            >
              {savingBid ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add supplier bid</span>
            </Button>
          </div>
        </form>
      )}

      {/* Comparison Matrix Table */}
      {visibleBids.length === 0 ? (
        <EmptyState
          title="No supplier bids logged for this request yet"
          description="Log quotes from 2 or more factories above to compare NGN equivalents, MOQ, lead times, and Incoterms side by side."
        />
      ) : (
        <div className="bg-surface rounded-2xl border border-line overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Scale className="w-4 h-4 text-accent" />
              <span>Side-by-Side Bid Matrix ({visibleBids.length})</span>
            </div>
            <span className="text-xs text-ink-muted">Sorted lowest NGN total first</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-soft text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Supplier</th>
                  <th className="px-4 py-2.5 font-semibold">Unit / Total Quote</th>
                  <th className="px-4 py-2.5 font-semibold">NGN Equivalent</th>
                  <th className="px-4 py-2.5 font-semibold">Terms & Lead Time</th>
                  <th className="px-4 py-2.5 font-semibold">Quality & Notes</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleBids.map((bid) => {
                  const sup = supplierById.get(bid.supplier_id);
                  const isLowest = lowestNgnMinor !== null && bid.ngn_equivalent_minor === lowestNgnMinor;
                  return (
                    <tr
                      key={bid.id}
                      className={bid.is_selected ? 'bg-emerald-500/5' : 'hover:bg-surface-soft/50'}
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-accent">
                          {sup?.supplier_code ?? 'SUPPLIER'}
                        </div>
                        <div className="font-semibold text-ink">{sup?.name ?? bid.supplier_id.slice(0, 8)}</div>
                        <div className="text-[11px] text-ink-muted">{sup?.country ?? ''}</div>
                      </td>

                      <td className="px-4 py-3 font-mono">
                        <div className="font-bold text-ink">
                          {formatMinorMoney(bid.total_cost_minor, bid.currency)}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Unit: {formatMinorMoney(bid.unit_cost_minor, bid.currency)}
                          {bid.currency !== 'NGN'
                            ? ` @ ${unscaleFxRate(bid.fx_rate_to_ngn_scaled)}`
                            : ''}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-mono font-extrabold text-ink">
                          {formatMinorMoney(bid.ngn_equivalent_minor, 'NGN')}
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {bid.is_selected && <StatusBadge tone="success" label="Winner" />}
                          {isLowest && <StatusBadge tone="info" label="Lowest Cost" />}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-bold text-ink">
                          {bid.incoterm} | MOQ {bid.moq}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {bid.lead_time_days} days lead time
                        </div>
                      </td>

                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-semibold text-ink">{bid.quality_tier}</div>
                        <div className="text-[11px] text-ink-muted truncate" title={bid.notes}>
                          {bid.notes || '-'}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canManage && !bid.is_selected && (
                            <Button
                              variant="primary"
                              disabled={selectingBidId === bid.id}
                              onClick={() => void handleSelectWinner(bid.id)}
                              className="!min-h-[32px] !px-2.5 !py-1 !text-[11px]"
                            >
                              {selectingBidId === bid.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Award className="w-3 h-3" />
                              )}
                              <span>Select winner</span>
                            </Button>
                          )}
                          {bid.is_selected && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Selected
                            </span>
                          )}
                          {canManage && !bid.is_selected && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteBid(bid.id)}
                              className="p-1.5 rounded-lg text-ink-muted hover:text-red-500"
                              aria-label="Delete bid"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
