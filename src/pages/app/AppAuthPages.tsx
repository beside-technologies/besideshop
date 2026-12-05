import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { BrandLogo } from '../../components/ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { ErrorState } from '../../components/ui/StateBlock.tsx';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { isTurnstileEnabled } from '../../lib/turnstile.ts';
import {
  OTP_CODE_LENGTH,
  OTP_RESEND_COOLDOWN_SECONDS,
  clearPendingOtpEmail,
  emailRequestSchema,
  formatAuthError,
  getCooldownRemainingSeconds,
  onboardingSchema,
  otpVerifySchema,
  passwordSignInSchema,
  readOtpCooldownUntil,
  readPendingOtpEmail,
  sanitizeOtpInput,
  storeOtpCooldownUntil,
  storePendingOtpEmail,
} from '../../lib/authValidation.ts';
import type { AccountType } from '../../lib/database.types.ts';

interface AuthLocationState {
  from?: string;
  email?: string;
}

type SignInMode = 'otp' | 'password';

const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  maxWidthClass?: string;
  footerRight?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, maxWidthClass = 'max-w-md', footerRight, children }) => {
  return (
    <div className="min-h-screen bg-surface-soft text-ink flex flex-col">
      <header className="bg-surface border-b border-line px-4 sm:px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
            <BrandLogo className="h-8 w-auto" />
          </Link>
          <ThemeSwitcher compact />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className={`w-full ${maxWidthClass} bg-surface rounded-xl border border-line p-6 sm:p-8 space-y-6`}>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">{title}</h1>
            <p className="text-sm text-ink-muted leading-relaxed">{subtitle}</p>
          </div>
          {children}
          <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
            <Link to="/" className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to public site</span>
            </Link>
            {footerRight}
          </div>
        </div>
      </main>
    </div>
  );
};

function resolvePostAuthDestination(
  from: string | undefined,
  needsOnboarding: boolean,
  isStaff: boolean
): string {
  if (from && from.startsWith('/admin') && isStaff) {
    return from;
  }
  if (needsOnboarding) {
    return '/app/onboarding';
  }
  if (from && (from.startsWith('/app') || (from.startsWith('/admin') && isStaff))) {
    return from;
  }
  return '/app';
}

