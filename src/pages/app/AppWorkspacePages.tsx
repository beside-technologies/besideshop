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
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  User,
} from 'lucide-react';
import { RequestsPage, ProcurementRequest } from '../../components/portal/RequestsPage.tsx';
import { RequestDetailPage, RequestDetailData } from '../../components/portal/RequestDetailPage.tsx';
import { RequestFormWizard } from '../../components/portal/NewRequestModal.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import {
  MIN_PASSWORD_LENGTH,
  accountSettingsSchema,
  formatAuthError,
  setPasswordSchema,
} from '../../lib/authValidation.ts';
import { REQUEST_STATUS_META } from '../../lib/requestValidation.ts';
import type {
  AccountType,
  AttachmentRow,
  KybStatus,
  NotificationRow,
  RequestItemRow,
  RequestRow,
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
  const firstItem = row.request_items?.[0];
  const quantityLabel = firstItem
    ? `${firstItem.quantity.toLocaleString('en-US')} ${firstItem.unit}`
    : 'See brief';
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
    queryKey: ['customer-dashboard-summary', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [
        { data: recentRows, error: reqErr },
        { count: openRequestsCount },
        { count: awaitingQuotesCount },
        { count: activeOrdersCount },
      ] = await Promise.all([
        supabase
          .from('requests')
          .select('*, request_items(quantity, unit, currency)')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('requests')
          .select('id', { count: 'exact', head: true })
          .in('status', ['submitted', 'sourcing', 'quoted']),
        supabase
          .from('quotes')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'sent'),
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .not('status', 'in', '("delivered","cancelled")'),
      ]);

      if (reqErr) throw new Error(reqErr.message);

      return {
        recentRequests: ((recentRows as RequestWithItems[]) ?? []).map(mapToProcurementRequest),
        openRequestsCount: openRequestsCount ?? 0,
        awaitingQuotesCount: awaitingQuotesCount ?? 0,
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
          description="Submit your first sourcing brief with product details, delivery city, and optional reference photos or PDFs."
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
  const { user } = useAuth();

  const requestsQuery = useQuery<ProcurementRequest[]>({
    queryKey: ['customer-requests', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const { data, error } = await supabase
        .from('requests')
        .select('*, request_items(quantity, unit, currency)')
        .order('created_at', { ascending: false });

      if (error) throw new Error(error.message);
      return ((data as RequestWithItems[]) ?? []).map(mapToProcurementRequest);
    },
  });

  return (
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
          Complete the three steps below. Your request and private reference files are saved directly to your account.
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
  const { user, profile, organization } = useAuth();
  const queryClient = useQueryClient();

  const detailQuery = useQuery<RequestDetailData | null>({
    queryKey: ['customer-request-detail', user?.id, reference],
    enabled: Boolean(user?.id && reference),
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

      const [{ data: items, error: itemsErr }, { data: attachments, error: attErr }] =
        await Promise.all([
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
        ]);

      if (itemsErr) throw new Error(itemsErr.message);
      if (attErr) throw new Error(attErr.message);

      return {
        request: reqRow as RequestRow,
        items: (items as RequestItemRow[]) ?? [],
        attachments: (attachments as AttachmentRow[]) ?? [],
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

  return (
    <RequestDetailPage
      detail={detailQuery.data ?? null}
      currentUserId={user?.id}
      organizationId={profile?.account_type === 'business' ? organization?.id ?? null : null}
      onBack={() => navigate('/app/requests')}
      onAttachmentUploaded={async () => {
        await queryClient.invalidateQueries({
          queryKey: ['customer-request-detail', user?.id, reference],
        });
      }}
    />
  );
};

export const OrdersPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders</h1>
        <p className="text-sm text-ink-muted mt-1">
          Accepted quotes become orders here once official invoices and payment verification begin.
        </p>
      </div>
      <EmptyState
        title="No orders yet"
        description="Orders appear only after you accept an itemised quote. Payment status updates only after cleared bank transfer confirmation."
        actionNode={
          <LinkButton to="/app/requests" variant="secondary">
            View requests
          </LinkButton>
        }
      />
    </div>
  );
};

export const OrderDetailPage: React.FC = () => {
  const { reference } = useParams();
  return (
    <EmptyState
      title="Order not found"
      description={`No order record found for reference ${reference || 'unknown'}. Live order timelines and evidence photos connect in Phases 8 and 9.`}
      actionNode={
        <LinkButton to="/app/orders" variant="primary">
          Back to orders
        </LinkButton>
      }
    />
  );
};

export const PaymentsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
          Payments, Invoices & Receipts
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Official payment details appear here only for accepted server-backed orders.
        </p>
      </div>
      <EmptyState
        title="No invoices or payments yet"
        description="Once you accept a quote, your invoice, bank transfer proof upload, and confirmed receipt will appear here."
      />
    </div>
  );
};

export const MessagesPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Messages</h1>
        <p className="text-sm text-ink-muted mt-1">
          Direct order conversations with the BesideShop team.
        </p>
      </div>
      <EmptyState
        title="No conversations yet"
        description="Real-time order messaging connects in Phase 9. For current inquiries, write to sales@besideshop.org."
      />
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
    await queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] });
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
      await queryClient.invalidateQueries({ queryKey: ['customer-notifications', user?.id] });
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

export const BusinessVerificationPage: React.FC = () => {
  const { profile, organization } = useAuth();
  const isBusiness = profile?.account_type === 'business';
  const kybBadge = kybBadgeProps(organization?.kyb_status);

  if (!isBusiness) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Business Verification (KYB)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Only needed for registered Business accounts requesting corporate tax invoices or credit terms.
          </p>
        </div>
        <EmptyState
          title="Not required for Individual accounts"
          description="You can submit sourcing requests and place orders without CAC or TIN documents. If you operate as a business later, switch your account type to Business in Account settings."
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Business Verification (KYB)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Submit CAC and TIN documents when your organisation needs corporate tax invoices or credit terms.
          </p>
        </div>
        <StatusBadge tone={kybBadge.tone} label={kybBadge.label} />
      </div>
      <EmptyState
        title="Verification submission connects in Phase 10"
        description="No documents are required to start requesting quotes today. Verified corporate status is granted only after compliance staff review."
      />
    </div>
  );
};
