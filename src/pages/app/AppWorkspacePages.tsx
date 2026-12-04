import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { RequestsPage, ProcurementRequest } from '../../components/portal/RequestsPage.tsx';
import { RequestDetailPage } from '../../components/portal/RequestDetailPage.tsx';
import { NewRequestModal } from '../../components/portal/NewRequestModal.tsx';
import { EmptyState } from '../../components/ui/StateBlock.tsx';
import { LinkButton } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';

export const DashboardPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Dashboard</h1>
          <p className="text-sm text-ink-muted mt-1">
            Overview of your sourcing requests, active orders, and recent updates.
          </p>
        </div>
        <LinkButton to="/app/requests/new" variant="primary" className="self-start sm:self-auto">
          <Plus className="w-4 h-4" />
          <span>Start a request</span>
        </LinkButton>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Open requests</span>
          <div className="text-2xl font-bold font-mono text-ink">0</div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Quotes awaiting decision</span>
          <div className="text-2xl font-bold font-mono text-ink">0</div>
        </div>
        <div className="bg-surface rounded-xl border border-line p-5 space-y-1">
          <span className="text-xs text-ink-muted font-semibold">Active orders</span>
          <div className="text-2xl font-bold font-mono text-ink">0</div>
        </div>
      </div>

      <EmptyState
        title="No activity yet"
        description="Your live requests, written quotes, and order milestones will appear here once Supabase authentication and database tables connect in Phases 4 to 6."
        actionNode={
          <LinkButton to="/app/requests/new" variant="primary">
            Start a request
          </LinkButton>
        }
      />
    </div>
  );
};

export const RequestsRoutePage: React.FC = () => {
  const navigate = useNavigate();
  const requests: ProcurementRequest[] = [];

  return (
    <RequestsPage
      requests={requests}
      onSelectRequest={(ref) => navigate(`/app/requests/${encodeURIComponent(ref)}`)}
      onNewRequest={() => navigate('/app/requests/new')}
    />
  );
};

export const NewRequestPage: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-ink">New sourcing request</h1>
      <p className="text-sm text-ink-muted">
        Complete the three steps below. Server persistence and file storage uploads connect in Phase 6.
      </p>
      <NewRequestModal
        isOpen={open}
        onClose={() => {
          setOpen(false);
          navigate('/app/requests');
        }}
      />
    </div>
  );
};

export const RequestDetailRoutePage: React.FC = () => {
  const navigate = useNavigate();
  const { reference } = useParams();

  return (
    <div className="space-y-3">
      {reference && (
        <p className="text-xs font-mono text-ink-muted">Requested reference: {reference}</p>
      )}
      <RequestDetailPage request={null} onBack={() => navigate('/app/requests')} />
    </div>
  );
};

export const OrdersPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders</h1>
        <p className="text-sm text-ink-muted mt-1">
          Accepted quotes become orders here once official invoices and payment verification begin.
        </p>
      </div>
      <EmptyState
        title="No orders yet"
        description="Orders appear only after you accept an itemised quote. Payment status updates only after cleared bank transfer confirmation."
        actionNode={
          <LinkButton to="/app/requests" variant="secondary">
            View requests
          </LinkButton>
        }
      />
    </div>
  );
};

export const OrderDetailPage: React.FC = () => {
  const { reference } = useParams();
  return (
    <EmptyState
      title="Order not found"
      description={`No order record found for reference ${reference || 'unknown'}. Live order timelines and evidence photos connect in Phases 8 and 9.`}
      actionNode={
        <LinkButton to="/app/orders" variant="primary">
          Back to orders
        </LinkButton>
      }
    />
  );
};

export const PaymentsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
          Payments, Invoices & Receipts
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Official payment details appear here only for accepted server-backed orders.
        </p>
      </div>
      <EmptyState
        title="No invoices or payments yet"
        description="Once you accept a quote, your invoice, bank transfer proof upload, and confirmed receipt will appear here."
      />
    </div>
  );
};

export const MessagesPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Messages</h1>
        <p className="text-sm text-ink-muted mt-1">
          Direct order conversations with the BesideShop team.
        </p>
      </div>
      <EmptyState
        title="No conversations yet"
        description="Real-time order messaging connects in Phase 9. For current inquiries, write to sales@besidebanq.com."
      />
    </div>
  );
};

export const NotificationsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Notifications</h1>
        <p className="text-sm text-ink-muted mt-1">
          Quote alerts, payment confirmations, and delivery milestone updates.
        </p>
      </div>
      <EmptyState
        title="You are all caught up"
        description="No notifications have been recorded for this workspace yet."
      />
    </div>
  );
};

export const AccountPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Account</h1>
        <p className="text-sm text-ink-muted mt-1">
          Manage your profile, organisation details, and notification preferences.
        </p>
      </div>
      <div className="bg-surface rounded-xl border border-line p-6 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-bold text-ink">Profile status</h2>
          <StatusBadge tone="neutral" label="Not signed in" />
        </div>
        <p className="text-sm text-ink-muted">
          Individuals and businesses can submit requests immediately after signing in. Business verification (CAC and TIN) is optional unless you require corporate tax invoices or credit.
        </p>
        <div className="pt-2">
          <LinkButton to="/app/verification" variant="secondary">
            Business verification details
          </LinkButton>
        </div>
      </div>
    </div>
  );
};

export const BusinessVerificationPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
          Business Verification (KYB)
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Submit CAC and TIN documents when your organisation needs corporate tax invoices or credit terms.
        </p>
      </div>
      <EmptyState
        title="Verification submission connects in Phase 10"
        description="No documents are required to start requesting quotes today. Verified corporate status is granted only after staff review."
      />
    </div>
  );
};
