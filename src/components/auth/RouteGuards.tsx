import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { LoadingState, ErrorState } from '../ui/StateBlock.tsx';
import { Button, LinkButton } from '../ui/Button.tsx';
import { canAccessAdminRoute, STAFF_ROLE_DEFINITIONS } from '../../lib/rbac.ts';
import type { StaffRole } from '../../lib/database.types.ts';

export const FullPageAuthLoading: React.FC<{ label?: string }> = ({
  label = 'Checking your BesideShop session',
}) => (
  <div className="min-h-screen bg-surface-soft text-ink flex items-center justify-center p-4 sm:p-8">
    <div className="w-full max-w-md">
      <LoadingState rows={3} label={label} />
    </div>
  </div>
);

export const RequireAuth: React.FC<{
  children: React.ReactNode;
  allowIncompleteOnboarding?: boolean;
}> = ({ children, allowIncompleteOnboarding = false }) => {
  const { configured, isLoading, user, needsOnboarding } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <div className="min-h-screen bg-surface-soft text-ink flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg">
          <ErrorState
            title="Portal temporarily unavailable"
            description="We could not connect to the authentication service right now. Please refresh in a moment or write to sales@besideshop.org."
          />
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <FullPageAuthLoading />;
  }

  if (!user) {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/app/sign-in" state={{ from: returnTo }} replace />;
  }

  if (!allowIncompleteOnboarding && needsOnboarding && location.pathname !== '/app/onboarding') {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/app/onboarding" state={{ from: returnTo }} replace />;
  }

  return <>{children}</>;
};

export const RequireStaff: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { configured, isLoading, user, staffRole, isStaff, signOut } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <div className="min-h-screen bg-surface-soft text-ink flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg">
          <ErrorState
            title="Admin console temporarily unavailable"
            description="We could not connect to the authentication service right now. Please refresh in a moment."
          />
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <FullPageAuthLoading label="Verifying staff permissions" />;
  }

  if (!user) {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/app/sign-in" state={{ from: returnTo }} replace />;
  }

  if (!isStaff || !staffRole) {
    return (
      <div className="min-h-screen bg-surface-soft text-ink flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md bg-surface rounded-xl border border-line p-6 sm:p-8 space-y-5">
          <div className="w-12 h-12 rounded-xl status-danger border flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-ink">Staff access required</h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Your account ({user.email}) is signed in as a customer and does not have an active BesideShop staff role. Staff access can only be granted by an active Owner.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <LinkButton to="/app" variant="primary" className="flex-1">
              <ArrowLeft className="w-4 h-4" />
              <span>Go to customer portal</span>
            </LinkButton>
            <Button variant="secondary" onClick={() => void signOut()}>
              <LogOut className="w-4 h-4" />
              <span>Sign out</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export const AdminRoutePermissionGate: React.FC<{
  routePath: string;
  role: StaffRole;
  children: React.ReactNode;
}> = ({ routePath, role, children }) => {
  if (!canAccessAdminRoute(role, routePath)) {
    const roleLabel = STAFF_ROLE_DEFINITIONS[role]?.label ?? role;
    return (
      <div className="bg-surface rounded-xl border border-line p-6 sm:p-8 max-w-xl space-y-4">
        <div className="w-11 h-11 rounded-xl status-warning border flex items-center justify-center">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-ink">Restricted for your role</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Your current staff role ({roleLabel}) does not include permission to open this section. Contact an active Owner if your responsibilities have changed.
          </p>
        </div>
        <div>
          <LinkButton to="/admin" variant="secondary">
            Return to request queue
          </LinkButton>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
