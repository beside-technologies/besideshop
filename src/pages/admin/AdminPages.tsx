import React from 'react';
import { EmptyState } from '../../components/ui/StateBlock.tsx';
import { SERVICE_FEE_TIERS, formatNaira } from '../../lib/pricing.ts';

export const AdminQueuePage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Request queue</h1>
      <p className="text-sm text-ink-muted mt-1">Incoming customer sourcing requests awaiting quote preparation.</p>
    </div>
    <EmptyState
      title="No incoming requests loaded"
      description="Live customer requests and the quote builder connect once Supabase database and staff RLS policies are deployed in Phases 4 to 7."
    />
  </div>
);

export const AdminOrdersPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders & Milestones</h1>
      <p className="text-sm text-ink-muted mt-1">Manage active orders, sample approvals, dated photo evidence, and shipment milestones.</p>
    </div>
    <EmptyState
      title="No active orders loaded"
      description="Accepted customer orders and milestone evidence uploads connect in Phases 8 and 9."
    />
  </div>
);

export const AdminPaymentsPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Payment review</h1>
      <p className="text-sm text-ink-muted mt-1">Verify customer bank transfer proofs against cleared bank statements before confirming paid status.</p>
    </div>
    <EmptyState
      title="No pending payment proofs"
      description="Manual transfer proof review and receipt issuance connect in Phase 8."
    />
  </div>
);

export const AdminVerificationsPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Business verification review</h1>
      <p className="text-sm text-ink-muted mt-1">Review CAC and TIN submissions for organisations requesting tax invoices or credit.</p>
    </div>
    <EmptyState
      title="No verification submissions"
      description="KYB review workflows connect in Phase 10."
    />
  </div>
);

export const AdminSuppliersPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Suppliers (Staff only)</h1>
      <p className="text-sm text-ink-muted mt-1">Internal directory of international supplier partners and cost notes.</p>
    </div>
    <EmptyState
      title="Supplier directory not connected yet"
      description="Staff-only supplier records protected by row-level security connect in Phase 4."
    />
  </div>
);

export const AdminPricingPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Pricing settings</h1>
      <p className="text-sm text-ink-muted mt-1">Published service fee schedule in Nigerian Naira. Editable via the pricing_tiers table once connected.</p>
    </div>
    <div className="bg-surface rounded-xl border border-line overflow-hidden">
      <table className="w-full text-left border-collapse text-sm">
        <thead>
          <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
            <th className="py-3 px-4 font-semibold">Product value range</th>
            <th className="py-3 px-4 font-semibold text-right">Service fee</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {SERVICE_FEE_TIERS.map((tier) => (
            <tr key={tier.label}>
              <td className="py-3 px-4 text-ink font-medium">{tier.label}</td>
              <td className="py-3 px-4 text-right font-mono font-semibold text-ink tabular-nums">
                {tier.feeNaira !== null ? formatNaira(tier.feeNaira) : 'Custom'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

export const AdminStaffPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Staff roles</h1>
      <p className="text-sm text-ink-muted mt-1">Staff access is granted only by an owner row in the staff table.</p>
    </div>
    <EmptyState
      title="Staff management connects in Phase 5"
      description="Role-based access controls and staff invitations are managed server-side."
    />
  </div>
);

export const AdminAuditLogPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Audit log</h1>
      <p className="text-sm text-ink-muted mt-1">Immutable log of quote revisions, payment confirmations, and status updates.</p>
    </div>
    <EmptyState
      title="No audit events recorded"
      description="Database triggers and staff action logs connect in Phase 4."
    />
  </div>
);
