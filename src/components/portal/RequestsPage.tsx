import React, { useState } from 'react';
import { Search, Plus, ChevronRight } from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { StatusBadge, StatusTone } from '../ui/StatusBadge.tsx';
import { EmptyState } from '../ui/StateBlock.tsx';

export type RequestStatus = 'submitted' | 'sourcing' | 'quoted' | 'accepted' | 'closed';

export interface ProcurementRequest {
  id: string;
  reference: string;
  title: string;
  specsSummary: string;
  destination: string;
  quantityLabel: string;
  status: RequestStatus;
  createdAt: string;
  quotedTotalLabel?: string;
}

interface RequestsPageProps {
  requests: ProcurementRequest[];
  globalSearchTerm?: string;
  onSelectRequest: (reference: string) => void;
  onNewRequest: () => void;
}

const STATUS_META: Record<RequestStatus, { label: string; tone: StatusTone }> = {
  submitted: { label: 'Submitted', tone: 'neutral' },
  sourcing: { label: 'Sourcing', tone: 'info' },
  quoted: { label: 'Quote ready', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const RequestsPage: React.FC<RequestsPageProps> = ({
  requests,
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
            Track your sourcing requests and review written quotes from BesideShop.
          </p>
        </div>

        <Button variant="primary" onClick={onNewRequest} className="self-start sm:self-auto">
          <Plus className="w-4 h-4" />
          <span>Start a request</span>
        </Button>
      </div>

      <div className="bg-surface rounded-xl p-4 border border-line flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by reference, product, or delivery city"
            className="w-full pl-9 pr-4 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink"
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
              {status === 'all' ? `All (${requests.length})` : STATUS_META[status].label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={requests.length === 0 ? 'No sourcing requests yet' : 'No matching requests'}
          description={
            requests.length === 0
              ? 'Once live accounts and storage connect in Phases 5 and 6, requests you submit will appear here with written quotes and milestone updates.'
              : 'Try clearing your search or status filter.'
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
        <div className="bg-surface rounded-xl border border-line overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                  <th className="py-3 px-4 font-semibold">Reference</th>
                  <th className="py-3 px-4 font-semibold">Product</th>
                  <th className="py-3 px-4 font-semibold">Quantity</th>
                  <th className="py-3 px-4 font-semibold">Delivery city</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filtered.map((req) => (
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
                      <div className="text-xs text-ink-muted truncate max-w-xs">{req.specsSummary}</div>
                    </td>
                    <td className="py-3.5 px-4 text-ink-muted whitespace-nowrap">{req.quantityLabel}</td>
                    <td className="py-3.5 px-4 text-ink-muted whitespace-nowrap">{req.destination}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge tone={STATUS_META[req.status].tone} label={STATUS_META[req.status].label} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
                        <span>View</span>
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
