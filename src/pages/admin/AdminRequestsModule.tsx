import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { getSignedDownloadUrl, isSpreadsheetAttachment } from '../../lib/storage.ts';
import { AdminQuoteBuilder } from './AdminQuoteBuilder.tsx';
import { OrderChatPanel } from '../../components/portal/OrderChatPanel.tsx';
import {
  INQUIRY_STATUS_META,
  REQUEST_STATUS_META,
  formatFileSize,
  formatMinorMoney,
  formatSpecLabel,
  summarizeRequestItemsLabel,
} from '../../lib/requestValidation.ts';
import type {
  AttachmentRow,
  OrganizationRow,
  ProfileRow,
  PublicInquiryRow,
  PublicInquiryStatus,
  RequestItemRow,
  RequestRow,
  RequestStatus,
  StaffRow,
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

interface AdminRequestListRow extends RequestRow {
  request_items?: Array<Pick<RequestItemRow, 'quantity' | 'unit' | 'currency'>>;
}

export const AdminQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'requests' | 'inquiries'>('requests');
  const [searchTerm, setSearchTerm] = useState('');
  const [requestStatusFilter, setRequestStatusFilter] = useState<'all' | RequestStatus>('all');
  const [inquiryStatusFilter, setInquiryStatusFilter] = useState<'all' | PublicInquiryStatus>('all');

  // Inline inquiry edit state
  const [expandedInquiryId, setExpandedInquiryId] = useState<string | null>(null);
  const [editInquiryStatus, setEditInquiryStatus] = useState<PublicInquiryStatus>('new');
  const [editInquiryAssignee, setEditInquiryAssignee] = useState<string>('');
  const [editInquiryNotes, setEditInquiryNotes] = useState('');
  const [savingInquiry, setSavingInquiry] = useState(false);
  const [convertingInquiryId, setConvertingInquiryId] = useState<string | null>(null);
  const [inquiryFeedback, setInquiryFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    requestReference?: string;
  } | null>(null);

  const canConvertInquiries = hasAdminPermission(staffRole, 'requests:manage');
  const canUpdateInquiries = canConvertInquiries || staffRole === 'support';

  const requestsQuery = useQuery({
    queryKey: ['admin-requests'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [{ data: reqRows, error: reqErr }, { data: staffRows }, { data: profileRows }] =
        await Promise.all([
          supabase
            .from('requests')
            .select('*, request_items(quantity, unit, currency)')
            .order('created_at', { ascending: false })
            .limit(200),
          supabase.from('staff').select('id, full_name, email, role, is_active').eq('is_active', true),
          supabase.from('profiles').select('id, full_name, email, phone, account_type'),
        ]);

      if (reqErr) throw new Error(reqErr.message);

      const staffById = new Map<string, Pick<StaffRow, 'id' | 'full_name' | 'email' | 'role'>>();
      for (const s of (staffRows as StaffRow[]) ?? []) {
        staffById.set(s.id, s);
      }

      const profileById = new Map<string, Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'phone' | 'account_type'>>();
      const profileByEmail = new Map<string, Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'phone' | 'account_type'>>();
      for (const p of (profileRows as ProfileRow[]) ?? []) {
        profileById.set(p.id, p);
        if (p.email) {
          profileByEmail.set(p.email.trim().toLowerCase(), p);
        }
      }

      return {
        requests: (reqRows as AdminRequestListRow[]) ?? [],
        staffList: (staffRows as StaffRow[]) ?? [],
        staffById,
        profileById,
        profileByEmail,
      };
    },
  });

  const inquiriesQuery = useQuery<{
    inquiries: PublicInquiryRow[];
    convertedRefById: Map<string, string>;
  }>({
    queryKey: ['admin-public-inquiries'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const { data, error } = await supabase
        .from('public_inquiries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) throw new Error(error.message);
      const rows = (data as PublicInquiryRow[]) ?? [];
      const convertedIds = Array.from(
        new Set(
          rows
            .map((r) => r.converted_request_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      );

      const convertedRefById = new Map<string, string>();
      if (convertedIds.length > 0) {
        const { data: linkedRequests } = await supabase
          .from('requests')
          .select('id, reference')
          .in('id', convertedIds);

        for (const lr of (linkedRequests as Array<{ id: string; reference: string }>) ?? []) {
          convertedRefById.set(lr.id, lr.reference);
        }
      }

      return { inquiries: rows, convertedRefById };
    },
  });

  const requests = requestsQuery.data?.requests ?? [];
  const staffList = requestsQuery.data?.staffList ?? [];
  const staffById = requestsQuery.data?.staffById ?? new Map();
  const profileById = requestsQuery.data?.profileById ?? new Map();
  const profileByEmail = requestsQuery.data?.profileByEmail ?? new Map();
  const inquiries = inquiriesQuery.data?.inquiries ?? [];
  const convertedRefById = inquiriesQuery.data?.convertedRefById ?? new Map();

  const q = searchTerm.trim().toLowerCase();

  const filteredRequests = requests.filter((req) => {
    const cust = profileById.get(req.user_id);
    const matchesQ =
      !q ||
      req.reference.toLowerCase().includes(q) ||
      req.title.toLowerCase().includes(q) ||
      req.category.toLowerCase().includes(q) ||
      req.delivery_city.toLowerCase().includes(q) ||
      (cust?.full_name ?? '').toLowerCase().includes(q) ||
      (cust?.email ?? '').toLowerCase().includes(q);
    const matchesStatus = requestStatusFilter === 'all' || req.status === requestStatusFilter;
    return matchesQ && matchesStatus;
  });

  const filteredInquiries = inquiries.filter((inq) => {
    const matchesQ =
      !q ||
      inq.reference.toLowerCase().includes(q) ||
      inq.full_name.toLowerCase().includes(q) ||
      inq.email.toLowerCase().includes(q) ||
      inq.product_name.toLowerCase().includes(q) ||
      inq.delivery_city.toLowerCase().includes(q);
    const matchesStatus = inquiryStatusFilter === 'all' || inq.status === inquiryStatusFilter;
    return matchesQ && matchesStatus;
  });

  const openInquiryEditor = (inq: PublicInquiryRow) => {
    if (expandedInquiryId === inq.id) {
      setExpandedInquiryId(null);
      setInquiryFeedback(null);
      return;
    }
    setExpandedInquiryId(inq.id);
    setEditInquiryStatus(inq.status);
    setEditInquiryAssignee(inq.assigned_staff_id ?? '');
    setEditInquiryNotes(inq.internal_notes ?? '');
    setInquiryFeedback(null);
  };

  const handleSaveInquiry = async (inq: PublicInquiryRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingInquiry(true);
    setInquiryFeedback(null);
    try {
      const { error } = await supabase.rpc('update_public_inquiry', {
        p_inquiry_id: inq.id,
        p_status: editInquiryStatus,
        p_assigned_staff_id: editInquiryAssignee || null,
        p_clear_assignee: !editInquiryAssignee,
        p_internal_notes: editInquiryNotes,
      });

      if (error) {
        setInquiryFeedback({ type: 'error', message: error.message });
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-public-inquiries'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setInquiryFeedback({
        type: 'success',
        message: `Updated ${inq.reference} and recorded in the audit log.`,
      });
    } catch (err) {
      setInquiryFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update inquiry.',
      });
    } finally {
      setSavingInquiry(false);
    }
  };

  const handleConvertInquiry = async (inq: PublicInquiryRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setExpandedInquiryId(inq.id);
    setEditInquiryStatus(inq.status);
    setEditInquiryAssignee(inq.assigned_staff_id ?? '');
    setEditInquiryNotes(inq.internal_notes ?? '');
    setConvertingInquiryId(inq.id);
    setInquiryFeedback(null);
    try {
      const { data, error } = await supabase.rpc('convert_public_inquiry_to_request', {
        p_inquiry_id: inq.id,
      });

      if (error) {
        setInquiryFeedback({ type: 'error', message: error.message });
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      const requestRef = row?.reference as string | undefined;

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-public-inquiries'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);

      setEditInquiryStatus('converted');
      setInquiryFeedback({
        type: 'success',
        message: requestRef
          ? `Converted ${inq.reference} into customer request ${requestRef}.`
          : `Converted ${inq.reference} into a customer portal request.`,
        requestReference: requestRef,
      });
    } catch (err) {
      setInquiryFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to convert this website inquiry.',
      });
    } finally {
      setConvertingInquiryId(null);
    }
  };

  const handleRefreshAll = () => {
    void requestsQuery.refetch();
    void inquiriesQuery.refetch();
  };

  const newInquiryCount = inquiries.filter((i) => i.status === 'new').length;
  const submittedRequestCount = requests.filter((r) => r.status === 'submitted').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Request queue</h1>
          <p className="text-sm text-ink-muted mt-1">
            Review incoming portal sourcing requests and unauthenticated website inquiries.
          </p>
        </div>

        <Button variant="secondary" onClick={handleRefreshAll} className="self-start sm:self-auto">
          <RefreshCw className="w-4 h-4" />
          <span>Refresh queue</span>
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface rounded-xl border border-line p-4 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">New portal requests</span>
          <div className="text-2xl font-bold font-mono text-ink">
            {requestsQuery.isLoading ? '...' : submittedRequestCount}
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-4 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">Total portal requests</span>
          <div className="text-2xl font-bold font-mono text-ink">
            {requestsQuery.isLoading ? '...' : requests.length}
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-4 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">New website inquiries</span>
          <div className="text-2xl font-bold font-mono text-ink">
            {inquiriesQuery.isLoading ? '...' : newInquiryCount}
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="bg-surface rounded-xl border border-line p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-surface-soft p-1 border border-line" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'requests'}
              onClick={() => setActiveTab('requests')}
              className={`px-4 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                activeTab === 'requests'
                  ? 'bg-brand text-brand-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Customer Requests ({requests.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'inquiries'}
              onClick={() => setActiveTab('inquiries')}
              className={`px-4 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                activeTab === 'inquiries'
                  ? 'bg-brand text-brand-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Website Inquiries ({inquiries.length})
            </button>
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                activeTab === 'requests'
                  ? 'Search reference, product, customer, city...'
                  : 'Search inquiry ref, visitor, email, product...'
              }
              className="w-full min-h-[40px] pl-9 pr-3.5 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
            />
          </div>
        </div>

        {activeTab === 'requests' ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['all', 'submitted', 'sourcing', 'quoted', 'accepted', 'closed'] as const).map(
              (status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setRequestStatusFilter(status)}
                  aria-pressed={requestStatusFilter === status}
                  className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
                    requestStatusFilter === status
                      ? 'bg-brand text-brand-ink border-brand'
                      : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
                  }`}
                >
                  {status === 'all' ? 'All statuses' : REQUEST_STATUS_META[status].label}
                </button>
              )
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['all', 'new', 'contacted', 'converted', 'closed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setInquiryStatusFilter(status)}
                aria-pressed={inquiryStatusFilter === status}
                className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
                  inquiryStatusFilter === status
                    ? 'bg-brand text-brand-ink border-brand'
                    : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
                }`}
              >
                {status === 'all' ? 'All statuses' : INQUIRY_STATUS_META[status].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab 1: Customer Requests */}
      {activeTab === 'requests' && (
        <>
          {requestsQuery.isLoading ? (
            <LoadingState label="Loading customer sourcing requests..." />
          ) : requestsQuery.isError ? (
            <ErrorState
              title="Unable to load request queue"
              description={
                requestsQuery.error instanceof Error
                  ? requestsQuery.error.message
                  : 'Please check your staff permissions and try again.'
              }
              onRetry={() => void requestsQuery.refetch()}
            />
          ) : filteredRequests.length === 0 ? (
            <EmptyState
              title={
                requests.length === 0
                  ? 'No customer sourcing requests yet'
                  : 'No requests match your filters'
              }
              description={
                requests.length === 0
                  ? 'When customers submit requests from /app/requests/new, they appear here immediately for assignment and quoting.'
                  : 'Clear the search box or choose All statuses to view every request.'
              }
            />
          ) : (
            <>
              {/* Mobile cards */}
              <div className="md:hidden space-y-3">
                {filteredRequests.map((req) => {
                  const meta = REQUEST_STATUS_META[req.status];
                  const cust = profileById.get(req.user_id);
                  const assignee = req.assigned_staff_id
                    ? staffById.get(req.assigned_staff_id)
                    : null;
                  const qtySummary = req.request_items?.length
                    ? summarizeRequestItemsLabel(req.request_items)
                    : '';
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => navigate(`/admin/requests/${encodeURIComponent(req.reference)}`)}
                      className="w-full text-left bg-surface rounded-xl border border-line p-4 space-y-2.5 hover:border-line-strong"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-ink">{req.reference}</span>
                        <StatusBadge tone={meta.tone} label={meta.label} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-ink">{req.title}</div>
                        <div className="text-xs text-ink-muted">
                          {req.category}
                          {qtySummary ? ` | ${qtySummary}` : ''}
                        </div>
                      </div>
                      <div className="text-xs text-ink-muted">
                        Customer: <span className="text-ink font-medium">{cust?.full_name || cust?.email || 'Account'}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-line text-xs text-ink-muted">
                        <span>
                          {req.delivery_city} | {assignee ? assignee.full_name || assignee.email : 'Unassigned'}
                        </span>
                        <ChevronRight className="w-4 h-4 text-accent" />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block bg-surface rounded-xl border border-line overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                        <th className="py-3 px-4 font-semibold">Reference</th>
                        <th className="py-3 px-4 font-semibold">Product & Category</th>
                        <th className="py-3 px-4 font-semibold">Customer</th>
                        <th className="py-3 px-4 font-semibold">City</th>
                        <th className="py-3 px-4 font-semibold">Assignee</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-4 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-sm">
                      {filteredRequests.map((req) => {
                        const meta = REQUEST_STATUS_META[req.status];
                        const cust = profileById.get(req.user_id);
                        const assignee = req.assigned_staff_id
                          ? staffById.get(req.assigned_staff_id)
                          : null;
                        const qtySummary = req.request_items?.length
                          ? summarizeRequestItemsLabel(req.request_items)
                          : '';
                        return (
                          <tr
                            key={req.id}
                            onClick={() =>
                              navigate(`/admin/requests/${encodeURIComponent(req.reference)}`)
                            }
                            className="hover:bg-surface-soft cursor-pointer transition-colors"
                          >
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="font-mono text-xs font-bold text-ink">
                                {req.reference}
                              </div>
                              <div className="text-[11px] text-ink-muted">
                                {formatDateTime(req.created_at)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-ink">{req.title}</div>
                              <div className="text-xs text-ink-muted">
                                {req.category}
                                {qtySummary ? ` | ${qtySummary}` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="text-xs font-semibold text-ink">
                                {cust?.full_name?.trim() || 'No name yet'}
                              </div>
                              <div className="text-[11px] text-ink-muted font-mono">
                                {cust?.email || req.user_id.slice(0, 8)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-ink-muted whitespace-nowrap">
                              {req.delivery_city}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-ink-muted whitespace-nowrap">
                              {assignee ? assignee.full_name || assignee.email : 'Unassigned'}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusBadge tone={meta.tone} label={meta.label} />
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
                                <span>Open</span>
                                <ChevronRight className="w-4 h-4" />
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Tab 2: Website Inquiries */}
      {activeTab === 'inquiries' && (
        <>
          {inquiriesQuery.isLoading ? (
            <LoadingState label="Loading public website inquiries..." />
          ) : inquiriesQuery.isError ? (
            <ErrorState
              title="Unable to load website inquiries"
              description={
                inquiriesQuery.error instanceof Error
                  ? inquiriesQuery.error.message
                  : 'Unable to load website inquiries right now. Please try again.'
              }
              onRetry={() => void inquiriesQuery.refetch()}
            />
          ) : filteredInquiries.length === 0 ? (
            <EmptyState
              title={
                inquiries.length === 0
                  ? 'No website inquiries yet'
                  : 'No inquiries match your filters'
              }
              description={
                inquiries.length === 0
                  ? 'Submissions from the Quick Inquiry dialog and /contact page will appear here.'
                  : 'Clear the search box or filter to see all inquiries.'
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredInquiries.map((inq) => {
                const meta = INQUIRY_STATUS_META[inq.status];
                const isExpanded = expandedInquiryId === inq.id;
                const assignee = inq.assigned_staff_id
                  ? staffById.get(inq.assigned_staff_id)
                  : null;
                const linkedRequestRef = inq.converted_request_id
                  ? convertedRefById.get(inq.converted_request_id) ?? null
                  : null;
                const matchingCustomerProfile = profileByEmail.get(inq.email.trim().toLowerCase()) ?? null;
                const isConverting = convertingInquiryId === inq.id;

                return (
                  <div
                    key={inq.id}
                    className="bg-surface rounded-xl border border-line overflow-hidden"
                  >
                    <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-ink">
                            {inq.reference}
                          </span>
                          <StatusBadge tone={meta.tone} label={meta.label} />
                          <span className="text-[11px] font-semibold text-ink-muted">
                            {inq.source === 'contact_page' ? 'Contact page' : 'Quick inquiry'}
                          </span>
                          {linkedRequestRef ? (
                            <span className="px-2 py-0.5 rounded-full bg-tint text-accent font-mono text-[11px] font-bold">
                              Linked: {linkedRequestRef}
                            </span>
                          ) : matchingCustomerProfile ? (
                            <span className="px-2 py-0.5 rounded-full status-info border text-[11px] font-semibold">
                              Portal account exists
                            </span>
                          ) : null}
                        </div>

                        <div className="text-base font-bold text-ink">{inq.product_name}</div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5" />
                            <span>{inq.full_name}</span>
                          </span>
                          <a
                            href={`mailto:${inq.email}`}
                            className="inline-flex items-center gap-1 text-accent hover:underline font-mono"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>{inq.email}</span>
                          </a>
                          {inq.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5" />
                              <span>{inq.phone}</span>
                            </span>
                          )}
                          {inq.delivery_city && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              <span>{inq.delivery_city}</span>
                            </span>
                          )}
                        </div>

                        {(inq.quantity_text || inq.preferred_country) && (
                          <div className="text-xs text-ink-muted">
                            {inq.quantity_text && <span>Qty: {inq.quantity_text}</span>}
                            {inq.quantity_text && inq.preferred_country && <span> | </span>}
                            {inq.preferred_country && (
                              <span>Preferred country: {inq.preferred_country}</span>
                            )}
                          </div>
                        )}

                        {inq.notes && (
                          <p className="text-xs sm:text-sm text-ink bg-surface-soft rounded-xl border border-line p-3 mt-2 whitespace-pre-wrap">
                            {inq.notes}
                          </p>
                        )}

                        <div className="text-[11px] text-ink-muted pt-1">
                          Submitted {formatDateTime(inq.created_at)} | Assignee:{' '}
                          {assignee ? assignee.full_name || assignee.email : 'Unassigned'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                        {linkedRequestRef ? (
                          <Button
                            type="button"
                            variant="primary"
                            onClick={() =>
                              navigate(`/admin/requests/${encodeURIComponent(linkedRequestRef)}`)
                            }
                            className="min-h-[38px] text-xs px-3.5 py-2"
                          >
                            <span>Open {linkedRequestRef}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        ) : (
                          canConvertInquiries &&
                          matchingCustomerProfile && (
                            <Button
                              type="button"
                              variant="primary"
                              disabled={isConverting || savingInquiry}
                              onClick={() => void handleConvertInquiry(inq)}
                              className="min-h-[38px] text-xs px-3.5 py-2"
                            >
                              {isConverting ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Converting...</span>
                                </>
                              ) : (
                                <>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                  <span>Convert to Request</span>
                                </>
                              )}
                            </Button>
                          )
                        )}
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => openInquiryEditor(inq)}
                          className="min-h-[38px] text-xs px-3.5 py-2"
                        >
                          <Inbox className="w-3.5 h-3.5" />
                          <span>{isExpanded ? 'Close' : 'Manage'}</span>
                        </Button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-4 sm:px-5 pb-5 pt-4 bg-surface-soft border-t border-line space-y-4">
                        {canUpdateInquiries ? (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label
                                  htmlFor={`inq-status-${inq.id}`}
                                  className="text-xs font-semibold text-ink block mb-1"
                                >
                                  Status
                                </label>
                                <select
                                  id={`inq-status-${inq.id}`}
                                  value={editInquiryStatus}
                                  onChange={(e) =>
                                    setEditInquiryStatus(e.target.value as PublicInquiryStatus)
                                  }
                                  disabled={savingInquiry}
                                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                                >
                                  <option value="new">New</option>
                                  <option value="contacted">Contacted</option>
                                  <option value="converted">Converted to portal request</option>
                                  <option value="closed">Closed</option>
                                </select>
                              </div>
                              <div>
                                <label
                                  htmlFor={`inq-assignee-${inq.id}`}
                                  className="text-xs font-semibold text-ink block mb-1"
                                >
                                  Assigned staff member
                                </label>
                                <select
                                  id={`inq-assignee-${inq.id}`}
                                  value={editInquiryAssignee}
                                  onChange={(e) => setEditInquiryAssignee(e.target.value)}
                                  disabled={savingInquiry}
                                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                                >
                                  <option value="">Unassigned</option>
                                  {staffList.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.full_name || s.email} ({s.role})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor={`inq-notes-internal-${inq.id}`}
                                className="text-xs font-semibold text-ink block mb-1"
                              >
                                Internal staff notes (never shown to visitors)
                              </label>
                              <textarea
                                id={`inq-notes-internal-${inq.id}`}
                                rows={2}
                                value={editInquiryNotes}
                                onChange={(e) => setEditInquiryNotes(e.target.value)}
                                disabled={savingInquiry}
                                placeholder="Record follow-up calls, WhatsApp messages, or next steps."
                                className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                              />
                            </div>

                            {inquiryFeedback && (
                              <div
                                role={inquiryFeedback.type === 'error' ? 'alert' : 'status'}
                                className={`${
                                  inquiryFeedback.type === 'error'
                                    ? 'status-danger'
                                    : 'status-success'
                                } rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2`}
                              >
                                <span>{inquiryFeedback.message}</span>
                                {inquiryFeedback.requestReference && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    className="min-h-[32px] text-xs px-3 py-1"
                                    onClick={() =>
                                      navigate(
                                        `/admin/requests/${encodeURIComponent(
                                          inquiryFeedback.requestReference!
                                        )}`
                                      )
                                    }
                                  >
                                    <span>Open {inquiryFeedback.requestReference}</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <div className="text-xs text-ink-muted">
                                {linkedRequestRef ? (
                                  <span>
                                    Linked to customer request{' '}
                                    <strong className="font-mono text-ink">{linkedRequestRef}</strong>.
                                  </span>
                                ) : matchingCustomerProfile ? (
                                  <span>
                                    Portal account found for{' '}
                                    <strong className="text-ink">
                                      {matchingCustomerProfile.full_name || matchingCustomerProfile.email}
                                    </strong>
                                    . You can convert this into a quotable portal request.
                                  </span>
                                ) : (
                                  <span>
                                    Visitor has not registered yet. Once they sign in with{' '}
                                    <span className="font-mono text-ink">{inq.email}</span>, they will see a one-click banner to import this inquiry.
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {!linkedRequestRef && canConvertInquiries && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={isConverting || savingInquiry}
                                    onClick={() => void handleConvertInquiry(inq)}
                                  >
                                    {isConverting ? (
                                      <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Converting...</span>
                                      </>
                                    ) : (
                                      <>
                                        <ArrowRight className="w-4 h-4" />
                                        <span>Convert to Request</span>
                                      </>
                                    )}
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={savingInquiry || isConverting}
                                  onClick={() => void handleSaveInquiry(inq)}
                                >
                                  {savingInquiry ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      <span>Saving...</span>
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="w-4 h-4" />
                                      <span>Save inquiry update</span>
                                    </>
                                  )}
                                </Button>
                              </div>
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-ink-muted">
                            Your current staff role has read-only visibility on website inquiries.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const AdminRequestDetailPage: React.FC = () => {
  const { reference } = useParams();
  const navigate = useNavigate();
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();

  const canManage = hasAdminPermission(staffRole, 'requests:manage');

  const [triageStatus, setTriageStatus] = useState<RequestStatus>('submitted');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['admin-request-detail', reference],
    enabled: Boolean(reference),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const { data: reqRow, error: reqErr } = await supabase
        .from('requests')
        .select('*')
        .eq('reference', reference ?? '')
        .maybeSingle();

      if (reqErr) throw new Error(reqErr.message);
      if (!reqRow) return null;

      const typedReq = reqRow as RequestRow;

      const [
        { data: items, error: itemsErr },
        { data: attachments, error: attErr },
        { data: customerProfile },
        { data: orgRow },
        { data: activeStaff },
      ] = await Promise.all([
        supabase
          .from('request_items')
          .select('*')
          .eq('request_id', typedReq.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('attachments')
          .select('*')
          .eq('request_id', typedReq.id)
          .order('created_at', { ascending: false }),
        supabase.from('profiles').select('*').eq('id', typedReq.user_id).maybeSingle(),
        typedReq.organization_id
          ? supabase
              .from('organizations')
              .select('*')
              .eq('id', typedReq.organization_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase
          .from('staff')
          .select('*')
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
      ]);

      if (itemsErr) throw new Error(itemsErr.message);
      if (attErr) throw new Error(attErr.message);

      return {
        request: typedReq,
        items: (items as RequestItemRow[]) ?? [],
        attachments: (attachments as AttachmentRow[]) ?? [],
        customerProfile: (customerProfile as ProfileRow | null) ?? null,
        organization: (orgRow as OrganizationRow | null) ?? null,
        activeStaff: (activeStaff as StaffRow[]) ?? [],
      };
    },
  });

  useEffect(() => {
    if (detailQuery.data?.request) {
      setTriageStatus(detailQuery.data.request.status);
      setAssigneeId(detailQuery.data.request.assigned_staff_id ?? '');
    }
  }, [detailQuery.data?.request]);

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailQuery.data?.request) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    setSaveFeedback(null);
    try {
      const req = detailQuery.data.request;
      const sendStatus =
        triageStatus !== req.status && ['submitted', 'sourcing', 'closed'].includes(triageStatus)
          ? triageStatus
          : null;

      const { error } = await supabase.rpc('update_request_triage', {
        p_request_id: req.id,
        p_status: sendStatus,
        p_assigned_staff_id: assigneeId || null,
        p_clear_assignee: !assigneeId,
      });

      if (error) {
        setSaveFeedback({ type: 'error', message: error.message });
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-request-detail', reference] }),
        queryClient.invalidateQueries({ queryKey: ['admin-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setSaveFeedback({
        type: 'success',
        message: 'Triage status and assignment updated and logged.',
      });
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save triage changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAttachment = async (attachment: AttachmentRow, asAttachment: boolean) => {
    setDownloadError(null);
    setDownloadingId(attachment.id);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'attachments',
        recordId: attachment.id,
        asAttachment,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Unable to generate signed link.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  if (detailQuery.isLoading) {
    return <LoadingState label={`Loading request ${reference || ''}...`} />;
  }

  if (detailQuery.isError) {
    return (
      <ErrorState
        title="Unable to load request"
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
        title="Request not found"
        description={`No customer request was found with reference ${reference || 'unknown'}.`}
        actionLabel="Back to request queue"
        onAction={() => navigate('/admin/requests')}
      />
    );
  }

  const { request, items, attachments, customerProfile, organization, activeStaff } =
    detailQuery.data;
  const referenceAttachments = attachments.filter((att) => att.purpose !== 'chat');
  const canReplyMessages = hasAdminPermission(staffRole, 'messages:reply');
  const statusMeta = REQUEST_STATUS_META[request.status];
  const primaryItem = items[0];
  const isMultiItem = items.length > 1;
  const specEntries = Object.entries(primaryItem?.specifications ?? {}).filter(
    ([key, val]) =>
      val !== null &&
      val !== '' &&
      val !== false &&
      !(isMultiItem && key === 'item_notes')
  );

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={() => navigate('/admin/requests')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to request queue</span>
        </button>

        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-ink">{request.reference}</span>
              <span className="text-xs text-ink-muted">| {request.category}</span>
            </div>
            <h1 className="text-2xl font-bold text-ink tracking-tight">{request.title}</h1>
            <p className="text-xs sm:text-sm text-ink-muted">
              Submitted {formatDateTime(request.created_at)}
            </p>
          </div>
          <StatusBadge tone={statusMeta.tone} label={statusMeta.label} />
        </div>
      </div>

      {/* Customer Contact + Staff Triage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Customer details</h2>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Name</span>
              <span className="font-semibold text-ink text-right">
                {customerProfile?.full_name?.trim() || 'Not provided'}
              </span>
            </div>
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Email</span>
              <a
                href={`mailto:${customerProfile?.email ?? ''}`}
                className="font-mono text-xs font-semibold text-accent hover:underline text-right break-all"
              >
                {customerProfile?.email || 'Unknown'}
              </a>
            </div>
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Phone</span>
              <span className="font-medium text-ink text-right">
                {customerProfile?.phone || 'Not provided'}
              </span>
            </div>
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Account type</span>
              <span className="font-semibold text-ink capitalize">
                {customerProfile?.account_type ?? 'individual'}
              </span>
            </div>
            {organization && (
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Organisation</span>
                </span>
                <span className="font-semibold text-ink text-right">{organization.legal_name}</span>
              </div>
            )}
          </div>
        </div>

        <form
          onSubmit={handleSaveTriage}
          className="lg:col-span-7 bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-ink">Staff triage & assignment</h2>

          {canManage ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="triage-status" className="text-xs font-semibold text-ink block mb-1.5">
                    Request status
                  </label>
                  <select
                    id="triage-status"
                    value={triageStatus}
                    onChange={(e) => setTriageStatus(e.target.value as RequestStatus)}
                    disabled={saving || request.status === 'accepted'}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  >
                    <option value="submitted">Submitted</option>
                    <option value="sourcing">Sourcing (checking suppliers & freight)</option>
                    {request.status === 'quoted' && (
                      <option value="quoted">Quote ready (managed by Quote Builder)</option>
                    )}
                    {request.status === 'accepted' && (
                      <option value="accepted">Accepted (converted to order)</option>
                    )}
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="triage-assignee" className="text-xs font-semibold text-ink block mb-1.5">
                    Assigned sourcing agent
                  </label>
                  <select
                    id="triage-assignee"
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    disabled={saving}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  >
                    <option value="">Unassigned</option>
                    {activeStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name || s.email} ({s.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {saveFeedback && (
                <div
                  role={saveFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`${
                    saveFeedback.type === 'error' ? 'status-danger' : 'status-success'
                  } rounded-xl border px-3.5 py-2.5 text-xs`}
                >
                  {saveFeedback.message}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-ink-muted">
                  Moving status to Sourcing automatically notifies the customer. Use the Quote Builder below to send written quotes.
                </p>
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Save triage</span>
                    </>
                  )}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              Your staff role has read-only access to customer requests. Owner, Operations Admin, or Sourcing Agent roles manage assignment and status updates.
            </p>
          )}
        </form>
      </div>

      {/* Product Brief + Attachments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-ink">
            {isMultiItem ? `Requested items (${items.length}) & delivery` : 'Item brief & delivery'}
          </h2>

          {isMultiItem ? (
            <div className="space-y-3">
              <div className="space-y-2">
                {items.map((item, idx) => {
                  const itemNotes =
                    typeof item.specifications?.item_notes === 'string'
                      ? item.specifications.item_notes
                      : '';
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1.5 text-xs sm:text-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="font-bold text-ink">
                          {idx + 1}. {item.item_name}
                        </div>
                        <span className="font-mono font-bold text-ink flex-shrink-0">
                          {item.quantity.toLocaleString('en-US')} {item.unit}
                        </span>
                      </div>
                      {itemNotes && (
                        <p className="text-xs text-ink-muted leading-relaxed">{itemNotes}</p>
                      )}
                      {item.target_unit_price_minor !== null && (
                        <div className="text-xs text-ink-muted">
                          Target unit budget:{' '}
                          <span className="font-mono font-semibold text-ink">
                            {formatMinorMoney(item.target_unit_price_minor, item.currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {primaryItem && (
                <div className="flex justify-between gap-3 pb-2 border-b border-line text-sm">
                  <span className="text-ink-muted">Preferred quote currency</span>
                  <span className="font-mono font-bold text-ink">{primaryItem.currency}</span>
                </div>
              )}
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="space-y-2 text-sm">
                <div className="flex justify-between gap-3 pb-2 border-b border-line">
                  <span className="text-ink-muted">Quantity</span>
                  <span className="font-bold text-ink">
                    {item.unit === 'spreadsheet list'
                      ? 'Excel / CSV item list'
                      : `${item.quantity.toLocaleString('en-US')} ${item.unit}`}
                  </span>
                </div>
                <div className="flex justify-between gap-3 pb-2 border-b border-line">
                  <span className="text-ink-muted">Preferred quote currency</span>
                  <span className="font-mono font-bold text-ink">{item.currency}</span>
                </div>
                {item.target_unit_price_minor !== null && (
                  <div className="flex justify-between gap-3 pb-2 border-b border-line">
                    <span className="text-ink-muted">Target unit budget</span>
                    <span className="font-mono font-bold text-ink">
                      {formatMinorMoney(item.target_unit_price_minor, item.currency)}
                    </span>
                  </div>
                )}
              </div>
            ))
          )}

          <div className="space-y-2 text-sm">
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Delivery city</span>
              <span className="font-semibold text-ink text-right">{request.delivery_city}</span>
            </div>
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Street address</span>
              <span className="font-medium text-ink text-right">
                {request.delivery_address || 'Not provided'}
              </span>
            </div>
            <div className="flex justify-between gap-3 pb-2 border-b border-line">
              <span className="text-ink-muted">Needed by</span>
              <span className="font-medium text-ink text-right">
                {request.target_date || 'Flexible'}
              </span>
            </div>
          </div>

          {specEntries.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Structured specifications
              </div>
              <dl className="space-y-1.5 text-xs sm:text-sm">
                {specEntries.map(([key, val]) => (
                  <div key={key} className="flex justify-between gap-3">
                    <dt className="text-ink-muted">{formatSpecLabel(key)}</dt>
                    <dd className="font-semibold text-ink text-right">
                      {val === true ? 'Yes' : String(val)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {request.description && (
            <div className="pt-2 border-t border-line space-y-1">
              <div className="text-xs font-bold text-ink-muted">Customer notes</div>
              <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {request.description}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Customer reference files ({referenceAttachments.length})
            </h2>
          </div>

          {downloadError && (
            <div role="alert" className="status-danger rounded-xl border px-3.5 py-2.5 text-xs">
              {downloadError}
            </div>
          )}

          {referenceAttachments.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No reference photos, PDFs, or Excel/CSV spreadsheets were attached to this request.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {referenceAttachments.map((att) => {
                const isBusy = downloadingId === att.id;
                const isSheet = isSpreadsheetAttachment(att.original_filename, att.mime_type);
                return (
                  <li
                    key={att.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-surface-soft border border-line text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-ink truncate" title={att.original_filename}>
                          {att.original_filename}
                        </span>
                        {isSheet && (
                          <span className="px-1.5 py-0.5 rounded bg-tint text-accent text-[10px] font-bold flex-shrink-0">
                            Spreadsheet
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {formatFileSize(att.byte_size)} | {isSheet ? 'Excel / CSV file' : att.mime_type}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!isSheet && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOpenAttachment(att, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-ink font-semibold"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" />
                          )}
                          <span>View</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleOpenAttachment(att, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-ink font-semibold"
                        aria-label={`Download ${att.original_filename}`}
                      >
                        {isBusy && isSheet ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        {isSheet && <span>Download</span>}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Live Quote Builder & Version History */}
      <AdminQuoteBuilder
        request={request}
        defaultCurrency={primaryItem?.currency === 'USD' ? 'USD' : 'NGN'}
        onQuoteMutated={async () => {
          await detailQuery.refetch();
        }}
      />

      {/* Realtime Request Conversation */}
      <OrderChatPanel
        requestId={request.id}
        threadReference={request.reference}
        ownerUserId={request.user_id}
        organizationId={request.organization_id}
        isStaffView={true}
        canSend={canReplyMessages}
        heading="Request conversation with customer"
      />
    </div>
  );
};
