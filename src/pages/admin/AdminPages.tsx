import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Edit3, Landmark, Loader2, Plus, RefreshCw, ShieldCheck, SlidersHorizontal, UserPlus } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { formatNaira, koboToNaira, nairaToKobo } from '../../lib/pricing.ts';
import { STAFF_ROLE_DEFINITIONS, hasAdminPermission } from '../../lib/rbac.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import {
  paymentAccountFormSchema,
  pricingTierFormSchema,
  staffMemberFormSchema,
  staffRoleValues,
} from '../../lib/authValidation.ts';
import type {
  AuditLogRow,
  PaymentAccountRow,
  PricingTierRow,
  StaffRole,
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

export const AdminQueuePage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Request queue</h1>
      <p className="text-sm text-ink-muted mt-1">Incoming customer sourcing requests awaiting quote preparation.</p>
    </div>
    <EmptyState
      title="No incoming requests loaded"
      description="Live customer requests and the quote builder connect in Phases 6 and 7."
    />
  </div>
);

export const AdminOrdersPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders & Milestones</h1>
      <p className="text-sm text-ink-muted mt-1">Manage active orders, sample approvals, dated photo evidence, and shipment milestones.</p>
    </div>
    <EmptyState
      title="No active orders loaded"
      description="Accepted customer orders and private Cloudinary inspection uploads connect in Phases 8 and 9."
    />
  </div>
);

