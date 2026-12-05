import { z } from 'zod';
import type { SupplierAccessGrantRow } from './database.types.ts';

export const GRANT_DURATION_OPTIONS = [
  { hours: 4, label: '4 hours' },
  { hours: 24, label: '24 hours (1 day)' },
  { hours: 72, label: '72 hours (3 days)' },
  { hours: 168, label: '7 days (max)' },
] as const;

export const supplierVaultFormSchema = z.object({
  aliasName: z
    .string()
    .trim()
    .min(2, 'Enter an operational alias visible to staff (at least 2 characters).')
    .max(120, 'Operational alias cannot exceed 120 characters.'),
  country: z
    .string()
    .trim()
    .min(2, 'Select a valid sourcing country.')
    .max(80, 'Country name cannot exceed 80 characters.'),
  categories: z.array(z.string().trim().min(1)).default([]),
  operationalNotes: z
    .string()
    .trim()
    .max(4000, 'Operational notes cannot exceed 4,000 characters.')
    .optional()
    .default(''),
  isActive: z.boolean().default(true),
  realLegalName: z
    .string()
    .trim()
    .min(2, 'Enter the real supplier legal or factory name for the Owner Vault.')
    .max(160, 'Real supplier name cannot exceed 160 characters.'),
  contactName: z
    .string()
    .trim()
    .max(120, 'Contact person name cannot exceed 120 characters.')
    .optional()
    .default(''),
  contactEmail: z
    .string()
    .trim()
    .refine((val) => !val || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val), 'Enter a valid supplier email.')
    .optional()
    .default(''),
  contactPhone: z
    .string()
    .trim()
    .max(60, 'Phone, WhatsApp, or WeChat handle cannot exceed 60 characters.')
    .optional()
    .default(''),
  factoryAddress: z
    .string()
    .trim()
    .max(400, 'Factory address cannot exceed 400 characters.')
    .optional()
    .default(''),
  privateNotes: z
    .string()
    .trim()
    .max(4000, 'Private Owner notes cannot exceed 4,000 characters.')
    .optional()
    .default(''),
});

export type SupplierVaultFormInput = z.infer<typeof supplierVaultFormSchema>;

export const grantSupplierAccessSchema = z.object({
  granteeUserId: z.string().uuid('Select an active staff member to grant temporary access.'),
  hours: z
    .number()
    .int('Duration must be a whole number of hours.')
    .min(1, 'Duration must be at least 1 hour.')
    .max(168, 'Duration cannot exceed 168 hours (7 days).'),
  maxReveals: z
    .number()
    .int('Max reveals must be a whole number.')
    .min(1, 'Allow at least 1 reveal.')
    .max(10, 'Maximum reveals per grant cannot exceed 10.'),
  purposeReason: z
    .string()
    .trim()
    .min(3, 'Enter a clear operational purpose for granting access.')
    .max(300, 'Purpose cannot exceed 300 characters.'),
});

export type GrantSupplierAccessInput = z.infer<typeof grantSupplierAccessSchema>;

export const revealSupplierContactSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Enter a brief business reason (at least 5 characters) before revealing.')
    .max(300, 'Reason cannot exceed 300 characters.'),
});

export type RevealSupplierContactInput = z.infer<typeof revealSupplierContactSchema>;

export function maskContactPreview(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  if (!raw) return 'Not saved';

  if (raw.includes('@')) {
    const [localPart, domainPart = ''] = raw.split('@');
    const visibleLocal = localPart.slice(0, Math.min(2, localPart.length));
    const dotIndex = domainPart.lastIndexOf('.');
    const domainHead = dotIndex > 0 ? domainPart.slice(0, 1) : domainPart.slice(0, 1);
    const domainExt = dotIndex > 0 ? domainPart.slice(dotIndex) : '';
    return `${visibleLocal}***@${domainHead}***${domainExt}`;
  }

  if (raw.length <= 6) {
    return `${raw.slice(0, 1)}***${raw.slice(-1)}`;
  }

  return `${raw.slice(0, 3)} *** ${raw.slice(-3)}`;
}

export function formatSupplierDisplayLabel(supplier: {
  supplier_code?: string | null;
  name: string;
  country?: string | null;
}): string {
  const codePrefix = supplier.supplier_code ? `${supplier.supplier_code} - ` : '';
  const countrySuffix = supplier.country ? ` (${supplier.country})` : '';
  return `${codePrefix}${supplier.name}${countrySuffix}`;
}

export function isGrantActive(
  grant: Pick<SupplierAccessGrantRow, 'expires_at' | 'revoked_at' | 'reveal_count' | 'max_reveals'>,
  nowMs: number = Date.now()
): boolean {
  if (grant.revoked_at) return false;
  const expiresMs = Date.parse(grant.expires_at);
  if (Number.isNaN(expiresMs) || expiresMs <= nowMs) return false;
  return grant.reveal_count < grant.max_reveals;
}
