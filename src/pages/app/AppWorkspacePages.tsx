import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Building2, CheckCircle2, Eye, EyeOff, Loader2, Lock, Plus, User } from 'lucide-react';
import { RequestsPage, ProcurementRequest } from '../../components/portal/RequestsPage.tsx';
import { RequestDetailPage } from '../../components/portal/RequestDetailPage.tsx';
import { NewRequestModal } from '../../components/portal/NewRequestModal.tsx';
import { EmptyState } from '../../components/ui/StateBlock.tsx';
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
import type { AccountType, KybStatus } from '../../lib/database.types.ts';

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

export const DashboardPage: React.FC = () => {
  const { profile, organization, user } = useAuth();
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || user?.email?.split('@')[0] || 'there';
  const profileIncomplete = !profile?.full_name?.trim() || !profile?.phone?.trim();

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
          <div className="text-2xl font-bold font-mono text-ink">0</div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Quotes awaiting decision</span>
          <div className="text-2xl font-bold font-mono text-ink">0</div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Active orders</span>
          <div className="text-2xl font-bold font-mono text-ink">0</div>
        </div>
      </div>

      <EmptyState
        title="No sourcing activity yet"
        description="Your account is signed in and ready. Live sourcing request submissions, written quotes, and order timelines connect next in Phases 6 to 9."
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
    </div>
  );
};

export const RequestsRoutePage: React.FC = () => {
  const navigate = useNavigate();
  const requests: ProcurementRequest[] = [];

  return (
    <RequestsPage
      requests={requests}
      onSelectRequest={(ref) => navigate(`/app/requests/${encodeURIComponent(ref)}`)}
      onNewRequest={() => navigate('/app/requests/new')}
    />
  );
};

export const NewRequestPage: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-ink">New sourcing request</h1>
      <p className="text-sm text-ink-muted">
        Complete the three steps below. Server persistence and private file uploads connect in Phase 6.
      </p>
      <NewRequestModal
        isOpen={open}
        onClose={() => {
          setOpen(false);
          navigate('/app/requests');
        }}
      />
    </div>
  );
};

export const RequestDetailRoutePage: React.FC = () => {
  const navigate = useNavigate();
  const { reference } = useParams();

  return (
    <div className="space-y-3">
      {reference && (
        <p className="text-xs font-mono text-ink-muted">Requested reference: {reference}</p>
      )}
      <RequestDetailPage request={null} onBack={() => navigate('/app/requests')} />
    </div>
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
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Notifications</h1>
        <p className="text-sm text-ink-muted mt-1">
          Quote alerts, payment confirmations, and delivery milestone updates.
        </p>
      </div>
      <EmptyState
        title="You are all caught up"
        description="No notifications have been recorded for this workspace yet."
      />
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
