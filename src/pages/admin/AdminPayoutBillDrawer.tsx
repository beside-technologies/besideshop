import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Loader2,
  Lock,
  Receipt,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatNaira } from '../../lib/pricing.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import { getSignedDownloadUrl, uploadPrivateAsset } from '../../lib/storage.ts';
import {
  FX_SCALE,
  PAYOUT_CATEGORY_META,
  WHT_CATEGORY_MAP,
  buildIdempotencyKey,
  computeRealizedFxDeltaMinor,
  scaleFxRateToInt,
  unscaleFxRate,
} from '../../lib/apFinance.ts';
import type {
  ExpenditureDocKind,
  ExpenditureDocumentRow,
  ExpenditurePaymentMethod,
  ExpenditurePaymentRow,
  ExpenditureRequestRow,
  FinanceGovernanceSettingsRow,
  StaffRole,
} from '../../lib/database.types.ts';

interface AdminPayoutBillDrawerProps {
  bill: ExpenditureRequestRow | null;
  orderReference: string | null;
  governance: FinanceGovernanceSettingsRow;
  staffRole: StaffRole | null;
  currentUserId: string | null;
  canApprove: boolean;
  canDisburse: boolean;
  onClose: () => void;
  onBillMutated: (updated?: ExpenditureRequestRow) => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AdminPayoutBillDrawer: React.FC<AdminPayoutBillDrawerProps> = ({
  bill,
  orderReference,
  governance,
  staffRole,
  currentUserId,
  canApprove,
  canDisburse,
  onClose,
  onBillMutated,
}) => {
  const queryClient = useQueryClient();
  const isOwner = staffRole === 'owner';

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Approve / Reject
  const [approvalNote, setApprovalNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  // Disbursement form
  const [disburseMajor, setDisburseMajor] = useState('');
  const [settlementFxStr, setSettlementFxStr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpenditurePaymentMethod>('bank_transfer');
  const [paymentReference, setPaymentReference] = useState('');
  const [sourceBankLabel, setSourceBankLabel] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  // Void forms
  const [voidBillReason, setVoidBillReason] = useState('');
  const [showVoidBillBox, setShowVoidBillBox] = useState(false);
  const [voidingPaymentId, setVoidingPaymentId] = useState<string | null>(null);
  const [voidPaymentReason, setVoidPaymentReason] = useState('');

  // WHT remittance form
  const [whtRemitRef, setWhtRemitRef] = useState('');

  // Document upload
  const [docKind, setDocKind] = useState<ExpenditureDocKind>('vendor_invoice');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  useEffect(() => {
    if (!bill) return;
    const remainingMinor = Math.max(0, bill.net_payout_minor - bill.amount_paid_minor);
    setDisburseMajor((remainingMinor / 100).toFixed(2));
    setSettlementFxStr(
      bill.currency === 'NGN' ? '1' : String(unscaleFxRate(bill.fx_rate_to_ngn_scaled))
    );
    setPaymentMethod(bill.currency === 'NGN' ? 'bank_transfer' : 'wire_swift');
    setPaymentReference('');
    setSourceBankLabel('');
    setPaymentNotes('');
    setApprovalNote('');
    setRejectReason('');
    setShowRejectBox(false);
    setVoidBillReason('');
    setShowVoidBillBox(false);
    setVoidingPaymentId(null);
    setVoidPaymentReason('');
    setWhtRemitRef('');
    setActionError(null);
    setActionSuccess(null);
  }, [bill]);

  useEffect(() => {
    if (!bill) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bill, onClose]);

  const paymentsQuery = useQuery<ExpenditurePaymentRow[]>({
    queryKey: ['admin-ap-bill-payments', bill?.id],
    enabled: Boolean(bill?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !bill) return [];
      const { data, error } = await supabase
        .from('expenditure_payments')
        .select('*')
        .eq('request_id', bill.id)
        .order('paid_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data as ExpenditurePaymentRow[]) ?? [];
    },
  });

  const docsQuery = useQuery<ExpenditureDocumentRow[]>({
    queryKey: ['admin-ap-bill-docs', bill?.id],
    enabled: Boolean(bill?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !bill) return [];
      const { data, error } = await supabase
        .from('expenditure_documents')
        .select('*')
        .eq('request_id', bill.id)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data as ExpenditureDocumentRow[]) ?? [];
    },
  });

  if (!bill) return null;

  const remainingMinor = Math.max(0, bill.net_payout_minor - bill.amount_paid_minor);
  const isCreatorSelf = Boolean(currentUserId && bill.created_by === currentUserId);
  const needsOwnerGate =
    bill.requires_owner_approval ||
    bill.booked_ngn_gross_minor >= governance.owner_approval_threshold_ngn_minor;
  const blockedBySod = isCreatorSelf && !isOwner;
  const blockedByOwnerGate = needsOwnerGate && !isOwner;
  const whtMeta = WHT_CATEGORY_MAP[bill.wht_category];
  const categoryMeta = PAYOUT_CATEGORY_META[bill.payout_category];

  const parsedDisburseMinor = Math.round(
    Math.max(0, Number.parseFloat(disburseMajor || '0') || 0) * 100
  );
  const parsedSettlementFxScaled =
    bill.currency === 'NGN'
      ? FX_SCALE
      : scaleFxRateToInt(Number.parseFloat(settlementFxStr || '0') || 0);
  const fxPreview =
    parsedDisburseMinor > 0 && parsedSettlementFxScaled > 0
      ? computeRealizedFxDeltaMinor({
          currency: bill.currency,
          disbursedMinor: parsedDisburseMinor,
          bookedFxRateScaled: bill.fx_rate_to_ngn_scaled,
          settlementFxRateScaled: parsedSettlementFxScaled,
        })
      : null;

  const refreshAll = async (updatedBill?: ExpenditureRequestRow) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-ap-workspace'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-ap-bill-payments', bill.id] }),
      queryClient.invalidateQueries({ queryKey: ['admin-ap-bill-docs', bill.id] }),
      queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
    ]);
    onBillMutated(updatedBill);
  };

  const handleApprove = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const { data, error } = await supabase.rpc('approve_expenditure_request', {
        p_request_id: bill.id,
        p_note: approvalNote.trim(),
      });
      if (error) throw new Error(error.message);
      setActionSuccess('Bill approved and financial terms locked.');
      await refreshAll(data as ExpenditureRequestRow);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const { data, error } = await supabase.rpc('reject_expenditure_request', {
        p_request_id: bill.id,
        p_reason: rejectReason.trim(),
      });
      if (error) throw new Error(error.message);
      setActionSuccess('Bill rejected.');
      await refreshAll(data as ExpenditureRequestRow);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordDisbursement = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const { error } = await supabase.rpc('record_expenditure_payment', {
        p_request_id: bill.id,
        p_amount_minor: parsedDisburseMinor,
        p_settlement_fx_rate_to_ngn_scaled: parsedSettlementFxScaled,
        p_payment_method: paymentMethod,
        p_payment_reference: paymentReference.trim(),
        p_idempotency_key: buildIdempotencyKey(bill.id),
        p_source_bank_account_label: sourceBankLabel.trim(),
        p_notes: paymentNotes.trim(),
      });
      if (error) throw new Error(error.message);
      const { data: freshBill } = await supabase
        .from('expenditure_requests')
        .select('*')
        .eq('id', bill.id)
        .single();
      setActionSuccess('Disbursement posted and balance updated atomically.');
      await refreshAll((freshBill as ExpenditureRequestRow) ?? undefined);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Disbursement failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVoidPayment = async (paymentId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const { error } = await supabase.rpc('void_expenditure_payment', {
        p_payment_id: paymentId,
        p_reason: voidPaymentReason.trim(),
      });
      if (error) throw new Error(error.message);
      const { data: freshBill } = await supabase
        .from('expenditure_requests')
        .select('*')
        .eq('id', bill.id)
        .single();
      setVoidingPaymentId(null);
      setVoidPaymentReason('');
      setActionSuccess('Disbursement voided and bill balance recalculated.');
      await refreshAll((freshBill as ExpenditureRequestRow) ?? undefined);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not void disbursement.');
    } finally {
      setBusy(false);
    }
  };

  const handleVoidBill = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const { data, error } = await supabase.rpc('void_expenditure_request', {
        p_request_id: bill.id,
        p_reason: voidBillReason.trim(),
      });
      if (error) throw new Error(error.message);
      setShowVoidBillBox(false);
      setVoidBillReason('');
      setActionSuccess('Bill voided in audit ledger.');
      await refreshAll(data as ExpenditureRequestRow);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not void bill.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordWhtRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const { data, error } = await supabase.rpc('record_wht_remittance', {
        p_request_id: bill.id,
        p_remittance_reference: whtRemitRef.trim(),
      });
      if (error) throw new Error(error.message);
      setWhtRemitRef('');
      setActionSuccess('WHT remittance recorded.');
      await refreshAll(data as ExpenditureRequestRow);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not record WHT remittance.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadProof = async (file: File | null) => {
    if (!file) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setUploadingDoc(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const uploaded = await uploadPrivateAsset({
        purpose: 'expenditure_document',
        recordId: bill.id,
        file,
      });
      const { error } = await supabase.rpc('attach_expenditure_document', {
        p_request_id: bill.id,
        p_payment_id: null,
        p_doc_kind: docKind,
        p_cloudinary_public_id: uploaded.cloudinaryPublicId,
        p_cloudinary_resource_type:
          uploaded.cloudinaryResourceType === 'raw' ? 'raw' : 'image',
        p_original_filename: uploaded.originalFilename,
        p_mime_type: uploaded.mimeType,
        p_byte_size: uploaded.byteSize,
      });
      if (error) throw new Error(error.message);
      setActionSuccess(`Uploaded private proof: ${uploaded.originalFilename}`);
      await queryClient.invalidateQueries({ queryKey: ['admin-ap-bill-docs', bill.id] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDownloadDoc = async (doc: ExpenditureDocumentRow) => {
    try {
      const signed = await getSignedDownloadUrl({
        table: 'expenditure_documents',
        recordId: doc.id,
        asAttachment: false,
      });
      window.open(signed.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not open document.');
    }
  };

  const statusTone =
    bill.status === 'paid'
      ? 'success'
      : bill.status === 'approved' || bill.status === 'partially_paid'
        ? 'info'
        : bill.status === 'pending_approval'
          ? 'warning'
          : 'danger';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Payout bill inspector for ${bill.reference}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-surface text-ink h-full border-l border-line-strong shadow-2xl flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-line flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-extrabold text-accent">{bill.reference}</span>
              <StatusBadge tone={statusTone} label={bill.status.replace(/_/g, ' ')} />
              {needsOwnerGate && <StatusBadge tone="danger" label="Owner threshold" />}
              {bill.wht_no_tin_doubled && <StatusBadge tone="warning" label="2x No-TIN WHT" />}
              {bill.status !== 'pending_approval' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-ink-muted">
                  <Lock className="w-3 h-3" /> Terms locked
                </span>
              )}
            </div>
            <h2 className="text-lg font-extrabold text-ink leading-tight">{bill.title}</h2>
            <p className="text-xs text-ink-muted">
              {categoryMeta?.label ?? bill.payout_category} | Payee: <strong className="text-ink">{bill.payee_name}</strong>
              {orderReference && (
                <>
                  {' | Order: '}
                  <Link
                    to={`/admin/orders/${orderReference}`}
                    className="font-mono font-bold text-accent hover:underline"
                  >
                    {orderReference}
                  </Link>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
            aria-label="Close bill inspector"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {actionError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-semibold text-red-600 dark:text-red-400">
              {actionError}
            </div>
          )}
          {actionSuccess && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {actionSuccess}
            </div>
          )}

          {/* Immutable Financial & Tax Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-line bg-surface-soft p-3">
              <div className="text-[10px] font-bold uppercase text-ink-muted">Gross Bill</div>
              <div className="text-sm font-extrabold text-ink mt-1">
                {formatMinorMoney(bill.amount_gross_minor, bill.currency)}
              </div>
              {bill.currency !== 'NGN' && (
                <div className="text-[10px] text-ink-muted">
                  Booked {formatNaira(Math.round(bill.booked_ngn_gross_minor / 100))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-line bg-surface-soft p-3">
              <div className="text-[10px] font-bold uppercase text-ink-muted">
                WHT ({(bill.wht_rate_bps / 100).toFixed(1)}%)
              </div>
              <div className="text-sm font-extrabold text-ink mt-1">
                {formatMinorMoney(bill.wht_amount_minor, bill.currency)}
              </div>
              <div className="text-[10px] text-ink-muted truncate">{bill.wht_remittance_status}</div>
            </div>

            <div className="rounded-xl border border-line bg-surface-soft p-3">
              <div className="text-[10px] font-bold uppercase text-ink-muted">Net Payable</div>
              <div className="text-sm font-extrabold text-accent mt-1">
                {formatMinorMoney(bill.net_payout_minor, bill.currency)}
              </div>
              <div className="text-[10px] text-ink-muted">
                Paid: {formatMinorMoney(bill.amount_paid_minor, bill.currency)}
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface-soft p-3">
              <div className="text-[10px] font-bold uppercase text-ink-muted">Remaining</div>
              <div className="text-sm font-extrabold text-ink mt-1">
                {formatMinorMoney(remainingMinor, bill.currency)}
              </div>
              <div className="text-[10px] text-ink-muted">
                {bill.currency === 'NGN'
                  ? 'NGN 1:1'
                  : `Booked FX: ${unscaleFxRate(bill.fx_rate_to_ngn_scaled).toLocaleString()}`}
              </div>
            </div>
          </div>

          {/* Payee, Bank & Compliance Metadata */}
          <div className="rounded-xl border border-line bg-surface-soft p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-ink-muted">Payee type:</span>{' '}
              <strong className="text-ink">{bill.payee_type.replace(/_/g, ' ')}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Vendor invoice #:</span>{' '}
              <strong className="text-ink">{bill.vendor_invoice_number || 'Not provided'}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Payee TIN:</span>{' '}
              <strong className="text-ink">{bill.payee_tin || 'Missing'}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Vendor NRS IRN:</span>{' '}
              <strong className="text-ink">{bill.vendor_nrs_irn || 'Not captured'}</strong>
            </div>
            <div className="sm:col-span-2">
              <span className="text-ink-muted">Bank details:</span>{' '}
              <strong className="text-ink">
                {[bill.payee_bank_name, bill.payee_account_number, bill.payee_account_name]
                  .filter(Boolean)
                  .join(' | ') || 'Not captured'}
              </strong>
            </div>
            <div className="sm:col-span-2">
              <span className="text-ink-muted">WHT rule:</span>{' '}
              <strong className="text-ink">{whtMeta?.label ?? bill.wht_category}</strong>
              {bill.wht_exemption_reason && ` (${bill.wht_exemption_reason})`}
            </div>
            {bill.description && (
              <div className="sm:col-span-2 pt-1 border-t border-line text-ink">
                {bill.description}
              </div>
            )}
          </div>

          {/* Approval Gate (pending_approval) */}
          {bill.status === 'pending_approval' && canApprove && (
            <div className="rounded-xl border border-line p-4 space-y-3">
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-accent" />
                Approval Governance Gate
              </h3>

              {blockedBySod && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/40 p-2.5 text-xs text-ink">
                  <strong>Separation of Duties active:</strong> You created this bill, so another Finance/Admin reviewer or the Owner must approve it.
                </div>
              )}

              {blockedByOwnerGate && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/40 p-2.5 text-xs text-red-700 dark:text-red-400">
                  <strong>Owner approval required:</strong> This bill meets or exceeds the Owner threshold (
                  {formatNaira(Math.round(governance.owner_approval_threshold_ngn_minor / 100))}). Only the Owner can approve it.
                </div>
              )}

              <input
                type="text"
                value={approvalNote}
                onChange={(e) => setApprovalNote(e.target.value)}
                placeholder="Optional approval note..."
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  disabled={busy || blockedBySod || blockedByOwnerGate}
                  onClick={() => void handleApprove()}
                  className="gap-1.5 !min-h-[36px] !px-3.5 !py-1.5 !text-xs"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  Approve & Lock Terms
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setShowRejectBox((v) => !v)}
                  className="!min-h-[36px] !px-3 !py-1.5 !text-xs"
                >
                  Reject bill
                </Button>
              </div>

              {showRejectBox && (
                <div className="pt-2 border-t border-line space-y-2">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Mandatory rejection reason (min 5 chars)..."
                    className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                  />
                  <Button
                    variant="secondary"
                    disabled={busy || rejectReason.trim().length < 5}
                    onClick={() => void handleReject()}
                    className="!min-h-[34px] !px-3 !py-1 !text-xs text-red-600"
                  >
                    Confirm rejection
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Disbursement Panel (approved / partially_paid -> Owner & Finance ONLY) */}
          {(bill.status === 'approved' || bill.status === 'partially_paid') && (
            <div className="rounded-xl border border-line p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-accent" />
                  Record Staged or Full Disbursement
                </h3>
                {!canDisburse && (
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    Finance or Owner only
                  </span>
                )}
              </div>

              {canDisburse && (
                <form onSubmit={handleRecordDisbursement} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Amount to disburse ({bill.currency}) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={(remainingMinor / 100).toFixed(2)}
                        required
                        value={disburseMajor}
                        onChange={(e) => setDisburseMajor(e.target.value)}
                        className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-bold text-ink"
                      />
                    </div>

                    {bill.currency !== 'NGN' && (
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">
                          Actual settlement FX (NGN per 1 {bill.currency}) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={settlementFxStr}
                          onChange={(e) => setSettlementFxStr(e.target.value)}
                          className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-bold text-ink"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">Payment method</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as ExpenditurePaymentMethod)}
                        className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                      >
                        <option value="bank_transfer">Bank transfer (NGN)</option>
                        <option value="wire_swift">International wire / SWIFT</option>
                        <option value="domiciliary_transfer">Domiciliary transfer</option>
                        <option value="fx_bureau">FX partner settlement</option>
                        <option value="card">Corporate card</option>
                        <option value="cash">Petty cash</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Bank / wire transfer reference *
                      </label>
                      <input
                        type="text"
                        required
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="e.g. NIP-20261210-8841 or SWIFT-REF"
                        className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">Source bank label</label>
                      <input
                        type="text"
                        value={sourceBankLabel}
                        onChange={(e) => setSourceBankLabel(e.target.value)}
                        placeholder="e.g. Main NGN Ops Account"
                        className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">Notes</label>
                      <input
                        type="text"
                        value={paymentNotes}
                        onChange={(e) => setPaymentNotes(e.target.value)}
                        placeholder="30% deposit / 70% balance after QC"
                        className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                      />
                    </div>
                  </div>

                  {fxPreview && bill.currency !== 'NGN' && (
                    <div className="rounded-xl border border-line bg-surface-soft p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Settled NGN: <strong>{formatNaira(Math.round(fxPreview.settlementNgnMinor / 100))}</strong>
                      </span>
                      <span
                        className={
                          fxPreview.realizedFxDiffMinor > 0
                            ? 'font-bold text-red-600 dark:text-red-400'
                            : fxPreview.realizedFxDiffMinor < 0
                              ? 'font-bold text-emerald-600 dark:text-emerald-400'
                              : 'text-ink-muted'
                        }
                      >
                        {fxPreview.realizedFxDiffMinor > 0
                          ? `Realized FX Loss: ${formatNaira(Math.round(fxPreview.realizedFxDiffMinor / 100))}`
                          : fxPreview.realizedFxDiffMinor < 0
                            ? `Realized FX Gain: ${formatNaira(Math.round(Math.abs(fxPreview.realizedFxDiffMinor) / 100))}`
                            : 'Zero FX variance'}
                      </span>
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={busy || parsedDisburseMinor <= 0 || paymentReference.trim().length < 3}
                    className="gap-1.5 !min-h-[36px] !px-3.5 !py-1.5 !text-xs"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Receipt className="w-3.5 h-3.5" />}
                    Post disbursement ({formatMinorMoney(parsedDisburseMinor, bill.currency)})
                  </Button>
                </form>
              )}
            </div>
          )}

          {/* WHT Remittance Control */}
          {bill.wht_amount_minor > 0 && bill.status !== 'rejected' && bill.status !== 'voided' && (
            <div className="rounded-xl border border-line p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-ink">NRS / FIRS WHT Remittance</h3>
                <StatusBadge
                  tone={bill.wht_remittance_status === 'remitted' ? 'success' : 'warning'}
                  label={bill.wht_remittance_status}
                />
              </div>
              <p className="text-xs text-ink-muted">
                Deducted WHT: <strong className="text-ink">{formatMinorMoney(bill.wht_amount_minor, bill.currency)}</strong>
                {bill.wht_due_date && ` | Statutory remittance due: ${bill.wht_due_date}`}
                {bill.wht_remittance_reference && ` | Ref: ${bill.wht_remittance_reference}`}
              </p>

              {bill.wht_remittance_status === 'pending' && bill.amount_paid_minor > 0 && canDisburse && (
                <form onSubmit={handleRecordWhtRemittance} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={whtRemitRef}
                    onChange={(e) => setWhtRemitRef(e.target.value)}
                    placeholder="Official NRS / FIRS WHT receipt reference..."
                    className="flex-1 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={busy || whtRemitRef.trim().length < 3}
                    className="!min-h-[36px] !px-3 !py-1.5 !text-xs"
                  >
                    Mark WHT remitted
                  </Button>
                </form>
              )}
            </div>
          )}

          {/* Disbursement History */}
          <div className="rounded-xl border border-line p-4 space-y-3">
            <h3 className="text-sm font-bold text-ink">
              Disbursement Ledger ({(paymentsQuery.data ?? []).length})
            </h3>
            {(paymentsQuery.data ?? []).length === 0 ? (
              <p className="text-xs text-ink-muted">No disbursements recorded against this bill yet.</p>
            ) : (
              <div className="space-y-2">
                {(paymentsQuery.data ?? []).map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                      p.is_voided ? 'border-red-500/30 bg-red-500/5 opacity-75' : 'border-line bg-surface-soft'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-ink">
                        {formatMinorMoney(p.amount_minor, p.currency)}{' '}
                        <span className="font-normal text-ink-muted">({p.payment_method.replace(/_/g, ' ')})</span>
                      </div>
                      <StatusBadge tone={p.is_voided ? 'danger' : 'success'} label={p.is_voided ? 'Voided' : 'Posted'} />
                    </div>
                    <div className="text-ink-muted">
                      Ref: <strong className="text-ink">{p.payment_reference}</strong> | {formatDateTime(p.paid_at)}
                    </div>
                    {p.currency !== 'NGN' && (
                      <div className="text-ink-muted">
                        Settled {formatNaira(Math.round(p.settlement_ngn_minor / 100))} @{' '}
                        {unscaleFxRate(p.settlement_fx_rate_to_ngn_scaled).toLocaleString()} | FX delta:{' '}
                        <strong className={p.realized_fx_diff_minor > 0 ? 'text-red-600' : 'text-emerald-600'}>
                          {p.realized_fx_diff_minor > 0 ? '+' : ''}
                          {formatNaira(Math.round(p.realized_fx_diff_minor / 100))}
                        </strong>
                      </div>
                    )}
                    {p.is_voided && p.void_reason && (
                      <div className="text-red-600 dark:text-red-400">Void reason: {p.void_reason}</div>
                    )}
                    {!p.is_voided && canDisburse && (
                      <div>
                        {voidingPaymentId === p.id ? (
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={voidPaymentReason}
                              onChange={(e) => setVoidPaymentReason(e.target.value)}
                              placeholder="Mandatory void reason (min 5 chars)..."
                              className="flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                            />
                            <Button
                              variant="secondary"
                              disabled={busy || voidPaymentReason.trim().length < 5}
                              onClick={() => void handleVoidPayment(p.id)}
                              className="!min-h-[30px] !px-2.5 !py-1 !text-[11px] text-red-600"
                            >
                              Confirm void
                            </Button>
                            <Button
                              variant="ghost"
                              onClick={() => setVoidingPaymentId(null)}
                              className="!min-h-[30px] !px-2 !py-1 !text-[11px]"
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setVoidingPaymentId(p.id)}
                            className="text-[11px] font-semibold text-red-600 hover:underline"
                          >
                            Void disbursement
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Private Cloudinary Proof Documents */}
          <div className="rounded-xl border border-line p-4 space-y-3">
            <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-accent" />
              Private Supporting Proofs ({(docsQuery.data ?? []).length})
            </h3>

            {canApprove && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={docKind}
                  onChange={(e) => setDocKind(e.target.value as ExpenditureDocKind)}
                  className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                >
                  <option value="vendor_invoice">Vendor invoice</option>
                  <option value="proforma">Supplier proforma</option>
                  <option value="payout_receipt">Bank / wire transfer receipt</option>
                  <option value="reimbursement_receipt">Staff expense receipt</option>
                  <option value="wht_remittance_receipt">NRS WHT remittance receipt</option>
                  <option value="other">Other proof</option>
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line bg-surface-soft hover:bg-surface-subtle text-xs font-bold text-ink cursor-pointer">
                  {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{uploadingDoc ? 'Uploading...' : 'Upload PDF / Image'}</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    disabled={uploadingDoc}
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadProof(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            )}

            {(docsQuery.data ?? []).length === 0 ? (
              <p className="text-xs text-ink-muted">No proofs attached yet.</p>
            ) : (
              <div className="space-y-1.5">
                {(docsQuery.data ?? []).map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-soft px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{doc.original_filename}</div>
                      <div className="text-[11px] text-ink-muted">
                        {doc.doc_kind.replace(/_/g, ' ')} | {Math.round(doc.byte_size / 1024)} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadDoc(doc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line hover:bg-surface text-xs font-semibold text-accent"
                    >
                      <Download className="w-3 h-3" />
                      Open
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Void Bill Control (Finance / Owner ONLY, blocked if active disbursements exist) */}
          {canDisburse && bill.status !== 'voided' && bill.status !== 'rejected' && (
            <div className="rounded-xl border border-red-500/30 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5" />
                  Void Expenditure Bill
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoidBillBox((v) => !v)}
                  className="text-xs font-semibold text-ink-muted hover:text-ink underline"
                >
                  {showVoidBillBox ? 'Hide' : 'Open void panel'}
                </button>
              </div>

              {showVoidBillBox && (
                <div className="space-y-2">
                  {bill.amount_paid_minor > 0 && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>Void all active disbursements above before voiding this bill.</span>
                    </div>
                  )}
                  <input
                    type="text"
                    value={voidBillReason}
                    onChange={(e) => setVoidBillReason(e.target.value)}
                    placeholder="Mandatory void reason (min 5 chars)..."
                    className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                  />
                  <Button
                    variant="secondary"
                    disabled={busy || bill.amount_paid_minor > 0 || voidBillReason.trim().length < 5}
                    onClick={() => void handleVoidBill()}
                    className="!min-h-[34px] !px-3 !py-1 !text-xs text-red-600"
                  >
                    Confirm void bill
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
