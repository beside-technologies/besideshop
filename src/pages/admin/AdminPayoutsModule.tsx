import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Landmark,
  Loader2,
  Lock,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatNaira, koboToNaira, nairaToKobo } from '../../lib/pricing.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR,
  FX_SCALE,
  PAYOUT_CATEGORY_META,
  WHT_CATEGORY_OPTIONS,
  calculateExpenditurePreview,
  computeOrderMarginSnapshots,
  isOrderLinkedCategory,
  scaleFxRateToInt,
} from '../../lib/apFinance.ts';
import type {
  ExpenditureCurrency,
  ExpenditurePaymentRow,
  ExpenditureRequestRow,
  ExpenditureStatus,
  FinanceGovernanceSettingsRow,
  OrderRow,
  PayeeType,
  PaymentRow,
  PayoutCategory,
  SupplierQuoteCostRow,
  SupplierRow,
  WhtCategory,
} from '../../lib/database.types.ts';
import { AdminPayoutBillDrawer } from './AdminPayoutBillDrawer.tsx';

type PayoutsTab = 'bills' | 'margins' | 'wht' | 'governance';

const DEFAULT_GOVERNANCE: FinanceGovernanceSettingsRow = {
  id: 1,
  owner_approval_threshold_ngn_minor: DEFAULT_OWNER_APPROVAL_THRESHOLD_NGN_MINOR,
  require_proof_for_disbursement: false,
  company_is_small_business: false,
  updated_by: null,
  created_at: '',
  updated_at: '',
};

