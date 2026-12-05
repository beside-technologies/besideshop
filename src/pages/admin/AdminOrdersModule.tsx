import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Package,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { getOfficialOrderDocumentUrl, getSignedDownloadUrl } from '../../lib/storage.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  ORDER_STATUS_META,
  PRICING_KIND_LABELS,
  QUOTE_LINE_TYPE_LABELS,
  SHIPPING_MODE_LABELS,
} from '../../lib/quoteValidation.ts';
import {
  computeOrderPaymentSummary,
  INVOICE_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../lib/paymentValidation.ts';
import type {
  InvoiceRow,
  OrderMilestoneRow,
  OrderRow,
  OrderStatus,
  PaymentAccountRow,
  PaymentRow,
  ProfileRow,
  ReceiptRow,
} from '../../lib/database.types.ts';

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AdminOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');

  const ordersQuery = useQuery({
    queryKey: ['admin-orders'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [{ data: orders, error: ordErr }, { data: profiles }] = await Promise.all([
        supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('profiles').select('id, full_name, email'),
      ]);

      if (ordErr) throw new Error(ordErr.message);

      const profileById = new Map<string, Pick<ProfileRow, 'id' | 'full_name' | 'email'>>();
      for (const p of (profiles as ProfileRow[]) ?? []) {
        profileById.set(p.id, p);
      }

      return {
        orders: (orders as OrderRow[]) ?? [],
        profileById,
      };
    },
  });

  const orders = ordersQuery.data?.orders ?? [];
  const profileById = ordersQuery.data?.profileById ?? new Map();
  const q = searchTerm.trim().toLowerCase();

  const filtered = orders.filter((ord) => {
    const cust = profileById.get(ord.user_id);
    const matchesQ =
      !q ||
      ord.reference.toLowerCase().includes(q) ||
      ord.delivery_city.toLowerCase().includes(q) ||
      (cust?.full_name ?? '').toLowerCase().includes(q) ||
      (cust?.email ?? '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || ord.status === statusFilter;
    return matchesQ && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders</h1>
          <p className="text-sm text-ink-muted mt-1">
            Accepted customer quotes, invoice snapshots, payment verification status, and fulfilment milestones.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => void ordersQuery.refetch()}
          className="self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="bg-surface rounded-xl border border-line p-4 space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search order reference, customer, or delivery city..."
            className="w-full min-h-[40px] pl-9 pr-3.5 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            ['all', 'awaiting_payment', 'payment_review', 'paid', 'purchasing', 'shipping', 'delivered'] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-pressed={statusFilter === st}
              className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
                statusFilter === st
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              {st === 'all' ? `All (${orders.length})` : ORDER_STATUS_META[st].label}
            </button>
          ))}
        </div>
      </div>

      {ordersQuery.isLoading ? (
        <LoadingState label="Loading orders..." />
      ) : ordersQuery.isError ? (
        <ErrorState
          title="Unable to load orders"
          description={
            ordersQuery.error instanceof Error ? ordersQuery.error.message : 'Please try again.'
          }
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={orders.length === 0 ? 'No customer orders yet' : 'No matching orders'}
          description={
            orders.length === 0
              ? 'Orders are created automatically when a customer accepts a sent quotation.'
              : 'Clear your search or choose All statuses.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const meta = ORDER_STATUS_META[ord.status];
            const cust = profileById.get(ord.user_id);
            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => navigate(`/admin/orders/${encodeURIComponent(ord.reference)}`)}
                className="w-full text-left bg-surface rounded-xl border border-line p-4 sm:p-5 hover:border-line-strong transition-colors flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Package className="w-4 h-4 text-accent" />
                    <span className="font-mono text-sm font-bold text-ink">{ord.reference}</span>
                    <StatusBadge tone={meta.tone} label={meta.label} />
                  </div>
                  <div className="text-xs text-ink-muted">
                    Customer:{' '}
                    <strong className="text-ink">
                      {cust?.full_name?.trim() || cust?.email || 'Account'}
                    </strong>{' '}
                    | {SHIPPING_MODE_LABELS[ord.shipping_mode]} | {ord.delivery_city} |{' '}
                    {formatDateTime(ord.created_at)}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="font-mono text-sm sm:text-base font-bold text-ink">
                    {formatMinorMoney(ord.snapshot_total_minor, ord.currency)}
                  </div>
                  <ChevronRight className="w-4 h-4 text-accent" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminOrderDetailPage: React.FC = () => {
  const { reference } = useParams();
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();

  const canIssueInvoice = hasAdminPermission(staffRole, 'invoices:issue');
  const [selectedAcctId, setSelectedAcctId] = useState<string>('');
  const [issuing, setIssuing] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const detailQuery = useQuery({
    queryKey: ['admin-order-detail', reference],
    enabled: Boolean(reference),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const { data: orderRow, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('reference', reference ?? '')
        .maybeSingle();

      if (ordErr) throw new Error(ordErr.message);
      if (!orderRow) return null;

      const typedOrder = orderRow as OrderRow;

      const [
        { data: customer },
        { data: invoices },
        { data: payments },
        { data: receipts },
        { data: milestones },
        { data: accounts },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', typedOrder.user_id).maybeSingle(),
        supabase
          .from('invoices')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('receipts')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('issued_at', { ascending: false }),
        supabase
          .from('order_milestones')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('occurred_at', { ascending: true }),
        canIssueInvoice
          ? supabase
              .from('payment_accounts')
              .select('*')
              .eq('currency', typedOrder.currency)
              .eq('is_active', true)
              .order('is_default', { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

      return {
        order: typedOrder,
        customer: (customer as ProfileRow | null) ?? null,
        invoices: (invoices as InvoiceRow[]) ?? [],
        payments: (payments as PaymentRow[]) ?? [],
        receipts: (receipts as ReceiptRow[]) ?? [],
        milestones: (milestones as OrderMilestoneRow[]) ?? [],
        accounts: (accounts as PaymentAccountRow[]) ?? [],
      };
    },
  });

  const handleIssueInvoice = async () => {
    if (!detailQuery.data?.order) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setIssuing(true);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('issue_order_invoice', {
        p_order_id: detailQuery.data.order.id,
        p_payment_account_id: selectedAcctId || null,
        p_due_hours: 72,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-order-detail', reference] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setFeedback({
        type: 'success',
        message: 'Official invoice issued with current settlement bank details and customer notified.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to issue invoice.',
      });
    } finally {
      setIssuing(false);
    }
  };

  const handleOpenOfficialDoc = async (kind: 'invoice' | 'receipt', id: string) => {
    setFeedback(null);
    setBusyDocId(`${kind}-${id}`);
    try {
      const { url } = await getOfficialOrderDocumentUrl({ kind, recordId: id, asAttachment: true });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : `Unable to download ${kind} PDF.`,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleOpenProof = async (paymentId: string) => {
    setFeedback(null);
    setBusyDocId(`proof-${paymentId}`);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'payments',
        recordId: paymentId,
        asAttachment: false,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to open proof.',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  if (detailQuery.isLoading) {
    return <LoadingState label={`Loading order ${reference || ''}...`} />;
  }

  if (detailQuery.isError) {
    return (
      <ErrorState
        title="Unable to load order"
        description={
          detailQuery.error instanceof Error ? detailQuery.error.message : 'Please try again.'
        }
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  if (!detailQuery.data) {
    return (
      <EmptyState
        title="Order not found"
        description={`No order found with reference ${reference || 'unknown'}.`}
        actionNode={
          <LinkButton to="/admin/orders" variant="primary">
            Back to orders
          </LinkButton>
        }
      />
    );
  }

  const { order, customer, invoices, payments, receipts, milestones, accounts } = detailQuery.data;
  const meta = ORDER_STATUS_META[order.status];
  const summary = computeOrderPaymentSummary(order.snapshot_total_minor, payments);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to orders</span>
        </Link>

        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="font-mono text-xs font-bold text-ink-muted">{order.reference}</span>
            <h1 className="text-2xl font-bold text-ink tracking-tight">
              {formatMinorMoney(order.snapshot_total_minor, order.currency)}
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted">
              {SHIPPING_MODE_LABELS[order.shipping_mode]} | {order.delivery_city}
              {order.delivery_address ? ` (${order.delivery_address})` : ''} | Created{' '}
              {formatDateTime(order.created_at)}
            </p>
          </div>
          <StatusBadge tone={meta.tone} label={meta.label} />
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`${
            feedback.type === 'error' ? 'status-danger' : 'status-success'
          } rounded-xl border px-4 py-3 text-xs sm:text-sm`}
        >
          {feedback.message}
        </div>
      )}

      {/* Settlement Summary + Customer Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-surface rounded-xl border border-line p-5 space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Customer</h2>
          </div>
          <div className="flex justify-between gap-2 pb-2 border-b border-line">
            <span className="text-ink-muted">Name</span>
            <span className="font-semibold text-ink">{customer?.full_name || 'Not set'}</span>
          </div>
          <div className="flex justify-between gap-2 pb-2 border-b border-line">
            <span className="text-ink-muted">Email</span>
            <span className="font-mono text-xs text-ink">{customer?.email || 'Unknown'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Phone</span>
            <span className="text-ink">{customer?.phone || 'Not set'}</span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-surface rounded-xl border border-line p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Invoices & Settlement</h2>
            </div>
            <Link to="/admin/payments" className="text-xs font-semibold text-accent hover:underline">
              Open Finance Queue
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-surface-soft border border-line">
              <div className="text-ink-muted">Confirmed cleared</div>
              <div className="font-mono text-sm font-bold text-ink mt-0.5">
                {formatMinorMoney(summary.confirmedMinor, order.currency)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-soft border border-line">
              <div className="text-ink-muted">Pending review</div>
              <div className="font-mono text-sm font-bold text-ink mt-0.5">
                {formatMinorMoney(summary.underReviewMinor, order.currency)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-soft border border-line">
              <div className="text-ink-muted">Remaining balance</div>
              <div className="font-mono text-sm font-bold text-accent mt-0.5">
                {formatMinorMoney(summary.remainingMinor, order.currency)}
              </div>
            </div>
          </div>

          {canIssueInvoice && order.status !== 'paid' && order.status !== 'cancelled' && (
            <div className="p-3.5 rounded-xl bg-surface-soft border border-line flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={selectedAcctId}
                onChange={(e) => setSelectedAcctId(e.target.value)}
                disabled={issuing}
                className="flex-1 min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
              >
                <option value="">Default active {order.currency} settlement account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.bank_name} - {a.account_number})
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="primary"
                disabled={issuing}
                onClick={() => void handleIssueInvoice()}
                className="min-h-[38px] text-xs px-3.5 py-1.5"
              >
                {issuing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>{invoices.length > 0 ? 'Re-issue Invoice' : 'Issue Official Invoice'}</span>
              </Button>
            </div>
          )}

          {invoices.length > 0 && (
            <ul className="space-y-2 text-xs">
              {invoices.map((inv) => (
                <li
                  key={inv.id}
                  className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-bold text-ink">{inv.invoice_number}</span>{' '}
                    <StatusBadge
                      tone={INVOICE_STATUS_META[inv.status].tone}
                      label={INVOICE_STATUS_META[inv.status].label}
                    />
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {inv.bank_name} | {inv.account_number} | {formatDateTime(inv.created_at)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyDocId === `invoice-${inv.id}`}
                    onClick={() => void handleOpenOfficialDoc('invoice', inv.id)}
                    className="min-h-[32px] text-xs px-2.5 py-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Payment Proofs & Receipts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
          <h2 className="text-base font-bold text-ink">Payment proofs ({payments.length})</h2>
          {payments.length === 0 ? (
            <p className="text-sm text-ink-muted">No payment proofs uploaded yet.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {payments.map((p) => {
                const pMeta = PAYMENT_STATUS_META[p.status];
                return (
                  <li
                    key={p.id}
                    className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-ink">
                          {formatMinorMoney(p.submitted_amount_minor, p.currency)}
                        </span>
                        <StatusBadge tone={pMeta.tone} label={pMeta.label} />
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Ref: {p.transfer_reference || 'None'} | {formatDateTime(p.created_at)}
                      </div>
                    </div>
                    {p.proof_cloudinary_public_id && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyDocId === `proof-${p.id}`}
                        onClick={() => void handleOpenProof(p.id)}
                        className="min-h-[32px] text-xs px-2.5 py-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Proof</span>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
          <h2 className="text-base font-bold text-ink">Official receipts ({receipts.length})</h2>
          {receipts.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Official receipts appear automatically once Finance confirms cleared payment.
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {receipts.map((rec) => (
                <li
                  key={rec.id}
                  className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-mono font-bold text-ink">{rec.receipt_number}</div>
                    <div className="text-[11px] text-ink-muted">
                      {formatMinorMoney(rec.amount_minor, rec.currency)} | Issued{' '}
                      {formatDateTime(rec.issued_at)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyDocId === `receipt-${rec.id}`}
                    onClick={() => void handleOpenOfficialDoc('receipt', rec.id)}
                    className="min-h-[32px] text-xs px-2.5 py-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Frozen Accepted Snapshot & Milestones */}
      <div className="bg-surface rounded-xl border border-line overflow-hidden">
        <div className="p-5 border-b border-line flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">Frozen accepted quotation lines</h2>
          <span className="font-mono text-sm font-bold text-ink">
            {formatMinorMoney(order.snapshot_total_minor, order.currency)}
          </span>
        </div>
        <div className="divide-y divide-line">
          {(order.snapshot_lines ?? []).map((line, idx) => (
            <div
              key={`${line.label}-${idx}`}
              className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{line.label}</span>
                  <StatusBadge
                    tone={PRICING_KIND_LABELS[line.pricing_kind].tone}
                    label={PRICING_KIND_LABELS[line.pricing_kind].label}
                  />
                </div>
                <div className="text-xs text-ink-muted">
                  {QUOTE_LINE_TYPE_LABELS[line.line_type]}
                  {line.notes ? ` | ${line.notes}` : ''}
                </div>
              </div>
              <span className="font-mono font-bold text-ink">
                {formatMinorMoney(line.amount_minor, line.currency)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
        <h2 className="text-base font-bold text-ink">Order milestones</h2>
        <p className="text-xs text-ink-muted">
          Production stage updates, dated inspection photo/video uploads, and sample approvals connect in Phase 9.
        </p>
        <ol className="space-y-2.5">
          {milestones.map((m) => (
            <li
              key={m.id}
              className="p-3.5 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
            >
              <div>
                <div className="font-bold text-ink">{m.title}</div>
                {m.summary && <div className="text-xs text-ink-muted">{m.summary}</div>}
              </div>
              <span className="text-xs text-ink-muted">{formatDateTime(m.occurred_at)}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
};
