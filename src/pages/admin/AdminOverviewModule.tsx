import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Loader2,
  Mail,
  Package,
  RefreshCw,
  ShieldCheck,
  Target,
  Upload,
  Wallet,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatNaira } from '../../lib/pricing.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import { CRM_ACTIVE_STAGES, computeWeightedPipeline } from '../../lib/crm.ts';
import { computeShipmentDemurrageStatus } from '../../lib/erpLogisticsLedger.ts';
import type {
  CrmLeadRow,
  CrmTaskRow,
  ExpenditureRequestRow,
  KybSubmissionRow,
  MasterShipmentRow,
  MessageRow,
  OrderRow,
  PaymentRow,
  PublicInquiryRow,
  RequestRow,
} from '../../lib/database.types.ts';

interface SlaAlert {
  id: string;
  tone: 'danger' | 'warning' | 'info';
  title: string;
  detail: string;
  actionLabel: string;
  to: string;
}

export const AdminOverviewPage: React.FC = () => {
  const { staffRole, staffMember } = useAuth();
  const queryClient = useQueryClient();

  const canReadPayments = hasAdminPermission(staffRole, 'payments:read');
  const canReadPayouts = hasAdminPermission(staffRole, 'payouts:read');
  const canReadKyb = hasAdminPermission(staffRole, 'kyb:read');
  const canReadCrm = hasAdminPermission(staffRole, 'crm:read');
  const canManageCrm = hasAdminPermission(staffRole, 'crm:manage');
  const canTriggerChatReminders =
    staffRole === 'owner' ||
    staffRole === 'admin' ||
    staffRole === 'sourcing_agent' ||
    staffRole === 'support';

  const [sendingReminders, setSendingReminders] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState<{
    tone: 'success' | 'danger';
    text: string;
  } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin-erp-overview', staffRole],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      const [
        reqRes,
        inqRes,
        ordRes,
        payRes,
        kybRes,
        crmLeadsRes,
        crmTasksRes,
        apBillsRes,
        shipRes,
        recentMsgsRes,
      ] = await Promise.all([
          supabase
            .from('requests')
            .select('id, reference, title, category, delivery_city, status, created_at')
            .order('created_at', { ascending: false })
            .limit(250),
          supabase
            .from('public_inquiries')
            .select('id, reference, full_name, product_name, status, converted_request_id, created_at')
            .eq('status', 'new')
            .order('created_at', { ascending: false })
            .limit(100),
          supabase
            .from('orders')
            .select('id, reference, status, currency, snapshot_total_minor, delivery_city, created_at')
            .order('created_at', { ascending: false })
            .limit(250),
          canReadPayments
            ? supabase
                .from('payments')
                .select('id, order_id, currency, confirmed_amount_minor, submitted_amount_minor, status, created_at')
                .order('created_at', { ascending: false })
                .limit(300)
            : Promise.resolve({ data: [], error: null }),
          canReadKyb
            ? supabase
                .from('kyb_submissions')
                .select('id, status, created_at')
                .eq('status', 'pending')
                .limit(100)
            : Promise.resolve({ data: [], error: null }),
          canReadCrm
            ? supabase
                .from('crm_leads')
                .select('*')
                .order('lead_score', { ascending: false })
                .limit(2500)
            : Promise.resolve({ data: [], error: null }),
          canReadCrm
            ? supabase
                .from('crm_tasks')
                .select('*')
                .eq('status', 'open')
                .order('due_at', { ascending: true })
                .limit(200)
            : Promise.resolve({ data: [], error: null }),
          canReadPayouts
            ? supabase
                .from('expenditure_requests')
                .select('id, status, requires_owner_approval, wht_remittance_status, wht_due_date, wht_amount_minor')
                .in('status', ['pending_approval', 'approved', 'partially_paid', 'paid'])
                .limit(300)
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('master_shipments')
            .select('id, reference, title, status, berth_arrival_at, terminal_free_days, detention_free_days')
            .in('status', ['arrived_nigeria', 'customs_clearance'])
            .limit(100),
          supabase
            .from('messages')
            .select('id, request_id, order_id, sender_is_staff, reminder_email_sent_at, created_at')
            .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
            .order('created_at', { ascending: true })
            .limit(500),
        ]);

      if (reqRes.error) throw new Error(reqRes.error.message);
      if (ordRes.error) throw new Error(ordRes.error.message);

      const crmNeedsMigration = Boolean(
        crmLeadsRes.error &&
          /relation .*crm_leads.* does not exist|schema cache/i.test(crmLeadsRes.error.message)
      );
      const apNeedsMigration = Boolean(
        apBillsRes.error &&
          /relation .*expenditure_requests.* does not exist|schema cache/i.test(apBillsRes.error.message)
      );
      const shipNeedsMigration = Boolean(
        shipRes.error &&
          /relation .*master_shipments.* does not exist|schema cache/i.test(shipRes.error.message)
      );
      const chatReminderNeedsMigration = Boolean(
        recentMsgsRes.error &&
          /reminder_email_sent_at|does not exist|schema cache/i.test(recentMsgsRes.error.message)
      );

      return {
        requests: (reqRes.data as RequestRow[]) ?? [],
        newInquiries: (inqRes.data as PublicInquiryRow[]) ?? [],
        orders: (ordRes.data as OrderRow[]) ?? [],
        payments: (payRes.data as PaymentRow[]) ?? [],
        pendingKyb: (kybRes.data as KybSubmissionRow[]) ?? [],
        crmLeads: crmNeedsMigration ? [] : ((crmLeadsRes.data as CrmLeadRow[]) ?? []),
        crmTasks: crmNeedsMigration ? [] : ((crmTasksRes.data as CrmTaskRow[]) ?? []),
        apBills: apNeedsMigration ? [] : ((apBillsRes.data as ExpenditureRequestRow[]) ?? []),
        portShipments: shipNeedsMigration ? [] : ((shipRes.data as MasterShipmentRow[]) ?? []),
        recentMessages: recentMsgsRes.error ? [] : ((recentMsgsRes.data as MessageRow[]) ?? []),
        crmNeedsMigration,
        chatReminderNeedsMigration,
      };
    },
  });

  const stats = useMemo(() => {
    const data = overviewQuery.data;
    if (!data) return null;

    const nowMs = Date.now();
    const hourMs = 3_600_000;

    const activeRequests = data.requests.filter((r) => r.status !== 'closed');
    const unquotedOver24h = data.requests.filter(
      (r) =>
        (r.status === 'submitted' || r.status === 'sourcing') &&
        nowMs - new Date(r.created_at).getTime() > 24 * hourMs
    );

    const activeOrders = data.orders.filter(
      (o) => o.status !== 'delivered' && o.status !== 'cancelled'
    );

    const confirmedNgnMinor = data.payments
      .filter((p) => p.status === 'confirmed' && p.currency === 'NGN')
      .reduce((acc, p) => acc + (p.confirmed_amount_minor ?? p.submitted_amount_minor ?? 0), 0);

    const paymentsAwaitingReview = data.payments.filter((p) => p.status === 'under_review');
    const paymentsOver4h = paymentsAwaitingReview.filter(
      (p) => nowMs - new Date(p.created_at).getTime() > 4 * hourMs
    );

    const crmSummary = computeWeightedPipeline(data.crmLeads);
    const overdueTasks = data.crmTasks.filter((t) => new Date(t.due_at).getTime() < nowMs);

    const alerts: SlaAlert[] = [];
    if (unquotedOver24h.length > 0) {
      alerts.push({
        id: 'sla-requests',
        tone: 'danger',
        title: `${unquotedOver24h.length} sourcing ${unquotedOver24h.length === 1 ? 'request' : 'requests'} unquoted for over 24h`,
        detail: 'Assign a sourcing agent and issue customer quote options to keep response SLA green.',
        actionLabel: 'Open request queue',
        to: '/admin/requests',
      });
    }
    if (canReadPayments && paymentsAwaitingReview.length > 0) {
      alerts.push({
        id: 'sla-payments',
        tone: paymentsOver4h.length > 0 ? 'danger' : 'warning',
        title: `${paymentsAwaitingReview.length} payment ${paymentsAwaitingReview.length === 1 ? 'proof' : 'proofs'} waiting for Finance verification`,
        detail:
          paymentsOver4h.length > 0
            ? `${paymentsOver4h.length} submitted over 4 hours ago. Confirm cleared bank funds to unblock purchasing.`
            : 'Verify transfer proofs against bank credits and issue official receipts.',
        actionLabel: 'Verify payments',
        to: '/admin/payments',
      });
    }
    if (data.newInquiries.length > 0) {
      alerts.push({
        id: 'sla-inquiries',
        tone: 'warning',
        title: `${data.newInquiries.length} new website ${data.newInquiries.length === 1 ? 'inquiry' : 'inquiries'} waiting for response`,
        detail: 'Reach out via WhatsApp or email and convert qualified inquiries into tracked portal requests.',
        actionLabel: 'Review inquiries',
        to: '/admin/requests',
      });
    }
    if (canReadKyb && data.pendingKyb.length > 0) {
      alerts.push({
        id: 'sla-kyb',
        tone: 'info',
        title: `${data.pendingKyb.length} business KYB ${data.pendingKyb.length === 1 ? 'submission' : 'submissions'} awaiting Compliance review`,
        detail: 'Inspect CAC and TIN documents to unlock verified business status.',
        actionLabel: 'Review KYB',
        to: '/admin/verifications',
      });
    }
    if (canReadCrm && overdueTasks.length > 0) {
      alerts.push({
        id: 'sla-crm-tasks',
        tone: 'warning',
        title: `${overdueTasks.length} overdue CRM follow-up ${overdueTasks.length === 1 ? 'task' : 'tasks'}`,
        detail: 'Complete scheduled outreach callbacks and quote follow-ups in CRM.',
        actionLabel: 'Open CRM tasks',
        to: '/admin/crm?view=tasks',
      });
    }
    if (canReadPayouts) {
      const pendingOwnerBills = data.apBills.filter(
        (b) => b.status === 'pending_approval' && b.requires_owner_approval
      );
      if (pendingOwnerBills.length > 0) {
        alerts.push({
          id: 'sla-ap-owner',
          tone: 'danger',
          title: `${pendingOwnerBills.length} high-value payout ${pendingOwnerBills.length === 1 ? 'bill awaits' : 'bills await'} Owner approval`,
          detail: 'Meets or exceeds the Owner governance threshold. Review supporting invoice proofs in Payouts.',
          actionLabel: 'Review payouts',
          to: '/admin/payouts',
        });
      }
      const dueWhtBills = data.apBills.filter(
        (b) =>
          b.wht_remittance_status === 'pending' &&
          b.wht_due_date &&
          new Date(b.wht_due_date).getTime() - nowMs < 7 * 86_400_000
      );
      if (dueWhtBills.length > 0) {
        alerts.push({
          id: 'sla-wht-due',
          tone: 'warning',
          title: `${dueWhtBills.length} deducted WHT ${dueWhtBills.length === 1 ? 'bill is' : 'bills are'} due or overdue (21st deadline)`,
          detail: 'Remit deducted Withholding Tax to NRS/FIRS and record the remittance reference.',
          actionLabel: 'Open WHT ledger',
          to: '/admin/payouts',
        });
      }
    }

    const demurrageAtRisk = data.portShipments.filter(
      (s) => computeShipmentDemurrageStatus(s, nowMs).needsAlert
    );
    if (demurrageAtRisk.length > 0) {
      const hasOverdue = demurrageAtRisk.some(
        (s) => computeShipmentDemurrageStatus(s, nowMs).tone === 'danger'
      );
      alerts.push({
        id: 'sla-port-demurrage',
        tone: hasOverdue ? 'danger' : 'warning',
        title: `${demurrageAtRisk.length} Nigeria port ${demurrageAtRisk.length === 1 ? 'shipment faces' : 'shipments face'} demurrage risk`,
        detail:
          'Complete Form M / PAAR / Customs SGD release immediately to prevent terminal storage and container detention charges.',
        actionLabel: 'Open Shipments & Customs',
        to: '/admin/shipments',
      });
    }

    const threadLatestByKey = new Map<
      string,
      { latestStaffUnremindedAt: number | null; latestCustomerReplyAt: number | null }
    >();
    const reminderCutoffMs = nowMs - 12 * hourMs;
    for (const m of data.recentMessages) {
      const key = m.order_id ? `order:${m.order_id}` : m.request_id ? `request:${m.request_id}` : '';
      if (!key) continue;
      const ts = new Date(m.created_at).getTime();
      const bucket = threadLatestByKey.get(key) ?? {
        latestStaffUnremindedAt: null,
        latestCustomerReplyAt: null,
      };
      if (m.sender_is_staff) {
        if (!m.reminder_email_sent_at && ts <= reminderCutoffMs) {
          bucket.latestStaffUnremindedAt = Math.max(bucket.latestStaffUnremindedAt ?? 0, ts);
        }
      } else {
        bucket.latestCustomerReplyAt = Math.max(bucket.latestCustomerReplyAt ?? 0, ts);
      }
      threadLatestByKey.set(key, bucket);
    }

    let waitingChatReminderThreads = 0;
    for (const b of threadLatestByKey.values()) {
      if (
        b.latestStaffUnremindedAt !== null &&
        (b.latestCustomerReplyAt === null || b.latestCustomerReplyAt <= b.latestStaffUnremindedAt)
      ) {
        waitingChatReminderThreads += 1;
      }
    }

    return {
      activeRequestsCount: activeRequests.length,
      totalRequestsCount: data.requests.length,
      activeOrdersCount: activeOrders.length,
      totalOrdersCount: data.orders.length,
      confirmedNgnMinor,
      crmSummary,
      openTasksCount: data.crmTasks.length,
      overdueTasksCount: overdueTasks.length,
      waitingChatReminderThreads,
      alerts,
    };
  }, [canReadCrm, canReadKyb, canReadPayments, canReadPayouts, overviewQuery.data]);

  const handleSendPendingChatReminders = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSendingReminders(true);
    setReminderFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke('send-unread-chat-reminders', {
        body: {},
      });
      if (error) {
        setReminderFeedback({
          tone: 'danger',
          text: `Unable to run reminder function: ${error.message}. Make sure send-unread-chat-reminders is deployed in Supabase Edge Functions.`,
        });
        return;
      }
      const res = (data as {
        threadsChecked?: number;
        emailsSent?: number;
        alreadyRepliedMarked?: number;
        failed?: number;
        errors?: string[];
      } | null) ?? {};

      await queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] });
      if ((res.failed ?? 0) > 0) {
        setReminderFeedback({
          tone: 'danger',
          text: `Sent ${res.emailsSent ?? 0}, failed ${res.failed}: ${(res.errors ?? []).join(' | ')}`,
        });
      } else if ((res.emailsSent ?? 0) === 0) {
        setReminderFeedback({
          tone: 'success',
          text: `Checked ${res.threadsChecked ?? 0} thread(s): 0 pending 12-hour reminder emails right now (${res.alreadyRepliedMarked ?? 0} already-replied threads cleared).`,
        });
      } else {
        setReminderFeedback({
          tone: 'success',
          text: `Sent ${res.emailsSent ?? 0} reminder ${(res.emailsSent ?? 0) === 1 ? 'email' : 'emails'} (${res.alreadyRepliedMarked ?? 0} already-replied threads cleared).`,
        });
      }
    } catch (err) {
      setReminderFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to send chat reminders.',
      });
    } finally {
      setSendingReminders(false);
    }
  };

  if (overviewQuery.isLoading) {
    return <LoadingState label="Loading ERP command overview..." />;
  }

  if (overviewQuery.isError || !overviewQuery.data || !stats) {
    return (
      <ErrorState
        title="Could not load ERP overview"
        description={
          overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : 'Please refresh and try again.'
        }
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const { requests, orders, crmNeedsMigration, chatReminderNeedsMigration } = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            BesideShop ERP Command
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            Welcome back, {staffMember?.full_name?.split(' ')[0] || 'Team'}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Live operations, B2B CRM pipeline, and SLA bottlenecks in one view. Press Ctrl+K anytime to jump.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => void overviewQuery.refetch()}
            className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
          {canTriggerChatReminders && (
            <Button
              type="button"
              variant="secondary"
              disabled={sendingReminders}
              onClick={() => void handleSendPendingChatReminders()}
              className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
            >
              {sendingReminders ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Mail className="w-3.5 h-3.5" />
              )}
              <span>
                Send 12h reminders
                {stats.waitingChatReminderThreads > 0
                  ? ` (${stats.waitingChatReminderThreads})`
                  : ''}
              </span>
            </Button>
          )}
          {canManageCrm && (
            <Link
              to="/admin/crm?view=import"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand text-brand-ink text-xs font-bold hover:opacity-95 transition-opacity"
            >
              <Upload className="w-3.5 h-3.5" />
              Import leads CSV
            </Link>
          )}
        </div>
      </div>

      {crmNeedsMigration && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
            <div>
              <div className="font-bold text-ink">CRM database migration pending</div>
              <p className="text-xs text-ink-muted mt-0.5">
                Run <code className="font-mono">supabase/migrations/202612100001_phase16_erp_crm.sql</code> in your Supabase SQL Editor to activate CRM leads, pipeline stages, CSV imports, and follow-up tasks.
              </p>
            </div>
          </div>
        </div>
      )}

      {chatReminderNeedsMigration && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-2.5 text-sm">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-bold text-ink">Chat reminder database column pending</div>
            <p className="text-xs text-ink-muted mt-0.5">
              Run <code className="font-mono">supabase/migrations/202612050008_chat_email_reminders.sql</code> in Supabase SQL Editor to add <code className="font-mono">messages.reminder_email_sent_at</code>.
            </p>
          </div>
        </div>
      )}

      {reminderFeedback && (
        <div
          role={reminderFeedback.tone === 'danger' ? 'alert' : 'status'}
          className={`${
            reminderFeedback.tone === 'danger' ? 'status-danger' : 'status-success'
          } rounded-xl border px-4 py-3 text-xs sm:text-sm`}
        >
          {reminderFeedback.text}
        </div>
      )}

      {canTriggerChatReminders && stats.waitingChatReminderThreads > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
          <div className="flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
            <div>
              <div className="font-bold text-ink">
                {stats.waitingChatReminderThreads} client chat{' '}
                {stats.waitingChatReminderThreads === 1 ? 'thread has' : 'threads have'} gone over 12 hours without a customer reply
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                Trigger pending reminder emails now, or enable hourly Supabase pg_cron so reminders go out automatically every hour.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            disabled={sendingReminders}
            onClick={() => void handleSendPendingChatReminders()}
            className="!min-h-[36px] !px-3.5 !py-1.5 !text-xs flex-shrink-0"
          >
            {sendingReminders ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mail className="w-3.5 h-3.5" />
            )}
            <span>Send 12h reminders now</span>
          </Button>
        </div>
      )}

      {/* North-Star KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <Link
          to="/admin/requests"
          className="bg-surface rounded-2xl border border-line p-4 hover:border-brand/50 transition-colors group"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Active Requests</span>
            <ClipboardList className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-2">{stats.activeRequestsCount}</div>
          <div className="text-xs text-ink-muted mt-1">
            {stats.totalRequestsCount} total tracked
          </div>
        </Link>

        <Link
          to="/admin/orders"
          className="bg-surface rounded-2xl border border-line p-4 hover:border-brand/50 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>In-Flight Orders</span>
            <Package className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-2">{stats.activeOrdersCount}</div>
          <div className="text-xs text-ink-muted mt-1">
            {stats.totalOrdersCount} total orders
          </div>
        </Link>

        <Link
          to={canReadPayments ? '/admin/payments' : '/admin/analytics'}
          className="bg-surface rounded-2xl border border-line p-4 hover:border-brand/50 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Confirmed Inflow (NGN)</span>
            <Wallet className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-2 truncate">
            {canReadPayments ? formatNaira(Math.round(stats.confirmedNgnMinor / 100)) : 'Finance only'}
          </div>
          <div className="text-xs text-ink-muted mt-1">Cleared bank transfers</div>
        </Link>

        <Link
          to="/admin/crm"
          className="bg-surface rounded-2xl border border-line p-4 hover:border-brand/50 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>CRM Leads & Pipeline</span>
            <Target className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-2">
            {stats.crmSummary.totalLeads.toLocaleString()}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {stats.crmSummary.hotLeads} Hot | {stats.crmSummary.withEmail} emails
          </div>
        </Link>

        <Link
          to="/admin/crm?view=tasks"
          className="bg-surface rounded-2xl border border-line p-4 hover:border-brand/50 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Open Follow-Ups</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-2">{stats.openTasksCount}</div>
          <div className="text-xs mt-1">
            {stats.overdueTasksCount > 0 ? (
              <span className="font-semibold text-red-600 dark:text-red-400">
                {stats.overdueTasksCount} overdue
              </span>
            ) : (
              <span className="text-ink-muted">All follow-ups on track</span>
            )}
          </div>
        </Link>
      </div>

      {/* Action Surface: Proactive SLA Alerts */}
      <section className="bg-surface rounded-2xl border border-line p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">Operational SLA & Action Queue</h2>
            <p className="text-xs text-ink-muted">
              Bottlenecks that require immediate staff action across sourcing, finance, compliance, and CRM.
            </p>
          </div>
          <StatusBadge
            tone={stats.alerts.length > 0 ? 'warning' : 'success'}
            label={stats.alerts.length > 0 ? `${stats.alerts.length} attention items` : 'All SLAs healthy'}
          />
        </div>

        {stats.alerts.length === 0 ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 flex items-center gap-2.5 text-sm text-ink">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
            <span>No SLA breaches detected across requests, payment proofs, inquiries, KYB, or CRM tasks.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stats.alerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl border border-line bg-surface-soft p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={alert.tone}
                      label={alert.tone === 'danger' ? 'Urgent' : alert.tone === 'warning' ? 'Action' : 'Queue'}
                    />
                    <span className="text-sm font-bold text-ink">{alert.title}</span>
                  </div>
                  <p className="text-xs text-ink-muted">{alert.detail}</p>
                </div>
                <div>
                  <Link
                    to={alert.to}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:underline"
                  >
                    <span>{alert.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Two-Column Pulse: CRM Pipeline Breakdown + Live Sourcing/Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-surface rounded-2xl border border-line p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">CRM Pipeline & Weighted Forecast</h2>
              <p className="text-xs text-ink-muted">
                Weighted NGN forecast:{' '}
                <strong className="text-ink">
                  {formatNaira(Math.round(stats.crmSummary.weightedForecastNgnMinor / 100))}
                </strong>{' '}
                (from {formatNaira(Math.round(stats.crmSummary.totalEstimatedNgnMinor / 100))} gross pipeline)
              </p>
            </div>
            <Link to="/admin/crm" className="text-xs font-bold text-accent hover:underline inline-flex items-center gap-1">
              Open CRM <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-2.5">
            {CRM_ACTIVE_STAGES.map((stage) => {
              const bucket = stats.crmSummary.byStage[stage.id];
              const pct =
                stats.crmSummary.totalLeads > 0
                  ? Math.round((bucket.count / stats.crmSummary.totalLeads) * 100)
                  : 0;
              return (
                <div key={stage.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">
                      {stage.label}{' '}
                      <span className="text-ink-muted font-normal">({Math.round(stage.probability * 100)}%)</span>
                    </span>
                    <span className="text-ink-muted font-medium">
                      {bucket.count.toLocaleString()} leads
                      {bucket.totalNgnMinor > 0
                        ? ` | ${formatNaira(Math.round(bucket.totalNgnMinor / 100))}`
                        : ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand transition-all"
                      style={{ width: `${Math.max(bucket.count > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-surface rounded-2xl border border-line p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Recent Sourcing Requests</h2>
            <Link to="/admin/requests" className="text-xs font-bold text-accent hover:underline">
              View queue
            </Link>
          </div>
          {requests.length === 0 ? (
            <p className="text-xs text-ink-muted py-4">No sourcing requests yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {requests.slice(0, 5).map((r) => (
                <Link
                  key={r.id}
                  to={`/admin/requests/${r.reference}`}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-surface-soft -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-bold text-accent">{r.reference}</div>
                    <div className="text-sm font-semibold text-ink truncate">{r.title}</div>
                    <div className="text-xs text-ink-muted truncate">
                      {r.category} | {r.delivery_city}
                    </div>
                  </div>
                  <StatusBadge
                    tone={
                      r.status === 'accepted'
                        ? 'success'
                        : r.status === 'quoted'
                          ? 'warning'
                          : r.status === 'closed'
                            ? 'neutral'
                            : 'info'
                    }
                    label={r.status}
                  />
                </Link>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-line flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">Recent Orders</h3>
            <Link to="/admin/orders" className="text-xs font-bold text-accent hover:underline">
              All orders
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="text-xs text-ink-muted">No orders created yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {orders.slice(0, 4).map((o) => (
                <Link
                  key={o.id}
                  to={`/admin/orders/${o.reference}`}
                  className="py-2 flex items-center justify-between gap-2 hover:bg-surface-soft -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-bold text-ink">{o.reference}</div>
                    <div className="text-xs text-ink-muted">
                      {formatMinorMoney(o.snapshot_total_minor, o.currency)} | {o.delivery_city}
                    </div>
                  </div>
                  <StatusBadge
                    tone={
                      o.status === 'delivered'
                        ? 'success'
                        : o.status === 'cancelled' || o.status === 'disputed'
                          ? 'danger'
                          : 'info'
                    }
                    label={o.status.replace(/_/g, ' ')}
                  />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quick Module Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Link
          to="/admin/crm"
          className="rounded-xl border border-line bg-surface p-3.5 hover:border-brand/50 transition-colors flex items-center gap-3"
        >
          <Target className="w-4 h-4 text-accent flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink">CRM & Pipeline</div>
            <div className="text-[11px] text-ink-muted truncate">Kanban, CSV & 360 drawer</div>
          </div>
        </Link>
        <Link
          to="/admin/requests"
          className="rounded-xl border border-line bg-surface p-3.5 hover:border-brand/50 transition-colors flex items-center gap-3"
        >
          <ClipboardList className="w-4 h-4 text-accent flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink">Request Queue</div>
            <div className="text-[11px] text-ink-muted truncate">Quote builder & inquiries</div>
          </div>
        </Link>
        <Link
          to={canReadPayments ? '/admin/payments' : '/admin/orders'}
          className="rounded-xl border border-line bg-surface p-3.5 hover:border-brand/50 transition-colors flex items-center gap-3"
        >
          <CreditCard className="w-4 h-4 text-accent flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink">
              {canReadPayments ? 'Payments & NRS' : 'Order Fulfillment'}
            </div>
            <div className="text-[11px] text-ink-muted truncate">
              {canReadPayments ? 'Proofs, receipts & IRN' : 'Tracking & milestones'}
            </div>
          </div>
        </Link>
        <Link
          to={canReadKyb ? '/admin/verifications' : '/admin/guide'}
          className="rounded-xl border border-line bg-surface p-3.5 hover:border-brand/50 transition-colors flex items-center gap-3"
        >
          <ShieldCheck className="w-4 h-4 text-accent flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink">
              {canReadKyb ? 'KYB Compliance' : 'Staff Playbook'}
            </div>
            <div className="text-[11px] text-ink-muted truncate">
              {canReadKyb ? 'CAC & TIN verification' : 'SOP workflows & guide'}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
};
