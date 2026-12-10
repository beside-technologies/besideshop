import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  MessageSquare,
  Package,
  Plus,
  User,
} from 'lucide-react';
import { RequestsPage, ProcurementRequest } from '../../components/portal/RequestsPage.tsx';
import { ClaimableInquiriesBanner } from '../../components/portal/ClaimableInquiriesBanner.tsx';
import { RequestDetailPage, RequestDetailData } from '../../components/portal/RequestDetailPage.tsx';
import { RequestFormWizard } from '../../components/portal/NewRequestModal.tsx';
import { OrderPaymentPanel } from '../../components/portal/OrderPaymentPanel.tsx';
import { OrderTimelinePanel } from '../../components/portal/OrderTimelinePanel.tsx';
import { OrderChatPanel } from '../../components/portal/OrderChatPanel.tsx';
import { BusinessVerificationModule } from '../../components/portal/BusinessVerificationModule.tsx';
import { ProcurementAnalyticsModule } from '../../components/portal/ProcurementAnalyticsModule.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  buildCustomerOwnershipOrFilter,
  isOwnCustomerRecord,
} from '../../lib/customerScope.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { getOfficialOrderDocumentUrl, getSignedDownloadUrl } from '../../lib/storage.ts';
import {
  MIN_PASSWORD_LENGTH,
  accountSettingsSchema,
  formatAuthError,
  setPasswordSchema,
} from '../../lib/authValidation.ts';
import {
  formatMinorMoney,
  REQUEST_STATUS_META,
  summarizeRequestItemsLabel,
} from '../../lib/requestValidation.ts';
import {
  FullQuote,
  ORDER_STATUS_META,
  PRICING_KIND_LABELS,
  QUOTE_LINE_TYPE_LABELS,
  SHIPPING_MODE_LABELS,
} from '../../lib/quoteValidation.ts';
import { INVOICE_STATUS_META, PAYMENT_STATUS_META } from '../../lib/paymentValidation.ts';
import type {
  AccountType,
  AttachmentRow,
  EvidenceRow,
  InvoiceRow,
  KybStatus,
  MessageRow,
  NotificationRow,
  OrderMilestoneRow,
  OrderRow,
  PaymentRow,
  QuoteLineRow,
  QuoteOptionRow,
  QuoteRow,
  ReceiptRow,
  RequestItemRow,
  RequestRow,
  SampleApprovalRow,
} from '../../lib/database.types.ts';

