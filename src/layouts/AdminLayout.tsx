import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ClipboardList,
  Package,
  BarChart3,
  CreditCard,
  ShieldCheck,
  Building2,
  SlidersHorizontal,
  Users,
  FileClock,
  Menu,
  X,
  ArrowLeft,
  LogOut,
  User,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AdminRoutePermissionGate } from '../components/auth/RouteGuards.tsx';
import { canAccessAdminRoute, STAFF_ROLE_DEFINITIONS } from '../lib/rbac.ts';

const ADMIN_NAV = [
  { to: '/admin', label: 'Request queue', icon: ClipboardList, end: true },
  { to: '/admin/orders', label: 'Orders', icon: Package },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/admin/payments', label: 'Payments & Banks', icon: CreditCard },
  { to: '/admin/verifications', label: 'KYB review', icon: ShieldCheck },
  { to: '/admin/suppliers', label: 'Suppliers', icon: Building2 },
  { to: '/admin/pricing', label: 'Pricing settings', icon: SlidersHorizontal },
  { to: '/admin/staff', label: 'Staff & RBAC', icon: Users },
  { to: '/admin/audit-log', label: 'Audit log', icon: FileClock },
  { to: '/admin/guide', label: 'Staff playbook', icon: BookOpen },
];

export const AdminLayout: React.FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user, staffMember, staffRole, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const roleDef = staffRole ? STAFF_ROLE_DEFINITIONS[staffRole] : null;
  const visibleNav = ADMIN_NAV.filter((item) => canAccessAdminRoute(staffRole, item.to));
  const staffDisplayName = staffMember?.full_name?.trim() || user?.email || 'BesideShop Staff';

  const handleSignOut = async () => {
    await signOut();
    navigate('/app/sign-in', { replace: true });
  };

  return (
    <div className="min-h-screen bg-surface-soft text-ink flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-64 bg-surface border-r border-line flex-col flex-shrink-0">
        <div className="p-5 border-b border-line space-y-2.5">
          <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
            <BrandLogo className="h-8 w-auto" />
          </Link>
          <div className="space-y-1">
            <div className="text-sm font-bold text-ink truncate" title={staffDisplayName}>
              {staffDisplayName}
            </div>
            <div>
              <StatusBadge
                tone={staffRole === 'owner' ? 'danger' : staffRole === 'admin' ? 'warning' : 'info'}
                label={roleDef?.label ?? 'Staff'}
              />
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Admin navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-brand text-brand-ink'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                  }`
                }
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          <div className="pt-3 mt-3 border-t border-line">
            <Link
              to="/app"
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
            >
              <User className="w-4 h-4 flex-shrink-0" />
              <span>Customer portal</span>
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-line space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Public site</span>
            </Link>
            <ThemeSwitcher compact />
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center justify-center gap-2 min-h-[40px] px-3 py-2 rounded-xl border border-line text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-30 bg-surface border-b border-line px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <BrandLogo className="h-7 w-auto flex-shrink-0" />
          <StatusBadge
            tone={staffRole === 'owner' ? 'danger' : 'warning'}
            label={roleDef?.label ?? 'Admin'}
          />
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitcher compact />
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="p-2 h-10 w-10 flex items-center justify-center rounded-xl border border-line text-ink hover:bg-surface-subtle"
            aria-label="Toggle admin menu"
            aria-expanded={drawerOpen}
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {drawerOpen && (
        <div className="lg:hidden bg-surface border-b border-line px-4 py-4 space-y-3">
          <div className="pb-2 border-b border-line">
            <div className="text-sm font-bold text-ink truncate">{staffDisplayName}</div>
            <div className="text-xs text-ink-muted truncate">{user?.email}</div>
          </div>
          <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile admin navigation">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-brand text-brand-ink'
                        : 'bg-surface-soft text-ink hover:bg-surface-subtle'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
          <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                to="/app"
                onClick={() => setDrawerOpen(false)}
                className="text-xs font-semibold text-accent hover:underline"
              >
                Customer portal
              </Link>
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Public site
              </Link>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <div className="bg-surface border-b border-line px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-2 min-w-0">
            <StatusBadge
              tone={staffRole === 'owner' ? 'danger' : 'info'}
              label={`Role: ${roleDef?.label ?? staffRole ?? 'Unknown'}`}
            />
            <span className="truncate">Server RBAC active for {user?.email}</span>
          </div>
          <Link to="/app" className="font-semibold text-accent hover:underline">
            Customer portal
          </Link>
        </div>

        <main className="flex-1 p-5 sm:p-8 max-w-6xl w-full mx-auto">
          {staffRole ? (
            <AdminRoutePermissionGate routePath={location.pathname} role={staffRole}>
              <Outlet />
            </AdminRoutePermissionGate>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
};
