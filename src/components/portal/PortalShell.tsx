import React, { useState } from 'react';
import {
  ClipboardList,
  Package,
  MessageSquare,
  User,
  Plus,
  LogOut,
  Search,
  Bell,
} from 'lucide-react';
import { RequestsPage, ProcurementRequest } from './RequestsPage.tsx';
import { RequestDetailPage } from './RequestDetailPage.tsx';
import { NewRequestModal } from './NewRequestModal.tsx';
import { BrandLogo } from '../ui/BrandLogo.tsx';
import { ThemeSwitcher } from '../ui/ThemeSwitcher.tsx';
import { Button } from '../ui/Button.tsx';

export interface UserSession {
  name: string;
  email: string;
  accountType: 'personal' | 'business';
}

interface PortalShellProps {
  user: UserSession;
  onSignOut: () => void;
}

export const PortalShell: React.FC<PortalShellProps> = ({ user, onSignOut }) => {
  const [activeNav, setActiveNav] = useState<'requests' | 'orders' | 'messages' | 'account'>('requests');
  const [selectedReference, setSelectedReference] = useState<string | null>(null);
  const [newRequestModalOpen, setNewRequestModalOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const requests: ProcurementRequest[] = [];
  const selectedRequest = selectedReference
    ? requests.find((item) => item.reference === selectedReference) ?? null
    : null;

  return (
    <div className="min-h-screen bg-surface-soft flex flex-col md:flex-row text-ink font-sans">
      <aside className="w-full md:w-64 bg-surface border-b md:border-b-0 md:border-r border-line flex flex-col flex-shrink-0">
        <div className="p-5 border-b border-line">
          <BrandLogo className="h-8 w-auto" />
        </div>

        <div className="p-4 border-b border-line">
          <div className="p-3 rounded-xl bg-surface-soft border border-line">
            <div className="text-xs font-bold text-ink truncate">{user.name}</div>
            <div className="text-xs text-ink-muted mt-0.5">
              {user.accountType === 'business' ? 'Business account' : 'Individual account'}
            </div>
          </div>
        </div>

        <div className="p-4">
          <Button variant="primary" className="w-full" onClick={() => setNewRequestModalOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>Start a request</span>
          </Button>
        </div>

        <nav className="flex-1 px-3 space-y-1 pb-4" aria-label="Customer navigation">
          {([
            { id: 'requests', label: 'Requests', icon: ClipboardList },
            { id: 'orders', label: 'Orders', icon: Package },
            { id: 'messages', label: 'Messages', icon: MessageSquare },
            { id: 'account', label: 'Account', icon: User },
          ] as const).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setSelectedReference(null);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  activeNav === item.id
                    ? 'bg-brand text-brand-ink'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-line space-y-3">
          <ThemeSwitcher compact />
          <div className="flex items-center justify-between gap-2">
            <div className="truncate">
              <div className="text-xs font-bold text-ink truncate">{user.name}</div>
              <div className="text-xs text-ink-muted truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="p-2 text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-xl transition-colors"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-surface border-b border-line px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                if (selectedReference) setSelectedReference(null);
              }}
              placeholder="Search requests"
              className="w-full pl-9 pr-4 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink"
            />
          </div>

          <button
            type="button"
            onClick={() => setActiveNav('messages')}
            className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
            aria-label="Notifications and messages"
          >
            <Bell className="w-5 h-5" />
          </button>
        </header>

        <main className="flex-1 p-6 sm:p-8 max-w-6xl mx-auto w-full">
          {selectedReference ? (
            <RequestDetailPage
              request={selectedRequest}
              onBack={() => setSelectedReference(null)}
            />
          ) : activeNav === 'orders' ? (
            <div className="bg-surface rounded-xl border border-line p-8 space-y-2">
              <h1 className="text-2xl font-bold text-ink">Orders</h1>
              <p className="text-sm text-ink-muted">
                You have no active orders yet. Accepted quotes appear here once payment instructions are issued.
              </p>
            </div>
          ) : activeNav === 'messages' ? (
            <div className="bg-surface rounded-xl border border-line p-8 space-y-2">
              <h1 className="text-2xl font-bold text-ink">Messages</h1>
              <p className="text-sm text-ink-muted">
                No conversations yet. Reach our team directly at{' '}
                <a href="mailto:sales@besidebanq.com" className="font-semibold text-accent underline">
                  sales@besidebanq.com
                </a>
                .
              </p>
            </div>
          ) : activeNav === 'account' ? (
            <div className="bg-surface rounded-xl border border-line p-8 space-y-3">
              <h1 className="text-2xl font-bold text-ink">Account</h1>
              <p className="text-sm text-ink-muted">
                Signed in as <strong className="text-ink">{user.name}</strong> ({user.email}).
              </p>
            </div>
          ) : (
            <RequestsPage
              requests={requests}
              globalSearchTerm={globalSearch}
              onSelectRequest={(ref) => setSelectedReference(ref)}
              onNewRequest={() => setNewRequestModalOpen(true)}
            />
          )}
        </main>
      </div>

      <NewRequestModal
        isOpen={newRequestModalOpen}
        onClose={() => setNewRequestModalOpen(false)}
      />
    </div>
  );
};
