import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import { Button, LinkButton } from '../ui/Button.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  FullQuote,
  getEffectiveQuoteStatus,
  isQuoteExpired,
  PRICING_KIND_LABELS,
  QUOTE_LINE_TYPE_LABELS,
  QUOTE_STATUS_META,
  quoteChangesRequestSchema,
  SHIPPING_MODE_LABELS,
} from '../../lib/quoteValidation.ts';

interface QuoteComparisonPanelProps {
  requestReference: string;
  quotes: FullQuote[];
  existingOrderReference?: string | null;
  canDecideAsCustomer?: boolean;
  onOrderCreated: (orderReference: string) => void;
  onQuoteUpdated: () => Promise<void> | void;
}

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

export const QuoteComparisonPanel: React.FC<QuoteComparisonPanelProps> = ({
  requestReference,
  quotes,
  existingOrderReference = null,
  canDecideAsCustomer = true,
  onOrderCreated,
  onQuoteUpdated,
}) => {
  const activeQuote = quotes[0] ?? null;
  const previousQuotes = quotes.slice(1);

  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    activeQuote?.options[0]?.id ?? ''
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [actionMode, setActionMode] = useState<'none' | 'changes' | 'decline'>('none');
  const [changeNotes, setChangeNotes] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (!activeQuote) {
      setSelectedOptionId('');
      return;
    }
    const alreadySelected = activeQuote.options.find((o) => o.is_selected);
    const matchesCurrent = activeQuote.options.some((o) => o.id === selectedOptionId);
    if (alreadySelected) {
      setSelectedOptionId(alreadySelected.id);
    } else if (!matchesCurrent) {
      setSelectedOptionId(activeQuote.options[0]?.id ?? '');
    }
  }, [activeQuote, selectedOptionId]);

  const selectedOption =
    activeQuote?.options.find((o) => o.id === selectedOptionId) ??
    activeQuote?.options[0] ??
    null;

  const animatedTotalMinor = useAnimatedNumber(selectedOption?.total_minor ?? 0, 220);

  if (!activeQuote) {
    return (
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-accent" />
          <h2 className="text-base font-bold text-ink">Written quotation</h2>
        </div>
        <p className="text-sm text-ink-muted leading-relaxed">
          No written quotation has been issued by BesideShop for {requestReference} yet. When your quote is ready, fixed and estimated line items and shipping options will appear here for comparison. Official bank payment details are issued only on an order invoice after quote acceptance.
        </p>
      </div>
    );
  }

  const effectiveStatus = getEffectiveQuoteStatus(activeQuote);
  const statusMeta = QUOTE_STATUS_META[effectiveStatus];
  const expired = isQuoteExpired(activeQuote);
  const canDecide =
    canDecideAsCustomer && activeQuote.status === 'sent' && !expired && !existingOrderReference;

  const handleConfirmAccept = async () => {
    if (!selectedOption) return;
    setFeedback(null);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFeedback({ type: 'error', message: 'Backend connection is unavailable.' });
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('accept_quote', {
        p_quote_id: activeQuote.id,
        p_option_id: selectedOption.id,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        setConfirmOpen(false);
        await onQuoteUpdated();
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      const orderId = row?.order_id as string | undefined;
      const orderRef = row?.order_reference as string | undefined;

      if (orderId) {
        try {
          await supabase.functions.invoke('notify-order-created', {
            body: { orderId },
          });
        } catch {
          // Order and Tax Invoice are already created atomically in Postgres
        }
      }

      setConfirmOpen(false);
      await onQuoteUpdated();
      if (orderRef) {
        onOrderCreated(orderRef);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to accept quote.',
      });
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsed = quoteChangesRequestSchema.safeParse({ notes: changeNotes });
    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please enter your requested changes.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('request_quote_changes', {
        p_quote_id: activeQuote.id,
        p_notes: parsed.data.notes,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      setChangeNotes('');
      setActionMode('none');
      setFeedback({
        type: 'success',
        message: 'Your change request has been sent to the BesideShop sourcing team.',
      });
      await onQuoteUpdated();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to send change request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeclineQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('decline_quote', {
        p_quote_id: activeQuote.id,
        p_reason: declineReason.trim(),
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      setDeclineReason('');
      setActionMode('none');
      setFeedback({
        type: 'success',
        message: `Quote v${activeQuote.version_number} has been declined. You can still ask our team for a revised version later.`,
      });
      await onQuoteUpdated();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to decline quote.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-line">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="w-4 h-4 text-accent" />
            <h2 className="text-lg font-bold text-ink">
              Written Quotation (Version {activeQuote.version_number})
            </h2>
            <StatusBadge tone={statusMeta.tone} label={statusMeta.label} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {expired
                ? `Expired on ${formatDateTime(activeQuote.valid_until)}`
                : `Valid until ${formatDateTime(activeQuote.valid_until)}`}
            </span>
          </div>
        </div>

        {existingOrderReference && (
          <LinkButton
            to={`/app/orders/${encodeURIComponent(existingOrderReference)}`}
            variant="primary"
            className="min-h-[38px] text-xs px-3.5 py-2"
          >
            <span>Open Order {existingOrderReference}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </LinkButton>
        )}
      </div>

      {expired && activeQuote.status !== 'accepted' && (
        <div role="alert" className="status-warning rounded-xl border p-4 flex items-start gap-3 text-xs sm:text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div>
            <strong>This quotation has expired.</strong> Expired quotes cannot be accepted because international freight and supplier pricing may have changed. Contact{' '}
            <a href="mailto:sales@besideshop.org" className="font-semibold underline">
              sales@besideshop.org
            </a>{' '}
            with reference <span className="font-mono font-bold">{requestReference}</span> to request an updated version.
          </div>
        </div>
      )}

      {activeQuote.status === 'changes_requested' && (
        <div role="status" className="status-info rounded-xl border p-4 text-xs sm:text-sm">
          You requested changes on Version {activeQuote.version_number}. Our sourcing team is preparing a revised quote version.
        </div>
      )}

      {activeQuote.status === 'accepted' && existingOrderReference && (
        <div role="status" className="status-success rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <span>
            Quote v{activeQuote.version_number} accepted. Order{' '}
            <strong className="font-mono">{existingOrderReference}</strong> has been created with status <strong>Awaiting payment</strong>.
          </span>
          <Link
            to={`/app/orders/${encodeURIComponent(existingOrderReference)}`}
            className="font-bold underline"
          >
            View order & invoice
          </Link>
        </div>
      )}

      {activeQuote.customer_notes && (
        <div className="p-4 rounded-xl bg-surface-soft border border-line text-xs sm:text-sm text-ink-muted leading-relaxed">
          <strong className="text-ink">Notes from BesideShop:</strong> {activeQuote.customer_notes}
        </div>
      )}

      {/* Competitive Supplier & Shipping Option Comparison Selector */}
      {activeQuote.options.length > 1 && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Compare competitive supplier & shipping options ({activeQuote.options.length})
          </div>
          <div
            role="tablist"
            aria-label="Quotation supplier and shipping options"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {activeQuote.options.map((opt) => {
              const isSelected = selectedOption?.id === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedOptionId(opt.id)}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-brand bg-tint text-ink'
                      : 'border-line bg-surface-soft text-ink-muted hover:text-ink hover:border-line-strong'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-ink">{opt.label}</span>
                        {opt.is_recommended && (
                          <StatusBadge tone="success" label="Recommended" />
                        )}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {SHIPPING_MODE_LABELS[opt.shipping_mode]}
                        {opt.quality_tier ? ` | ${opt.quality_tier}` : ''}
                      </div>
                    </div>
                    <div className="font-mono text-sm font-bold text-ink text-right">
                      {formatMinorMoney(opt.total_minor, opt.currency)}
                    </div>
                  </div>
                  {opt.comparison_rationale && (
                    <p className="text-[11px] text-ink mt-2 line-clamp-2 leading-relaxed">
                      {opt.comparison_rationale}
                    </p>
                  )}
                  {opt.delivery_window_note && (
                    <div className="text-[11px] text-ink-muted mt-1.5">
                      {opt.delivery_window_note}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Option Breakdown */}
      {selectedOption && (
        <div className="rounded-xl border border-line overflow-hidden">
          <div className="p-4 sm:p-5 bg-surface-soft border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-ink">{selectedOption.label}</span>
                {selectedOption.is_recommended && (
                  <StatusBadge tone="success" label="BesideShop Recommended" />
                )}
                {selectedOption.quality_tier && (
                  <StatusBadge tone="info" label={selectedOption.quality_tier} />
                )}
              </div>
              <div className="text-xs text-ink-muted">
                {SHIPPING_MODE_LABELS[selectedOption.shipping_mode]}
                {selectedOption.delivery_window_note
                  ? ` | ${selectedOption.delivery_window_note}`
                  : ''}
                {selectedOption.warranty_note ? ` | ${selectedOption.warranty_note}` : ''}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Option total ({selectedOption.currency})
              </div>
              <div className="font-mono text-xl sm:text-2xl font-bold text-accent">
                {formatMinorMoney(animatedTotalMinor, selectedOption.currency)}
              </div>
            </div>
          </div>

          {selectedOption.comparison_rationale && (
            <div className="px-4 sm:px-5 py-3.5 bg-tint/40 border-b border-line text-xs sm:text-sm text-ink leading-relaxed">
              <strong className="text-accent">Why choose this option:</strong>{' '}
              {selectedOption.comparison_rationale}
            </div>
          )}

          <div className="divide-y divide-line">
            {selectedOption.lines.map((line) => {
              const kindMeta = PRICING_KIND_LABELS[line.pricing_kind];
              return (
                <div
                  key={line.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{line.label}</span>
                      <StatusBadge tone={kindMeta.tone} label={kindMeta.label} />
                    </div>
                    <div className="text-xs text-ink-muted">
                      {QUOTE_LINE_TYPE_LABELS[line.line_type]}
                      {line.notes ? ` | ${line.notes}` : ''}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-ink sm:text-right flex-shrink-0">
                    {formatMinorMoney(line.amount_minor, line.currency)}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-4 py-3 bg-surface-soft border-t border-line text-[11px] text-ink-muted">
            Lines marked <strong>Fixed</strong> are confirmed for the validity period. Lines marked <strong>Estimate</strong> (such as partner weight/volume freight or tariff-code clearing) are confirmed before dispatch.
          </div>
        </div>
      )}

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

      {/* Action Buttons for Active Sent Quote */}
      {canDecide && selectedOption && (
        <div className="space-y-4 pt-2 border-t border-line">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="primary"
              disabled={submitting}
              onClick={() => {
                setActionMode('none');
                setConfirmOpen(true);
              }}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Accept {selectedOption.label}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => setActionMode((prev) => (prev === 'changes' ? 'none' : 'changes'))}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Request changes</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => setActionMode((prev) => (prev === 'decline' ? 'none' : 'decline'))}
            >
              <XCircle className="w-4 h-4" />
              <span>Decline quote</span>
            </Button>
          </div>

          {actionMode === 'changes' && (
            <form
              onSubmit={handleRequestChanges}
              className="p-4 rounded-xl bg-surface-soft border border-line space-y-3"
              noValidate
            >
              <label htmlFor="quote-change-notes" className="text-xs font-bold text-ink block">
                What would you like BesideShop to adjust?
              </label>
              <textarea
                id="quote-change-notes"
                rows={3}
                value={changeNotes}
                onChange={(e) => setChangeNotes(e.target.value)}
                disabled={submitting}
                placeholder="e.g. Please also quote a sea freight option, or update quantity to 1,500 units."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => setActionMode('none')}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <span>Send change request</span>
                  )}
                </Button>
              </div>
            </form>
          )}

          {actionMode === 'decline' && (
            <form
              onSubmit={handleDeclineQuote}
              className="p-4 rounded-xl bg-surface-soft border border-line space-y-3"
              noValidate
            >
              <label htmlFor="quote-decline-reason" className="text-xs font-bold text-ink block">
                Reason for declining (optional)
              </label>
              <input
                id="quote-decline-reason"
                type="text"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                disabled={submitting}
                placeholder="e.g. Budget changed, postponing purchase"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => setActionMode('none')}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="secondary" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Declining...</span>
                    </>
                  ) : (
                    <span>Confirm decline</span>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Earlier Quote Versions */}
      {previousQuotes.length > 0 && (
        <div className="pt-3 border-t border-line space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Earlier quote versions
          </div>
          <div className="space-y-2">
            {previousQuotes.map((oldQuote) => {
              const eff = getEffectiveQuoteStatus(oldQuote);
              const meta = QUOTE_STATUS_META[eff];
              return (
                <div
                  key={oldQuote.id}
                  className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-ink">
                      Version {oldQuote.version_number}
                    </span>
                    <span className="text-ink-muted">
                      {' '}
                      | {oldQuote.options.length} option{oldQuote.options.length === 1 ? '' : 's'} | Valid until {formatDateTime(oldQuote.valid_until)}
                    </span>
                  </div>
                  <StatusBadge tone={meta.tone} label={meta.label} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Atomic Quote Acceptance */}
      <Dialog
        isOpen={confirmOpen}
        onClose={() => {
          if (!submitting) setConfirmOpen(false);
        }}
        titleId="accept-quote-confirm-title"
        maxWidthClass="max-w-lg"
        closeLabel="Close acceptance confirmation"
      >
        {selectedOption && (
          <div className="p-6 space-y-5">
            <div className="pr-8 space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent block">
                Confirm Quote Acceptance
              </span>
              <h3 id="accept-quote-confirm-title" className="text-xl font-bold text-ink">
                Accept {selectedOption.label}?
              </h3>
              <p className="text-sm text-ink-muted leading-relaxed">
                This locks Version {activeQuote.version_number} ({SHIPPING_MODE_LABELS[selectedOption.shipping_mode]}) and creates your official BesideShop order.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-ink-muted">Selected option</span>
                <span className="font-bold text-ink">{selectedOption.label}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-ink-muted">Quoted total</span>
                <span className="font-mono font-bold text-accent">
                  {formatMinorMoney(selectedOption.total_minor, selectedOption.currency)}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-ink-muted">Initial order status</span>
                <span className="font-semibold text-ink">Awaiting payment</span>
              </div>
            </div>

            <p className="text-xs text-ink-muted leading-relaxed">
              No payment is taken automatically. After acceptance, you will see your order summary and official BesideShop invoice details, and purchasing begins only after cleared payment confirmation.
            </p>

            <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-line">
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={submitting}
                onClick={() => void handleConfirmAccept()}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating order...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm & create order</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};