export const AdminPayoutsPage: React.FC = () => {
  const { user, staffRole } = useAuth();
  const queryClient = useQueryClient();

  const canManage = hasAdminPermission(staffRole, 'payouts:manage');
  const canDisburse = hasAdminPermission(staffRole, 'payouts:disburse');
  const canEditGovernance = hasAdminPermission(staffRole, 'payouts:governance');

  const [activeTab, setActiveTab] = useState<PayoutsTab>('bills');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'owner_needed' | ExpenditureStatus>('all');
  const [selectedBill, setSelectedBill] = useState<ExpenditureRequestRow | null>(null);

  // New Bill Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [payoutCategory, setPayoutCategory] = useState<PayoutCategory>('factory_deposit');
  const [orderId, setOrderId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [payeeType, setPayeeType] = useState<PayeeType>('foreign_factory');
  const [payeeName, setPayeeName] = useState('');
  const [payeeTin, setPayeeTin] = useState('');
  const [payeeRc, setPayeeRc] = useState('');
  const [payeeBank, setPayeeBank] = useState('');
  const [payeeAccountNum, setPayeeAccountNum] = useState('');
  const [payeeAccountName, setPayeeAccountName] = useState('');
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState('');
  const [vendorNrsIrn, setVendorNrsIrn] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [currency, setCurrency] = useState<ExpenditureCurrency>('NGN');
  const [grossMajorStr, setGrossMajorStr] = useState('');
  const [fxRateStr, setFxRateStr] = useState('1');
  const [whtCategory, setWhtCategory] = useState<WhtCategory>('foreign_supplier_import');
  const [whtExemptionReason, setWhtExemptionReason] = useState('');
  const [creatingBill, setCreatingBill] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Governance Settings State
  const [govThresholdNaira, setGovThresholdNaira] = useState('1000000');
  const [govRequireProof, setGovRequireProof] = useState(false);
  const [govSmallBiz, setGovSmallBiz] = useState(false);
  const [govInitialized, setGovInitialized] = useState(false);
  const [savingGov, setSavingGov] = useState(false);
  const [govMessage, setGovMessage] = useState<string | null>(null);
  const [govError, setGovError] = useState<string | null>(null);

  const workspaceQuery = useQuery({
    queryKey: ['admin-ap-workspace', staffRole],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      const [govRes, billsRes, apPayRes, ordersRes, custPayRes, suppliersRes, quoteCostsRes] =
        await Promise.all([
          supabase.from('finance_governance_settings').select('*').eq('id', 1).maybeSingle(),
          supabase
            .from('expenditure_requests')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(500),
          supabase
            .from('expenditure_payments')
            .select('*')
            .order('paid_at', { ascending: false })
            .limit(1000),
          supabase
            .from('orders')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(300),
          supabase.from('payments').select('*').limit(500),
          supabase.from('suppliers').select('*').order('name', { ascending: true }).limit(200),
          supabase.from('supplier_quote_costs').select('*').limit(500),
        ]);

      if (billsRes.error) throw new Error(billsRes.error.message);

      const governance = (govRes.data as FinanceGovernanceSettingsRow | null) ?? DEFAULT_GOVERNANCE;
      if (!govInitialized) {
        setGovThresholdNaira(String(koboToNaira(governance.owner_approval_threshold_ngn_minor)));
        setGovRequireProof(governance.require_proof_for_disbursement);
        setGovSmallBiz(governance.company_is_small_business);
        setGovInitialized(true);
      }

      return {
        governance,
        bills: (billsRes.data as ExpenditureRequestRow[]) ?? [],
        apPayments: (apPayRes.data as ExpenditurePaymentRow[]) ?? [],
        orders: (ordersRes.data as OrderRow[]) ?? [],
        customerPayments: (custPayRes.data as PaymentRow[]) ?? [],
        suppliers: (suppliersRes.data as SupplierRow[]) ?? [],
        supplierQuoteCosts: (quoteCostsRes.data as SupplierQuoteCostRow[]) ?? [],
      };
    },
  });

  const data = workspaceQuery.data;
  const governance = data?.governance ?? DEFAULT_GOVERNANCE;
  const bills = data?.bills ?? [];
  const apPayments = data?.apPayments ?? [];
  const orders = data?.orders ?? [];
  const suppliers = data?.suppliers ?? [];

  const orderRefById = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of orders) map.set(o.id, o.reference);
    return map;
  }, [orders]);

  const metrics = useMemo(() => {
    let pendingApproval = 0;
    let ownerApprovalNeeded = 0;
    let unpaidApprovedNgnMinor = 0;
    let totalSettledNgnMinor = 0;
    let totalFxDiffNgnMinor = 0;
    let pendingWhtNgnMinor = 0;
    let pendingWhtCount = 0;

    for (const b of bills) {
      if (b.status === 'pending_approval') {
        pendingApproval += 1;
        if (
          b.requires_owner_approval ||
          b.booked_ngn_gross_minor >= governance.owner_approval_threshold_ngn_minor
        ) {
          ownerApprovalNeeded += 1;
        }
      }
      if (b.status === 'approved' || b.status === 'partially_paid') {
        const remRatio =
          b.net_payout_minor > 0
            ? Math.max(0, b.net_payout_minor - b.amount_paid_minor) / b.net_payout_minor
            : 0;
        unpaidApprovedNgnMinor += Math.round(b.booked_ngn_net_minor * remRatio);
      }
      if (b.wht_remittance_status === 'pending' && b.wht_amount_minor > 0 && b.status !== 'rejected' && b.status !== 'voided') {
        pendingWhtCount += 1;
        pendingWhtNgnMinor += Math.max(0, b.booked_ngn_gross_minor - b.booked_ngn_net_minor);
      }
    }

    for (const p of apPayments) {
      if (p.is_voided) continue;
      totalSettledNgnMinor += p.settlement_ngn_minor;
      totalFxDiffNgnMinor += p.realized_fx_diff_minor;
    }

    return {
      pendingApproval,
      ownerApprovalNeeded,
      unpaidApprovedNgnMinor,
      totalSettledNgnMinor,
      totalFxDiffNgnMinor,
      pendingWhtNgnMinor,
      pendingWhtCount,
    };
  }, [apPayments, bills, governance.owner_approval_threshold_ngn_minor]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((b) => {
      if (statusFilter === 'owner_needed') {
        const needsOwner =
          b.status === 'pending_approval' &&
          (b.requires_owner_approval ||
            b.booked_ngn_gross_minor >= governance.owner_approval_threshold_ngn_minor);
        if (!needsOwner) return false;
      } else if (statusFilter !== 'all' && b.status !== statusFilter) {
        return false;
      }
      if (q) {
        const ordRef = b.order_id ? orderRefById.get(b.order_id) ?? '' : '';
        const hay = `${b.reference} ${b.title} ${b.payee_name} ${b.vendor_invoice_number ?? ''} ${ordRef} ${b.payout_category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bills, governance.owner_approval_threshold_ngn_minor, orderRefById, search, statusFilter]);

  const marginSnapshots = useMemo(() => {
    if (!data) return [];
    return computeOrderMarginSnapshots({
      orders: data.orders,
      customerPayments: data.customerPayments,
      expenditureRequests: data.bills,
      expenditurePayments: data.apPayments,
      supplierQuoteCosts: data.supplierQuoteCosts,
    });
  }, [data]);

  const whtBills = useMemo(
    () =>
      bills.filter(
        (b) => b.wht_amount_minor > 0 && b.status !== 'rejected' && b.status !== 'voided'
      ),
    [bills]
  );

  // Live preview inside Create Bill Modal
  const parsedGrossMinor = Math.round(
    Math.max(0, Number.parseFloat(grossMajorStr || '0') || 0) * 100
  );
  const parsedBookingFxScaled =
    currency === 'NGN' ? FX_SCALE : scaleFxRateToInt(Number.parseFloat(fxRateStr || '0') || 0);
  const createPreview = useMemo(
    () =>
      calculateExpenditurePreview({
        currency,
        amountGrossMinor: parsedGrossMinor,
        fxRateScaled: parsedBookingFxScaled,
        whtCategory,
        payeeTin,
        ownerThresholdNgnMinor: governance.owner_approval_threshold_ngn_minor,
        companyIsSmallBusiness: governance.company_is_small_business,
      }),
    [
      currency,
      governance.company_is_small_business,
      governance.owner_approval_threshold_ngn_minor,
      parsedBookingFxScaled,
      parsedGrossMinor,
      payeeTin,
      whtCategory,
    ]
  );

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setCreateError(null);

    if (isOrderLinkedCategory(payoutCategory) && !orderId) {
      setCreateError('Order-linked cost categories must be tied to a specific BesideShop Order.');
      return;
    }
    if (parsedGrossMinor <= 0) {
      setCreateError('Enter a valid gross amount greater than zero.');
      return;
    }
    if (currency !== 'NGN' && parsedBookingFxScaled <= 0) {
      setCreateError(`Enter a valid booking FX rate (NGN per 1 ${currency}).`);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setCreatingBill(true);
    try {
      const { data: created, error } = await supabase.rpc('create_expenditure_request', {
        p_title: title.trim(),
        p_description: description.trim(),
        p_payout_category: payoutCategory,
        p_order_id: orderId || null,
        p_supplier_id: supplierId || null,
        p_payee_type: payeeType,
        p_payee_name: payeeName.trim(),
        p_payee_tin: payeeTin.trim() || null,
        p_payee_rc_number: payeeRc.trim() || null,
        p_payee_bank_name: payeeBank.trim(),
        p_payee_account_number: payeeAccountNum.trim(),
        p_payee_account_name: payeeAccountName.trim(),
        p_vendor_invoice_number: vendorInvoiceNo.trim() || null,
        p_vendor_nrs_irn: vendorNrsIrn.trim() || null,
        p_due_date: dueDate || null,
        p_currency: currency,
        p_amount_gross_minor: parsedGrossMinor,
        p_fx_rate_to_ngn_scaled: parsedBookingFxScaled,
        p_wht_category: whtCategory,
        p_wht_exemption_reason: whtExemptionReason.trim(),
      });

      if (error) throw new Error(error.message);

      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setOrderId('');
      setSupplierId('');
      setPayeeName('');
      setPayeeTin('');
      setPayeeRc('');
      setPayeeBank('');
      setPayeeAccountNum('');
      setPayeeAccountName('');
      setVendorInvoiceNo('');
      setVendorNrsIrn('');
      setDueDate('');
      setGrossMajorStr('');
      setWhtExemptionReason('');

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-ap-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
      if (created) setSelectedBill(created as ExpenditureRequestRow);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create payout bill.');
    } finally {
      setCreatingBill(false);
    }
  };

  const handleSaveGovernance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditGovernance) return;
    setGovError(null);
    setGovMessage(null);
    const parsedNaira = Math.max(
      0,
      Number.parseInt(govThresholdNaira.replace(/[^\d]/g, '') || '0', 10)
    );
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingGov(true);
    try {
      const { error } = await supabase.rpc('update_finance_governance_settings', {
        p_owner_approval_threshold_ngn_minor: nairaToKobo(parsedNaira),
        p_require_proof_for_disbursement: govRequireProof,
        p_company_is_small_business: govSmallBiz,
      });
      if (error) throw new Error(error.message);
      setGovMessage('Owner finance governance updated and pending bills re-evaluated.');
      await queryClient.invalidateQueries({ queryKey: ['admin-ap-workspace'] });
    } catch (err) {
      setGovError(err instanceof Error ? err.message : 'Could not update governance settings.');
    } finally {
      setSavingGov(false);
    }
  };

  const migrationMissing = Boolean(
    workspaceQuery.isError &&
      workspaceQuery.error instanceof Error &&
      /relation .*expenditure_requests.* does not exist|schema cache/i.test(
        workspaceQuery.error.message
      )
  );

  if (workspaceQuery.isLoading) {
    return <LoadingState label="Loading Accounts Payable, WHT, and Order Margins..." />;
  }

  if (migrationMissing) {
    return (
      <div className="bg-surface rounded-2xl border border-amber-500/40 p-6 space-y-4 max-w-2xl">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-ink">
              Run Phase 17 AP & WHT SQL Migration First
            </h1>
            <p className="text-sm text-ink-muted">
              Open Supabase SQL Editor and run{' '}
              <code className="font-mono font-semibold text-ink">
                supabase/migrations/202612100002_phase17_ap_payouts_wht_margin.sql
              </code>{' '}
              to enable hardened Accounts Payable, Owner approval thresholds, Nigerian WHT compliance, and True Order Margins.
            </p>
          </div>
        </div>
        <Button
          onClick={() => void workspaceQuery.refetch()}
          className="!min-h-[36px] !px-3.5 !py-1.5 !text-xs"
        >
          Retry connection
        </Button>
      </div>
    );
  }

  if (workspaceQuery.isError) {
    return (
      <ErrorState
        title="Could not load Payouts & AP ledger"
        description={
          workspaceQuery.error instanceof Error
            ? workspaceQuery.error.message
            : 'Please refresh and try again.'
        }
        onRetry={() => void workspaceQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            Finance & Treasury Controls
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            Payouts, Accounts Payable, WHT & Order Margin
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Separation-of-duties approval, Owner threshold ({formatNaira(Math.round(governance.owner_approval_threshold_ngn_minor / 100))}), staged factory payouts, Nigerian 2025 WHT, and realized FX profit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => void workspaceQuery.refetch()}
            className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
          {canManage && (
            <Button
              onClick={() => setCreateOpen(true)}
              className="gap-1.5 !min-h-[36px] !px-3.5 !py-1.5 !text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              New payout bill
            </Button>
          )}
        </div>
      </div>

      {/* KPI Ribbon */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Pending Approval</div>
          <div className="text-xl font-extrabold text-ink mt-1">{metrics.pendingApproval}</div>
          <div className="text-[11px] mt-0.5">
            {metrics.ownerApprovalNeeded > 0 ? (
              <span className="font-bold text-red-600 dark:text-red-400">
                {metrics.ownerApprovalNeeded} need Owner sign-off
              </span>
            ) : (
              <span className="text-ink-muted">Queue clear</span>
            )}
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Approved Unpaid AP</div>
          <div className="text-xl font-extrabold text-ink mt-1 truncate">
            {formatNaira(Math.round(metrics.unpaidApprovedNgnMinor / 100))}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">Remaining net outflow</div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Total Disbursed (NGN)</div>
          <div className="text-xl font-extrabold text-ink mt-1 truncate">
            {formatNaira(Math.round(metrics.totalSettledNgnMinor / 100))}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">Actual settled cash</div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Unremitted WHT</div>
          <div className="text-xl font-extrabold text-ink mt-1 truncate">
            {formatNaira(Math.round(metrics.pendingWhtNgnMinor / 100))}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {metrics.pendingWhtCount} bills due 21st
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-ink-muted">Net Realized FX Impact</div>
          <div
            className={`text-xl font-extrabold mt-1 truncate ${
              metrics.totalFxDiffNgnMinor > 0
                ? 'text-red-600 dark:text-red-400'
                : metrics.totalFxDiffNgnMinor < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-ink'
            }`}
          >
            {metrics.totalFxDiffNgnMinor > 0
              ? `-${formatNaira(Math.round(metrics.totalFxDiffNgnMinor / 100))}`
              : metrics.totalFxDiffNgnMinor < 0
                ? `+${formatNaira(Math.round(Math.abs(metrics.totalFxDiffNgnMinor) / 100))}`
                : 'NGN 0'}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {metrics.totalFxDiffNgnMinor > 0
              ? 'Net FX loss on settlement'
              : metrics.totalFxDiffNgnMinor < 0
                ? 'Net FX gain on settlement'
                : 'No FX variance yet'}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-3">
        {(
          [
            { id: 'bills', label: `Bills & Payouts (${bills.length})`, icon: Receipt },
            { id: 'margins', label: `Order True Margins (${marginSnapshots.length})`, icon: TrendingUp },
            { id: 'wht', label: `WHT & NRS Tax (${whtBills.length})`, icon: ShieldCheck },
            { id: 'governance', label: 'Owner Governance', icon: Settings },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                active
                  ? 'bg-brand text-brand-ink'
                  : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BILLS & PAYOUTS */}
      {activeTab === 'bills' && (
        <div className="space-y-4">
          <div className="bg-surface rounded-2xl border border-line p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search BS-EXP reference, payee, order BS-ORD, or invoice #..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-line bg-surface-soft text-xs text-ink"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'owner_needed' | ExpenditureStatus)
              }
              className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
            >
              <option value="all">All statuses</option>
              <option value="pending_approval">Pending approval</option>
              <option value="owner_needed">Needs Owner sign-off</option>
              <option value="approved">Approved (unpaid)</option>
              <option value="partially_paid">Partially paid</option>
              <option value="paid">Fully paid</option>
              <option value="rejected">Rejected</option>
              <option value="voided">Voided</option>
            </select>
          </div>

          {filteredBills.length === 0 ? (
            <EmptyState
              title="No expenditure bills in this view"
              description="Create a factory deposit, freight bill, clearing cost, or reimbursement to track approvals, Nigerian WHT, and true order profit."
              actionLabel={canManage ? 'Create payout bill' : undefined}
              onAction={canManage ? () => setCreateOpen(true) : undefined}
            />
          ) : (
            <div className="bg-surface rounded-2xl border border-line overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-soft text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="px-4 py-3">Ref & Bill</th>
                      <th className="px-3 py-3">Payee & Order</th>
                      <th className="px-3 py-3">Gross / WHT</th>
                      <th className="px-3 py-3">Net / Paid</th>
                      <th className="px-3 py-3">Status & Gate</th>
                      <th className="px-4 py-3 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredBills.map((bill) => {
                      const ordRef = bill.order_id ? orderRefById.get(bill.order_id) ?? null : null;
                      const needsOwner =
                        bill.requires_owner_approval ||
                        bill.booked_ngn_gross_minor >=
                          governance.owner_approval_threshold_ngn_minor;
                      return (
                        <tr
                          key={bill.id}
                          onClick={() => setSelectedBill(bill)}
                          className="hover:bg-surface-soft cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3 max-w-[240px]">
                            <div className="font-mono font-extrabold text-accent">{bill.reference}</div>
                            <div className="font-bold text-ink truncate">{bill.title}</div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {PAYOUT_CATEGORY_META[bill.payout_category]?.label ?? bill.payout_category}
                            </div>
                          </td>
                          <td className="px-3 py-3 max-w-[200px]">
                            <div className="font-semibold text-ink truncate">{bill.payee_name}</div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {ordRef ? `Order: ${ordRef}` : 'Overhead / Non-order'}
                              {bill.vendor_invoice_number ? ` | Inv ${bill.vendor_invoice_number}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="font-bold text-ink">
                              {formatMinorMoney(bill.amount_gross_minor, bill.currency)}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              WHT {(bill.wht_rate_bps / 100).toFixed(1)}%
                              {bill.wht_no_tin_doubled ? ' (2x no TIN)' : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="font-bold text-ink">
                              {formatMinorMoney(bill.net_payout_minor, bill.currency)}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              Paid: {formatMinorMoney(bill.amount_paid_minor, bill.currency)}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge
                                tone={
                                  bill.status === 'paid'
                                    ? 'success'
                                    : bill.status === 'approved' || bill.status === 'partially_paid'
                                      ? 'info'
                                      : bill.status === 'pending_approval'
                                        ? 'warning'
                                        : 'danger'
                                }
                                label={bill.status.replace(/_/g, ' ')}
                              />
                              {needsOwner && bill.status === 'pending_approval' && (
                                <StatusBadge tone="danger" label="Owner" />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <span className="px-2.5 py-1.5 rounded-lg bg-surface-subtle font-semibold text-ink">
                              Open
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRUE ORDER MARGIN BOARD */}
      {activeTab === 'margins' && (
        <div className="bg-surface rounded-2xl border border-line overflow-hidden">
          {marginSnapshots.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-muted">
              No active NGN orders or order-linked expenditure bills recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-soft text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">Order</th>
                    <th className="px-3 py-3">Customer Inflow (NGN)</th>
                    <th className="px-3 py-3">Booked AP Costs</th>
                    <th className="px-3 py-3">Realized FX</th>
                    <th className="px-3 py-3">True Realized Profit</th>
                    <th className="px-4 py-3">Margin Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {marginSnapshots.map((m) => (
                    <tr key={m.orderId} className="hover:bg-surface-soft">
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/orders/${m.orderReference}`}
                          className="font-mono font-bold text-accent hover:underline"
                        >
                          {m.orderReference}
                        </Link>
                        <div className="text-[11px] text-ink-muted">
                          {m.orderStatus.replace(/_/g, ' ')} | {m.billCount} AP bills
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-bold text-ink">
                          {formatNaira(Math.round(m.confirmedCustomerInflowNgnMinor / 100))}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Order total: {formatNaira(Math.round(m.quotedOrderTotalNgnMinor / 100))}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-bold text-ink">
                          {formatNaira(Math.round(m.actualBookedCostsNgnMinor / 100))}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Settled cash: {formatNaira(Math.round(m.actualDisbursedNgnMinor / 100))}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-semibold">
                        <span
                          className={
                            m.realizedFxDiffNgnMinor > 0
                              ? 'text-red-600 dark:text-red-400'
                              : m.realizedFxDiffNgnMinor < 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-ink-muted'
                          }
                        >
                          {m.realizedFxDiffNgnMinor > 0
                            ? `-${formatNaira(Math.round(m.realizedFxDiffNgnMinor / 100))} loss`
                            : m.realizedFxDiffNgnMinor < 0
                              ? `+${formatNaira(Math.round(Math.abs(m.realizedFxDiffNgnMinor) / 100))} gain`
                              : 'NGN 0'}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div
                          className={`font-extrabold ${
                            m.trueRealizedProfitNgnMinor < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {formatNaira(Math.round(m.trueRealizedProfitNgnMinor / 100))}
                        </div>
                        {m.trueMarginPercent !== null && (
                          <div className="text-[11px] text-ink-muted">{m.trueMarginPercent}% net margin</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge
                          tone={m.hasMarginErosion ? 'danger' : m.billCount > 0 ? 'success' : 'neutral'}
                          label={
                            m.hasMarginErosion
                              ? 'Margin alert'
                              : m.billCount > 0
                                ? 'Healthy'
                                : 'No AP linked'
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: WHT & NRS TAX COMPLIANCE LEDGER */}
      {activeTab === 'wht' && (
        <div className="bg-surface rounded-2xl border border-line overflow-hidden">
          {whtBills.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-muted">
              No taxable WHT deductions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-soft text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">Bill & Payee</th>
                    <th className="px-3 py-3">TIN & Vendor NRS IRN</th>
                    <th className="px-3 py-3">Rate & Deducted WHT</th>
                    <th className="px-3 py-3">Statutory Due (21st)</th>
                    <th className="px-4 py-3">Remittance Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {whtBills.map((b) => {
                    const isOverdue =
                      b.wht_remittance_status === 'pending' &&
                      Boolean(b.wht_due_date) &&
                      new Date(b.wht_due_date!).getTime() < Date.now();
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setSelectedBill(b)}
                        className="hover:bg-surface-soft cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-accent">{b.reference}</div>
                          <div className="font-semibold text-ink">{b.payee_name}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-ink">
                            TIN: {b.payee_tin || <span className="text-red-600 font-bold">Missing (2x applied)</span>}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            NRS IRN: {b.vendor_nrs_irn || 'Not recorded'}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-bold text-ink">
                            {formatMinorMoney(b.wht_amount_minor, b.currency)}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {(b.wht_rate_bps / 100).toFixed(1)}%
                            {b.wht_no_tin_doubled ? ' (doubled)' : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className={isOverdue ? 'font-bold text-red-600 dark:text-red-400' : 'text-ink'}>
                            {b.wht_due_date || 'Set on payout'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge
                            tone={
                              b.wht_remittance_status === 'remitted'
                                ? 'success'
                                : isOverdue
                                  ? 'danger'
                                  : 'warning'
                            }
                            label={
                              b.wht_remittance_status === 'remitted'
                                ? `Remitted (${b.wht_remittance_reference || 'OK'})`
                                : isOverdue
                                  ? 'Overdue'
                                  : 'Pending'
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: OWNER FINANCE GOVERNANCE SETTINGS */}
      {activeTab === 'governance' && (
        <div className="bg-surface rounded-2xl border border-line p-6 max-w-2xl space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
                <Lock className="w-4 h-4 text-accent" />
                Owner Financial Governance Controls
              </h2>
              <p className="text-xs text-ink-muted mt-1">
                Enforced directly inside PostgreSQL RPCs. Only the Owner can modify these limits; every change is logged to the immutable audit log and re-evaluated on pending bills immediately.
              </p>
            </div>
            <StatusBadge
              tone={canEditGovernance ? 'success' : 'neutral'}
              label={canEditGovernance ? 'Owner editable' : 'Read-only'}
            />
          </div>

          <form onSubmit={handleSaveGovernance} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                Owner-Only High-Value Payout Approval Threshold (NGN)
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                disabled={!canEditGovernance}
                value={govThresholdNaira}
                onChange={(e) => setGovThresholdNaira(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3.5 py-2.5 text-sm font-bold text-ink"
              />
              <p className="text-[11px] text-ink-muted mt-1">
                Default: NGN 1,000,000. Any NGN or foreign-currency bill whose booked NGN gross meets or exceeds this threshold can ONLY be approved by the Owner. Set to 0 to require Owner sign-off on all bills.
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-soft p-3.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEditGovernance}
                checked={govRequireProof}
                onChange={(e) => setGovRequireProof(e.target.checked)}
                className="mt-0.5 rounded border-line"
              />
              <div className="text-xs">
                <div className="font-bold text-ink">
                  Require supporting invoice/proforma proof before disbursement
                </div>
                <div className="text-ink-muted mt-0.5">
                  When enabled, Postgres blocks Finance from posting a disbursement until at least one private Cloudinary invoice or receipt is attached to the bill.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-soft p-3.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEditGovernance}
                checked={govSmallBiz}
                onChange={(e) => setGovSmallBiz(e.target.checked)}
                className="mt-0.5 rounded border-line"
              />
              <div className="text-xs">
                <div className="font-bold text-ink">
                  Enable Nigeria WHT Small-Business Payer Exemption (&lt;= NGN 25M annual turnover)
                </div>
                <div className="text-ink-muted mt-0.5">
                  Allows 0% WHT exemption on resident bills up to NGN 2,000,000 cumulative per vendor per calendar month ONLY when the vendor provides a valid TIN.
                </div>
              </div>
            </label>

            {govError && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">{govError}</p>
            )}
            {govMessage && (
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {govMessage}
              </p>
            )}

            {canEditGovernance && (
              <Button
                type="submit"
                disabled={savingGov}
                className="gap-1.5 !min-h-[38px] !px-4 !py-2 !text-xs"
              >
                {savingGov ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Landmark className="w-3.5 h-3.5" />}
                Save Owner Governance Settings
              </Button>
            )}
          </form>
        </div>
      )}

      {/* Create New Payout Bill Modal */}
      <Dialog
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        titleId="create-ap-bill-title"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateBill} className="p-6 space-y-4">
          <div>
            <h2 id="create-ap-bill-title" className="text-lg font-extrabold text-ink">
              Create Expenditure / Factory Payout Bill
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              WHT, 2x no-TIN rules, NGN equivalents, and the Owner approval gate are calculated and verified on the server.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Bill title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. 30% Factory Deposit for BS-ORD-100012"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payout category *</label>
              <select
                value={payoutCategory}
                onChange={(e) => setPayoutCategory(e.target.value as PayoutCategory)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                {(Object.keys(PAYOUT_CATEGORY_META) as PayoutCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {PAYOUT_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Linked Order {isOrderLinkedCategory(payoutCategory) ? '(Required *)' : '(Optional)'}
              </label>
              <select
                value={orderId}
                required={isOrderLinkedCategory(payoutCategory)}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value="">
                  {isOrderLinkedCategory(payoutCategory) ? 'Select order...' : 'No order (overhead)'}
                </option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.reference} ({o.status.replace(/_/g, ' ')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payee type *</label>
              <select
                value={payeeType}
                onChange={(e) => setPayeeType(e.target.value as PayeeType)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value="foreign_factory">Foreign factory / supplier</option>
                <option value="freight_forwarder">Freight forwarder</option>
                <option value="customs_broker">Customs clearing broker</option>
                <option value="local_vendor">Local Nigerian vendor</option>
                <option value="staff">Internal staff (reimbursement)</option>
                <option value="tax_authority">Tax / regulatory authority</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Supplier (optional link)</label>
              <select
                value={supplierId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSupplierId(id);
                  const found = suppliers.find((s) => s.id === id);
                  if (found && !payeeName) setPayeeName(found.name);
                }}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value="">None / External payee</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.country})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payee legal name *</label>
              <input
                type="text"
                required
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder="Vendor, factory alias, or staff name"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Vendor invoice # (duplicate protected)
              </label>
              <input
                type="text"
                value={vendorInvoiceNo}
                onChange={(e) => setVendorInvoiceNo(e.target.value)}
                placeholder="e.g. INV-2026-041"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Payee TIN (prevents 2x WHT penalty)
              </label>
              <input
                type="text"
                value={payeeTin}
                onChange={(e) => setPayeeTin(e.target.value)}
                placeholder="e.g. 12345678-0001"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Vendor NRS IRN (for Input VAT credit)
              </label>
              <input
                type="text"
                value={vendorNrsIrn}
                onChange={(e) => setVendorNrsIrn(e.target.value)}
                placeholder="Inbound e-invoice IRN (optional)"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Currency *</label>
              <select
                value={currency}
                onChange={(e) => {
                  const next = e.target.value as ExpenditureCurrency;
                  setCurrency(next);
                  if (next === 'NGN') setFxRateStr('1');
                }}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value="NGN">NGN (Naira)</option>
                <option value="USD">USD (US Dollar)</option>
                <option value="CNY">CNY (Chinese Yuan)</option>
                <option value="GBP">GBP (British Pound)</option>
                <option value="EUR">EUR (Euro)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Gross amount ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={grossMajorStr}
                onChange={(e) => setGrossMajorStr(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-bold text-ink"
              />
            </div>

            {currency !== 'NGN' && (
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Booking FX rate (NGN per 1 {currency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={fxRateStr}
                  onChange={(e) => setFxRateStr(e.target.value)}
                  placeholder="e.g. 1550.00"
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-bold text-ink"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Due date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Nigeria 2024/2025 WHT Tax Category *
              </label>
              <select
                value={whtCategory}
                onChange={(e) => setWhtCategory(e.target.value as WhtCategory)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                {WHT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {(whtCategory === 'direct_manufacturer_goods' ||
              whtCategory === 'exempt_small_business_under_2m') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  WHT exemption basis note *
                </label>
                <input
                  type="text"
                  required
                  value={whtExemptionReason}
                  onChange={(e) => setWhtExemptionReason(e.target.value)}
                  placeholder="Confirm direct manufacturer status or statutory exemption details"
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payee bank name</label>
              <input
                type="text"
                value={payeeBank}
                onChange={(e) => setPayeeBank(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payee account number</label>
              <input
                type="text"
                value={payeeAccountNum}
                onChange={(e) => setPayeeAccountNum(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payee account name</label>
              <input
                type="text"
                value={payeeAccountName}
                onChange={(e) => setPayeeAccountName(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Payee RC / BN #</label>
              <input
                type="text"
                value={payeeRc}
                onChange={(e) => setPayeeRc(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Notes</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>
          </div>

          {/* Live Tax & Governance Calculation Preview */}
          {parsedGrossMinor > 0 && (
            <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-2 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <span className="text-ink-muted block">WHT ({(createPreview.effectiveRateBps / 100).toFixed(1)}%)</span>
                  <strong className="text-ink">
                    {formatMinorMoney(createPreview.whtAmountMinor, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-ink-muted block">Net Payable</span>
                  <strong className="text-accent">
                    {formatMinorMoney(createPreview.netPayoutMinor, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-ink-muted block">Booked NGN Gross</span>
                  <strong className="text-ink">
                    {formatNaira(Math.round(createPreview.bookedNgnGrossMinor / 100))}
                  </strong>
                </div>
              </div>
              {createPreview.warnings.map((w) => (
                <div
                  key={w}
                  className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {createError && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{createError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              className="!min-h-[36px] !px-3.5 !py-1.5 !text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={creatingBill || !title.trim() || !payeeName.trim() || parsedGrossMinor <= 0}
              className="!min-h-[36px] !px-4 !py-1.5 !text-xs"
            >
              {creatingBill ? 'Submitting...' : 'Submit bill for approval'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Slide-Over Bill Inspector & Disbursement Drawer */}
      <AdminPayoutBillDrawer
        bill={selectedBill}
        orderReference={selectedBill?.order_id ? orderRefById.get(selectedBill.order_id) ?? null : null}
        governance={governance}
        staffRole={staffRole}
        currentUserId={user?.id ?? null}
        canApprove={canManage}
        canDisburse={canDisburse}
        onClose={() => setSelectedBill(null)}
        onBillMutated={(updated) => {
          if (updated) setSelectedBill(updated);
        }}
      />
    </div>
  );
};
