import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../ui/StateBlock.tsx';
import { Button, LinkButton } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import {
  getSignedDownloadUrl,
  uploadPrivateAsset,
  UploadedPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import { formatFileSize } from '../../lib/requestValidation.ts';
import {
  KYB_DOC_KIND_LABELS,
  KYB_DOC_SLOTS,
  KYB_ENTITY_TYPE_META,
  KYB_SUBMISSION_STATUS_META,
  getMissingRequiredKybDocs,
  kybSubmissionFormSchema,
} from '../../lib/kybValidation.ts';
import type {
  KybDocKind,
  KybDocumentRow,
  KybEntityType,
  KybStatus,
  KybSubmissionRow,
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

function orgKybBadge(status: KybStatus | undefined): {
  tone: 'neutral' | 'warning' | 'success' | 'danger';
  label: string;
} {
  switch (status) {
    case 'verified':
      return { tone: 'success', label: 'Verified business' };
    case 'pending':
      return { tone: 'warning', label: 'Verification under review' };
    case 'rejected':
      return { tone: 'danger', label: 'Needs updates' };
    default:
      return { tone: 'neutral', label: 'Not submitted (optional)' };
  }
}

export const BusinessVerificationModule: React.FC = () => {
  const { user, profile, organization, refreshAccountData } = useAuth();
  const queryClient = useQueryClient();

  const isBusiness = profile?.account_type === 'business';
  const kybBadge = orgKybBadge(organization?.kyb_status);

  const [entityType, setEntityType] = useState<KybEntityType>('rc_company');
  const [cacNumber, setCacNumber] = useState(organization?.cac_number ?? '');
  const [tin, setTin] = useState(organization?.tin ?? '');
  const [tinOnCac, setTinOnCac] = useState(false);
  const [signatoryName, setSignatoryName] = useState(profile?.full_name ?? '');
  const [signatoryRole, setSignatoryRole] = useState('Managing Director');
  const [uploadedDocs, setUploadedDocs] = useState<
    Partial<Record<KybDocKind, UploadedPrivateAsset>>
  >({});
  const [uploadingKind, setUploadingKind] = useState<KybDocKind | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const submissionsQuery = useQuery({
    queryKey: ['customer-kyb-submissions', organization?.id],
    enabled: Boolean(isBusiness && organization?.id && user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !organization?.id) {
        throw new Error('Supabase connection is not configured.');
      }

      const [{ data: subs, error: subErr }, { data: docs, error: docErr }] = await Promise.all([
        supabase
          .from('kyb_submissions')
          .select('*')
          .eq('organization_id', organization.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('kyb_documents')
          .select('*')
          .eq('organization_id', organization.id)
          .order('created_at', { ascending: true }),
      ]);

      if (subErr) throw new Error(subErr.message);
      if (docErr) throw new Error(docErr.message);

      const docsBySub = new Map<string, KybDocumentRow[]>();
      for (const d of (docs as KybDocumentRow[]) ?? []) {
        const list = docsBySub.get(d.submission_id) ?? [];
        list.push(d);
        docsBySub.set(d.submission_id, list);
      }

      return {
        submissions: (subs as KybSubmissionRow[]) ?? [],
        docsBySub,
      };
    },
  });

  if (!isBusiness) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Business Verification (KYB)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Optional verification for registered Nigerian businesses requesting corporate tax invoices or trade credit terms.
          </p>
        </div>
        <EmptyState
          title="Not required for Individual accounts"
          description="You can submit sourcing requests and place bank-transfer orders without CAC or TIN documents. If you operate as a registered company later, switch your account type to Business in Account settings."
          actionNode={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <LinkButton to="/app" variant="primary">
                Back to dashboard
              </LinkButton>
              <LinkButton to="/app/account" variant="secondary">
                Account settings
              </LinkButton>
            </div>
          }
        />
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Business Verification (KYB)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Add your company legal name in Account settings first to create your business profile.
          </p>
        </div>
        <EmptyState
          title="Business details not saved yet"
          description="Save your registered company legal name and billing address in Account settings, then return here to upload your CAC and TIN documents."
          actionNode={
            <LinkButton to="/app/account" variant="primary">
              Complete business details
            </LinkButton>
          }
        />
      </div>
    );
  }

  const submissions = submissionsQuery.data?.submissions ?? [];
  const docsBySub = submissionsQuery.data?.docsBySub ?? new Map<string, KybDocumentRow[]>();
  const hasPendingSubmission =
    organization.kyb_status === 'pending' || submissions.some((s) => s.status === 'pending');
  const isVerified = organization.kyb_status === 'verified';
  const canSubmitNew = !isVerified && !hasPendingSubmission;

  const handleUploadSlotFile = async (
    kind: KybDocKind,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    try {
      validateClientFile(file, 'kyb_document');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unsupported file format.',
      });
      return;
    }

    setUploadingKind(kind);
    setUploadPercent(8);
    try {
      const uploaded = await uploadPrivateAsset({
        file,
        purpose: 'kyb_document',
        recordId: organization.id,
        onProgress: (pct) => setUploadPercent(pct),
      });

      setUploadedDocs((prev) => ({
        ...prev,
        [kind]: uploaded,
      }));
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to upload private document.',
      });
    } finally {
      setUploadingKind(null);
      setUploadPercent(0);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsed = kybSubmissionFormSchema.safeParse({
      entityType,
      cacNumber,
      tin,
      tinOnCacCertificate: tinOnCac,
      signatoryName,
      signatoryRole,
    });

    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please check the registration details.',
      });
      return;
    }

    const uploadedKinds = new Set(Object.keys(uploadedDocs) as KybDocKind[]);
    const missing = getMissingRequiredKybDocs({
      uploadedKinds,
      tin: parsed.data.tin,
      tinOnCacCertificate: parsed.data.tinOnCacCertificate,
    });

    if (missing.length > 0) {
      const names = missing.map((k) => KYB_DOC_KIND_LABELS[k]).join(', ');
      setFeedback({
        type: 'error',
        message: `Please upload the remaining required documents before submitting: ${names}.`,
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFeedback({ type: 'error', message: 'Supabase connection is not configured.' });
      return;
    }

    const documentsPayload = (Object.entries(uploadedDocs) as Array<[KybDocKind, UploadedPrivateAsset]>)
      .filter(([, asset]) => Boolean(asset))
      .map(([kind, asset]) => ({
        doc_kind: kind,
        cloudinary_public_id: asset.cloudinaryPublicId,
        cloudinary_resource_type: asset.cloudinaryResourceType,
        original_filename: asset.originalFilename,
        mime_type: asset.mimeType,
        byte_size: asset.byteSize,
      }));

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('submit_kyb_submission', {
        p_organization_id: organization.id,
        p_entity_type: parsed.data.entityType,
        p_cac_number: parsed.data.cacNumber,
        p_tin: parsed.data.tin,
        p_tin_on_cac_certificate: parsed.data.tinOnCacCertificate,
        p_signatory_name: parsed.data.signatoryName,
        p_signatory_role: parsed.data.signatoryRole,
        p_documents: documentsPayload,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      setUploadedDocs({});
      await Promise.all([
        refreshAccountData(),
        queryClient.invalidateQueries({ queryKey: ['customer-kyb-submissions', organization.id] }),
        queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['customer-notifications-unread', user?.id] }),
      ]);
      setFeedback({
        type: 'success',
        message:
          'Business verification documents submitted. BesideShop Compliance will review your CAC and TIN records and notify you in your portal.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to submit business verification.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPrivateDoc = async (
    table: 'kyb_documents' | 'kyb_submissions',
    recordId: string,
    asAttachment: boolean
  ) => {
    setFeedback(null);
    setBusyDocId(`${table}-${recordId}`);
    try {
      const { url } = await getSignedDownloadUrl({
        table,
        recordId,
        asAttachment,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to generate private document link.',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Business Verification (KYB)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Optional CAMA 2020 and FIRS/JTB document verification for registered Nigerian businesses requesting corporate tax invoices or trade credit.
          </p>
        </div>
        <StatusBadge tone={kybBadge.tone} label={kybBadge.label} />
      </div>

      {/* Organisation Summary */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Building2 className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-base font-bold text-ink">{organization.legal_name}</div>
            <div className="text-xs text-ink-muted">
              {organization.cac_number ? `CAC: ${organization.cac_number}` : 'CAC not yet on file'}
              {organization.tin ? ` | TIN: ${organization.tin}` : ''}
            </div>
          </div>
        </div>
        <div className="text-xs text-ink-muted max-w-xs">
          Private encrypted storage. BesideShop never requests BVN; only business registration, tax, signatory ID, and address documents are collected.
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

      {isVerified && (
        <div className="status-success rounded-xl border p-5 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs sm:text-sm">
            <div className="font-bold">Your business is verified</div>
            <p className="leading-relaxed">
              Corporate invoices and official receipts for {organization.legal_name} carry your verified CAC and TIN details. Contact sales@besideshop.org if your company details change.
            </p>
          </div>
        </div>
      )}

      {hasPendingSubmission && !isVerified && (
        <div className="status-warning rounded-xl border p-5 space-y-1 text-xs sm:text-sm">
          <div className="font-bold">Verification under compliance review</div>
          <p className="leading-relaxed">
            Our compliance officer is reviewing your uploaded CAC, TIN, signatory ID, and address proof. You can continue submitting sourcing requests and placing bank-transfer orders normally while review completes.
          </p>
        </div>
      )}

      {/* Multi-Document KYB Submission Form */}
      {canSubmitNew && (
        <form
          onSubmit={handleSubmitVerification}
          className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-6"
          noValidate
        >
          <div className="space-y-1">
            <h2 className="text-base font-bold text-ink">
              Submit Nigerian business verification documents
            </h2>
            <p className="text-xs text-ink-muted">
              All files are stored privately with signed access restricted strictly to your business account and BesideShop Compliance staff.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="kyb-entity-type" className="text-xs font-semibold text-ink block">
                Nigerian entity type (CAC)
              </label>
              <select
                id="kyb-entity-type"
                value={entityType}
                onChange={(e) => setEntityType(e.target.value as KybEntityType)}
                disabled={submitting}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
              >
                {(Object.keys(KYB_ENTITY_TYPE_META) as KybEntityType[]).map((key) => (
                  <option key={key} value={key}>
                    {KYB_ENTITY_TYPE_META[key].label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-ink-muted">
                {KYB_ENTITY_TYPE_META[entityType].description}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="kyb-cac" className="text-xs font-semibold text-ink block">
                CAC registration number *
              </label>
              <input
                id="kyb-cac"
                type="text"
                value={cacNumber}
                onChange={(e) => setCacNumber(e.target.value)}
                disabled={submitting}
                placeholder={KYB_ENTITY_TYPE_META[entityType].prefixHint}
                required
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="kyb-tin" className="text-xs font-semibold text-ink block">
                FIRS / JTB Tax Identification Number (TIN)
              </label>
              <input
                id="kyb-tin"
                type="text"
                value={tin}
                onChange={(e) => setTin(e.target.value)}
                disabled={submitting}
                placeholder="e.g. 12345678-0001 (optional)"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            {tin.trim().length > 0 && (
              <div className="sm:col-span-2">
                <label className="inline-flex items-start gap-2.5 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tinOnCac}
                    onChange={(e) => setTinOnCac(e.target.checked)}
                    disabled={submitting}
                    className="mt-0.5 rounded border-line-strong"
                  />
                  <span>
                    My TIN is already printed directly on my uploaded CAC Certificate (no separate FIRS/JTB TIN certificate needed).
                  </span>
                </label>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="kyb-sig-name" className="text-xs font-semibold text-ink block">
                Director, Proprietor, or Authorised Signatory name *
              </label>
              <input
                id="kyb-sig-name"
                type="text"
                value={signatoryName}
                onChange={(e) => setSignatoryName(e.target.value)}
                disabled={submitting}
                placeholder="Full legal name matching valid ID"
                required
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="kyb-sig-role" className="text-xs font-semibold text-ink block">
                Signatory role *
              </label>
              <input
                id="kyb-sig-role"
                type="text"
                value={signatoryRole}
                onChange={(e) => setSignatoryRole(e.target.value)}
                disabled={submitting}
                placeholder="e.g. Managing Director, Proprietor, Director"
                required
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          {/* Document Upload Checklist */}
          <div className="space-y-3 pt-2 border-t border-line">
            <div className="text-sm font-bold text-ink">
              Required & supporting documents (PDF, JPG, PNG, or WEBP, max 10 MB each)
            </div>

            <div className="space-y-3">
              {KYB_DOC_SLOTS.map((slot) => {
                const isTinRequired =
                  slot.kind === 'tin_certificate' && tin.trim().length > 0 && !tinOnCac;
                const isRequired = slot.requiredAlways || isTinRequired;
                const uploaded = uploadedDocs[slot.kind];
                const isUploading = uploadingKind === slot.kind;

                return (
                  <div
                    key={slot.kind}
                    className="p-4 rounded-xl bg-surface-soft border border-line space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 max-w-xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-ink">
                            {slot.label}
                          </span>
                          <StatusBadge
                            tone={
                              uploaded
                                ? 'success'
                                : isRequired
                                  ? 'warning'
                                  : 'neutral'
                            }
                            label={
                              uploaded
                                ? 'Uploaded'
                                : isRequired
                                  ? 'Required'
                                  : 'Optional'
                            }
                          />
                        </div>
                        <p className="text-[11px] sm:text-xs text-ink-muted">{slot.helper}</p>
                      </div>

                      {uploaded ? (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            setUploadedDocs((prev) => {
                              const next = { ...prev };
                              delete next[slot.kind];
                              return next;
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ink-muted hover:text-ink"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      ) : (
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl border border-line-strong bg-surface text-xs font-bold text-ink hover:bg-surface-subtle cursor-pointer flex-shrink-0">
                          {isUploading ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Uploading ({uploadPercent}%)...</span>
                            </>
                          ) : (
                            <>
                              <Upload className="w-3.5 h-3.5" />
                              <span>Upload file</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => void handleUploadSlotFile(slot.kind, e)}
                            disabled={Boolean(uploadingKind) || submitting}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>

                    {isUploading && (
                      <div className="h-1.5 w-full bg-surface-subtle rounded-xl overflow-hidden">
                        <div
                          className="h-full bg-brand transition-[width] duration-200"
                          style={{ width: `${uploadPercent}%` }}
                        />
                      </div>
                    )}

                    {uploaded && (
                      <div className="flex items-center gap-2 text-xs text-ink bg-surface px-3 py-2 rounded-lg border border-line">
                        <FileText className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                        <span className="font-semibold truncate">{uploaded.originalFilename}</span>
                        <span className="text-ink-muted flex-shrink-0">
                          ({formatFileSize(uploaded.byteSize)})
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
            <p className="text-xs text-ink-muted">
              Verified status is granted only after BesideShop Compliance reviews your documents.
            </p>
            <Button
              type="submit"
              variant="primary"
              disabled={submitting || Boolean(uploadingKind)}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting for review...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Submit for verification</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Submission History */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-ink">
          Verification history ({submissions.length})
        </h2>

        {submissionsQuery.isLoading ? (
          <LoadingState label="Loading submission history..." />
        ) : submissionsQuery.isError ? (
          <ErrorState
            title="Unable to load verification history"
            description={
              submissionsQuery.error instanceof Error
                ? submissionsQuery.error.message
                : 'Please try again.'
            }
            onRetry={() => void submissionsQuery.refetch()}
          />
        ) : submissions.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No verification submissions yet. Submit the form above whenever your organisation needs corporate tax invoices or trade credit.
          </p>
        ) : (
          <div className="space-y-4">
            {submissions.map((sub) => {
              const sMeta = KYB_SUBMISSION_STATUS_META[sub.status];
              const attachedDocs = docsBySub.get(sub.id) ?? [];

              return (
                <div
                  key={sub.id}
                  className="p-4 rounded-xl bg-surface-soft border border-line space-y-3 text-xs sm:text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-ink">{sub.cac_number}</span>
                      <StatusBadge tone={sMeta.tone} label={sMeta.label} />
                    </div>
                    <span className="text-xs text-ink-muted">
                      Submitted {formatDateTime(sub.created_at)}
                    </span>
                  </div>

                  <div className="text-xs text-ink-muted space-y-0.5">
                    <div>
                      Entity: {KYB_ENTITY_TYPE_META[sub.entity_type]?.label || sub.entity_type}
                      {sub.tin ? ` | TIN: ${sub.tin}` : ''}
                      {sub.tin_on_cac_certificate ? ' (on CAC certificate)' : ''}
                    </div>
                    {sub.signatory_name && (
                      <div>
                        Signatory: {sub.signatory_name}
                        {sub.signatory_role ? ` (${sub.signatory_role})` : ''}
                      </div>
                    )}
                  </div>

                  {sub.review_notes && (
                    <div
                      className={`${
                        sub.status === 'rejected' ? 'status-danger' : 'status-success'
                      } rounded-lg border px-3 py-2 text-xs`}
                    >
                      <strong>Compliance note:</strong> {sub.review_notes}
                    </div>
                  )}

                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Attached private documents ({attachedDocs.length || 1})
                    </div>
                    {attachedDocs.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {attachedDocs.map((doc) => {
                          const isBusy = busyDocId === `kyb_documents-${doc.id}`;
                          return (
                            <div
                              key={doc.id}
                              className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface border border-line text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-ink truncate">
                                  {KYB_DOC_KIND_LABELS[doc.doc_kind]}
                                </div>
                                <div className="text-[11px] text-ink-muted truncate">
                                  {doc.original_filename} ({formatFileSize(doc.byte_size)})
                                </div>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleOpenPrivateDoc('kyb_documents', doc.id, false)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line hover:bg-surface-subtle font-semibold text-ink"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <ExternalLink className="w-3 h-3" />
                                  )}
                                  <span>View</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleOpenPrivateDoc('kyb_documents', doc.id, true)
                                  }
                                  aria-label={`Download ${doc.original_filename}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line hover:bg-surface-subtle font-semibold text-ink"
                                >
                                  <Download className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface border border-line text-xs">
                        <span className="truncate font-semibold text-ink">
                          {sub.original_filename}
                        </span>
                        <button
                          type="button"
                          disabled={busyDocId === `kyb_submissions-${sub.id}`}
                          onClick={() =>
                            void handleOpenPrivateDoc('kyb_submissions', sub.id, false)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line hover:bg-surface-subtle font-semibold text-ink"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>View</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
