import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  CreditCard,
  MessageSquare,
  Bell,
  User,
  ShieldCheck,
  Plus,
  Menu,
  X,
  ArrowLeft,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.tsx';
import { LinkButton } from '../components/ui/Button.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

const APP_NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/requests', label: 'Requests', icon: ClipboardList },
  { to: '/app/orders', label: 'Orders', icon: Package },
  { to: '/app/payments', label: 'Payments & Invoices', icon: CreditCard },
  { to: '/app/messages', label: 'Messages', icon: MessageSquare },
  { to: '/app/notifications', label: 'Notifications', icon: Bell },
  { to: '/app/account', label: 'Account', icon: User },
  { to: '/app/verification', label: 'Business Verification', icon: ShieldCheck },
];

export const AppLayout: React.FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-surface-soft text-ink flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 bg-surface border-r border-line flex-col flex-shrink-0">
        <div className="p-5 border-b border-line space-y-2">
          <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
            <BrandLogo className="h-8 w-auto" />
          </Link>
          <div>
            <StatusBadge tone="info" label="Customer portal" />
          </div>
        </div>

        <div className="p-4">
          <LinkButton to="/app/requests/new" variant="primary" className="w-full">
            <Plus className="w-4 h-4" />
            <span>Start a request</span>
          </LinkButton>
        </div>

        <nav className="flex-1 px-3 space-y-1 pb-4" aria-label="Customer portal navigation">
          {APP_NAV.map((item) => {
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
        </nav>

        <div className="p-4 border-t border-line flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to public site</span>
          </Link>
          <ThemeSwitcher compact />
        </div>
      </aside>

      {/* Mobile Top Bar & Drawer */}
      <header className="lg:hidden sticky top-0 z-30 bg-surface border-b border-line px-4 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
          <BrandLogo className="h-7 w-auto" />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeSwitcher compact />
          <LinkButton to="/app/requests/new" variant="primary" className="px-3 text-xs min-h-[40px]">
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </LinkButton>
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="p-2 h-10 w-10 flex items-center justify-center rounded-xl border border-line text-ink hover:bg-surface-subtle"
            aria-label="Toggle portal menu"
            aria-expanded={drawerOpen}
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {drawerOpen && (
        <div className="lg:hidden bg-surface border-b border-line px-4 py-4 space-y-3">
          <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile portal navigation">
            {APP_NAV.map((item) => {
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
          <div className="pt-3 border-t border-line flex items-center justify-between gap-3">
            <Link
              to="/"
              onClick={() => setDrawerOpen(false)}
              className="text-xs font-semibold text-accent hover:underline"
            >
              Back to public site
            </Link>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="bg-surface border-b border-line px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-ink-muted">
            <StatusBadge tone="warning" label="Sign-in connects in Phase 5" />
            <span>Previewing portal routes. No account session or server records are loaded yet.</span>
          </div>
          <Link to="/app/sign-in" className="font-semibold text-accent hover:underline">
            Sign-in screen
          </Link>
        </div>

        <main className="flex-1 p-5 sm:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
