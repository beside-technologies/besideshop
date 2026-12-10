import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';

interface EnrolledTotpFactor {
  id: string;
  friendly_name?: string;
  status: 'verified' | 'unverified';
  created_at: string;
}

interface PendingEnrollment {
  id: string;
  qrCode: string;
  secret: string;
  uri: string;
}

function normalizeQrSrc(qrCode: string): string {
  const trimmed = qrCode.trim();
  if (trimmed.startsWith('data:')) return trimmed;
  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;utf-8,${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export const AdminSecurityMfaPage: React.FC = () => {
  const { user, staffRole } = useAuth();
  const queryClient = useQueryClient();

  const [friendlyName, setFriendlyName] = useState('BesideShop Staff Authenticator');
  const [enrolling, setEnrolling] = useState(false);
  const [pendingEnrollment, setPendingEnrollment] = useState<PendingEnrollment | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Elevate existing verified factor to AAL2
  const [stepUpFactorId, setStepUpFactorId] = useState<string | null>(null);
  const [stepUpCode, setStepUpCode] = useState('');
  const [stepUpBusy, setStepUpBusy] = useState(false);

  const [removingId, setRemovingId] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const mfaQuery = useQuery({
    queryKey: ['admin-staff-mfa', user?.id],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      const [factorsRes, aalRes] = await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);

      if (factorsRes.error) throw new Error(factorsRes.error.message);
      if (aalRes.error) throw new Error(aalRes.error.message);

      const totpFactors = ((factorsRes.data?.totp ?? []) as EnrolledTotpFactor[]);
      return {
        totpFactors,
        currentLevel: aalRes.data?.currentLevel ?? 'aal1',
        nextLevel: aalRes.data?.nextLevel ?? 'aal1',
      };
    },
  });

  const handleStartEnroll = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setEnrolling(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: friendlyName.trim() || 'BesideShop Staff Authenticator',
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      if (!data?.totp) {
        setFeedback({ tone: 'danger', text: 'Authenticator setup payload was not returned.' });
        return;
      }

      setPendingEnrollment({
        id: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
        uri: data.totp.uri,
      });
      setVerifyCode('');
    } finally {
      setEnrolling(false);
    }
  };

  const handleConfirmEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEnrollment) return;
    const digits = verifyCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setFeedback({ tone: 'danger', text: 'Enter the exact 6-digit code from your authenticator app.' });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setVerifying(true);
    setFeedback(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: pendingEnrollment.id,
        code: digits,
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      setPendingEnrollment(null);
      setVerifyCode('');
      await queryClient.invalidateQueries({ queryKey: ['admin-staff-mfa'] });
      setFeedback({
        tone: 'success',
        text: 'Authenticator app enrolled and verified. Your staff session is now elevated to AAL2.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleStepUpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepUpFactorId) return;
    const digits = stepUpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setFeedback({ tone: 'danger', text: 'Enter the 6-digit code from your authenticator app.' });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setStepUpBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: stepUpFactorId,
        code: digits,
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      setStepUpFactorId(null);
      setStepUpCode('');
      await queryClient.invalidateQueries({ queryKey: ['admin-staff-mfa'] });
      setFeedback({
        tone: 'success',
        text: 'Session elevated to AAL2 authenticator verification.',
      });
    } finally {
      setStepUpBusy(false);
    }
  };

  const handleUnenroll = async (factorId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setRemovingId(factorId);
    setFeedback(null);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }
      if (pendingEnrollment?.id === factorId) setPendingEnrollment(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-staff-mfa'] });
      setFeedback({ tone: 'success', text: 'Authenticator factor removed from your account.' });
    } finally {
      setRemovingId(null);
    }
  };

  const handleCopySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setCopiedSecret(false);
    }
  };

  if (mfaQuery.isLoading) {
    return <LoadingState rows={3} label="Checking staff MFA assurance level..." />;
  }

  if (mfaQuery.isError) {
    return (
      <ErrorState
        title="Could not load MFA security settings"
        description={
          mfaQuery.error instanceof Error ? mfaQuery.error.message : 'Please refresh and try again.'
        }
        onRetry={() => void mfaQuery.refetch()}
      />
    );
  }

  const factors = mfaQuery.data?.totpFactors ?? [];
  const currentLevel = mfaQuery.data?.currentLevel ?? 'aal1';
  const verifiedFactors = factors.filter((f) => f.status === 'verified');
  const isAal2 = currentLevel === 'aal2';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            Account Protection & Zero-Trust Governance
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            Staff Security & Two-Factor MFA
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Protect Owner Contact Vault access, high-value factory payout approvals, and General Ledger postings with TOTP Authenticator MFA.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => void mfaQuery.refetch()}
          className="!min-h-[38px] !px-3 !py-1.5 !text-xs self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh status</span>
        </Button>
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'danger' ? 'alert' : 'status'}
          className={`${
            feedback.tone === 'danger' ? 'status-danger' : 'status-success'
          } rounded-xl border px-4 py-3 text-xs sm:text-sm`}
        >
          {feedback.text}
        </div>
      )}

      {/* Session Assurance Status Card */}
      <section className="bg-surface rounded-2xl border border-line p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-surface-soft border border-line flex items-center justify-center flex-shrink-0">
            {isAal2 ? (
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-500" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-ink">Current Session Assurance</span>
              <StatusBadge
                tone={isAal2 ? 'success' : 'warning'}
                label={isAal2 ? 'AAL2 (MFA Verified)' : 'AAL1 (Standard Session)'}
              />
            </div>
            <p className="text-xs text-ink-muted">
              Signed in as <strong className="text-ink">{user?.email}</strong> ({staffRole ?? 'staff'}).{' '}
              {isAal2
                ? 'This session is verified with a hardware or mobile TOTP authenticator.'
                : verifiedFactors.length > 0
                  ? 'You have an authenticator enrolled. Enter a 6-digit code below to elevate this session to AAL2.'
                  : 'Enroll Google Authenticator, Authy, Microsoft Authenticator, or 1Password below.'}
            </p>
          </div>
        </div>
      </section>

      {/* Enrolled Factors List */}
      <section className="bg-surface rounded-2xl border border-line p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Enrolled Authenticator Apps ({factors.length})
            </h2>
          </div>
        </div>

        {factors.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface-soft p-4 text-xs text-ink-muted">
            No TOTP authenticator apps enrolled on your staff account yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {factors.map((factor) => (
              <div
                key={factor.id}
                className="rounded-xl border border-line bg-surface-soft p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-ink">
                      {factor.friendly_name || 'TOTP Authenticator'}
                    </span>
                    <StatusBadge
                      tone={factor.status === 'verified' ? 'success' : 'warning'}
                      label={factor.status === 'verified' ? 'Verified' : 'Pending setup'}
                    />
                  </div>
                  <div className="text-xs text-ink-muted">
                    Added {new Date(factor.created_at).toLocaleDateString('en-NG')}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {factor.status === 'verified' && !isAal2 && (
                    <Button
                      variant="primary"
                      onClick={() => {
                        setStepUpFactorId(stepUpFactorId === factor.id ? null : factor.id);
                        setStepUpCode('');
                      }}
                      className="!min-h-[34px] !px-3 !py-1 !text-xs"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Verify session (AAL2)</span>
                    </Button>
                  )}

                  <Button
                    variant="secondary"
                    disabled={removingId === factor.id}
                    onClick={() => void handleUnenroll(factor.id)}
                    className="!min-h-[34px] !px-3 !py-1 !text-xs"
                  >
                    {removingId === factor.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>Remove</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {stepUpFactorId && (
          <form
            onSubmit={handleStepUpVerify}
            className="rounded-xl border border-line-strong bg-surface p-4 flex flex-col sm:flex-row items-end gap-3"
          >
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-ink mb-1">
                6-digit authenticator code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono tracking-widest text-ink"
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              disabled={stepUpBusy}
              className="!min-h-[38px] !px-4 !py-1.5 !text-xs"
            >
              {stepUpBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>Confirm AAL2</span>
            </Button>
          </form>
        )}
      </section>

      {/* New Enrollment Wizard */}
      <section className="bg-surface rounded-2xl border border-line p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-accent" />
          <h2 className="text-base font-bold text-ink">Enroll New TOTP Authenticator</h2>
        </div>

        {!pendingEnrollment ? (
          <div className="flex flex-col sm:flex-row items-end gap-3">
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-ink mb-1">
                Device label
              </label>
              <input
                type="text"
                value={friendlyName}
                onChange={(e) => setFriendlyName(e.target.value)}
                placeholder="e.g. Owner iPhone Authenticator"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>
            <Button
              variant="primary"
              disabled={enrolling}
              onClick={() => void handleStartEnroll()}
              className="!min-h-[40px] !px-4 !py-2 !text-xs"
            >
              {enrolling ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>Generate QR setup code</span>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center rounded-xl border border-line-strong bg-surface-soft p-5">
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-white rounded-2xl border border-line shadow-sm">
                <img
                  src={normalizeQrSrc(pendingEnrollment.qrCode)}
                  alt="Scan this QR code with your authenticator app"
                  className="w-44 h-44 object-contain"
                />
              </div>
              <div className="w-full space-y-1 text-center">
                <div className="text-[11px] font-semibold text-ink-muted">
                  Or enter manual secret key:
                </div>
                <div className="flex items-center justify-center gap-2">
                  <code className="px-2.5 py-1 rounded-lg bg-surface border border-line text-xs font-mono text-ink break-all">
                    {pendingEnrollment.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopySecret(pendingEnrollment.secret)}
                    className="p-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-ink"
                    aria-label="Copy secret key"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                {copiedSecret && (
                  <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Secret copied
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={handleConfirmEnrollment} className="space-y-3">
              <div className="text-sm font-bold text-ink">Step 2: Enter 6-digit verification code</div>
              <p className="text-xs text-ink-muted">
                Scan the QR code with Google Authenticator, Authy, Microsoft Authenticator, or 1Password, then enter the 6-digit code shown.
              </p>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-surface border border-line-strong text-lg font-mono tracking-[0.3em] text-center text-ink"
              />
              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={verifying}
                  className="!min-h-[38px] !px-4 !py-1.5 !text-xs flex-1"
                >
                  {verifying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>Verify & activate MFA</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleUnenroll(pendingEnrollment.id)}
                  className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
};
