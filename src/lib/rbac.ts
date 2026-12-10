import { StaffRole } from './database.types.ts';

export type AdminPermission =
  | 'requests:read'
  | 'requests:manage'
  | 'quotes:manage'
  | 'orders:read'
  | 'orders:manage_fulfilment'
  | 'payments:read'
  | 'payments:confirm'
  | 'payment_accounts:read'
  | 'payment_accounts:manage'
  | 'invoices:issue'
  | 'kyb:read'
  | 'kyb:review'
  | 'suppliers:read'
  | 'suppliers:manage'
  | 'suppliers:vault'
  | 'pricing:read'
  | 'pricing:manage'
  | 'staff:read'
  | 'staff:manage'
  | 'audit:read'
  | 'messages:reply'
  | 'crm:read'
  | 'crm:manage'
  | 'payouts:read'
  | 'payouts:manage'
  | 'payouts:disburse'
  | 'payouts:governance'
  | 'shipments:read'
  | 'shipments:manage'
  | 'ledger:read'
  | 'ledger:post'
  | 'ledger:lock_period';

export interface StaffRoleDefinition {
  role: StaffRole;
  label: string;
  summary: string;
  permissions: readonly AdminPermission[];
}

// Mirrors Postgres RLS and SECURITY DEFINER RBAC checks in migrations 0002, 0004 & Phase 6 1:1.
export const STAFF_ROLE_DEFINITIONS: Record<StaffRole, StaffRoleDefinition> = {
  owner: {
    role: 'owner',
    label: 'Owner',
    summary: 'Full operational, financial, and security control, including staff roles, settlement bank accounts, Owner Contact Vault, AP approval thresholds, and General Ledger monthly period locks.',
    permissions: [
      'requests:read',
      'requests:manage',
      'quotes:manage',
      'orders:read',
      'orders:manage_fulfilment',
      'payments:read',
      'payments:confirm',
      'payment_accounts:read',
      'payment_accounts:manage',
      'invoices:issue',
      'kyb:read',
      'kyb:review',
      'suppliers:read',
      'suppliers:manage',
      'suppliers:vault',
      'pricing:read',
      'pricing:manage',
      'staff:read',
      'staff:manage',
      'audit:read',
      'messages:reply',
      'crm:read',
      'crm:manage',
      'payouts:read',
      'payouts:manage',
      'payouts:disburse',
      'payouts:governance',
      'shipments:read',
      'shipments:manage',
      'ledger:read',
      'ledger:post',
      'ledger:lock_period',
    ],
  },
  admin: {
    role: 'admin',
    label: 'Operations Admin',
    summary: 'Manages daily operations, CRM pipeline, requests, quotes, shipments & customs, supplier bids, pricing tiers, payments, below-threshold AP approvals, and KYB without Owner-level vault, bank, staff-role, or GL period-lock escalation.',
    permissions: [
      'requests:read',
      'requests:manage',
      'quotes:manage',
      'orders:read',
      'orders:manage_fulfilment',
      'payments:read',
      'payments:confirm',
      'payment_accounts:read',
      'invoices:issue',
      'kyb:read',
      'kyb:review',
      'suppliers:read',
      'suppliers:manage',
      'pricing:read',
      'pricing:manage',
      'staff:read',
      'audit:read',
      'messages:reply',
      'crm:read',
      'crm:manage',
      'payouts:read',
      'payouts:manage',
      'shipments:read',
      'shipments:manage',
      'ledger:read',
    ],
  },
  sourcing_agent: {
    role: 'sourcing_agent',
    label: 'Sourcing Agent',
    summary: 'Handles CRM leads, requests, supplier bid comparisons, quotes, sample approvals, inspection uploads, order milestones, and consolidated master shipments.',
    permissions: [
      'requests:read',
      'requests:manage',
      'quotes:manage',
      'orders:read',
      'orders:manage_fulfilment',
      'suppliers:read',
      'suppliers:manage',
      'pricing:read',
      'staff:read',
      'messages:reply',
      'crm:read',
      'crm:manage',
      'shipments:read',
      'shipments:manage',
    ],
  },
  finance: {
    role: 'finance',
    label: 'Finance Officer',
    summary: 'Verifies bank transfer proofs, confirms cleared funds, issues invoices/receipts, records AP payouts, WHT, and realized FX, and posts or syncs double-entry General Ledger journals.',
    permissions: [
      'requests:read',
      'orders:read',
      'payments:read',
      'payments:confirm',
      'payment_accounts:read',
      'invoices:issue',
      'kyb:read',
      'suppliers:read',
      'pricing:read',
      'staff:read',
      'audit:read',
      'messages:reply',
      'crm:read',
      'payouts:read',
      'payouts:manage',
      'payouts:disburse',
      'shipments:read',
      'ledger:read',
      'ledger:post',
    ],
  },
  compliance: {
    role: 'compliance',
    label: 'Compliance Officer',
    summary: 'Reviews CAC and TIN business verification submissions, monitors shipment import compliance, and inspects immutable audit logs.',
    permissions: [
      'requests:read',
      'orders:read',
      'kyb:read',
      'kyb:review',
      'pricing:read',
      'staff:read',
      'audit:read',
      'messages:reply',
      'crm:read',
      'shipments:read',
    ],
  },
  support: {
    role: 'support',
    label: 'Customer Support',
    summary: 'Manages CRM follow-ups, views customer requests, orders, and shipment statuses, and replies to portal chat without modifying prices, payments, ledger, or roles.',
    permissions: [
      'requests:read',
      'orders:read',
      'pricing:read',
      'staff:read',
      'messages:reply',
      'crm:read',
      'crm:manage',
      'shipments:read',
    ],
  },
};

export const ADMIN_ROUTE_PERMISSIONS: Record<string, AdminPermission> = {
  '/admin': 'requests:read',
  '/admin/requests': 'requests:read',
  '/admin/crm': 'crm:read',
  '/admin/orders': 'orders:read',
  '/admin/shipments': 'shipments:read',
  '/admin/analytics': 'orders:read',
  '/admin/payments': 'payments:read',
  '/admin/payouts': 'payouts:read',
  '/admin/ledger': 'ledger:read',
  '/admin/verifications': 'kyb:read',
  '/admin/suppliers': 'suppliers:read',
  '/admin/pricing': 'pricing:read',
  '/admin/staff': 'staff:read',
  '/admin/audit-log': 'audit:read',
  '/admin/security': 'requests:read',
  '/admin/guide': 'requests:read',
};

export function hasAdminPermission(
  role: StaffRole | null | undefined,
  permission: AdminPermission
): boolean {
  if (!role) return false;
  const def = STAFF_ROLE_DEFINITIONS[role];
  if (!def) return false;
  return def.permissions.includes(permission);
}

export function canAccessAdminRoute(
  role: StaffRole | null | undefined,
  routePath: string
): boolean {
  const normalized = routePath.length > 1 ? routePath.replace(/\/+$/, '') : routePath;
  const exact = ADMIN_ROUTE_PERMISSIONS[normalized];
  if (exact) {
    return hasAdminPermission(role, exact);
  }
  if (normalized.startsWith('/admin/requests/')) {
    return hasAdminPermission(role, 'requests:read');
  }
  if (normalized.startsWith('/admin/orders/')) {
    return hasAdminPermission(role, 'orders:read');
  }
  return false;
}