function kybBadgeProps(status: KybStatus | undefined): {
  tone: 'neutral' | 'warning' | 'success' | 'danger';
  label: string;
} {
  switch (status) {
    case 'verified':
      return { tone: 'success', label: 'Verified business' };
    case 'pending':
      return { tone: 'warning', label: 'Verification under review' };
    case 'rejected':
      return { tone: 'danger', label: 'Verification needs updates' };
    default:
      return { tone: 'neutral', label: 'Not submitted (optional)' };
  }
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

interface RequestWithItems extends RequestRow {
  request_items?: Array<Pick<RequestItemRow, 'quantity' | 'unit' | 'currency'>>;
}

function mapToProcurementRequest(row: RequestWithItems): ProcurementRequest {
  const quantityLabel = summarizeRequestItemsLabel(row.request_items);
  return {
    id: row.id,
    reference: row.reference,
    category: row.category,
    title: row.title,
    specsSummary: row.description,
    destination: row.delivery_city,
    quantityLabel,
    status: row.status,
    createdAt: row.created_at,
  };
}

export const DashboardPage: React.FC = () => {
  const { profile, organization, user } = useAuth();
  const navigate = useNavigate();
  const firstName =
    profile?.full_name?.trim().split(/\s+/)[0] || user?.email?.split('@')[0] || 'there';
  const profileIncomplete = !profile?.full_name?.trim() || !profile?.phone?.trim();

  const summaryQuery = useQuery({
    queryKey: ['customer-dashboard-summary', user?.id, organization?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);

      const [
        { data: recentRows, error: reqErr },
        { data: ownReqIdsRows, error: ownIdsErr },
        { count: openRequestsCount },
        { count: activeOrdersCount },
      ] = await Promise.all([
        supabase
          .from('requests')
          .select('*, request_items(quantity, unit, currency)')
          .or(ownerFilter)
          .order('created_at', { ascending: false })
          .limit(5),
        supabase.from('requests').select('id').or(ownerFilter).limit(500),
        supabase
          .from('requests')
          .select('id', { count: 'exact', head: true })
          .or(ownerFilter)
          .in('status', ['submitted', 'sourcing', 'quoted']),
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .or(ownerFilter)
          .not('status', 'in', '("delivered","cancelled")'),
      ]);

      if (reqErr) throw new Error(reqErr.message);
      if (ownIdsErr) throw new Error(ownIdsErr.message);

      const ownRequestIds = ((ownReqIdsRows as Array<{ id: string }>) ?? []).map((r) => r.id);
      let awaitingQuotesCount = 0;
      if (ownRequestIds.length > 0) {
        const { count } = await supabase
          .from('quotes')
          .select('id', { count: 'exact', head: true })
          .in('request_id', ownRequestIds)
          .eq('status', 'sent')
          .gt('valid_until', new Date().toISOString());
        awaitingQuotesCount = count ?? 0;
      }

      return {
        recentRequests: ((recentRows as RequestWithItems[]) ?? []).map(mapToProcurementRequest),
        openRequestsCount: openRequestsCount ?? 0,
        awaitingQuotesCount,
        activeOrdersCount: activeOrdersCount ?? 0,
      };
    },
  });

  const summary = summaryQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {organization?.legal_name
              ? `Workspace for ${organization.legal_name}. Overview of your sourcing requests, active orders, and recent updates.`
              : 'Overview of your sourcing requests, active orders, and recent updates.'}
          </p>
        </div>
        <LinkButton to="/app/requests/new" variant="primary" className="self-start sm:self-auto">
          <Plus className="w-4 h-4" />
          <span>Start a request</span>
        </LinkButton>
      </div>

      {profileIncomplete && (
        <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-ink">Complete your profile whenever you are ready</div>
            <p className="text-xs text-ink-muted">
              Add your name, phone, delivery city, or an optional sign-in password in Account settings.
            </p>
          </div>
          <LinkButton to="/app/account" variant="secondary" className="min-h-[38px] text-xs px-3.5 py-2">
            Open Account settings
          </LinkButton>
        </div>
      )}

      <ClaimableInquiriesBanner />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Open requests</span>
          <div className="text-2xl font-bold font-mono text-ink">
            {summaryQuery.isLoading ? '...' : summary?.openRequestsCount ?? 0}
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Quotes awaiting decision</span>
          <div className="text-2xl font-bold font-mono text-ink">
            {summaryQuery.isLoading ? '...' : summary?.awaitingQuotesCount ?? 0}
          </div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Active orders</span>
          <div className="text-2xl font-bold font-mono text-ink">
            {summaryQuery.isLoading ? '...' : summary?.activeOrdersCount ?? 0}
          </div>
        </div>
      </div>

      {summaryQuery.isLoading ? (
        <LoadingState label="Loading your recent sourcing activity..." />
      ) : summaryQuery.isError ? (
        <ErrorState
          title="Unable to load workspace activity"
          description={
            summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : 'Please try again.'
          }
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : !summary || summary.recentRequests.length === 0 ? (
        <EmptyState
          title="No sourcing requests yet"
          description="Submit your first sourcing brief for one item, multiple line items, or a bulk Excel/CSV list, plus optional reference photos or PDFs."
          actionNode={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <LinkButton to="/app/requests/new" variant="primary">
                Start a request
              </LinkButton>
              <LinkButton to="/app/account" variant="secondary">
                Review account details
              </LinkButton>
            </div>
          }
        />
      ) : (
        <div className="bg-surface rounded-xl border border-line overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Recent sourcing requests</h2>
            <Link to="/app/requests" className="text-xs font-semibold text-accent hover:underline">
              View all requests
            </Link>
          </div>
          <div className="divide-y divide-line">
            {summary.recentRequests.map((req) => {
              const meta = REQUEST_STATUS_META[req.status];
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => navigate(`/app/requests/${encodeURIComponent(req.reference)}`)}
                  className="w-full text-left px-5 py-4 hover:bg-surface-soft transition-colors flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-ink">{req.reference}</span>
                      <span className="text-xs text-ink-muted">| {req.category}</span>
                    </div>
                    <div className="text-sm font-semibold text-ink truncate">{req.title}</div>
                    <div className="text-xs text-ink-muted">
                      {req.quantityLabel} | {req.destination}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <StatusBadge tone={meta.tone} label={meta.label} />
                    <ChevronRight className="w-4 h-4 text-ink-muted" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const RequestsRoutePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, organization } = useAuth();

  const requestsQuery = useQuery<ProcurementRequest[]>({
    queryKey: ['customer-requests', user?.id, organization?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const { data, error } = await supabase
        .from('requests')
        .select('*, request_items(quantity, unit, currency)')
        .or(ownerFilter)
        .order('created_at', { ascending: false });

      if (error) throw new Error(error.message);
      return ((data as RequestWithItems[]) ?? []).map(mapToProcurementRequest);
    },
  });

  return (
    <div className="space-y-6">
      <ClaimableInquiriesBanner />
      <RequestsPage
        requests={requestsQuery.data ?? []}
        loading={requestsQuery.isLoading}
        errorMessage={
          requestsQuery.isError
            ? requestsQuery.error instanceof Error
              ? requestsQuery.error.message
              : 'Failed to load requests.'
            : null
        }
        onRetry={() => void requestsQuery.refetch()}
        onSelectRequest={(ref) => navigate(`/app/requests/${encodeURIComponent(ref)}`)}
        onNewRequest={() => navigate('/app/requests/new')}
      />
    </div>
  );
};

export const NewRequestPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <Link
          to="/app/requests"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to requests</span>
        </Link>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
          New sourcing request
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Enter one or multiple items directly, or upload an Excel/CSV item list. Your brief and private files are saved directly to your account.
        </p>
      </div>

      <div className="bg-surface rounded-xl border border-line p-5 sm:p-7">
        <RequestFormWizard
          onCancel={() => navigate('/app/requests')}
          onViewRequest={(ref) => navigate(`/app/requests/${encodeURIComponent(ref)}`)}
          onViewAllRequests={() => navigate('/app/requests')}
        />
      </div>
    </div>
  );
};

export const RequestDetailRoutePage: React.FC = () => {
  const navigate = useNavigate();
  const { reference } = useParams();
  const { user, profile, organization, isStaff } = useAuth();
  const queryClient = useQueryClient();

  const detailQuery = useQuery<RequestDetailData | null>({
    queryKey: ['customer-request-detail', user?.id, organization?.id, reference],
    enabled: Boolean(user?.id && reference),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      // Strictly scope Customer Portal to the signed-in user's own requests (never other clients' requests even for staff)
      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const { data: reqRow, error: reqErr } = await supabase
        .from('requests')
        .select('*')
        .eq('reference', reference ?? '')
        .or(ownerFilter)
        .maybeSingle();

      if (reqErr) throw new Error(reqErr.message);
      if (!reqRow) return null;

      const [
        { data: items, error: itemsErr },
        { data: attachments, error: attErr },
        { data: quoteRows, error: quoteErr },
        { data: orderRow },
      ] = await Promise.all([
        supabase
          .from('request_items')
          .select('*')
          .eq('request_id', reqRow.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('attachments')
          .select('*')
          .eq('request_id', reqRow.id)
          .order('created_at', { ascending: false }),
        // Customers only ever see non-draft quotes (enforced by Postgres RLS + explicit filter)
        supabase
          .from('quotes')
          .select('*')
          .eq('request_id', reqRow.id)
          .neq('status', 'draft')
          .order('version_number', { ascending: false }),
        supabase
          .from('orders')
          .select('reference')
          .eq('request_id', reqRow.id)
          .maybeSingle(),
      ]);

      if (itemsErr) throw new Error(itemsErr.message);
      if (attErr) throw new Error(attErr.message);
      if (quoteErr) throw new Error(quoteErr.message);

      const quotes = (quoteRows as QuoteRow[]) ?? [];
      let fullQuotes: FullQuote[] = [];

      if (quotes.length > 0) {
        const quoteIds = quotes.map((q) => q.id);
        const { data: optRows, error: optErr } = await supabase
          .from('quote_options')
          .select('*')
          .in('quote_id', quoteIds)
          .order('created_at', { ascending: true });

        if (optErr) throw new Error(optErr.message);
        const options = (optRows as QuoteOptionRow[]) ?? [];
        const optIds = options.map((o) => o.id);

        let lines: QuoteLineRow[] = [];
        if (optIds.length > 0) {
          const { data: lineRows, error: lineErr } = await supabase
            .from('quote_lines')
            .select('*')
            .in('quote_option_id', optIds)
            .order('sort_order', { ascending: true });
          if (lineErr) throw new Error(lineErr.message);
          lines = (lineRows as QuoteLineRow[]) ?? [];
        }

        const linesByOption = new Map<string, QuoteLineRow[]>();
        for (const l of lines) {
          const list = linesByOption.get(l.quote_option_id) ?? [];
          list.push(l);
          linesByOption.set(l.quote_option_id, list);
        }

        fullQuotes = quotes.map((q) => ({
          ...q,
          options: options
            .filter((o) => o.quote_id === q.id)
            .map((o) => ({
              ...o,
              lines: linesByOption.get(o.id) ?? [],
            })),
        }));
      }

      return {
        request: reqRow as RequestRow,
        items: (items as RequestItemRow[]) ?? [],
        attachments: (attachments as AttachmentRow[]) ?? [],
        quotes: fullQuotes,
        existingOrderReference:
          (orderRow as { reference?: string } | null)?.reference ?? null,
      };
    },
  });

  if (detailQuery.isLoading) {
    return <LoadingState label={`Loading request ${reference || ''}...`} />;
  }

  if (detailQuery.isError) {
    return (
      <ErrorState
        title="Unable to load request details"
        description={
          detailQuery.error instanceof Error ? detailQuery.error.message : 'Please try again.'
        }
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const refreshDetail = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ['customer-request-detail', user?.id, reference],
      }),
      queryClient.invalidateQueries({ queryKey: ['customer-requests', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-dashboard-summary', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-orders', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] }),
    ]);
  };

  if (!detailQuery.data && isStaff && reference) {
    return (
      <div className="max-w-2xl mx-auto bg-surface rounded-xl border border-line p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-ink">Client requests belong in the Admin console</h1>
        <p className="text-sm text-ink-muted">
          The Customer Portal only displays your own personal requests. To inspect or quote client request{' '}
          <span className="font-mono font-bold text-ink">{reference}</span>, open it in the Admin Console. Staff cannot accept or decline quotes on behalf of a client.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <LinkButton to={`/admin/requests/${encodeURIComponent(reference)}`} variant="primary">
            Open in Admin Console
          </LinkButton>
          <Button variant="secondary" onClick={() => navigate('/app/requests')}>
            Back to my requests
          </Button>
        </div>
      </div>
    );
  }

  return (
    <RequestDetailPage
      detail={detailQuery.data ?? null}
      currentUserId={user?.id}
      organizationId={profile?.account_type === 'business' ? organization?.id ?? null : null}
      onBack={() => navigate('/app/requests')}
      onOrderCreated={(orderRef) =>
        navigate(`/app/orders/${encodeURIComponent(orderRef)}`)
      }
      onAttachmentUploaded={refreshDetail}
      onQuoteUpdated={refreshDetail}
    />
  );
};