export const SignInPage: React.FC = () => {
  const { configured, isLoading, user, needsOnboarding, isStaff, refreshAccountData } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as AuthLocationState | null) ?? null;

  const [mode, setMode] = useState<SignInMode>('otp');
  const [email, setEmail] = useState(() => state?.email || readPendingOtpEmail());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const turnstileActive = isTurnstileEnabled();

  if (!isLoading && user) {
    const target = resolvePostAuthDestination(state?.from, needsOnboarding, isStaff);
    return <Navigate to={target} replace />;
  }

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsed = emailRequestSchema.safeParse({ email, website });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Authentication service is not configured in this environment.');
      return;
    }

    const existingCooldown = getCooldownRemainingSeconds(readOtpCooldownUntil());
    if (existingCooldown > 0 && parsed.data.email === readPendingOtpEmail()) {
      navigate('/app/verify', { state: { email: parsed.data.email, from: state?.from } });
      return;
    }

    if (turnstileActive && !turnstileToken) {
      setErrorMessage('Completing quick security check. Please click again in a moment.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.data.email,
        options: {
          shouldCreateUser: true,
          ...(turnstileToken ? { captchaToken: turnstileToken } : {}),
        },
      });

      if (error) {
        setTurnstileResetKey((k) => k + 1);
        setErrorMessage(formatAuthError(error));
        return;
      }

      storePendingOtpEmail(parsed.data.email);
      storeOtpCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000);
      navigate('/app/verify', {
        state: {
          email: parsed.data.email,
          from: state?.from,
        },
      });
    } catch (err) {
      setErrorMessage(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsed = passwordSignInSchema.safeParse({ email, password, website });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter your email and password.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Authentication service is not configured in this environment.');
      return;
    }

    if (turnstileActive && !turnstileToken) {
      setErrorMessage('Completing quick security check. Please click again in a moment.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
        options: turnstileToken ? { captchaToken: turnstileToken } : undefined,
      });

      if (error) {
        setTurnstileResetKey((k) => k + 1);
        setErrorMessage(formatAuthError(error));
        return;
      }

      clearPendingOtpEmail();
      await refreshAccountData();
    } catch (err) {
      setErrorMessage(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (nextMode: SignInMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setTurnstileToken(null);
    setTurnstileResetKey((k) => k + 1);
  };

  return (
    <AuthShell
      title="Sign in to BesideShop"
      subtitle={
        mode === 'otp'
          ? 'Enter your email and we will send a 6-digit verification code. Works for both new and returning accounts.'
          : 'Sign in directly with the password you saved in your BesideShop account settings.'
      }
      footerRight={
        <Link to="/pricing" className="font-semibold text-ink hover:underline">
          View fee schedule
        </Link>
      }
    >
      {!configured ? (
        <ErrorState
          title="Sign-in temporarily unavailable"
          description="We could not connect to the sign-in service right now. Please try again shortly or write to sales@besideshop.org."
        />
      ) : (
        <div className="space-y-5">
          {/* Sign-In Mode Switcher */}
          <div
            role="tablist"
            aria-label="Choose sign-in method"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-soft border border-line"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'otp'}
              onClick={() => switchMode('otp')}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'otp'
                  ? 'bg-brand text-brand-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Mail className="w-4 h-4" />
              <span>Email code</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'password'}
              onClick={() => switchMode('password')}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'password'
                  ? 'bg-brand text-brand-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>Password</span>
            </button>
          </div>

          {mode === 'otp' ? (
            <form onSubmit={handleOtpSubmit} className="space-y-4" noValidate>
              {/* Honeypot field hidden from human visitors */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="sign-in-website">Website</label>
                <input
                  id="sign-in-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sign-in-email" className="block text-sm font-semibold text-ink">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sign-in-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    disabled={submitting}
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              </div>

              {errorMessage && (
                <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm leading-relaxed">
                  {errorMessage}
                </div>
              )}

              {turnstileActive && (
                <TurnstileWidget
                  action="sign_in_otp"
                  resetKey={turnstileResetKey}
                  onTokenChange={setTurnstileToken}
                />
              )}

              <Button type="submit" variant="primary" disabled={submitting} className="w-full">
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending 6-digit code...</span>
                  </>
                ) : (
                  <>
                    <Mail className="w-4 h-4" />
                    <span>Send 6-digit code</span>
                  </>
                )}
              </Button>

              <div className="p-3.5 rounded-xl bg-surface-soft border border-line flex items-start gap-2.5 text-xs text-ink-muted">
                <ShieldCheck className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  New accounts verify once with a 6-digit email code. Once signed in, you can optionally add a password inside Account settings.
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
              {/* Honeypot field hidden from human visitors */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="sign-in-pw-website">Website</label>
                <input
                  id="sign-in-pw-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sign-in-pw-email" className="block text-sm font-semibold text-ink">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sign-in-pw-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    disabled={submitting}
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sign-in-password" className="block text-sm font-semibold text-ink">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sign-in-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    disabled={submitting}
                    className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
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
              </div>

              {errorMessage && (
                <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm leading-relaxed">
                  {errorMessage}
                </div>
              )}

              {turnstileActive && (
                <TurnstileWidget
                  action="sign_in_password"
                  resetKey={turnstileResetKey}
                  onTokenChange={setTurnstileToken}
                />
              )}

              <Button type="submit" variant="primary" disabled={submitting} className="w-full">
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Sign in with password</span>
                  </>
                )}
              </Button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('otp')}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Forgot password or new here? Sign in with a 6-digit email code
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </AuthShell>
  );
};

export const VerifyCodePage: React.FC = () => {
  const { configured, isLoading, user, needsOnboarding, isStaff, refreshAccountData } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as AuthLocationState | null) ?? null;

  const [email, setEmail] = useState(() => state?.email || readPendingOtpEmail());
  const [token, setToken] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [showResendChallenge, setShowResendChallenge] = useState(false);
  const [resendCaptchaResetKey, setResendCaptchaResetKey] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const turnstileActive = isTurnstileEnabled();
  const [cooldownSeconds, setCooldownSeconds] = useState(() =>
    getCooldownRemainingSeconds(readOtpCooldownUntil())
  );

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds(getCooldownRemainingSeconds(readOtpCooldownUntil()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  if (!isLoading && user) {
    const target = resolvePostAuthDestination(state?.from, needsOnboarding, isStaff);
    return <Navigate to={target} replace />;
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const parsed = otpVerifySchema.safeParse({ email, token });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter the 6-digit code from your email.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Authentication service is not configured in this environment.');
      return;
    }

    setVerifying(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: parsed.data.email,
        token: parsed.data.token,
        type: 'email',
      });

      if (error) {
        setErrorMessage(formatAuthError(error));
        return;
      }

      clearPendingOtpEmail();
      await refreshAccountData();
    } catch (err) {
      setErrorMessage(formatAuthError(err));
    } finally {
      setVerifying(false);
    }
  };

  const executeResend = async (captchaToken?: string | null) => {
    setErrorMessage(null);
    setInfoMessage(null);

    const parsed = emailRequestSchema.safeParse({ email, website: '' });
    if (!parsed.success) {
      setShowResendChallenge(false);
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter a valid email address first.');
      return;
    }

    if (cooldownSeconds > 0 || resending) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setShowResendChallenge(false);
      setErrorMessage('Authentication service is not configured in this environment.');
      return;
    }

    setResending(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.data.email,
        options: {
          shouldCreateUser: true,
          ...(captchaToken ? { captchaToken } : {}),
        },
      });

      setShowResendChallenge(false);
      setResendCaptchaResetKey((k) => k + 1);

      if (error) {
        setErrorMessage(formatAuthError(error));
        return;
      }

      storePendingOtpEmail(parsed.data.email);
      const nextUntil = Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000;
      storeOtpCooldownUntil(nextUntil);
      setCooldownSeconds(OTP_RESEND_COOLDOWN_SECONDS);
      setToken('');
      setInfoMessage(`A fresh 6-digit code was sent to ${parsed.data.email}. Check your inbox or spam folder.`);
    } catch (err) {
      setShowResendChallenge(false);
      setErrorMessage(formatAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const handleResend = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    const parsed = emailRequestSchema.safeParse({ email, website: '' });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter a valid email address first.');
      return;
    }

    if (cooldownSeconds > 0 || resending) return;

    if (turnstileActive) {
      setShowResendChallenge(true);
      return;
    }

    await executeResend(null);
  };

  return (
    <AuthShell
      title="Enter your 6-digit code"
      subtitle={
        email
          ? `We sent a 6-digit verification code to ${email}. Enter it below to continue.`
          : 'Enter your email and the 6-digit verification code sent to your inbox.'
      }
      footerRight={
        <button
          type="button"
          onClick={() => {
            clearPendingOtpEmail();
            navigate('/app/sign-in', { state: { from: state?.from } });
          }}
          className="font-semibold text-ink hover:underline"
        >
          Use a different email
        </button>
      }
    >
      {!configured ? (
        <ErrorState
          title="Sign-in temporarily unavailable"
          description="We could not connect to the verification service right now. Please try again shortly or write to sales@besideshop.org."
        />
      ) : (
        <form onSubmit={handleVerify} className="space-y-4" noValidate>
          {!state?.email && (
            <div className="space-y-1.5">
              <label htmlFor="verify-email" className="block text-sm font-semibold text-ink">
                Email address
              </label>
              <input
                id="verify-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                disabled={verifying}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="otp-code" className="block text-sm font-semibold text-ink">
              6-digit verification code
            </label>
            <input
              id="otp-code"
              name="token"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_CODE_LENGTH}
              required
              autoFocus
              value={token}
              onChange={(e) => setToken(sanitizeOtpInput(e.target.value))}
              placeholder="000000"
              disabled={verifying}
              className="w-full min-h-[52px] px-4 py-3 rounded-xl bg-surface-soft border border-line-strong font-mono text-2xl font-bold tracking-[0.45em] text-center text-ink placeholder:text-ink-muted/70"
            />
          </div>

          {errorMessage && (
            <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm leading-relaxed">
              {errorMessage}
            </div>
          )}

          {infoMessage && (
            <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm leading-relaxed">
              {infoMessage}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={verifying || token.length < OTP_CODE_LENGTH}
            className="w-full"
          >
            {verifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying code...</span>
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                <span>Verify and sign in</span>
              </>
            )}
          </Button>

          <div className="flex items-center justify-between gap-3 pt-1 text-xs text-ink-muted">
            <span>Did not receive the code?</span>
            <button
              type="button"
              onClick={handleResend}
              disabled={resending || cooldownSeconds > 0}
              className="font-semibold text-accent hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
            >
              {resending
                ? 'Sending...'
                : cooldownSeconds > 0
                  ? `Resend in ${cooldownSeconds}s`
                  : 'Resend code'}
            </button>
          </div>

          {turnstileActive && showResendChallenge && (
            <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">
                  Complete quick security check to resend your code
                </span>
                <button
                  type="button"
                  onClick={() => setShowResendChallenge(false)}
                  className="text-ink-muted hover:text-ink font-semibold"
                >
                  Cancel
                </button>
              </div>
              <TurnstileWidget
                action="otp_resend"
                resetKey={resendCaptchaResetKey}
                onTokenChange={(nextToken) => {
                  if (nextToken) {
                    void executeResend(nextToken);
                  }
                }}
              />
            </div>
          )}
        </form>
      )}
    </AuthShell>
  );
};

export const OnboardingPage: React.FC = () => {
  const { user, profile, organization, refreshAccountData, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as AuthLocationState | null) ?? null;

  const [step, setStep] = useState<1 | 2>(1);
  const [accountType, setAccountType] = useState<AccountType | null>(
    profile?.onboarding_completed_at ? profile.account_type : null
  );
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [businessLegalName, setBusinessLegalName] = useState(organization?.legal_name ?? '');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      if (profile.onboarding_completed_at) {
        setAccountType((prev) => prev ?? profile.account_type);
      }
      setFullName((prev) => prev || profile.full_name || '');
      setPhone((prev) => prev || profile.phone || '');
    }
    if (organization) {
      setBusinessLegalName((prev) => prev || organization.legal_name || '');
    }
  }, [profile, organization]);

  const completeOnboarding = async (skipOptionalFields: boolean) => {
    setErrorMessage(null);

    if (!user) {
      setErrorMessage('Your session expired. Please sign in again.');
      return;
    }

    if (!accountType) {
      setErrorMessage('Please select Individual or Business to continue.');
      setStep(1);
      return;
    }

    const candidate = skipOptionalFields
      ? {
          accountType,
          fullName: '',
          phone: '',
          businessLegalName: '',
        }
      : {
          accountType,
          fullName,
          phone,
          businessLegalName,
        };

    const parsed = onboardingSchema.safeParse(candidate);
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check your details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Supabase connection is not configured.');
      return;
    }

    setSaving(true);
    try {
      const nextFullName = parsed.data.fullName || profile?.full_name || '';
      const nextPhone = parsed.data.phone || profile?.phone || null;

      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email ?? profile?.email ?? '',
            full_name: nextFullName,
            phone: nextPhone,
            whatsapp_phone: profile?.whatsapp_phone || nextPhone,
            account_type: parsed.data.accountType,
            onboarding_completed_at: new Date().toISOString(),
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
            .update({ legal_name: parsed.data.businessLegalName })
            .eq('id', organization.id);
          if (orgErr) {
            setErrorMessage(orgErr.message);
            return;
          }
        } else {
          const { error: orgErr } = await supabase.from('organizations').insert({
            owner_user_id: user.id,
            legal_name: parsed.data.businessLegalName,
          });
          if (orgErr) {
            setErrorMessage(orgErr.message);
            return;
          }
        }
      }

      await refreshAccountData();
      const destination =
        state?.from && state.from.startsWith('/app') && state.from !== '/app/onboarding'
          ? state.from
          : '/app';
      navigate(destination, { replace: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save your account setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell
      title={step === 1 ? 'Choose your account type' : 'Quick details (optional)'}
      subtitle={
        step === 1
          ? 'Pick how you plan to use BesideShop. You can update your profile, delivery address, and optional password anytime in Account settings.'
          : 'Add your name or phone now, or skip straight into your dashboard.'
      }
      maxWidthClass="max-w-lg"
      footerRight={
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out ({user?.email})</span>
        </button>
      }
    >
      {/* Compact 2-step indicator */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
          <span>Step {step} of 2</span>
          <span>{step === 1 ? 'Required' : 'Optional'}</span>
        </div>
        <div className="grid grid-cols-2 gap-2" aria-hidden="true">
          <div className="h-1.5 rounded-full bg-brand" />
          <div className={`h-1.5 rounded-full transition-colors duration-200 ${step === 2 ? 'bg-brand' : 'bg-surface-subtle'}`} />
        </div>
      </div>

      {step === 1 ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Account type">
            <button
              type="button"
              role="radio"
              aria-checked={accountType === 'individual'}
              onClick={() => {
                setAccountType('individual');
                setErrorMessage(null);
              }}
              className={`text-left p-4 rounded-xl border transition-colors space-y-2 ${
                accountType === 'individual'
                  ? 'border-brand bg-tint text-ink'
                  : 'border-line bg-surface-soft text-ink-muted hover:text-ink hover:border-line-strong'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm text-ink">
                  <User className="w-4 h-4 text-accent" />
                  <span>Individual</span>
                </div>
                {accountType === 'individual' && (
                  <span className="w-5 h-5 rounded-full bg-brand text-brand-ink flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Personal, creator, or solo batch sourcing requests.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={accountType === 'business'}
              onClick={() => {
                setAccountType('business');
                setErrorMessage(null);
              }}
              className={`text-left p-4 rounded-xl border transition-colors space-y-2 ${
                accountType === 'business'
                  ? 'border-brand bg-tint text-ink'
                  : 'border-line bg-surface-soft text-ink-muted hover:text-ink hover:border-line-strong'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm text-ink">
                  <Building2 className="w-4 h-4 text-accent" />
                  <span>Business</span>
                </div>
                {accountType === 'business' && (
                  <span className="w-5 h-5 rounded-full bg-brand text-brand-ink flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Commercial restocking, packaging, retail, or corporate orders.
              </p>
            </button>
          </div>

          {errorMessage && (
            <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
              {errorMessage}
            </div>
          )}

          <Button
            type="button"
            variant="primary"
            disabled={!accountType}
            onClick={() => {
              if (!accountType) {
                setErrorMessage('Choose Individual or Business to continue.');
                return;
              }
              setErrorMessage(null);
              setStep(2);
            }}
            className="w-full"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void completeOnboarding(false);
          }}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <label htmlFor="onb-full-name" className="block text-sm font-semibold text-ink">
              Full name <span className="text-xs font-normal text-ink-muted">(optional)</span>
            </label>
            <input
              id="onb-full-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Adaeze Okafor"
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="onb-phone" className="block text-sm font-semibold text-ink">
              Phone or WhatsApp <span className="text-xs font-normal text-ink-muted">(optional)</span>
            </label>
            <input
              id="onb-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+234 803 000 0000"
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
            />
          </div>

          {accountType === 'business' && (
            <div className="space-y-1.5">
              <label htmlFor="onb-biz-legal" className="block text-sm font-semibold text-ink">
                Business name <span className="text-xs font-normal text-ink-muted">(optional)</span>
              </label>
              <input
                id="onb-biz-legal"
                type="text"
                value={businessLegalName}
                onChange={(e) => setBusinessLegalName(e.target.value)}
                placeholder="Kora Beauty Supplies Ltd"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink placeholder:text-ink-muted/70"
              />
              <p className="text-xs text-ink-muted">
                No CAC or TIN documents needed to start requesting quotes.
              </p>
            </div>
          )}

          {errorMessage && (
            <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
              {errorMessage}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <Button type="submit" variant="primary" disabled={saving} className="w-full">
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening dashboard...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save and open dashboard</span>
                </>
              )}
            </Button>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setErrorMessage(null);
                  setStep(1);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void completeOnboarding(true)}
                className="text-xs sm:text-sm font-semibold text-accent hover:underline disabled:opacity-50"
              >
                Skip for now
              </button>
            </div>
          </div>
        </form>
      )}
    </AuthShell>
  );
};
