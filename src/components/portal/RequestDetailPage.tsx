import React from 'react';
import { ArrowLeft, FileText, MessageSquare } from 'lucide-react';
import { ProcurementRequest } from './RequestsPage.tsx';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';

interface RequestDetailPageProps {
  request: ProcurementRequest | null;
  onBack: () => void;
}

export const RequestDetailPage: React.FC<RequestDetailPageProps> = ({ request, onBack }) => {
  if (!request) {
    return (
      <div className="max-w-2xl mx-auto bg-surface rounded-xl border border-line p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-ink">Request not found</h1>
        <p className="text-sm text-ink-muted">
          This sourcing request does not exist or is not available in your workspace.
        </p>
        <div>
          <Button variant="primary" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            <span>Back to requests</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to requests</span>
        </button>

        <div className="bg-surface rounded-xl border border-line p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="font-mono text-xs font-bold text-ink-muted">{request.reference}</span>
            <h1 className="text-2xl font-bold text-ink tracking-tight">{request.title}</h1>
            <p className="text-sm text-ink-muted">
              Quantity: <strong className="text-ink">{request.quantityLabel}</strong> | Delivery: {request.destination}
            </p>
          </div>
          <StatusBadge tone="neutral" label={`Status: ${request.status}`} />
        </div>
      </div>

      <div className="bg-surface rounded-xl border border-line p-6 space-y-3">
        <h2 className="text-base font-bold text-ink">Quotation</h2>
        <p className="text-sm text-ink-muted">
          No written quotation has been issued by BesideShop for this request yet. When a quote is ready, fixed and estimated line items will appear here from the server. Payment instructions are issued only on an official order invoice after quote acceptance.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-surface rounded-xl border border-line p-6 space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Documents</h2>
          </div>
          <p className="text-sm text-ink-muted">No files or invoices are attached to this request yet.</p>
        </div>

        <div className="bg-surface rounded-xl border border-line p-6 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Messages</h2>
          </div>
          <p className="text-sm text-ink-muted">
            In-app order messaging connects in Phase 9. Until then, write to{' '}
            <a href="mailto:sales@besidebanq.com" className="font-semibold text-accent underline">
              sales@besidebanq.com
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
};