export const OrdersPage: React.FC = () => {
  const { user, organization } = useAuth();
  const navigate = useNavigate();

  const ordersQuery = useQuery<OrderRow[]>({
    queryKey: ['customer-orders', user?.id, organization?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');
      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .or(ownerFilter)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data as OrderRow[]) ?? [];
    },
  });

  const orders = ordersQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders</h1>
        <p className="text-sm text-ink-muted mt-1">
          Accepted quotes become orders here. Status never shows paid until cleared bank transfer confirmation.
        </p>
      </div>

      {ordersQuery.isLoading ? (
        <LoadingState label="Loading your orders..." />
      ) : ordersQuery.isError ? (
        <ErrorState
          title="Unable to load orders"
          description={
            ordersQuery.error instanceof Error ? ordersQuery.error.message : 'Please try again.'
          }
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Orders appear only after you accept an itemised quote. Payment status updates only after cleared bank transfer confirmation."
          actionNode={
            <LinkButton to="/app/requests" variant="secondary">
              View requests
            </LinkButton>
          }
        />
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => {
            const meta = ORDER_STATUS_META[ord.status];
            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => navigate(`/app/orders/${encodeURIComponent(ord.reference)}`)}
                className="w-full text-left bg-surface rounded-xl border border-line p-5 hover:border-line-strong transition-colors flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Package className="w-4 h-4 text-accent" />
                    <span className="font-mono text-sm font-bold text-ink">{ord.reference}</span>
                    <StatusBadge tone={meta.tone} label={meta.label} />
                  </div>
                  <div className="text-xs text-ink-muted">
                    {SHIPPING_MODE_LABELS[ord.shipping_mode]} | Delivery to {ord.delivery_city} | Created {formatDateTime(ord.created_at)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="font-mono text-base font-bold text-ink">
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

export const OrderDetailPage: React.FC = () => {
  const { reference } = useParams();
  const navigate = useNavigate();
  const { user, organization, isStaff } = useAuth();
  const queryClient = useQueryClient();

  const orderQuery = useQuery({
    queryKey: ['customer-order-detail', user?.id, organization?.id, reference],
    enabled: Boolean(user?.id && reference),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const { data: orderRow, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('reference', reference ?? '')
        .or(ownerFilter)
        .maybeSingle();

      if (ordErr) throw new Error(ordErr.message);
      if (!orderRow) return null;

      const [
        { data: milestones },
        { data: evidence },
        { data: sampleApprovals },
        { data: invoices },
        { data: payments },
        { data: receipts },
      ] = await Promise.all([
        supabase
          .from('order_milestones')
          .select('*')
          .eq('order_id', orderRow.id)
          .order('occurred_at', { ascending: true }),
        supabase
          .from('evidence')
          .select('*')
          .eq('order_id', orderRow.id)
          .order('captured_at', { ascending: false }),
        supabase
          .from('sample_approvals')
          .select('*')
          .eq('order_id', orderRow.id)
          .order('round_number', { ascending: false }),
        supabase
          .from('invoices')
          .select('*')
          .eq('order_id', orderRow.id)
          .neq('status', 'void')
          .order('created_at', { ascending: false })
          .limit(1),
        supabase
          .from('payments')
          .select('*')
          .eq('order_id', orderRow.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('receipts')
          .select('*')
          .eq('order_id', orderRow.id)
          .order('issued_at', { ascending: false }),
      ]);

      return {
        order: orderRow as OrderRow,
        milestones: (milestones as OrderMilestoneRow[]) ?? [],
        evidence: (evidence as EvidenceRow[]) ?? [],
        sampleApprovals: (sampleApprovals as SampleApprovalRow[]) ?? [],
        invoice: ((invoices as InvoiceRow[]) ?? [])[0] ?? null,
        payments: (payments as PaymentRow[]) ?? [],
        receipts: (receipts as ReceiptRow[]) ?? [],
      };
    },
  });

  const liveOrderId = orderQuery.data?.order.id;

  useEffect(() => {
    if (!liveOrderId || !user?.id) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const invalidate = () => {
      void queryClient.invalidateQueries({
        queryKey: ['customer-order-detail', user.id, reference],
      });
      void queryClient.invalidateQueries({ queryKey: ['customer-orders', user.id] });
    };

    const channel = supabase
      .channel(`customer-order-live-${liveOrderId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${liveOrderId}` },
        invalidate
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'order_milestones',
          filter: `order_id=eq.${liveOrderId}`,
        },
        invalidate
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'evidence', filter: `order_id=eq.${liveOrderId}` },
        invalidate
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sample_approvals',
          filter: `order_id=eq.${liveOrderId}`,
        },
        invalidate
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [liveOrderId, user?.id, reference, queryClient]);

  if (orderQuery.isLoading) {
    return <LoadingState label={`Loading order ${reference || ''}...`} />;
  }

  if (orderQuery.isError) {
    return (
      <ErrorState
        title="Unable to load order"
        description={
          orderQuery.error instanceof Error ? orderQuery.error.message : 'Please try again.'
        }
        onRetry={() => void orderQuery.refetch()}
      />
    );
  }

  if (!orderQuery.data) {
    if (isStaff && reference) {
      return (
        <div className="max-w-2xl mx-auto bg-surface rounded-xl border border-line p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-ink">Client orders belong in the Admin console</h1>
          <p className="text-sm text-ink-muted">
            The Customer Portal only shows your own personal orders. To manage client order{' '}
            <span className="font-mono font-bold text-ink">{reference}</span>, open it inside the Admin Console.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <LinkButton to={`/admin/orders/${encodeURIComponent(reference)}`} variant="primary">
              Open in Admin Console
            </LinkButton>
            <LinkButton to="/app/orders" variant="secondary">
              Back to my orders
            </LinkButton>
          </div>
        </div>
      );
    }

    return (
      <EmptyState
        title="Order not found"
        description={`No order record found for reference ${reference || 'unknown'}.`}
        actionNode={
          <LinkButton to="/app/orders" variant="primary">
            Back to orders
          </LinkButton>
        }
      />
    );
  }

  const { order, milestones, evidence, sampleApprovals, invoice, payments, receipts } =
    orderQuery.data;
  const meta = ORDER_STATUS_META[order.status];
  const canActAsCustomer = isOwnCustomerRecord(order, user?.id, organization?.id);

  const handleRefreshOrder = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ['customer-order-detail', user?.id, reference],
      }),
      queryClient.invalidateQueries({ queryKey: ['customer-orders', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-requests', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-payments-hub', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-dashboard-summary', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-notifications-unread', user?.id] }),
    ]);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <Link
          to="/app/orders"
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
              {SHIPPING_MODE_LABELS[order.shipping_mode]} | Delivery to {order.delivery_city}
              {order.delivery_address ? ` (${order.delivery_address})` : ''}
            </p>
          </div>
          <StatusBadge tone={meta.tone} label={meta.label} />
        </div>
      </div>

      {/* Live Visual Timeline, Sample Approval, Dated Evidence & One-Tap Reorder */}
      <OrderTimelinePanel
        order={order}
        milestones={milestones}
        evidence={evidence}
        sampleApprovals={sampleApprovals}
        canActAsCustomer={canActAsCustomer}
        onOrderMutated={handleRefreshOrder}
        onReorderCreated={
          canActAsCustomer
            ? (newRef) => navigate(`/app/requests/${encodeURIComponent(newRef)}`)
            : undefined
        }
      />

      {/* Live Official Invoice, Bank Transfer Proof Upload, and Official Receipts */}
      <OrderPaymentPanel
        order={order}
        invoice={invoice}
        payments={payments}
        receipts={receipts}
        canActAsCustomer={canActAsCustomer}
        onPaymentSubmitted={handleRefreshOrder}
      />

      {/* Realtime Order Conversation */}
      <OrderChatPanel
        orderId={order.id}
        threadReference={order.reference}
        ownerUserId={order.user_id}
        organizationId={order.organization_id}
        isStaffView={false}
        canSend={canActAsCustomer}
        heading="Order messages"
      />

      {/* Frozen Accepted Quote Snapshot */}
      <div className="bg-surface rounded-xl border border-line overflow-hidden">
        <div className="p-5 border-b border-line flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Accepted quotation snapshot</h2>
          <span className="font-mono text-sm font-bold text-ink">
            {formatMinorMoney(order.snapshot_total_minor, order.currency)}
          </span>
        </div>
        <div className="divide-y divide-line">
          {(order.snapshot_lines ?? []).map((line, idx) => {
            const kindMeta = PRICING_KIND_LABELS[line.pricing_kind];
            return (
              <div
                key={`${line.label}-${idx}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{line.label}</span>
                    <StatusBadge tone={kindMeta.tone} label={kindMeta.label} />
                  </div>
                  <div className="text-xs text-ink-muted">
                    {QUOTE_LINE_TYPE_LABELS[line.line_type]}
                    {line.notes ? ` | ${line.notes}` : ''}
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-ink">
                  {formatMinorMoney(line.amount_minor, line.currency)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const PaymentsPage: React.FC = () => {
  const { user, organization } = useAuth();
  const [tab, setTab] = useState<'invoices' | 'payments' | 'receipts'>('invoices');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const hubQuery = useQuery({
    queryKey: ['customer-payments-hub', user?.id, organization?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const { data: orders, error: ordErr } = await supabase
        .from('orders')
        .select('id, reference, status, currency, snapshot_total_minor')
        .or(ownerFilter);

      if (ordErr) throw new Error(ordErr.message);

      const ownOrders = (orders as Array<{ id: string; reference: string }>) ?? [];
      const ownOrderIds = ownOrders.map((o) => o.id);
      const orderRefById = new Map<string, string>();
      for (const o of ownOrders) {
        orderRefById.set(o.id, o.reference);
      }

      if (ownOrderIds.length === 0) {
        return {
          orderRefById,
          invoices: [] as InvoiceRow[],
          payments: [] as PaymentRow[],
          receipts: [] as ReceiptRow[],
        };
      }

      const [
        { data: invoices, error: invErr },
        { data: payments, error: payErr },
        { data: receipts, error: recErr },
      ] = await Promise.all([
        supabase
          .from('invoices')
          .select('*')
          .in('order_id', ownOrderIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .in('order_id', ownOrderIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('receipts')
          .select('*')
          .in('order_id', ownOrderIds)
          .order('issued_at', { ascending: false }),
      ]);

      if (invErr) throw new Error(invErr.message);
      if (payErr) throw new Error(payErr.message);
      if (recErr) throw new Error(recErr.message);

      return {
        orderRefById,
        invoices: (invoices as InvoiceRow[]) ?? [],
        payments: (payments as PaymentRow[]) ?? [],
        receipts: (receipts as ReceiptRow[]) ?? [],
      };
    },
  });

  const handleOpenDoc = async (kind: 'invoice' | 'receipt', id: string) => {
    setActionError(null);
    setBusyId(`${kind}-${id}`);
    try {
      const { url } = await getOfficialOrderDocumentUrl({ kind, recordId: id, asAttachment: true });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Unable to download ${kind} PDF.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenProof = async (paymentId: string) => {
    setActionError(null);
    setBusyId(`proof-${paymentId}`);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'payments',
        recordId: paymentId,
        asAttachment: false,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to open transfer proof.');
    } finally {
      setBusyId(null);
    }
  };

  const invoices = hubQuery.data?.invoices ?? [];
  const payments = hubQuery.data?.payments ?? [];
  const receipts = hubQuery.data?.receipts ?? [];
  const orderRefById = hubQuery.data?.orderRefById ?? new Map<string, string>();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
          Payments, Invoices & Receipts
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Official server invoices, uploaded bank transfer proofs, and confirmed receipts across your orders.
        </p>
      </div>

      <div className="inline-flex flex-wrap rounded-xl bg-surface p-1 border border-line" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'invoices'}
          onClick={() => setTab('invoices')}
          className={`px-4 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
            tab === 'invoices' ? 'bg-brand text-brand-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Invoices ({invoices.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'payments'}
          onClick={() => setTab('payments')}
          className={`px-4 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
            tab === 'payments' ? 'bg-brand text-brand-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Payment Proofs ({payments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'receipts'}
          onClick={() => setTab('receipts')}
          className={`px-4 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
            tab === 'receipts' ? 'bg-brand text-brand-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Official Receipts ({receipts.length})
        </button>
      </div>

      {actionError && (
        <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
          {actionError}
        </div>
      )}

      {hubQuery.isLoading ? (
        <LoadingState label="Loading invoices, payments, and receipts..." />
      ) : hubQuery.isError ? (
        <ErrorState
          title="Unable to load payment records"
          description={
            hubQuery.error instanceof Error ? hubQuery.error.message : 'Please try again.'
          }
          onRetry={() => void hubQuery.refetch()}
        />
      ) : tab === 'invoices' ? (
        invoices.length === 0 ? (
          <EmptyState
            title="No official invoices yet"
            description="Invoices are issued automatically when you accept a written quote."
            actionNode={
              <LinkButton to="/app/requests" variant="secondary">
                View requests
              </LinkButton>
            }
          />
        ) : (
          <div className="space-y-3">
            {invoices.map((inv) => {
              const orderRef = orderRefById.get(inv.order_id);
              const invMeta = INVOICE_STATUS_META[inv.status];
              return (
                <div
                  key={inv.id}
                  className="bg-surface rounded-xl border border-line p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {inv.invoice_number}
                      </span>
                      <StatusBadge tone={invMeta.tone} label={invMeta.label} />
                    </div>
                    <div className="text-xs text-ink-muted">
                      Order {orderRef || inv.payment_reference} | {inv.bank_name || 'Bank pending'} | Issued {formatDateTime(inv.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-ink">
                      {formatMinorMoney(inv.total_minor, inv.currency)}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyId === `invoice-${inv.id}`}
                      onClick={() => void handleOpenDoc('invoice', inv.id)}
                      className="min-h-[36px] text-xs px-3 py-1.5"
                    >
                      {busyId === `invoice-${inv.id}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>PDF</span>
                    </Button>
                    {orderRef && (
                      <LinkButton
                        to={`/app/orders/${encodeURIComponent(orderRef)}`}
                        variant="primary"
                        className="min-h-[36px] text-xs px-3 py-1.5"
                      >
                        Open order
                      </LinkButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'payments' ? (
        payments.length === 0 ? (
          <EmptyState
            title="No payment proofs uploaded yet"
            description="Open an accepted order to view official bank transfer details and upload your proof of transfer."
            actionNode={
              <LinkButton to="/app/orders" variant="secondary">
                View orders
              </LinkButton>
            }
          />
        ) : (
          <div className="space-y-3">
            {payments.map((pay) => {
              const orderRef = orderRefById.get(pay.order_id);
              const pMeta = PAYMENT_STATUS_META[pay.status];
              return (
                <div
                  key={pay.id}
                  className="bg-surface rounded-xl border border-line p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {formatMinorMoney(pay.submitted_amount_minor, pay.currency)}
                      </span>
                      <StatusBadge tone={pMeta.tone} label={pMeta.label} />
                    </div>
                    <div className="text-xs text-ink-muted">
                      Order {orderRef || pay.order_id.slice(0, 8)} | Ref {pay.transfer_reference || 'N/A'} | Uploaded {formatDateTime(pay.created_at)}
                    </div>
                    {pay.review_notes && (
                      <div className="text-xs text-ink-muted">Finance note: {pay.review_notes}</div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {pay.proof_cloudinary_public_id && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyId === `proof-${pay.id}`}
                        onClick={() => void handleOpenProof(pay.id)}
                        className="min-h-[36px] text-xs px-3 py-1.5"
                      >
                        {busyId === `proof-${pay.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="w-3.5 h-3.5" />
                        )}
                        <span>Proof</span>
                      </Button>
                    )}
                    {orderRef && (
                      <LinkButton
                        to={`/app/orders/${encodeURIComponent(orderRef)}`}
                        variant="secondary"
                        className="min-h-[36px] text-xs px-3 py-1.5"
                      >
                        Open order
                      </LinkButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : receipts.length === 0 ? (
        <EmptyState
          title="No official receipts issued yet"
          description="Receipts are generated strictly after BesideShop Finance verifies cleared bank funds."
        />
      ) : (
        <div className="space-y-3">
          {receipts.map((rec) => {
            const orderRef = orderRefById.get(rec.order_id);
            return (
              <div
                key={rec.id}
                className="bg-surface rounded-xl border border-line p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink">
                      {rec.receipt_number}
                    </span>
                    <StatusBadge tone="success" label="Verified receipt" />
                  </div>
                  <div className="text-xs text-ink-muted">
                    Order {orderRef || rec.order_id.slice(0, 8)} | Issued {formatDateTime(rec.issued_at)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-ink">
                    {formatMinorMoney(rec.amount_minor, rec.currency)}
                  </span>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busyId === `receipt-${rec.id}`}
                    onClick={() => void handleOpenDoc('receipt', rec.id)}
                    className="min-h-[36px] text-xs px-3 py-1.5"
                  >
                    {busyId === `receipt-${rec.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    <span>Download Receipt PDF</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface InboxThread {
  key: string;
  kind: 'order' | 'request';
  id: string;
  reference: string;
  title: string;
  subtitle: string;
  ownerUserId: string;
  organizationId: string | null;
  detailPath: string;
  lastActivityAt: string;
  lastPreview: string | null;
  messageCount: number;
}

export const MessagesPage: React.FC = () => {
  const { user, organization } = useAuth();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const inboxQuery = useQuery<InboxThread[]>({
    queryKey: ['customer-messages-inbox', user?.id, organization?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) throw new Error('Supabase connection is not configured.');

      const ownerFilter = buildCustomerOwnershipOrFilter(user.id, organization?.id);
      const [{ data: orders, error: ordErr }, { data: requests, error: reqErr }] =
        await Promise.all([
          supabase
            .from('orders')
            .select('*')
            .or(ownerFilter)
            .order('created_at', { ascending: false })
            .limit(50),
          supabase
            .from('requests')
            .select('*')
            .or(ownerFilter)
            .order('created_at', { ascending: false })
            .limit(50),
        ]);

      if (ordErr) throw new Error(ordErr.message);
      if (reqErr) throw new Error(reqErr.message);

      const ownOrders = (orders as OrderRow[]) ?? [];
      const ownRequests = (requests as RequestRow[]) ?? [];
      const ownOrderIds = ownOrders.map((o) => o.id);
      const ownRequestIds = ownRequests.map((r) => r.id);

      const [orderMsgsRes, requestMsgsRes] = await Promise.all([
        ownOrderIds.length > 0
          ? supabase
              .from('messages')
              .select('*')
              .in('order_id', ownOrderIds)
              .order('created_at', { ascending: false })
              .limit(300)
          : Promise.resolve({ data: [], error: null }),
        ownRequestIds.length > 0
          ? supabase
              .from('messages')
              .select('*')
              .in('request_id', ownRequestIds)
              .order('created_at', { ascending: false })
              .limit(300)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (orderMsgsRes.error) throw new Error(orderMsgsRes.error.message);
      if (requestMsgsRes.error) throw new Error(requestMsgsRes.error.message);

      const messages: MessageRow[] = [
        ...((orderMsgsRes.data as MessageRow[]) ?? []),
        ...((requestMsgsRes.data as MessageRow[]) ?? []),
      ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

      const latestByOrder = new Map<string, { last: MessageRow; count: number }>();
      const latestByRequest = new Map<string, { last: MessageRow; count: number }>();

      for (const m of (messages as MessageRow[]) ?? []) {
        if (m.order_id) {
          const existing = latestByOrder.get(m.order_id);
          if (!existing) {
            latestByOrder.set(m.order_id, { last: m, count: 1 });
          } else {
            existing.count += 1;
          }
        } else if (m.request_id) {
          const existing = latestByRequest.get(m.request_id);
          if (!existing) {
            latestByRequest.set(m.request_id, { last: m, count: 1 });
          } else {
            existing.count += 1;
          }
        }
      }

      const threads: InboxThread[] = [];

      for (const ord of (orders as OrderRow[]) ?? []) {
        const stats = latestByOrder.get(ord.id);
        threads.push({
          key: `order:${ord.id}`,
          kind: 'order',
          id: ord.id,
          reference: ord.reference,
          title: `Order ${ord.reference}`,
          subtitle: `${ORDER_STATUS_META[ord.status].label} | ${ord.delivery_city}`,
          ownerUserId: ord.user_id,
          organizationId: ord.organization_id,
          detailPath: `/app/orders/${encodeURIComponent(ord.reference)}`,
          lastActivityAt: stats?.last.created_at ?? ord.created_at,
          lastPreview: stats?.last.body ?? null,
          messageCount: stats?.count ?? 0,
        });
      }

      for (const req of (requests as RequestRow[]) ?? []) {
        const stats = latestByRequest.get(req.id);
        threads.push({
          key: `request:${req.id}`,
          kind: 'request',
          id: req.id,
          reference: req.reference,
          title: req.title,
          subtitle: `${REQUEST_STATUS_META[req.status].label} | ${req.delivery_city}`,
          ownerUserId: req.user_id,
          organizationId: req.organization_id,
          detailPath: `/app/requests/${encodeURIComponent(req.reference)}`,
          lastActivityAt: stats?.last.created_at ?? req.created_at,
          lastPreview: stats?.last.body ?? null,
          messageCount: stats?.count ?? 0,
        });
      }

      threads.sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt));
      return threads;
    },
  });

  const threads = inboxQuery.data ?? [];
  const activeThread = threads.find((t) => t.key === selectedKey) ?? threads[0] ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Messages</h1>
        <p className="text-sm text-ink-muted mt-1">
          Real-time conversations tied directly to your sourcing requests and active orders.
        </p>
      </div>

      {inboxQuery.isLoading ? (
        <LoadingState label="Loading your conversations..." />
      ) : inboxQuery.isError ? (
        <ErrorState
          title="Unable to load messages"
          description={
            inboxQuery.error instanceof Error ? inboxQuery.error.message : 'Please try again.'
          }
          onRetry={() => void inboxQuery.refetch()}
        />
      ) : threads.length === 0 ? (
        <EmptyState
          title="No conversations yet"
          description="Submit a sourcing request to start a direct conversation thread with our sourcing team."
          actionNode={
            <LinkButton to="/app/requests/new" variant="primary">
              Start a request
            </LinkButton>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Thread Selector */}
          <div className="lg:col-span-4 bg-surface rounded-xl border border-line overflow-hidden">
            <div className="px-4 py-3 border-b border-line text-xs font-bold text-ink-muted">
              Threads ({threads.length})
            </div>
            <div className="divide-y divide-line max-h-[540px] overflow-y-auto">
              {threads.map((t) => {
                const isSelected = activeThread?.key === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSelectedKey(t.key)}
                    className={`w-full text-left p-4 transition-colors space-y-1 ${
                      isSelected ? 'bg-tint/50' : 'hover:bg-surface-soft'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-ink">
                        {t.kind === 'order' ? (
                          <Package className="w-3.5 h-3.5 text-accent" />
                        ) : (
                          <ClipboardList className="w-3.5 h-3.5 text-accent" />
                        )}
                        <span>{t.reference}</span>
                      </span>
                      {t.messageCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted">
                          <MessageSquare className="w-3 h-3" />
                          <span>{t.messageCount}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-ink truncate">{t.title}</div>
                    <div className="text-[11px] text-ink-muted truncate">{t.subtitle}</div>
                    {t.lastPreview && (
                      <p className="text-xs text-ink-muted line-clamp-1 pt-0.5">{t.lastPreview}</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Conversation */}
          <div className="lg:col-span-8 space-y-3">
            {activeThread && (
              <>
                <div className="bg-surface rounded-xl border border-line px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-ink">{activeThread.title}</span>
                    <span className="text-ink-muted"> | {activeThread.subtitle}</span>
                  </div>
                  <Link
                    to={activeThread.detailPath}
                    className="font-semibold text-accent hover:underline flex-shrink-0"
                  >
                    Open full {activeThread.kind}
                  </Link>
                </div>

                <OrderChatPanel
                  key={activeThread.key}
                  orderId={activeThread.kind === 'order' ? activeThread.id : null}
                  requestId={activeThread.kind === 'request' ? activeThread.id : null}
                  threadReference={activeThread.reference}
                  ownerUserId={activeThread.ownerUserId}
                  organizationId={activeThread.organizationId}
                  isStaffView={false}
                  heading={`Conversation on ${activeThread.reference}`}
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [markingAll, setMarkingAll] = useState(false);

  const notifQuery = useQuery<NotificationRow[]>({
    queryKey: ['customer-notifications', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user?.id ?? '')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data as NotificationRow[]) ?? [];
    },
  });

  const notifications = notifQuery.data ?? [];
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const markRead = async (id: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] }),
      queryClient.invalidateQueries({ queryKey: ['customer-notifications-unread', user?.id] }),
    ]);
  };

  const markAllRead = async () => {
    if (!user || unreadCount === 0) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setMarkingAll(true);
    try {
      await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .is('read_at', null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['customer-notifications-unread', user?.id] }),
      ]);
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Notifications</h1>
          <p className="text-sm text-ink-muted mt-1">
            Request updates, quote alerts, payment confirmations, and delivery milestones.
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            variant="secondary"
            disabled={markingAll}
            onClick={() => void markAllRead()}
          >
            <Check className="w-4 h-4" />
            <span>Mark all read ({unreadCount})</span>
          </Button>
        )}
      </div>

      {notifQuery.isLoading ? (
        <LoadingState label="Loading notifications..." />
      ) : notifQuery.isError ? (
        <ErrorState
          title="Unable to load notifications"
          description={
            notifQuery.error instanceof Error ? notifQuery.error.message : 'Please try again.'
          }
          onRetry={() => void notifQuery.refetch()}
        />
      ) : notifications.length === 0 ? (
        <EmptyState
          title="You are all caught up"
          description="No notifications have been recorded for this workspace yet."
        />
      ) : (
        <div className="bg-surface rounded-xl border border-line divide-y divide-line overflow-hidden">
          {notifications.map((n) => {
            const isUnread = !n.read_at;
            return (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                  isUnread ? 'bg-tint/40' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Bell className="w-4 h-4 text-accent flex-shrink-0 mt-1" />
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{n.title}</span>
                      {isUnread && <StatusBadge tone="info" label="Unread" />}
                    </div>
                    <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{n.body}</p>
                    <div className="text-[11px] text-ink-muted">{formatDateTime(n.created_at)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                  {n.link_path && (
                    <LinkButton
                      to={n.link_path}
                      variant="secondary"
                      className="min-h-[36px] text-xs px-3 py-1.5"
                      onClick={() => {
                        if (isUnread) void markRead(n.id);
                      }}
                    >
                      Open
                    </LinkButton>
                  )}
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => void markRead(n.id)}
                      className="text-xs font-semibold text-ink-muted hover:text-ink px-2 py-1.5"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AccountPage: React.FC = () => {
  const { user, profile, organization, refreshAccountData } = useAuth();

  const [accountType, setAccountType] = useState<AccountType>(profile?.account_type ?? 'individual');
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [whatsappPhone, setWhatsappPhone] = useState(profile?.whatsapp_phone ?? '');
  const [defaultCity, setDefaultCity] = useState(profile?.default_city ?? '');
  const [defaultAddress, setDefaultAddress] = useState(profile?.default_address ?? '');
  const [businessLegalName, setBusinessLegalName] = useState(organization?.legal_name ?? '');
  const [businessTradingName, setBusinessTradingName] = useState(organization?.trading_name ?? '');
  const [billingAddress, setBillingAddress] = useState(organization?.billing_address ?? '');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setAccountType(profile.account_type);
      setFullName(profile.full_name ?? '');
      setPhone(profile.phone ?? '');
      setWhatsappPhone(profile.whatsapp_phone ?? '');
      setDefaultCity(profile.default_city ?? '');
      setDefaultAddress(profile.default_address ?? '');
    }
    if (organization) {
      setBusinessLegalName(organization.legal_name ?? '');
      setBusinessTradingName(organization.trading_name ?? '');
      setBillingAddress(organization.billing_address ?? '');
    }
  }, [profile, organization]);

  const kybBadge = kybBadgeProps(organization?.kyb_status);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!user) return;

    const parsed = accountSettingsSchema.safeParse({
      accountType,
      fullName,
      phone,
      whatsappPhone,
      defaultCity,
      defaultAddress,
      businessLegalName,
      businessTradingName,
      billingAddress,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Supabase connection is not configured.');
      return;
    }

    setSaving(true);
    try {
      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email ?? profile?.email ?? '',
            full_name: parsed.data.fullName || '',
            phone: parsed.data.phone || null,
            whatsapp_phone: parsed.data.whatsappPhone || parsed.data.phone || null,
            account_type: parsed.data.accountType,
            default_city: parsed.data.defaultCity || null,
            default_address: parsed.data.defaultAddress || null,
            onboarding_completed_at: profile?.onboarding_completed_at ?? new Date().toISOString(),
          },
          { onConflict: 'id' }
        );

      if (profileErr) {
        setErrorMessage(profileErr.message);
        return;
      }

      if (parsed.data.accountType === 'business' && parsed.data.businessLegalName) {
        if (organization) {
          const { error: orgErr } = await supabase
            .from('organizations')
            .update({
              legal_name: parsed.data.businessLegalName,
              trading_name: parsed.data.businessTradingName || null,
              billing_address: parsed.data.billingAddress || null,
            })
            .eq('id', organization.id);

          if (orgErr) {
            setErrorMessage(orgErr.message);
            return;
          }
        } else {
          const { error: orgErr } = await supabase.from('organizations').insert({
            owner_user_id: user.id,
            legal_name: parsed.data.businessLegalName,
            trading_name: parsed.data.businessTradingName || null,
            billing_address: parsed.data.billingAddress || null,
          });

          if (orgErr) {
            setErrorMessage(orgErr.message);
            return;
          }
        }
      }

      await refreshAccountData();
      setSuccessMessage('Account details saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    const parsed = setPasswordSchema.safeParse({
      password: newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message ?? 'Please check your password fields.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setPasswordError('Supabase connection is not configured.');
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });

      if (error) {
        setPasswordError(formatAuthError(error));
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(
        'Password saved. You can now sign in with either your password or a 6-digit email code.'
      );
    } catch (err) {
      setPasswordError(formatAuthError(err));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Account</h1>
        <p className="text-sm text-ink-muted mt-1">
          Manage your profile, default delivery details, optional business information, and sign-in password.
        </p>
      </div>

      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-ink-muted">Verified sign-in email</div>
          <div className="text-sm sm:text-base font-bold text-ink font-mono">{user?.email}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone={accountType === 'business' ? 'info' : 'neutral'}
            label={accountType === 'business' ? 'Business account' : 'Individual account'}
          />
          {accountType === 'business' && (
            <StatusBadge tone={kybBadge.tone} label={kybBadge.label} />
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-5" noValidate>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">Account type</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setAccountType('individual')}
              aria-pressed={accountType === 'individual'}
              className={`text-left p-4 rounded-xl border transition-colors flex items-center gap-3 ${
                accountType === 'individual'
                  ? 'border-brand bg-tint text-ink'
                  : 'border-line bg-surface-soft text-ink-muted hover:text-ink'
              }`}
            >
              <User className="w-4 h-4 text-accent flex-shrink-0" />
              <div>
                <div className="text-sm font-bold text-ink">Individual</div>
                <div className="text-xs text-ink-muted">Personal or solo sourcing</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setAccountType('business')}
              aria-pressed={accountType === 'business'}
              className={`text-left p-4 rounded-xl border transition-colors flex items-center gap-3 ${
                accountType === 'business'
                  ? 'border-brand bg-tint text-ink'
                  : 'border-line bg-surface-soft text-ink-muted hover:text-ink'
              }`}
            >
              <Building2 className="w-4 h-4 text-accent flex-shrink-0" />
              <div>
                <div className="text-sm font-bold text-ink">Business</div>
                <div className="text-xs text-ink-muted">Company sourcing and invoicing</div>
              </div>
            </button>
          </div>
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="acct-full-name" className="block text-sm font-semibold text-ink">
              Full name
            </label>
            <input
              id="acct-full-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Adaeze Okafor"
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="acct-phone" className="block text-sm font-semibold text-ink">
              Phone number
            </label>
            <input
              id="acct-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+234 803 000 0000"
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="acct-whatsapp" className="block text-sm font-semibold text-ink">
              WhatsApp number
            </label>
            <input
              id="acct-whatsapp"
              type="tel"
              value={whatsappPhone}
              onChange={(e) => setWhatsappPhone(e.target.value)}
              placeholder="Same as phone if blank"
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="acct-city" className="block text-sm font-semibold text-ink">
              Default delivery city
            </label>
            <input
              id="acct-city"
              type="text"
              value={defaultCity}
              onChange={(e) => setDefaultCity(e.target.value)}
              placeholder="Lagos, Abuja, Port Harcourt..."
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="acct-address" className="block text-sm font-semibold text-ink">
            Default delivery address
          </label>
          <input
            id="acct-address"
            type="text"
            value={defaultAddress}
            onChange={(e) => setDefaultAddress(e.target.value)}
            placeholder="Street, area, and state"
            disabled={saving}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
          />
        </div>

        {accountType === 'business' && (
          <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">Organisation details</h2>
              <LinkButton to="/app/verification" variant="secondary" className="min-h-[36px] text-xs px-3 py-1.5">
                Business verification (CAC & TIN)
              </LinkButton>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="acct-org-legal" className="block text-sm font-semibold text-ink">
                  Business name
                </label>
                <input
                  id="acct-org-legal"
                  type="text"
                  value={businessLegalName}
                  onChange={(e) => setBusinessLegalName(e.target.value)}
                  placeholder="Kora Beauty Supplies Ltd"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="acct-org-trading" className="block text-sm font-semibold text-ink">
                  Trading name (optional)
                </label>
                <input
                  id="acct-org-trading"
                  type="text"
                  value={businessTradingName}
                  onChange={(e) => setBusinessTradingName(e.target.value)}
                  placeholder="Kora Beauty"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="acct-org-billing" className="block text-sm font-semibold text-ink">
                Billing address (optional)
              </label>
              <input
                id="acct-org-billing"
                type="text"
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                placeholder="Office or billing address"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {successMessage}
          </div>
        )}

        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Save account changes</span>
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Optional Sign-In Password Setup */}
      <form
        onSubmit={handleSavePassword}
        className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4"
        noValidate
      >
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Lock className="w-4 h-4 text-accent" />
            <span>Sign-in password (optional)</span>
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
            You can always sign in with a 6-digit email code. Set or update a password here if you also want to sign in directly without waiting for an email code.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="acct-new-password" className="block text-sm font-semibold text-ink">
              New password
            </label>
            <div className="relative">
              <input
                id="acct-new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                disabled={savingPassword}
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-muted hover:text-ink"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-ink-muted">
              Minimum {MIN_PASSWORD_LENGTH} characters with at least one letter and one number.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="acct-confirm-password" className="block text-sm font-semibold text-ink">
              Confirm new password
            </label>
            <input
              id="acct-confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              disabled={savingPassword}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>
        </div>

        {passwordError && (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {passwordError}
          </div>
        )}

        {passwordSuccess && (
          <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {passwordSuccess}
          </div>
        )}

        <div className="flex justify-end">
          <Button type="submit" variant="secondary" disabled={savingPassword}>
            {savingPassword ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving password...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Save sign-in password</span>
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
};

export const BusinessVerificationPage: React.FC = () => <BusinessVerificationModule />;

export const AnalyticsPage: React.FC = () => <ProcurementAnalyticsModule />;
