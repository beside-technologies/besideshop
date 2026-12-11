import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardList,
  Command,
  CreditCard,
  FileClock,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Scale,
  Search,
  ShieldCheck,
  Ship,
  SlidersHorizontal,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { AdminCommandPalette } from '../components/admin/AdminCommandPalette.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AdminRoutePermissionGate } from '../components/auth/RouteGuards.tsx';
import { canAccessAdminRoute, STAFF_ROLE_DEFINITIONS } from '../lib/rbac.ts';

interface AdminNavGroup {
  section: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    end?: boolean;
  }>;
}

const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    section: 'Executive',
    items: [
      { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/admin/analytics', label: 'Analytics & BI', icon: BarChart3 },
    ],
  },
  {
    section: 'CRM & Growth',
    items: [{ to: '/admin/crm', label: 'CRM & Pipeline', icon: Target }],
  },
  {
    section: 'Sourcing & Ops',
    items: [
      { to: '/admin/requests', label: 'Request queue', icon: ClipboardList },
      { to: '/admin/orders', label: 'Orders', icon: Package },
      { to: '/admin/shipments', label: 'Shipments & Customs', icon: Ship },
      { to: '/admin/suppliers', label: 'Suppliers', icon: Building2 },
    ],
  },
  {
    section: 'Finance',
    items: [
      { to: '/admin/payments', label: 'Payments & Banks', icon: CreditCard },
      { to: '/admin/payouts', label: 'Payouts, AP & WHT', icon: Landmark },
      { to: '/admin/ledger', label: 'General Ledger', icon: Scale },
      { to: '/admin/pricing', label: 'Pricing settings', icon: SlidersHorizontal },
    ],
  },
  {
    section: 'Governance',
    items: [
      { to: '/admin/verifications', label: 'KYB review', icon: ShieldCheck },
      { to: '/admin/staff', label: 'Staff & RBAC', icon: Users },
      { to: '/admin/audit-log', label: 'Audit log', icon: FileClock },
      { to: '/admin/security', label: 'Security & MFA', icon: KeyRound },
      { to: '/admin/guide', label: 'Staff playbook', icon: BookOpen },
    ],
  },
];

export const AdminLayout: React.FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { user, staffMember, staffRole, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const roleDef = staffRole ? STAFF_ROLE_DEFINITIONS[staffRole] : null;
  const visibleGroups = ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessAdminRoute(staffRole, item.to)),
  })).filter((group) => group.items.length > 0);
  const visibleNav = visibleGroups.flatMap((g) => g.items);
  const staffDisplayName = staffMember?.full_name?.trim() || user?.email || 'BesideShop Staff';

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const handleSignOut = async () => {
    await signOut();
    navigate('/app/sign-in', { replace: true });
  };

  return (
    <div className="min-h-screen bg-surface-soft text-ink flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:w-64 bg-surface border-r border-line flex-col flex-shrink-0 print:hidden">
        <div className="p-5 border-b border-line space-y-2.5 flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
              <BrandLogo className="h-8 w-auto" />
            </Link>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-brand/10 text-accent">
              ERP
            </span>
          </div>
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

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-4" aria-label="Admin navigation">
          {visibleGroups.map((group) => (
            <div key={group.section} className="space-y-1">
              <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                {group.section}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition-colors ${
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
            </div>
          ))}

          <div className="pt-3 border-t border-line">
            <Link
              to="/app"
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
            >
              <User className="w-4 h-4 flex-shrink-0" />
              <span>Customer portal</span>
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-line space-y-3 flex-shrink-0">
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
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="p-2 h-10 w-10 flex items-center justify-center rounded-xl border border-line text-ink hover:bg-surface-subtle"
            aria-label="Open command search"
          >
            <Search className="w-4 h-4" />
          </button>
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
        <div className="bg-surface border-b border-line px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-2 min-w-0">
            <StatusBadge
              tone={staffRole === 'owner' ? 'danger' : 'info'}
              label={`Role: ${roleDef?.label ?? staffRole ?? 'Unknown'}`}
            />
            <span className="truncate hidden sm:inline">Server RBAC active for {user?.email}</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-line bg-surface-soft hover:bg-surface-subtle text-xs text-ink-muted hover:text-ink transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Jump or search ERP...</span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-surface border border-line text-[10px] font-bold">
                <Command className="w-2.5 h-2.5" />K
              </span>
            </button>
            <Link to="/app" className="font-semibold text-accent hover:underline">
              Customer portal
            </Link>
          </div>
        </div>

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          {staffRole ? (
            <AdminRoutePermissionGate routePath={location.pathname} role={staffRole}>
              <Outlet />
            </AdminRoutePermissionGate>
          ) : (
            <Outlet />
          )}
        </main>
      </div>

      <AdminCommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        staffRole={staffRole}
      />
    </div>
  );
};
