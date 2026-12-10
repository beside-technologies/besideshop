import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Receipt,
  Upload,
} from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import {
  getOfficialOrderDocumentUrl,
  getSignedDownloadUrl,
  uploadPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import {
  formatFileSize,
  formatMinorMoney,
  parseMajorCurrencyToMinor,
} from '../../lib/requestValidation.ts';
import { formatMinorToEditableMajor } from '../../lib/quoteValidation.ts';
import {
  computeOrderPaymentSummary,
  INVOICE_STATUS_META,
  PAYMENT_STATUS_META,
  paymentProofFormSchema,
} from '../../lib/paymentValidation.ts';
import { buildNrsUblJsonPayload, formatVatRateFromBps } from '../../lib/nrsInvoice.ts';
import type {
  InvoiceRow,
  OrderRow,
  PaymentRow,
  ReceiptRow,
} from '../../lib/database.types.ts';

interface OrderPaymentPanelProps {
  order: OrderRow;
  invoice: InvoiceRow | null;
  payments: PaymentRow[];
  receipts: ReceiptRow[];
  canActAsCustomer?: boolean;
  onPaymentSubmitted: () => Promise<void> | void;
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

export const OrderPaymentPanel: React.FC<OrderPaymentPanelProps> = ({
  order,
  invoice,
  payments,
  receipts,
  canActAsCustomer = true,
  onPaymentSubmitted,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const summary = computeOrderPaymentSummary(order.snapshot_total_minor, payments);

  const [amountText, setAmountText] = useState(() =>
    formatMinorToEditableMajor(summary.remainingMinor || order.snapshot_total_minor)
  );
  const [transferRef, setTransferRef] = useState(order.reference);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    setAmountText(formatMinorToEditableMajor(summary.remainingMinor || order.snapshot_total_minor));
  }, [summary.remainingMinor, order.snapshot_total_minor]);

  const receiptByPaymentId = new Map<string, ReceiptRow>();
  for (const r of receipts) {
    receiptByPaymentId.set(r.payment_id, r);
  }

  const canUploadProof =
    canActAsCustomer &&
    Boolean(invoice && invoice.status === 'issued' && invoice.bank_name && invoice.account_number) &&
    summary.remainingMinor > 0 &&
    (order.status === 'awaiting_payment' || order.status === 'payment_review');

  const copyValue = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2500);
    } catch {
      setCopiedField(null);
    }
  };

  const handleDownloadNrsJson = () => {
    if (!invoice) return;
    const payload = buildNrsUblJsonPayload(invoice, order);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${invoice.invoice_number}-NRS-UBL.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenOfficialDoc = async (
    kind: 'invoice' | 'receipt',
    recordId: string,
    asAttachment: boolean
  ) => {
    setFeedback(null);
    setBusyDocId(`${kind}-${recordId}`);
    try {
      const { url } = await getOfficialOrderDocumentUrl({ kind, recordId, asAttachment });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : `Unable to open ${kind} PDF.`,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleOpenPaymentProof = async (paymentId: string) => {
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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    try {
      validateClientFile(file, 'payment_proof');
      setProofFile(file);
    } catch (err) {
      setProofFile(null);
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unsupported proof file.',
      });
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedMinor = parseMajorCurrencyToMinor(amountText);
    if (parsedMinor === null || Number.isNaN(parsedMinor)) {
      setFeedback({
        type: 'error',
        message: 'Enter a valid transfer amount (up to 2 decimal places).',
      });
      return;
    }

    const parsed = paymentProofFormSchema.safeParse({
      submittedAmountMinor: parsedMinor,
      transferReference: transferRef,
    });
    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please check the transfer details.',
      });
      return;
    }

    if (!proofFile) {
      setFeedback({
        type: 'error',
        message: 'Attach a screenshot or PDF of your bank transfer receipt.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFeedback({ type: 'error', message: 'Backend connection is unavailable.' });
      return;
    }

    setSubmitting(true);
    setUploadPercent(5);
    try {
      const uploaded = await uploadPrivateAsset({
        file: proofFile,
        purpose: 'payment_proof',
        recordId: order.id,
        onProgress: (pct) => setUploadPercent(pct),
      });

      const { data: paymentId, error: rpcErr } = await supabase.rpc('submit_payment_proof', {
        p_order_id: order.id,
        p_submitted_amount_minor: parsed.data.submittedAmountMinor,
        p_transfer_reference: parsed.data.transferReference,
        p_cloudinary_public_id: uploaded.cloudinaryPublicId,
        p_cloudinary_resource_type: uploaded.cloudinaryResourceType,
        p_original_filename: uploaded.originalFilename,
        p_mime_type: uploaded.mimeType,
        p_byte_size: uploaded.byteSize,
      });

      if (rpcErr) {
        setFeedback({ type: 'error', message: rpcErr.message });
        return;
      }

      if (typeof paymentId === 'string') {
        try {
          await supabase.functions.invoke('notify-payment-event', {
            body: { paymentId, event: 'proof_submitted' },
          });
        } catch {
          // Proof is safely stored even if email delivery is unavailable
        }
      }

      setProofFile(null);
      setUploadPercent(0);
      setFeedback({
        type: 'success',
        message:
          'Bank transfer proof uploaded and queued for Finance verification. Your order status is Payment under review until cleared funds are confirmed against the bank statement.',
      });
      await onPaymentSubmitted();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to upload payment proof.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Payment Progress Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface rounded-xl border border-line p-4 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">Order total</span>
          <div className="font-mono text-lg font-bold text-ink">
            {formatMinorMoney(summary.orderTotalMinor, order.currency)}
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-4 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">Confirmed cleared</span>
          <div className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {formatMinorMoney(summary.confirmedMinor, order.currency)}
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-4 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">
            {summary.overpaidMinor > 0 ? 'Overpaid balance' : 'Remaining balance'}
          </span>
          <div className="font-mono text-lg font-bold text-accent">
            {summary.overpaidMinor > 0
              ? formatMinorMoney(summary.overpaidMinor, order.currency)
              : formatMinorMoney(summary.remainingMinor, order.currency)}
          </div>
        </div>
      </div>

      {/* Official Server Invoice */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Landmark className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Official invoice & bank transfer details</h2>
              {invoice && (
                <StatusBadge
                  tone={INVOICE_STATUS_META[invoice.status].tone}
                  label={INVOICE_STATUS_META[invoice.status].label}
                />
              )}
            </div>
            <p className="text-xs text-ink-muted">
              Transfer only to the official server-issued BesideShop bank details below and include your exact order reference.
            </p>
          </div>

          {invoice && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busyDocId === `invoice-${invoice.id}`}
                onClick={() => void handleOpenOfficialDoc('invoice', invoice.id, true)}
                className="min-h-[38px] text-xs px-3.5 py-2"
              >
                {busyDocId === `invoice-${invoice.id}` ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Preparing PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Invoice PDF</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={handleDownloadNrsJson}
                className="min-h-[38px] text-xs px-3 py-2"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>NRS JSON</span>
              </Button>
            </div>
          )}
        </div>

        {invoice && invoice.bank_name && invoice.account_number ? (
          <div className="p-4 rounded-xl bg-surface-soft border border-line grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
            <div>
              <div className="text-ink-muted">Invoice number</div>
              <div className="font-mono font-bold text-ink">{invoice.invoice_number}</div>
            </div>
            <div>
              <div className="text-ink-muted">Due date</div>
              <div className="font-semibold text-ink">
                {invoice.due_at ? formatDateTime(invoice.due_at) : 'Upon receipt'}
              </div>
            </div>
            <div>
              <div className="text-ink-muted">Bank name</div>
              <div className="font-bold text-ink">{invoice.bank_name}</div>
            </div>
            <div>
              <div className="text-ink-muted">Account name</div>
              <div className="font-bold text-ink">{invoice.account_name}</div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-ink-muted">Account number</div>
                <div className="font-mono font-bold text-ink text-base">{invoice.account_number}</div>
              </div>
              <button
                type="button"
                onClick={() => void copyValue('account', invoice.account_number ?? '')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink"
              >
                {copiedField === 'account' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedField === 'account' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-ink-muted">Transfer narration / reference</div>
                <div className="font-mono font-bold text-accent">{invoice.payment_reference}</div>
              </div>
              <button
                type="button"
                onClick={() => void copyValue('ref', invoice.payment_reference)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink"
              >
                {copiedField === 'ref' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedField === 'ref' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="sm:col-span-2 pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-ink-muted">Net taxable subtotal</div>
                <div className="font-mono font-bold text-ink">
                  {formatMinorMoney(invoice.subtotal_minor ?? invoice.total_minor, invoice.currency)}
                </div>
              </div>
              <div>
                <div className="text-ink-muted">
                  Nigeria VAT ({formatVatRateFromBps(invoice.vat_rate_bps)} | Cat{' '}
                  {invoice.vat_category_code || 'E'})
                </div>
                <div className="font-mono font-bold text-ink">
                  {formatMinorMoney(invoice.vat_amount_minor ?? 0, invoice.currency)}
                </div>
              </div>
              <div>
                <div className="text-ink-muted">NRS e-invoice status</div>
                <div className="font-semibold text-ink">
                  {invoice.nrs_irn
                    ? `Cleared (${invoice.nrs_irn})`
                    : invoice.supplier_tax_id
                      ? `NRS-structured (Tax ID ${invoice.supplier_tax_id})`
                      : 'NRS-structured commercial invoice'}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-surface-soft border border-line text-sm text-ink-muted">
            BesideShop Finance is issuing official settlement bank details for this {order.currency} order. Once issued, your invoice PDF and proof upload form will appear right here.
          </div>
        )}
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

      {/* Bank Transfer Proof Upload Form */}
      {canUploadProof && (
        <form
          onSubmit={handleSubmitProof}
          className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4"
          noValidate
        >
          <div className="space-y-1">
            <h2 className="text-base font-bold text-ink">Upload bank transfer proof</h2>
            <p className="text-xs text-ink-muted">
              After completing your transfer, upload your receipt screenshot or bank PDF. Your order will move to <strong>Payment under review</strong> until Finance verifies cleared funds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-amount" className="text-xs font-bold text-ink block mb-1.5">
                Amount transferred ({order.currency})
              </label>
              <input
                id="pay-amount"
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink"
              />
            </div>

            <div>
              <label htmlFor="pay-ref" className="text-xs font-bold text-ink block mb-1.5">
                Transfer narration or bank session reference
              </label>
              <input
                id="pay-ref"
                type="text"
                value={transferRef}
                onChange={(e) => setTransferRef(e.target.value)}
                disabled={submitting}
                placeholder="e.g. NIP session ID or transfer narration"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-ink block mb-1.5">
              Transfer receipt file (JPG, PNG, WEBP, or PDF up to 10 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
              className="w-full border-2 border-dashed border-line-strong rounded-xl p-4 text-center hover:bg-surface-soft transition-colors cursor-pointer block"
            >
              <Upload className="w-5 h-5 text-ink-muted mx-auto mb-1.5" />
              <span className="text-xs font-semibold text-ink block">
                {proofFile
                  ? `${proofFile.name} (${formatFileSize(proofFile.size)})`
                  : 'Select transfer screenshot or bank PDF'}
              </span>
              <span className="text-[11px] text-ink-muted block mt-0.5">
                Stored privately on authenticated Cloudinary delivery.
              </span>
            </button>
          </div>

          {submitting && uploadPercent > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Uploading private transfer proof...</span>
                <span className="font-mono">{uploadPercent}%</span>
              </div>
              <div className="h-1.5 w-full bg-surface-subtle rounded-xl overflow-hidden">
                <div
                  className="h-full bg-brand transition-all duration-200"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading & submitting...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Submit payment proof for review</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Payment History & Official Receipts */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-accent" />
          <h2 className="text-base font-bold text-ink">
            Submitted payments & official receipts ({payments.length})
          </h2>
        </div>

        {payments.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No bank transfer proofs have been uploaded for this order yet.
          </p>
        ) : (
          <div className="space-y-3">
            {payments.map((pay) => {
              const pMeta = PAYMENT_STATUS_META[pay.status];
              const receipt = receiptByPaymentId.get(pay.id);
              return (
                <div
                  key={pay.id}
                  className="p-4 rounded-xl bg-surface-soft border border-line space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-ink">
                          {formatMinorMoney(pay.submitted_amount_minor, pay.currency)}
                        </span>
                        <StatusBadge tone={pMeta.tone} label={pMeta.label} />
                      </div>
                      <div className="text-xs text-ink-muted">
                        Ref: <span className="font-mono text-ink">{pay.transfer_reference || 'None'}</span> | Uploaded {formatDateTime(pay.created_at)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {pay.proof_cloudinary_public_id && (
                        <button
                          type="button"
                          disabled={busyDocId === `proof-${pay.id}`}
                          onClick={() => void handleOpenPaymentProof(pay.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink"
                        >
                          {busyDocId === `proof-${pay.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" />
                          )}
                          <span>View proof</span>
                        </button>
                      )}

                      {receipt && (
                        <button
                          type="button"
                          disabled={busyDocId === `receipt-${receipt.id}`}
                          onClick={() => void handleOpenOfficialDoc('receipt', receipt.id, true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-xs font-bold hover:bg-brand-hover transition-colors"
                        >
                          {busyDocId === `receipt-${receipt.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileText className="w-3.5 h-3.5" />
                          )}
                          <span>Receipt {receipt.receipt_number}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {pay.confirmed_amount_minor !== null && (
                    <div className="text-xs text-ink-muted">
                      Confirmed cleared by Finance:{' '}
                      <strong className="font-mono text-ink">
                        {formatMinorMoney(pay.confirmed_amount_minor, pay.currency)}
                      </strong>
                      {pay.reviewed_at ? ` on ${formatDateTime(pay.reviewed_at)}` : ''}
                    </div>
                  )}

                  {pay.review_notes && (
                    <div
                      className={`text-xs rounded-lg p-2.5 border ${
                        pay.status === 'rejected'
                          ? 'status-danger'
                          : 'bg-surface border-line text-ink-muted'
                      }`}
                    >
                      <strong>Finance note:</strong> {pay.review_notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
