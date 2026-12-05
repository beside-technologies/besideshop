import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { getSignedDownloadUrl } from '../../lib/storage.ts';
import { formatFileSize } from '../../lib/requestValidation.ts';
import {
  KYB_DOC_KIND_LABELS,
  KYB_ENTITY_TYPE_META,
  KYB_SUBMISSION_STATUS_META,
  kybReviewDecisionSchema,
} from '../../lib/kybValidation.ts';
import type {
  KybDocumentRow,
  KybSubmissionRow,
  KybSubmissionStatus,
  OrganizationRow,
  ProfileRow,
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

export const AdminVerificationsPage: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();

  const canReview = hasAdminPermission(staffRole, 'kyb:review');

  const [statusFilter, setStatusFilter] = useState<'all' | KybSubmissionStatus>('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [notesBySub, setNotesBySub] = useState<Record<string, string>>({});
  const [busySubId, setBusySubId] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const queueQuery = useQuery({
    queryKey: ['admin-kyb-queue'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [
        { data: submissions, error: subErr },
        { data: docs, error: docErr },
        { data: orgs, error: orgErr },
        { data: profiles },
      ] = await Promise.all([
        supabase
          .from('kyb_submissions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('kyb_documents')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(1000),
        supabase.from('organizations').select('*'),
        supabase.from('profiles').select('id, full_name, email, phone'),
      ]);

      if (subErr) throw new Error(subErr.message);
      if (docErr) throw new Error(docErr.message);
      if (orgErr) throw new Error(orgErr.message);

      const docsBySub = new Map<string, KybDocumentRow[]>();
      for (const d of (docs as KybDocumentRow[]) ?? []) {
        const list = docsBySub.get(d.submission_id) ?? [];
        list.push(d);
        docsBySub.set(d.submission_id, list);
      }

      const orgById = new Map<string, OrganizationRow>();
      for (const o of (orgs as OrganizationRow[]) ?? []) {
        orgById.set(o.id, o);
      }

      const profileById = new Map<string, Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'phone'>>();
      for (const p of (profiles as ProfileRow[]) ?? []) {
        profileById.set(p.id, p);
      }

      return {
        submissions: (submissions as KybSubmissionRow[]) ?? [],
        docsBySub,
        orgById,
        profileById,
      };
    },
  });

  const handleOpenDoc = async (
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
        message: err instanceof Error ? err.message : 'Unable to open KYB document.',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleReviewDecision = async (
    sub: KybSubmissionRow,
    decision: 'approved' | 'rejected'
  ) => {
    setFeedback(null);
    const notes = notesBySub[sub.id] ?? '';
    const parsed = kybReviewDecisionSchema.safeParse({ decision, notes });

    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please review the notes field.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setBusySubId(sub.id);
    try {
      const { error } = await supabase.rpc('review_kyb_submission', {
        p_submission_id: sub.id,
        p_decision: parsed.data.decision,
        p_notes: parsed.data.notes,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      try {
        await supabase.functions.invoke('notify-kyb-reviewed', {
          body: { submissionId: sub.id },
        });
      } catch {
        // Decision and in-app notification are already saved in Postgres
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-kyb-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setFeedback({
        type: 'success',
        message:
          parsed.data.decision === 'approved'
            ? `Business ${sub.cac_number} approved and marked verified. Customer emailed and notified.`
            : `Submission ${sub.cac_number} marked as needing updates. Customer emailed with your compliance notes.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save compliance decision.',
      });
    } finally {
      setBusySubId(null);
    }
  };

  const submissions = queueQuery.data?.submissions ?? [];
  const docsBySub = queueQuery.data?.docsBySub ?? new Map<string, KybDocumentRow[]>();
  const orgById = queueQuery.data?.orgById ?? new Map<string, OrganizationRow>();
  const profileById = queueQuery.data?.profileById ?? new Map();
  const q = searchTerm.trim().toLowerCase();

  const filtered = submissions.filter((sub) => {
    const org = orgById.get(sub.organization_id);
    const submitter = profileById.get(sub.submitted_by);
    const matchesStatus = statusFilter === 'all' || sub.status === statusFilter;
    const matchesQ =
      !q ||
      sub.cac_number.toLowerCase().includes(q) ||
      (sub.tin ?? '').toLowerCase().includes(q) ||
      (sub.signatory_name ?? '').toLowerCase().includes(q) ||
      (org?.legal_name ?? '').toLowerCase().includes(q) ||
      (submitter?.email ?? '').toLowerCase().includes(q);
    return matchesStatus && matchesQ;
  });

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Business verification review
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Review CAC certificates, CAMA 2020 Status Reports, FIRS/JTB TIN records, signatory IDs, and address proofs. Restricted by RBAC to Owner, Operations Admin, and Compliance roles.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => void queueQuery.refetch()}
          className="self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh queue</span>
        </Button>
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

      <div className="bg-surface rounded-xl border border-line p-4 space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search company name, CAC, TIN, signatory, or email..."
            className="w-full min-h-[40px] pl-9 pr-3.5 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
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
              {st === 'pending'
                ? `Pending review (${pendingCount})`
                : st === 'all'
                  ? `All (${submissions.length})`
                  : KYB_SUBMISSION_STATUS_META[st].label}
            </button>
          ))}
        </div>
      </div>

      {queueQuery.isLoading ? (
        <LoadingState label="Loading KYB submissions..." />
      ) : queueQuery.isError ? (
        <ErrorState
          title="Unable to load verification queue"
          description={
            queueQuery.error instanceof Error ? queueQuery.error.message : 'Please try again.'
          }
          onRetry={() => void queueQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            submissions.length === 0
              ? 'No business verification submissions yet'
              : 'No submissions match your filter'
          }
          description={
            submissions.length === 0
              ? 'When Business accounts upload CAC and TIN documents from /app/verification, they appear here for compliance review.'
              : 'Switch status tabs or clear the search box to inspect other records.'
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((sub) => {
            const org = orgById.get(sub.organization_id);
            const submitter = profileById.get(sub.submitted_by);
            const sMeta = KYB_SUBMISSION_STATUS_META[sub.status];
            const attachedDocs = docsBySub.get(sub.id) ?? [];
            const isWorking = busySubId === sub.id;

            return (
              <div
                key={sub.id}
                className="bg-surface rounded-xl border border-line p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="w-4 h-4 text-accent" />
                      <span className="text-base font-bold text-ink">
                        {org?.legal_name || 'Business Organisation'}
                      </span>
                      <StatusBadge tone={sMeta.tone} label={sMeta.label} />
                    </div>
                    <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Type:{' '}
                        <strong className="text-ink">
                          {KYB_ENTITY_TYPE_META[sub.entity_type]?.label || sub.entity_type}
                        </strong>
                      </span>
                      <span>
                        CAC: <strong className="font-mono text-ink">{sub.cac_number}</strong>
                      </span>
                      <span>
                        TIN:{' '}
                        <strong className="font-mono text-ink">
                          {sub.tin || 'Not supplied'}
                        </strong>
                        {sub.tin_on_cac_certificate ? ' (on CAC certificate)' : ''}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted">
                      Signatory: <strong className="text-ink">{sub.signatory_name || 'Not set'}</strong>
                      {sub.signatory_role ? ` (${sub.signatory_role})` : ''} | Submitted by{' '}
                      <span className="font-mono">{submitter?.email || sub.submitted_by.slice(0, 8)}</span> on{' '}
                      {formatDateTime(sub.created_at)}
                    </div>
                    {org?.billing_address && (
                      <div className="text-xs text-ink-muted">
                        Registered / billing address: {org.billing_address}
                      </div>
                    )}
                  </div>
                </div>

                {/* Private Signed Documents */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-ink">
                    Uploaded compliance documents ({attachedDocs.length || 1})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {attachedDocs.length > 0 ? (
                      attachedDocs.map((doc) => {
                        const isDocBusy = busyDocId === `kyb_documents-${doc.id}`;
                        return (
                          <div
                            key={doc.id}
                            className="p-3 rounded-xl bg-surface-soft border border-line flex flex-col justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-bold text-ink">
                                {KYB_DOC_KIND_LABELS[doc.doc_kind]}
                              </div>
                              <div
                                className="text-[11px] text-ink-muted truncate"
                                title={doc.original_filename}
                              >
                                {doc.original_filename} ({formatFileSize(doc.byte_size)})
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 pt-1">
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={isDocBusy}
                                onClick={() => void handleOpenDoc('kyb_documents', doc.id, false)}
                                className="flex-1 min-h-[32px] text-xs px-2.5 py-1"
                              >
                                {isDocBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ExternalLink className="w-3.5 h-3.5" />
                                )}
                                <span>View</span>
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={isDocBusy}
                                onClick={() => void handleOpenDoc('kyb_documents', doc.id, true)}
                                aria-label={`Download ${doc.original_filename}`}
                                className="min-h-[32px] text-xs px-2.5 py-1"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="p-3 rounded-xl bg-surface-soft border border-line flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink truncate">
                          {sub.original_filename}
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busyDocId === `kyb_submissions-${sub.id}`}
                          onClick={() => void handleOpenDoc('kyb_submissions', sub.id, false)}
                          className="min-h-[32px] text-xs px-2.5 py-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>View</span>
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Review Actions or Decision Summary */}
                {sub.status === 'pending' ? (
                  canReview ? (
                    <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-ink">
                        <ShieldCheck className="w-4 h-4 text-accent" />
                        <span>Compliance review decision</span>
                      </div>
                      <textarea
                        rows={2}
                        value={notesBySub[sub.id] ?? ''}
                        onChange={(e) =>
                          setNotesBySub((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        disabled={isWorking}
                        placeholder="Optional note on approval; required clear feedback if requesting updates (e.g., CAC Status Report must show Active status or signatory ID does not match listed directors)."
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={isWorking}
                          onClick={() => void handleReviewDecision(sub, 'rejected')}
                          className="min-h-[38px] text-xs px-3.5 py-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Request updates</span>
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={isWorking}
                          onClick={() => void handleReviewDecision(sub, 'approved')}
                          className="min-h-[38px] text-xs px-4 py-1.5"
                        >
                          {isWorking ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Saving...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve & verify business</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      Your role has read-only access to KYB submissions. Compliance Officer, Operations Admin, or Owner roles approve or reject submissions.
                    </p>
                  )
                ) : (
                  <div className="p-3 rounded-xl bg-surface-soft border border-line text-xs text-ink-muted space-y-1">
                    <div>
                      Reviewed {sub.reviewed_at ? formatDateTime(sub.reviewed_at) : 'previously'}
                    </div>
                    {sub.review_notes && (
                      <div className="text-ink">Notes: {sub.review_notes}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
