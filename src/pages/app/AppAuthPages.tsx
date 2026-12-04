import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, Mail } from 'lucide-react';
import { BrandLogo } from '../../components/ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher.tsx';
import { LinkButton } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';

const AuthShell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => {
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
        <div className="w-full max-w-md bg-surface rounded-xl border border-line p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <StatusBadge tone="info" label="Email OTP auth connects in Phase 5" />
            <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">{title}</h1>
            <p className="text-sm text-ink-muted leading-relaxed">{subtitle}</p>
          </div>
          {children}
          <div className="pt-4 border-t border-line flex items-center justify-between text-xs text-ink-muted">
            <Link to="/" className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to public site</span>
            </Link>
            <Link to="/app" className="font-semibold text-ink hover:underline">
              Preview portal layout
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export const SignInPage: React.FC = () => {
  return (
    <AuthShell
      title="Sign in to BesideShop"
      subtitle="Verified 6-digit email code sign-in via Supabase Auth and Resend is being wired in Phase 5. Demo logins and unverified sign-ins are disabled."
    >
      <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-2 text-xs text-ink-muted">
        <div className="flex items-center gap-2 font-bold text-ink text-sm">
          <ShieldCheck className="w-4 h-4 text-accent" />
          <span>Real email verification only</span>
        </div>
        <p className="leading-relaxed">
          Once Phase 5 is live, entering your email here will send a 6-digit one-time verification code with rate limiting and resend cooldown.
        </p>
      </div>

      <div className="space-y-2.5">
        <LinkButton to="/contact" variant="primary" className="w-full">
          <Mail className="w-4 h-4" />
          <span>Contact our sourcing team</span>
        </LinkButton>
        <LinkButton to="/pricing" variant="secondary" className="w-full">
          View service fee schedule
        </LinkButton>
      </div>
    </AuthShell>
  );
};

export const VerifyCodePage: React.FC = () => {
  return (
    <AuthShell
      title="Verify your 6-digit code"
      subtitle="Verification codes are validated server-side through Supabase Auth in Phase 5. Client-side code bypass is disabled."
    >
      <LinkButton to="/app/sign-in" variant="primary" className="w-full">
        Return to sign in
      </LinkButton>
    </AuthShell>
  );
};

export const OnboardingPage: React.FC = () => {
  return (
    <AuthShell
      title="Complete your profile"
      subtitle="Both individuals and businesses can submit sourcing requests immediately after signing in. Business CAC and TIN details are only required for tax invoices or credit."
    >
      <LinkButton to="/app" variant="primary" className="w-full">
        Preview customer workspace
      </LinkButton>
    </AuthShell>
  );
};