export const AdminPaymentsPage: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canManageAccounts = hasAdminPermission(staffRole, 'payment_accounts:manage');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [currency, setCurrency] = useState('NGN');
  const [bankName, setBankName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [routingOrSwift, setRoutingOrSwift] = useState('');
  const [instructions, setInstructions] = useState('Include your order reference in your transfer narration.');
  const [isActive, setIsActive] = useState(true);
  const [isDefault, setIsDefault] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const accountsQuery = useQuery<PaymentAccountRow[]>({
    queryKey: ['admin-payment-accounts'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');
      const { data, error } = await supabase
        .from('payment_accounts')
        .select('*')
        .order('currency', { ascending: true })
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data as PaymentAccountRow[]) ?? [];
    },
  });

  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setCurrency('NGN');
    setBankName('');
    setAccountName('');
    setAccountNumber('');
    setRoutingOrSwift('');
    setInstructions('Include your order reference in your transfer narration.');
    setIsActive(true);
    setIsDefault(true);
    setFormError(null);
  };

  const openNewForm = () => {
    resetForm();
    setFormSuccess(null);
    setFormOpen(true);
  };

  const openEditForm = (acct: PaymentAccountRow) => {
    setEditingId(acct.id);
    setLabel(acct.label);
    setCurrency(acct.currency);
    setBankName(acct.bank_name);
    setAccountName(acct.account_name);
    setAccountNumber(acct.account_number);
    setRoutingOrSwift(acct.routing_or_swift ?? '');
    setInstructions(acct.instructions ?? '');
    setIsActive(acct.is_active);
    setIsDefault(acct.is_default);
    setFormError(null);
    setFormSuccess(null);
    setFormOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const parsed = paymentAccountFormSchema.safeParse({
      label,
      currency,
      bankName,
      accountName,
      accountNumber,
      routingOrSwift,
      instructions,
      isActive,
      isDefault,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check the bank account details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFormError('Supabase client is not configured.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.rpc('upsert_payment_account', {
        p_account_id: editingId,
        p_label: parsed.data.label,
        p_currency: parsed.data.currency,
        p_bank_name: parsed.data.bankName,
        p_account_name: parsed.data.accountName,
        p_account_number: parsed.data.accountNumber,
        p_routing_or_swift: parsed.data.routingOrSwift || null,
        p_instructions:
          parsed.data.instructions || 'Include your order reference in your transfer narration.',
        p_is_active: parsed.data.isActive,
        p_is_default: parsed.data.isDefault,
      });

      if (error) {
        setFormError(error.message);
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-payment-accounts'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] });
      setFormSuccess(
        editingId
          ? 'Settlement bank account updated and recorded in the audit log.'
          : 'New settlement bank account saved and recorded in the audit log.'
      );
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save bank account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Payments & Settlement Accounts</h1>
        <p className="text-sm text-ink-muted mt-1">
          Manage live settlement bank accounts snapshotted onto customer invoices and review cleared bank transfers.
        </p>
      </div>

      {/* Live Dynamic Settlement Bank Accounts */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink flex items-center gap-2">
              <Landmark className="w-5 h-5 text-accent" />
              <span>Settlement bank accounts</span>
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
              Updating the default account takes effect immediately on new invoices with zero code change or rebuild. Only active Owners can add or edit bank accounts.
            </p>
          </div>
          {canManageAccounts && (
            <Button variant="primary" onClick={openNewForm}>
              <Plus className="w-4 h-4" />
              <span>Add bank account</span>
            </Button>
          )}
        </div>

        {formSuccess && (
          <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {formSuccess}
          </div>
        )}

        {canManageAccounts && formOpen && (
          <form
            onSubmit={handleSaveAccount}
            className="bg-surface rounded-xl border border-line-strong p-5 sm:p-6 space-y-4"
            noValidate
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-ink">
                {editingId ? 'Edit settlement bank account' : 'Add settlement bank account'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  resetForm();
                }}
                className="text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="ba-label" className="block text-xs font-semibold text-ink">
                  Internal label
                </label>
                <input
                  id="ba-label"
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Primary NGN Operations Account"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ba-currency" className="block text-xs font-semibold text-ink">
                  Currency (3 letters)
                </label>
                <input
                  id="ba-currency"
                  type="text"
                  required
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  placeholder="NGN"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono uppercase text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ba-bank" className="block text-xs font-semibold text-ink">
                  Bank name
                </label>
                <input
                  id="ba-bank"
                  type="text"
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Enter official bank name"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ba-acct-name" className="block text-xs font-semibold text-ink">
                  Account name
                </label>
                <input
                  id="ba-acct-name"
                  type="text"
                  required
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="BesideBanq / BesideShop legal account name"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ba-acct-num" className="block text-xs font-semibold text-ink">
                  Account number
                </label>
                <input
                  id="ba-acct-num"
                  type="text"
                  required
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="10-digit NUBAN or account number"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ba-routing" className="block text-xs font-semibold text-ink">
                  Routing or SWIFT code (optional)
                </label>
                <input
                  id="ba-routing"
                  type="text"
                  value={routingOrSwift}
                  onChange={(e) => setRoutingOrSwift(e.target.value)}
                  placeholder="Optional for foreign currency accounts"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ba-instructions" className="block text-xs font-semibold text-ink">
                Customer transfer instructions
              </label>
              <input
                id="ba-instructions"
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => {
                    setIsActive(e.target.checked);
                    if (!e.target.checked) setIsDefault(false);
                  }}
                  className="w-4 h-4 rounded"
                />
                <span className="font-medium text-ink">Account is active</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  disabled={!isActive}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span className="font-medium text-ink">Use as default for {currency || 'this currency'} invoices</span>
              </label>
            </div>

            {formError && (
              <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
                {formError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingId ? 'Save bank account' : 'Create bank account'}</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        )}

        {accountsQuery.isLoading ? (
          <LoadingState rows={2} label="Loading settlement bank accounts" />
        ) : accountsQuery.isError ? (
          <ErrorState
            description={accountsQuery.error instanceof Error ? accountsQuery.error.message : 'Unable to load bank accounts.'}
            onRetry={() => void accountsQuery.refetch()}
          />
        ) : (accountsQuery.data ?? []).length === 0 ? (
          <EmptyState
            title="No settlement bank accounts configured yet"
            description={
              canManageAccounts
                ? 'Add your official bank account here so accepted quotes automatically generate official invoices with live settlement details.'
                : 'An active Owner must configure at least one settlement bank account before invoices can be issued.'
            }
            actionLabel={canManageAccounts ? 'Add bank account' : undefined}
            onAction={canManageAccounts ? openNewForm : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(accountsQuery.data ?? []).map((acct) => (
              <div key={acct.id} className="bg-surface rounded-xl border border-line p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-bold text-ink">{acct.label}</div>
                    <div className="text-xs text-ink-muted">{acct.bank_name}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone="info" label={acct.currency} />
                    {acct.is_default && <StatusBadge tone="success" label="Default" />}
                    {!acct.is_active && <StatusBadge tone="neutral" label="Inactive" />}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1 text-xs">
                  <div className="text-ink-muted">Account name: <span className="font-semibold text-ink">{acct.account_name}</span></div>
                  <div className="text-ink-muted">
                    Account number: <span className="font-mono font-bold text-ink text-sm">{acct.account_number}</span>
                  </div>
                  {acct.routing_or_swift && (
                    <div className="text-ink-muted">Routing / SWIFT: <span className="font-mono text-ink">{acct.routing_or_swift}</span></div>
                  )}
                </div>

                {acct.instructions && (
                  <p className="text-xs text-ink-muted leading-relaxed">{acct.instructions}</p>
                )}

                {canManageAccounts && (
                  <div className="pt-1 flex justify-end">
                    <Button variant="secondary" onClick={() => openEditForm(acct)} className="min-h-[36px] text-xs px-3 py-1.5">
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit account</span>
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Phase 8 Payment Proof Queue */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Customer payment proof review</h2>
        <EmptyState
          title="No pending payment proofs"
          description="Manual bank transfer proof uploads, cleared bank verification, and official receipt issuance connect in Phase 8."
        />
      </section>
    </div>
  );
};

export const AdminVerificationsPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Business verification review</h1>
      <p className="text-sm text-ink-muted mt-1">Review CAC and TIN submissions for organisations requesting tax invoices or credit. Restricted by RBAC to Owner, Admin, and Compliance roles.</p>
    </div>
    <EmptyState
      title="No verification submissions"
      description="KYB review workflows connect in Phase 10."
    />
  </div>
);

export const AdminSuppliersPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Suppliers (Staff only)</h1>
      <p className="text-sm text-ink-muted mt-1">Internal directory of international supplier partners and cost notes protected by staff-only Postgres RLS.</p>
    </div>
    <EmptyState
      title="Supplier directory ready in Postgres"
      description="Staff CRUD screens for the suppliers and supplier_quote_costs tables connect alongside request and quote management in Phases 6 and 7."
    />
  </div>
);

export const AdminPricingPage: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canManagePricing = hasAdminPermission(staffRole, 'pricing:manage');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [sortOrderText, setSortOrderText] = useState('');
  const [label, setLabel] = useState('');
  const [minValueText, setMinValueText] = useState('');
  const [maxValueText, setMaxValueText] = useState('');
  const [isCustom, setIsCustom] = useState(false);
  const [feeNairaText, setFeeNairaText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const tiersQuery = useQuery<PricingTierRow[]>({
    queryKey: ['admin-pricing-tiers'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');
      const { data, error } = await supabase
        .from('pricing_tiers')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw new Error(error.message);
      return (data as PricingTierRow[]) ?? [];
    },
  });

  const tiers = tiersQuery.data ?? [];

  const resetForm = () => {
    const nextSort = tiers.length > 0 ? Math.max(...tiers.map((t) => t.sort_order)) + 1 : 1;
    setEditingId(null);
    setSortOrderText(String(nextSort));
    setLabel('');
    setMinValueText('0');
    setMaxValueText('');
    setIsCustom(false);
    setFeeNairaText('');
    setIsActive(true);
    setFormError(null);
  };

  const openNewTierForm = () => {
    resetForm();
    setFormSuccess(null);
    setFormOpen(true);
  };

  const openEditTierForm = (tier: PricingTierRow) => {
    setEditingId(tier.id);
    setSortOrderText(String(tier.sort_order));
    setLabel(tier.label);
    setMinValueText(String(koboToNaira(tier.min_value_minor)));
    setMaxValueText(tier.max_value_minor !== null ? String(koboToNaira(tier.max_value_minor)) : '');
    setIsCustom(tier.is_custom);
    setFeeNairaText(!tier.is_custom && tier.fee_minor !== null ? String(koboToNaira(tier.fee_minor)) : '');
    setIsActive(tier.is_active);
    setFormError(null);
    setFormSuccess(null);
    setFormOpen(true);
  };

  const parseOptionalInteger = (raw: string): number | null => {
    const cleaned = raw.replace(/[^\d]/g, '');
    if (!cleaned) return null;
    return parseInt(cleaned, 10);
  };

  const handleSaveTier = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const sortOrder = parseOptionalInteger(sortOrderText);
    const minValueNaira = parseOptionalInteger(minValueText);
    const maxValueNaira = parseOptionalInteger(maxValueText);
    const feeNaira = isCustom ? null : parseOptionalInteger(feeNairaText);

    const parsed = pricingTierFormSchema.safeParse({
      sortOrder: sortOrder ?? -1,
      label,
      minValueNaira: minValueNaira ?? -1,
      maxValueNaira,
      isCustom,
      feeNaira,
      isActive,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review the pricing tier fields.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFormError('Supabase client is not configured.');
      return;
    }

    const payload = {
      sort_order: parsed.data.sortOrder,
      label: parsed.data.label,
      min_value_minor: nairaToKobo(parsed.data.minValueNaira),
      max_value_minor:
        parsed.data.maxValueNaira !== null ? nairaToKobo(parsed.data.maxValueNaira) : null,
      is_custom: parsed.data.isCustom,
      fee_minor:
        !parsed.data.isCustom && parsed.data.feeNaira !== null
          ? nairaToKobo(parsed.data.feeNaira)
          : null,
      currency: 'NGN',
      is_active: parsed.data.isActive,
    };

    setSaving(true);
    try {
      const { error } = editingId
        ? await supabase.from('pricing_tiers').update(payload).eq('id', editingId)
        : await supabase.from('pricing_tiers').insert(payload);

      if (error) {
        setFormError(error.message);
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-pricing-tiers'] });
      await queryClient.invalidateQueries({ queryKey: ['public-pricing-tiers'] });
      setFormSuccess(
        editingId
          ? 'Pricing tier updated live. The public fee calculator now uses the updated schedule.'
          : 'New pricing tier added live to the fee schedule.'
      );
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save pricing tier.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTierActive = async (tier: PricingTierRow) => {
    setFormError(null);
    setFormSuccess(null);
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error } = await supabase
      .from('pricing_tiers')
      .update({ is_active: !tier.is_active })
      .eq('id', tier.id);

    if (error) {
      setFormError(error.message);
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ['admin-pricing-tiers'] });
    await queryClient.invalidateQueries({ queryKey: ['public-pricing-tiers'] });
    setFormSuccess(
      `"${tier.label}" is now ${!tier.is_active ? 'active on the public calculator' : 'hidden from the public calculator'}.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Pricing settings</h1>
          <p className="text-sm text-ink-muted mt-1">
            Published service fee schedule in Nigerian Naira stored in Postgres integer kobo. Changes update the public fee calculator immediately with zero rebuild.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => void tiersQuery.refetch()}
            className="min-h-[40px] text-xs px-3 py-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
          {canManagePricing && (
            <Button variant="primary" onClick={openNewTierForm}>
              <Plus className="w-4 h-4" />
              <span>Add pricing tier</span>
            </Button>
          )}
        </div>
      </div>

      {!canManagePricing && (
        <div className="p-4 rounded-xl bg-surface border border-line text-xs sm:text-sm text-ink-muted flex items-center gap-2.5">
          <SlidersHorizontal className="w-4 h-4 text-accent flex-shrink-0" />
          <span>Read-only for your role. Only active Owner and Operations Admin roles can edit pricing tiers.</span>
        </div>
      )}

      {formError && !formOpen && (
        <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
          {formError}
        </div>
      )}

      {formSuccess && (
        <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
          {formSuccess}
        </div>
      )}

      {canManagePricing && formOpen && (
        <form
          onSubmit={handleSaveTier}
          className="bg-surface rounded-xl border border-line-strong p-5 sm:p-6 space-y-4"
          noValidate
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">
              {editingId ? 'Edit pricing tier' : 'Add pricing tier'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="pt-label" className="block text-xs font-semibold text-ink">
                Display label
              </label>
              <input
                id="pt-label"
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="NGN 1,000,001 to NGN 3,000,000"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pt-sort" className="block text-xs font-semibold text-ink">
                Order (unique integer)
              </label>
              <input
                id="pt-sort"
                type="text"
                inputMode="numeric"
                required
                value={sortOrderText}
                onChange={(e) => setSortOrderText(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="1"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pt-min" className="block text-xs font-semibold text-ink">
                Min product value (NGN)
              </label>
              <input
                id="pt-min"
                type="text"
                inputMode="numeric"
                required
                value={minValueText}
                onChange={(e) => setMinValueText(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="0"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pt-max" className="block text-xs font-semibold text-ink">
                Max product value (NGN, blank = open-ended)
              </label>
              <input
                id="pt-max"
                type="text"
                inputMode="numeric"
                value={maxValueText}
                onChange={(e) => setMaxValueText(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="Leave blank for top tier"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pt-fee" className="block text-xs font-semibold text-ink">
                Service fee (NGN)
              </label>
              <input
                id="pt-fee"
                type="text"
                inputMode="numeric"
                disabled={saving || isCustom}
                value={isCustom ? '' : feeNairaText}
                onChange={(e) => setFeeNairaText(e.target.value.replace(/[^\d]/g, ''))}
                placeholder={isCustom ? 'Custom quote' : '50000'}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isCustom}
                onChange={(e) => {
                  setIsCustom(e.target.checked);
                  if (e.target.checked) setFeeNairaText('');
                }}
                className="w-4 h-4 rounded"
              />
              <span className="font-medium text-ink">Custom quote tier (no fixed Naira fee)</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <span className="font-medium text-ink">Active on public calculator</span>
            </label>
          </div>

          {formError && (
            <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
              {formError}
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving tier...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingId ? 'Save tier changes' : 'Create pricing tier'}</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {tiersQuery.isLoading ? (
        <LoadingState rows={4} label="Loading pricing tiers" />
      ) : tiersQuery.isError ? (
        <ErrorState
          description={tiersQuery.error instanceof Error ? tiersQuery.error.message : 'Unable to load pricing tiers.'}
          onRetry={() => void tiersQuery.refetch()}
        />
      ) : tiers.length === 0 ? (
        <EmptyState
          title="No pricing tiers configured"
          description="Add your first service fee tier to publish it to the calculator."
          actionLabel={canManagePricing ? 'Add pricing tier' : undefined}
          onAction={canManagePricing ? openNewTierForm : undefined}
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block bg-surface rounded-xl border border-line overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                  <th className="py-3 px-4 font-semibold">#</th>
                  <th className="py-3 px-4 font-semibold">Product value range</th>
                  <th className="py-3 px-4 font-semibold text-right">Service fee</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  {canManagePricing && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tiers.map((tier) => (
                  <tr key={tier.id}>
                    <td className="py-3 px-4 font-mono text-xs text-ink-muted">{tier.sort_order}</td>
                    <td className="py-3 px-4">
                      <div className="text-ink font-medium">{tier.label}</div>
                      <div className="text-[11px] font-mono text-ink-muted">
                        {formatNaira(koboToNaira(tier.min_value_minor))} to{' '}
                        {tier.max_value_minor !== null ? formatNaira(koboToNaira(tier.max_value_minor)) : 'Unlimited'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-ink tabular-nums">
                      {tier.is_custom || tier.fee_minor === null
                        ? 'Custom'
                        : formatNaira(koboToNaira(tier.fee_minor))}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge
                        tone={tier.is_active ? 'success' : 'neutral'}
                        label={tier.is_active ? 'Active' : 'Hidden'}
                      />
                    </td>
                    {canManagePricing && (
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        <Button
                          variant="secondary"
                          className="min-h-[34px] text-xs px-3 py-1"
                          onClick={() => openEditTierForm(tier)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          className="min-h-[34px] text-xs px-3 py-1"
                          onClick={() => void handleToggleTierActive(tier)}
                        >
                          {tier.is_active ? 'Hide' : 'Activate'}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="md:hidden space-y-3">
            {tiers.map((tier) => (
              <div key={tier.id} className="bg-surface rounded-xl border border-line p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-ink-muted">Tier #{tier.sort_order}</div>
                    <div className="font-bold text-sm text-ink">{tier.label}</div>
                  </div>
                  <StatusBadge
                    tone={tier.is_active ? 'success' : 'neutral'}
                    label={tier.is_active ? 'Active' : 'Hidden'}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">Service fee</span>
                  <span className="font-mono font-bold text-ink text-sm tabular-nums">
                    {tier.is_custom || tier.fee_minor === null
                      ? 'Custom'
                      : formatNaira(koboToNaira(tier.fee_minor))}
                  </span>
                </div>
                {canManagePricing && (
                  <div className="pt-2 border-t border-line flex items-center justify-end gap-2">
                    <Button
                      variant="secondary"
                      className="min-h-[34px] text-xs px-3 py-1"
                      onClick={() => openEditTierForm(tier)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-[34px] text-xs px-3 py-1"
                      onClick={() => void handleToggleTierActive(tier)}
                    >
                      {tier.is_active ? 'Hide' : 'Activate'}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export const AdminStaffPage: React.FC = () => {
  const { staffRole, user, refreshAccountData } = useAuth();
  const queryClient = useQueryClient();
  const canManageStaff = hasAdminPermission(staffRole, 'staff:manage');
  const roles = Object.values(STAFF_ROLE_DEFINITIONS);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<StaffRole>('sourcing_agent');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const staffQuery = useQuery<StaffRow[]>({
    queryKey: ['admin-staff-roster'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');
      const { data, error } = await supabase
        .from('staff')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      return (data as StaffRow[]) ?? [];
    },
  });

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const parsed = staffMemberFormSchema.safeParse({ email, fullName, role, isActive });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review the staff form fields.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFormError('Supabase client is not configured.');
      return;
    }

    setSaving(true);
    try {
      const { data: profileRow, error: lookupErr } = await supabase
        .from('profiles')
        .select('id, email, full_name')
        .ilike('email', parsed.data.email)
        .maybeSingle();

      if (lookupErr) {
        setFormError(lookupErr.message);
        return;
      }

      if (!profileRow?.id) {
        setFormError(
          `No verified BesideShop account found for ${parsed.data.email}. Ask them to sign in once at /app/sign-in with their 6-digit email code first, then assign their staff role here.`
        );
        return;
      }

      const { error: rpcErr } = await supabase.rpc('manage_staff_member', {
        p_target_user_id: profileRow.id,
        p_email: parsed.data.email,
        p_full_name: parsed.data.fullName,
        p_role: parsed.data.role,
        p_is_active: parsed.data.isActive,
      });

      if (rpcErr) {
        setFormError(rpcErr.message);
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-staff-roster'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] });
      if (profileRow.id === user?.id) {
        await refreshAccountData();
      }

      setFormSuccess(`Saved ${parsed.data.fullName} (${STAFF_ROLE_DEFINITIONS[parsed.data.role].label}).`);
      setEmail('');
      setFullName('');
      setRole('sourcing_agent');
      setIsActive(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffRow) => {
    setFormError(null);
    setFormSuccess(null);
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error } = await supabase.rpc('manage_staff_member', {
      p_target_user_id: member.user_id,
      p_email: member.email,
      p_full_name: member.full_name || member.email,
      p_role: member.role,
      p_is_active: !member.is_active,
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ['admin-staff-roster'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] });
    setFormSuccess(
      `${member.email} is now ${!member.is_active ? 'active' : 'deactivated'}.`
    );
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Staff roles & RBAC</h1>
        <p className="text-sm text-ink-muted mt-1">
          Staff permissions are enforced in Postgres Row-Level Security and server RPCs. Only an active Owner can grant, change, or deactivate staff roles.
        </p>
      </div>

      {/* Live Staff Roster */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">Active & inactive staff</h2>
          <Button variant="secondary" onClick={() => void staffQuery.refetch()} className="min-h-[38px] text-xs px-3 py-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
        </div>

        {formError && (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {formError}
          </div>
        )}

        {formSuccess && (
          <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {formSuccess}
          </div>
        )}

        {staffQuery.isLoading ? (
          <LoadingState rows={3} label="Loading staff roster" />
        ) : staffQuery.isError ? (
          <ErrorState
            description={staffQuery.error instanceof Error ? staffQuery.error.message : 'Unable to load staff roster.'}
            onRetry={() => void staffQuery.refetch()}
          />
        ) : (staffQuery.data ?? []).length === 0 ? (
          <EmptyState
            title="No staff members found"
            description="No staff rows were returned for this account."
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block bg-surface rounded-xl border border-line overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                    <th className="py-3 px-4 font-semibold">Team member</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    {canManageStaff && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(staffQuery.data ?? []).map((member) => (
                    <tr key={member.id}>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-ink">{member.full_name || 'Unnamed staff'}</div>
                        <div className="text-xs font-mono text-ink-muted">{member.email}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge
                          tone={member.role === 'owner' ? 'danger' : member.role === 'admin' ? 'warning' : 'info'}
                          label={STAFF_ROLE_DEFINITIONS[member.role]?.label ?? member.role}
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge
                          tone={member.is_active ? 'success' : 'neutral'}
                          label={member.is_active ? 'Active' : 'Inactive'}
                        />
                      </td>
                      {canManageStaff && (
                        <td className="py-3.5 px-4 text-right space-x-2">
                          <Button
                            variant="secondary"
                            className="min-h-[34px] text-xs px-3 py-1"
                            onClick={() => {
                              setEmail(member.email);
                              setFullName(member.full_name);
                              setRole(member.role);
                              setIsActive(member.is_active);
                              setFormError(null);
                              setFormSuccess(null);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            className="min-h-[34px] text-xs px-3 py-1"
                            onClick={() => void handleToggleActive(member)}
                          >
                            {member.is_active ? 'Deactivate' : 'Reactivate'}
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden space-y-3">
              {(staffQuery.data ?? []).map((member) => (
                <div key={member.id} className="bg-surface rounded-xl border border-line p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-ink truncate">{member.full_name || 'Unnamed staff'}</div>
                      <div className="text-xs font-mono text-ink-muted truncate">{member.email}</div>
                    </div>
                    <StatusBadge
                      tone={member.is_active ? 'success' : 'neutral'}
                      label={member.is_active ? 'Active' : 'Inactive'}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <StatusBadge
                      tone={member.role === 'owner' ? 'danger' : member.role === 'admin' ? 'warning' : 'info'}
                      label={STAFF_ROLE_DEFINITIONS[member.role]?.label ?? member.role}
                    />
                    {canManageStaff && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          className="min-h-[34px] text-xs px-3 py-1"
                          onClick={() => {
                            setEmail(member.email);
                            setFullName(member.full_name);
                            setRole(member.role);
                            setIsActive(member.is_active);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          className="min-h-[34px] text-xs px-2.5 py-1"
                          onClick={() => void handleToggleActive(member)}
                        >
                          {member.is_active ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Owner-only Staff Management Form */}
      {canManageStaff && (
        <section className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-accent" />
              <span>Add or update a staff member</span>
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Have your teammate sign in once at /app/sign-in with their email code, then enter their email here to grant or update their staff role. Every role change is recorded in the audit log.
            </p>
          </div>

          <form onSubmit={handleAssignStaff} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="staff-email" className="block text-xs font-semibold text-ink">
                  Email address
                </label>
                <input
                  id="staff-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@besideshop.org"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="staff-name" className="block text-xs font-semibold text-ink">
                  Full name
                </label>
                <input
                  id="staff-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="staff-role" className="block text-xs font-semibold text-ink">
                  Staff role
                </label>
                <select
                  id="staff-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as StaffRole)}
                  disabled={saving}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  {staffRoleValues.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {STAFF_ROLE_DEFINITIONS[roleKey].label} ({roleKey})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span className="font-medium text-ink">Active staff access</span>
              </label>

              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving role...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Save staff role</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* Role Reference Matrix */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Role permissions reference</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {roles.map((item) => (
            <div key={item.role} className="bg-surface rounded-xl border border-line p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-ink">{item.label}</h3>
                <StatusBadge
                  tone={item.role === 'owner' ? 'danger' : item.role === 'admin' ? 'warning' : 'info'}
                  label={item.role}
                />
              </div>
              <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{item.summary}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {item.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="px-2 py-0.5 rounded-lg bg-surface-soft border border-line text-[11px] font-mono text-ink-muted"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export const AdminAuditLogPage: React.FC = () => {
  const auditQuery = useQuery<AuditLogRow[]>({
    queryKey: ['admin-audit-log'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');
      const { data, error } = await supabase
        .from('audit_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data as AuditLogRow[]) ?? [];
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Audit log</h1>
          <p className="text-sm text-ink-muted mt-1">
            Strictly append-only record of quote acceptances, payment confirmations, settlement bank account edits, KYB decisions, and staff role changes.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void auditQuery.refetch()} className="min-h-[38px] text-xs px-3 py-1.5">
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </Button>
      </div>

      {auditQuery.isLoading ? (
        <LoadingState rows={4} label="Loading audit log" />
      ) : auditQuery.isError ? (
        <ErrorState
          description={auditQuery.error instanceof Error ? auditQuery.error.message : 'Unable to load audit log.'}
          onRetry={() => void auditQuery.refetch()}
        />
      ) : (auditQuery.data ?? []).length === 0 ? (
        <EmptyState
          title="No audit events recorded yet"
          description="Staff role changes, settlement bank account updates, quote acceptances, and payment confirmations will appear here automatically."
        />
      ) : (
        <>
          <div className="hidden md:block bg-surface rounded-xl border border-line overflow-hidden">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Table</th>
                  <th className="py-3 px-4 font-semibold">Actor role</th>
                  <th className="py-3 px-4 font-semibold">Recorded change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(auditQuery.data ?? []).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                      {formatDateTime(entry.created_at)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-ink">{entry.action}</td>
                    <td className="py-3 px-4 font-mono text-xs text-ink-muted">{entry.entity_table}</td>
                    <td className="py-3 px-4">
                      <StatusBadge tone="neutral" label={entry.actor_role} />
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-ink-muted max-w-xs truncate">
                      {entry.after_state ? JSON.stringify(entry.after_state) : 'Recorded'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {(auditQuery.data ?? []).map((entry) => (
              <div key={entry.id} className="bg-surface rounded-xl border border-line p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-ink">{entry.action}</span>
                  <StatusBadge tone="neutral" label={entry.actor_role} />
                </div>
                <div className="text-xs text-ink-muted flex items-center justify-between gap-2">
                  <span className="font-mono">{entry.entity_table}</span>
                  <span>{formatDateTime(entry.created_at)}</span>
                </div>
                {entry.after_state && (
                  <pre className="p-2.5 rounded-lg bg-surface-soft border border-line text-[11px] font-mono text-ink-muted overflow-x-auto">
                    {JSON.stringify(entry.after_state, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
