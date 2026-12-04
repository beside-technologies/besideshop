import React from 'react';
import { EmptyState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { SERVICE_FEE_TIERS, formatNaira } from '../../lib/pricing.ts';
import { STAFF_ROLE_DEFINITIONS } from '../../lib/rbac.ts';

export const AdminQueuePage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Request queue</h1>
      <p className="text-sm text-ink-muted mt-1">Incoming customer sourcing requests awaiting quote preparation.</p>
    </div>
    <EmptyState
      title="No incoming requests loaded"
      description="Live customer requests and the quote builder connect once Supabase auth and request endpoints are wired in Phases 5 to 7."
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
      description="Accepted customer orders and Cloudinary private evidence uploads connect in Phases 8 and 9."
    />
  </div>
);

export const AdminPaymentsPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Payment review</h1>
      <p className="text-sm text-ink-muted mt-1">Verify customer bank transfer proofs against cleared bank statements before confirming paid status. Restricted by RBAC to Owner, Admin, and Finance roles.</p>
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
      <p className="text-sm text-ink-muted mt-1">Review CAC and TIN submissions for organisations requesting tax invoices or credit. Restricted by RBAC to Owner, Admin, and Compliance roles.</p>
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
      <p className="text-sm text-ink-muted mt-1">Internal directory of international supplier partners and cost notes protected by staff-only Postgres RLS.</p>
    </div>
    <EmptyState
      title="Supplier directory ready in Postgres"
      description="Staff CRUD screens for the suppliers and supplier_quote_costs tables connect once sign-in goes live in Phase 5."
    />
  </div>
);

export const AdminPricingPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Pricing settings</h1>
      <p className="text-sm text-ink-muted mt-1">Published service fee schedule in Nigerian Naira. Editable in Postgres by Owner and Operations Admin roles only.</p>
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

export const AdminStaffPage: React.FC = () => {
  const roles = Object.values(STAFF_ROLE_DEFINITIONS);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Staff roles & RBAC</h1>
        <p className="text-sm text-ink-muted mt-1">
          Staff permissions are enforced directly in Postgres Row-Level Security and server RPCs. Only an active Owner can grant, change, or revoke staff roles.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {roles.map((item) => (
          <div key={item.role} className="bg-surface rounded-xl border border-line p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">{item.label}</h2>
              <StatusBadge
                tone={item.role === 'owner' ? 'danger' : item.role === 'admin' ? 'warning' : 'info'}
                label={item.role}
              />
            </div>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{item.summary}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {item.permissions.map((perm) => (
                <span
                  key={perm}
                  className="px-2 py-0.5 rounded-lg bg-surface-soft border border-line text-[11px] font-mono text-ink-muted"
                >
                  {perm}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminAuditLogPage: React.FC = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Audit log</h1>
      <p className="text-sm text-ink-muted mt-1">Strictly append-only log of quote acceptances, payment confirmations, KYB decisions, and staff role changes. Readable by Owner, Admin, Finance, and Compliance.</p>
    </div>
    <EmptyState
      title="No audit events loaded yet"
      description="Database triggers and staff action logs populate automatically once live sessions connect in Phase 5."
    />
  </div>
);
