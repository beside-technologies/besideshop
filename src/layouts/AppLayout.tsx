import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  BarChart3,
  CreditCard,
  MessageSquare,
  Bell,
  User,
  ShieldCheck,
  Plus,
  Menu,
  X,
  ArrowLeft,
  LogOut,
  Shield,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.tsx';
import { LinkButton } from '../components/ui/Button.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { getSupabaseClient } from '../lib/supabase.ts';
import type { NotificationRow } from '../lib/database.types.ts';

const APP_NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true, businessOnly: false },
  { to: '/app/requests', label: 'Requests', icon: ClipboardList, businessOnly: false },
  { to: '/app/orders', label: 'Orders', icon: Package, businessOnly: false },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3, businessOnly: false },
  { to: '/app/payments', label: 'Payments & Invoices', icon: CreditCard, businessOnly: false },
  { to: '/app/messages', label: 'Messages', icon: MessageSquare, businessOnly: false },
  { to: '/app/notifications', label: 'Notifications', icon: Bell, businessOnly: false },
  { to: '/app/account', label: 'Account', icon: User, businessOnly: false },
  { to: '/app/verification', label: 'Business Verification', icon: ShieldCheck, businessOnly: true },
];

export const AppLayout: React.FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [liveToast, setLiveToast] = useState<Pick<
    NotificationRow,
    'id' | 'title' | 'body' | 'link_path'
  > | null>(null);
  const { user, profile, organization, isStaff, signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const unreadQuery = useQuery<number>({
    queryKey: ['customer-notifications-unread', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) return 0;
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('read_at', null);
      if (error) return 0;
      return count ?? 0;
    },
  });

  useEffect(() => {
    if (!user?.id) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`user-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as Partial<NotificationRow> | null;
          if (row?.id && row.title) {
            setLiveToast({
              id: row.id,
              title: row.title,
              body: row.body || '',
              link_path: row.link_path ?? null,
            });
          }
          void queryClient.invalidateQueries({
            queryKey: ['customer-notifications-unread', user.id],
          });
          void queryClient.invalidateQueries({
            queryKey: ['customer-notifications', user.id],
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ['customer-notifications-unread', user.id],
          });
          void queryClient.invalidateQueries({
            queryKey: ['customer-notifications', user.id],
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => {
      setLiveToast((current) => (current?.id === liveToast.id ? null : current));
    }, 7500);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  const unreadCount = unreadQuery.data ?? 0;
  const isBusinessAccount = profile?.account_type === 'business';
  const visibleNav = APP_NAV.filter((item) => !item.businessOnly || isBusinessAccount);
  const displayName = profile?.full_name?.trim() || user?.email || 'BesideShop account';
  const workspaceSubtitle =
    profile?.account_type === 'business' && organization?.legal_name
      ? organization.legal_name
      : profile?.account_type === 'business'
        ? 'Business account'
        : 'Individual account';

  const handleSignOut = async () => {
    await signOut();
    navigate('/app/sign-in', { replace: true });
  };

  return (
    <div className="min-h-screen bg-surface-soft text-ink flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:w-64 bg-surface border-r border-line flex-col flex-shrink-0 print:hidden">
        <div className="p-5 border-b border-line space-y-2.5 flex-shrink-0">
          <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
            <BrandLogo className="h-8 w-auto" />
          </Link>
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-ink truncate" title={displayName}>
              {displayName}
            </div>
            <div className="text-xs text-ink-muted truncate" title={workspaceSubtitle}>
              {workspaceSubtitle}
            </div>
          </div>
        </div>

        <div className="p-4 flex-shrink-0">
          <LinkButton to="/app/requests/new" variant="primary" className="w-full">
            <Plus className="w-4 h-4" />
            <span>Start a request</span>
          </LinkButton>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 space-y-1 pb-4" aria-label="Customer portal navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const showUnread = item.to === '/app/notifications' && unreadCount > 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-brand text-brand-ink'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {showUnread && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono font-bold leading-none ${
                          isActive
                            ? 'bg-surface/20 text-brand-ink'
                            : 'bg-brand text-brand-ink'
                        }`}
                        aria-label={`${unreadCount} unread notifications`}
                      >
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}

          {isStaff && (
            <div className="pt-3 mt-3 border-t border-line">
              <Link
                to="/admin"
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-accent hover:bg-surface-subtle transition-colors"
              >
                <Shield className="w-4 h-4 flex-shrink-0" />
                <span>Admin console</span>
              </Link>
            </div>
          )}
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

      {/* Mobile Top Bar & Drawer */}
      <header className="lg:hidden sticky top-0 z-30 bg-surface border-b border-line px-4 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
          <BrandLogo className="h-7 w-auto" />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/app/notifications"
            aria-label="Notifications"
            className="relative p-2 h-10 w-10 flex items-center justify-center rounded-xl border border-line text-ink hover:bg-surface-subtle"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-brand text-brand-ink text-[10px] font-mono font-bold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>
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
          <div className="pb-2 border-b border-line">
            <div className="text-sm font-bold text-ink truncate">{displayName}</div>
            <div className="text-xs text-ink-muted truncate">{user?.email}</div>
          </div>
          <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile portal navigation">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const showUnread = item.to === '/app/notifications' && unreadCount > 0;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-brand text-brand-ink'
                        : 'bg-surface-soft text-ink hover:bg-surface-subtle'
                    }`
                  }
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {showUnread && (
                    <span className="px-1.5 py-0.5 rounded-full bg-brand text-brand-ink text-[10px] font-mono font-bold">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
          <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="text-xs font-semibold text-accent hover:underline"
              >
                Public site
              </Link>
              {isStaff && (
                <Link
                  to="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Admin console
                </Link>
              )}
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

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="bg-surface border-b border-line px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-ink-muted min-w-0">
            <StatusBadge
              tone={profile?.account_type === 'business' ? 'info' : 'neutral'}
              label={profile?.account_type === 'business' ? 'Business' : 'Individual'}
            />
            <span className="truncate">Signed in as {user?.email}</span>
          </div>
          {isStaff && (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] text-ink-muted hidden md:inline">
                Personal customer view (your own records only)
              </span>
              <Link to="/admin" className="font-semibold text-accent hover:underline">
                Switch to Admin console
              </Link>
            </div>
          )}
        </div>

        <main className="flex-1 p-5 sm:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Live Realtime Notification Toast */}
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] bg-surface border border-line-strong rounded-xl shadow-lg p-4 space-y-2 transition-opacity duration-200 motion-reduce:transition-none"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-ink">{liveToast.title}</div>
                {liveToast.body && (
                  <p className="text-xs text-ink-muted line-clamp-2">{liveToast.body}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {liveToast.link_path && (
            <div className="flex justify-end">
              <Link
                to={liveToast.link_path}
                onClick={() => setLiveToast(null)}
                className="text-xs font-bold text-accent hover:underline"
              >
                Open update
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
