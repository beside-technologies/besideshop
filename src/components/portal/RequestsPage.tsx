import React, { useState } from 'react';
import { Search, Plus, ChevronRight, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { EmptyState, ErrorState, LoadingState } from '../ui/StateBlock.tsx';
import { REQUEST_STATUS_META } from '../../lib/requestValidation.ts';
import type { RequestStatus } from '../../lib/database.types.ts';

export type { RequestStatus };

export interface ProcurementRequest {
  id: string;
  reference: string;
  category: string;
  title: string;
  specsSummary: string;
  destination: string;
  quantityLabel: string;
  status: RequestStatus;
  createdAt: string;
  attachmentCount?: number;
}

interface RequestsPageProps {
  requests: ProcurementRequest[];
  loading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  globalSearchTerm?: string;
  onSelectRequest: (reference: string) => void;
  onNewRequest: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const RequestsPage: React.FC<RequestsPageProps> = ({
  requests,
  loading = false,
  errorMessage = null,
  onRetry,
  globalSearchTerm = '',
  onSelectRequest,
  onNewRequest,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');

  const query = (searchTerm || globalSearchTerm).toLowerCase().trim();

  const filtered = requests.filter((req) => {
    const matchesQuery =
      !query ||
      req.reference.toLowerCase().includes(query) ||
      req.title.toLowerCase().includes(query) ||
      req.category.toLowerCase().includes(query) ||
      req.destination.toLowerCase().includes(query);
    const matchesStatus = statusFilter === 'all' || req.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Requests</h1>
          <p className="text-sm text-ink-muted mt-1">
            Submit sourcing briefs, attach reference files, and track written quotes from BesideShop.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} aria-label="Refresh requests">
              <RefreshCw className="w-4 h-4" />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          )}
          <Button variant="primary" onClick={onNewRequest}>
            <Plus className="w-4 h-4" />
            <span>Start a request</span>
          </Button>
        </div>
      </div>

      <div className="bg-surface rounded-xl p-4 border border-line flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by reference, product, category, or city"
            className="w-full min-h-[42px] pl-9 pr-4 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['all', 'submitted', 'sourcing', 'quoted', 'accepted', 'closed'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              aria-pressed={statusFilter === status}
              className={`px-3 py-2 min-h-[36px] rounded-xl font-semibold border transition-colors ${
                statusFilter === status
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              {status === 'all' ? `All (${requests.length})` : REQUEST_STATUS_META[status].label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading your sourcing requests..." />
      ) : errorMessage ? (
        <ErrorState
          title="Unable to load sourcing requests"
          description={errorMessage}
          onRetry={onRetry}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={requests.length === 0 ? 'No sourcing requests yet' : 'No matching requests'}
          description={
            requests.length === 0
              ? 'Tell us what product, machine, or stock you want to source and where in Nigeria you need it delivered.'
              : 'Try clearing your search term or selecting a different status filter.'
          }
          actionLabel={requests.length === 0 ? 'Start a request' : 'Reset filters'}
          onAction={
            requests.length === 0
              ? onNewRequest
              : () => {
                  setSearchTerm('');
                  setStatusFilter('all');
                }
          }
        />
      ) : (
        <>
          {/* Mobile card stack */}
          <div className="md:hidden space-y-3">
            {filtered.map((req) => {
              const meta = REQUEST_STATUS_META[req.status];
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => onSelectRequest(req.reference)}
                  className="w-full text-left bg-surface rounded-xl border border-line p-4 space-y-2.5 hover:border-line-strong transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-ink">{req.reference}</span>
                    <StatusBadge tone={meta.tone} label={meta.label} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-ink">{req.title}</div>
                    <div className="text-xs text-ink-muted mt-0.5">{req.category}</div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs text-ink-muted">
                    <span>
                      {req.quantityLabel} | {req.destination}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-accent">
                      <span>View</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block bg-surface rounded-xl border border-line overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                    <th className="py-3 px-4 font-semibold">Reference</th>
                    <th className="py-3 px-4 font-semibold">Product & Category</th>
                    <th className="py-3 px-4 font-semibold">Quantity</th>
                    <th className="py-3 px-4 font-semibold">Delivery city</th>
                    <th className="py-3 px-4 font-semibold">Submitted</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {filtered.map((req) => {
                    const meta = REQUEST_STATUS_META[req.status];
                    return (
                      <tr
                        key={req.id}
                        onClick={() => onSelectRequest(req.reference)}
                        className="hover:bg-surface-soft cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ink whitespace-nowrap">
                          {req.reference}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-ink">{req.title}</div>
                          <div className="text-xs text-ink-muted truncate max-w-xs">
                            {req.category}
                            {req.specsSummary ? ` | ${req.specsSummary}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-ink-muted whitespace-nowrap">
                          {req.quantityLabel}
                        </td>
                        <td className="py-3.5 px-4 text-ink-muted whitespace-nowrap">
                          {req.destination}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink-muted whitespace-nowrap">
                          {formatDate(req.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge tone={meta.tone} label={meta.label} />
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
                            <span>View</span>
                            <ChevronRight className="w-4 h-4" />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
