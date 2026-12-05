import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { getOfficialOrderDocumentUrl, getSignedDownloadUrl } from '../../lib/storage.ts';
import {
  formatMinorMoney,
  parseMajorCurrencyToMinor,
} from '../../lib/requestValidation.ts';
import { formatMinorToEditableMajor } from '../../lib/quoteValidation.ts';
import {
  confirmPaymentFormSchema,
  PAYMENT_STATUS_META,
} from '../../lib/paymentValidation.ts';
import type {
  OrderRow,
  PaymentRow,
  PaymentStatus,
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

export const AdminPaymentProofQueue: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canConfirm = hasAdminPermission(staffRole, 'payments:confirm');

  const [statusFilter, setStatusFilter] = useState<'under_review' | 'all' | PaymentStatus>(
    'under_review'
  );
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [decisionMode, setDecisionMode] = useState<'confirmed' | 'rejected'>('confirmed');
  const [confirmedAmountText, setConfirmedAmountText] = useState('');
  const [bankEventRef, setBankEventRef] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const proofsQuery = useQuery({
    queryKey: ['admin-payment-proofs'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [
        { data: payments, error: payErr },
        { data: orders },
        { data: profiles },
        { data: receipts },
      ] = await Promise.all([
        supabase.from('payments').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('orders').select('id, reference, status, currency, snapshot_total_minor'),
        supabase.from('profiles').select('id, full_name, email'),
        supabase.from('receipts').select('*').order('issued_at', { ascending: false }),
      ]);

      if (payErr) throw new Error(payErr.message);

      const orderById = new Map<
        string,
        Pick<OrderRow, 'id' | 'reference' | 'status' | 'currency' | 'snapshot_total_minor'>
      >();
      for (const o of (orders as OrderRow[]) ?? []) {
        orderById.set(o.id, o);
      }

      const profileById = new Map<string, Pick<ProfileRow, 'id' | 'full_name' | 'email'>>();
      for (const p of (profiles as ProfileRow[]) ?? []) {
        profileById.set(p.id, p);
      }

      const receiptByPaymentId = new Map<string, ReceiptRow>();
      for (const r of (receipts as ReceiptRow[]) ?? []) {
        receiptByPaymentId.set(r.payment_id, r);
      }

      return {
        payments: (payments as PaymentRow[]) ?? [],
        orderById,
        profileById,
        receiptByPaymentId,
      };
    },
  });

  const payments = proofsQuery.data?.payments ?? [];
  const orderById = proofsQuery.data?.orderById ?? new Map();
  const profileById = proofsQuery.data?.profileById ?? new Map();
  const receiptByPaymentId = proofsQuery.data?.receiptByPaymentId ?? new Map();

  const pendingCount = payments.filter((p) => p.status === 'under_review').length;
  const filtered = payments.filter((p) =>
    statusFilter === 'all' ? true : p.status === statusFilter
  );

  const openReview = (pay: PaymentRow, mode: 'confirmed' | 'rejected') => {
    setActiveReviewId(pay.id);
    setDecisionMode(mode);
    setConfirmedAmountText(formatMinorToEditableMajor(pay.submitted_amount_minor));
    setBankEventRef('');
    setReviewNotes('');
    setFeedback(null);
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
        message: err instanceof Error ? err.message : 'Unable to open transfer proof.',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDownloadReceipt = async (receiptId: string) => {
    setFeedback(null);
    setBusyDocId(`receipt-${receiptId}`);
    try {
      const { url } = await getOfficialOrderDocumentUrl({
        kind: 'receipt',
        recordId: receiptId,
        asAttachment: true,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to generate receipt PDF.',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleSubmitDecision = async (e: React.FormEvent, pay: PaymentRow) => {
    e.preventDefault();
    setFeedback(null);

    const parsedAmount =
      decisionMode === 'confirmed' ? parseMajorCurrencyToMinor(confirmedAmountText) : null;

    if (decisionMode === 'confirmed' && (parsedAmount === null || Number.isNaN(parsedAmount))) {
      setFeedback({
        type: 'error',
        message: 'Enter a valid cleared bank amount (up to 2 decimal places).',
      });
      return;
    }

    const validated = confirmPaymentFormSchema.safeParse({
      decision: decisionMode,
      confirmedAmountMinor: parsedAmount,
      providerEventId: bankEventRef,
      notes: reviewNotes,
    });

    if (!validated.success) {
      setFeedback({
        type: 'error',
        message: validated.error.issues[0]?.message ?? 'Please check your review details.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('confirm_payment', {
        p_payment_id: pay.id,
        p_decision: validated.data.decision,
        p_confirmed_amount_minor: validated.data.confirmedAmountMinor,
        p_provider_event_id: validated.data.providerEventId,
        p_notes: validated.data.notes,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      // Send Resend email to customer (non-blocking)
      try {
        await supabase.functions.invoke('notify-payment-event', {
          body: {
            paymentId: pay.id,
            event:
              validated.data.decision === 'confirmed'
                ? 'payment_confirmed'
                : 'payment_rejected',
          },
        });
      } catch {
        // Payment confirmation is already committed in Postgres
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-payment-proofs'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);

      setActiveReviewId(null);
      setFeedback({
        type: 'success',
        message:
          validated.data.decision === 'confirmed'
            ? 'Cleared bank payment verified, official receipt issued, and recorded in the audit log.'
            : 'Payment proof rejected, customer notified, and recorded in the audit log.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save payment review.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Customer payment proof review ({pendingCount} pending)
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Verify each customer bank transfer slip against the actual bank statement before confirming. No order shows Paid until cleared funds cover the full order total.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={() => void proofsQuery.refetch()}
          className="min-h-[38px] text-xs px-3.5 py-2"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(
          [
            { key: 'under_review', label: `Pending review (${pendingCount})` },
            { key: 'all', label: `All (${payments.length})` },
            { key: 'confirmed', label: 'Confirmed' },
            { key: 'part_paid', label: 'Part paid' },
            { key: 'overpaid', label: 'Overpaid' },
            { key: 'rejected', label: 'Rejected' },
          ] as const
        ).map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            aria-pressed={statusFilter === f.key}
            className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
              statusFilter === f.key
                ? 'bg-brand text-brand-ink border-brand'
                : 'bg-surface text-ink border-line hover:bg-surface-subtle'
            }`}
          >
            {f.label}
          </button>
        ))}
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

      {proofsQuery.isLoading ? (
        <LoadingState label="Loading customer payment proofs..." />
      ) : proofsQuery.isError ? (
        <ErrorState
          title="Unable to load payment proofs"
          description={
            proofsQuery.error instanceof Error ? proofsQuery.error.message : 'Please try again.'
          }
          onRetry={() => void proofsQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            statusFilter === 'under_review'
              ? 'No payment proofs waiting for review'
              : 'No payment proofs in this filter'
          }
          description="When customers upload bank transfer slips on accepted orders, they appear here for Finance verification."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((pay) => {
            const meta = PAYMENT_STATUS_META[pay.status];
            const order = orderById.get(pay.order_id);
            const customer = profileById.get(pay.user_id);
            const receipt = receiptByPaymentId.get(pay.id);
            const isReviewing = activeReviewId === pay.id;

            return (
              <div
                key={pay.id}
                className="bg-surface rounded-xl border border-line overflow-hidden"
              >
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {order ? (
                        <Link
                          to={`/admin/orders/${encodeURIComponent(order.reference)}`}
                          className="font-mono text-sm font-bold text-accent hover:underline"
                        >
                          {order.reference}
                        </Link>
                      ) : (
                        <span className="font-mono text-sm font-bold text-ink">
                          {pay.order_id.slice(0, 8)}
                        </span>
                      )}
                      <StatusBadge tone={meta.tone} label={meta.label} />
                    </div>

                    <div className="text-sm text-ink">
                      Submitted:{' '}
                      <strong className="font-mono">
                        {formatMinorMoney(pay.submitted_amount_minor, pay.currency)}
                      </strong>{' '}
                      <span className="text-xs text-ink-muted">
                        (Expected balance:{' '}
                        {formatMinorMoney(pay.expected_amount_minor, pay.currency)})
                      </span>
                    </div>

                    {pay.confirmed_amount_minor !== null && (
                      <div className="text-xs text-ink-muted">
                        Confirmed cleared:{' '}
                        <strong className="font-mono text-ink">
                          {formatMinorMoney(pay.confirmed_amount_minor, pay.currency)}
                        </strong>
                        {pay.reviewed_at ? ` on ${formatDateTime(pay.reviewed_at)}` : ''}
                      </div>
                    )}

                    <div className="text-xs text-ink-muted">
                      Customer: <strong className="text-ink">{customer?.full_name || customer?.email || 'Account'}</strong> ({customer?.email || 'No email'})
                    </div>
                    <div className="text-xs text-ink-muted">
                      Transfer ref: <span className="font-mono text-ink">{pay.transfer_reference || 'None'}</span> | Uploaded {formatDateTime(pay.created_at)}
                    </div>

                    {pay.review_notes && (
                      <div className="text-xs text-ink-muted pt-1">
                        Finance notes: <span className="text-ink">{pay.review_notes}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                    {pay.proof_cloudinary_public_id && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyDocId === `proof-${pay.id}`}
                        onClick={() => void handleOpenProof(pay.id)}
                        className="min-h-[36px] text-xs px-3 py-1.5"
                      >
                        {busyDocId === `proof-${pay.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="w-3.5 h-3.5" />
                        )}
                        <span>Inspect proof</span>
                      </Button>
                    )}

                    {receipt && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyDocId === `receipt-${receipt.id}`}
                        onClick={() => void handleDownloadReceipt(receipt.id)}
                        className="min-h-[36px] text-xs px-3 py-1.5"
                      >
                        {busyDocId === `receipt-${receipt.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                        <span>{receipt.receipt_number}</span>
                      </Button>
                    )}

                    {canConfirm && pay.status === 'under_review' && (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() => openReview(pay, 'confirmed')}
                          className="min-h-[36px] text-xs px-3 py-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirm cleared</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => openReview(pay, 'rejected')}
                          className="min-h-[36px] text-xs px-3 py-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {canConfirm && isReviewing && (
                  <form
                    onSubmit={(e) => void handleSubmitDecision(e, pay)}
                    className="p-4 sm:p-5 bg-surface-soft border-t border-line space-y-4"
                    noValidate
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink">
                        {decisionMode === 'confirmed'
                          ? 'Confirm cleared funds against bank statement'
                          : 'Reject bank transfer proof'}
                      </h3>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setActiveReviewId(null)}
                        className="text-xs font-semibold text-ink-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>

                    {decisionMode === 'confirmed' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor={`confirm-amt-${pay.id}`}
                            className="text-xs font-bold text-ink block mb-1"
                          >
                            Exact cleared amount received ({pay.currency})
                          </label>
                          <input
                            id={`confirm-amt-${pay.id}`}
                            type="text"
                            inputMode="decimal"
                            value={confirmedAmountText}
                            onChange={(e) => setConfirmedAmountText(e.target.value)}
                            disabled={submitting}
                            className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`confirm-ref-${pay.id}`}
                            className="text-xs font-bold text-ink block mb-1"
                          >
                            Unique bank statement / NIP reference
                          </label>
                          <input
                            id={`confirm-ref-${pay.id}`}
                            type="text"
                            value={bankEventRef}
                            onChange={(e) => setBankEventRef(e.target.value)}
                            disabled={submitting}
                            placeholder="e.g. NIP-20261205-981234"
                            className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                          />
                        </div>
                      </div>
                    ) : null}

                    <div>
                      <label
                        htmlFor={`review-notes-${pay.id}`}
                        className="text-xs font-bold text-ink block mb-1"
                      >
                        {decisionMode === 'confirmed'
                          ? 'Verification notes (optional)'
                          : 'Rejection reason shown to customer (required)'}
                      </label>
                      <input
                        id={`review-notes-${pay.id}`}
                        type="text"
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        disabled={submitting}
                        placeholder={
                          decisionMode === 'confirmed'
                            ? 'Matched on corporate settlement statement'
                            : 'e.g. Unreadable receipt image, or credit not yet settled on statement'
                        }
                        className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button type="submit" variant="primary" disabled={submitting}>
                        {submitting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Recording...</span>
                          </>
                        ) : decisionMode === 'confirmed' ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Confirm payment & issue receipt</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4" />
                            <span>Reject payment proof</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
