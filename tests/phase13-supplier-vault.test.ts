import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatSupplierDisplayLabel,
  grantSupplierAccessSchema,
  isGrantActive,
  maskContactPreview,
  revealSupplierContactSchema,
  supplierVaultFormSchema,
} from '../src/lib/supplierVaultValidation.ts';
import { hasAdminPermission } from '../src/lib/rbac.ts';

const ROOT = process.cwd();

describe('Phase 13 Supplier Contact Vault validation, masking, and RBAC', () => {
  it('grants suppliers:vault permission exclusively to the owner role', () => {
    expect(hasAdminPermission('owner', 'suppliers:vault')).toBe(true);
    expect(hasAdminPermission('admin', 'suppliers:vault')).toBe(false);
    expect(hasAdminPermission('sourcing_agent', 'suppliers:vault')).toBe(false);
    expect(hasAdminPermission('finance', 'suppliers:vault')).toBe(false);
    expect(hasAdminPermission('compliance', 'suppliers:vault')).toBe(false);
    expect(hasAdminPermission('support', 'suppliers:vault')).toBe(false);
    expect(hasAdminPermission(null, 'suppliers:vault')).toBe(false);
  });

  it('validates vault creation payloads, temporary grant windows, and audited reveal reasons', () => {
    expect(
      supplierVaultFormSchema.safeParse({
        aliasName: 'China Packaging Partner A',
        country: 'China',
        categories: ['Packaging'],
        operationalNotes: 'MOQ 500 cartons, 14-day production lead time.',
        isActive: true,
        realLegalName: 'Shenzhen Precision Box Manufacturing Co. Ltd',
        contactName: 'Lin Wei',
        contactEmail: 'export@precisionbox.example',
        contactPhone: '+86 138 0000 1234',
        factoryAddress: 'Block C, Industrial Zone 4, Shenzhen',
        privateNotes: '30 percent deposit, 70 percent before dispatch.',
      }).success
    ).toBe(true);

    expect(
      supplierVaultFormSchema.safeParse({
        aliasName: 'X',
        country: 'China',
        realLegalName: 'Valid Factory Ltd',
      }).success
    ).toBe(false);

    expect(
      supplierVaultFormSchema.safeParse({
        aliasName: 'India Textile Partner B',
        country: 'India',
        realLegalName: 'A',
      }).success
    ).toBe(false);

    expect(
      grantSupplierAccessSchema.safeParse({
        granteeUserId: '11111111-1111-4111-8111-111111111111',
        hours: 24,
        maxReveals: 3,
        purposeReason: 'Confirm garment GSM sample for BS-ORD-100022',
      }).success
    ).toBe(true);

    expect(
      grantSupplierAccessSchema.safeParse({
        granteeUserId: 'not-a-uuid',
        hours: 24,
        maxReveals: 3,
        purposeReason: 'Confirm swatch',
      }).success
    ).toBe(false);

    expect(
      grantSupplierAccessSchema.safeParse({
        granteeUserId: '11111111-1111-4111-8111-111111111111',
        hours: 500,
        maxReveals: 3,
        purposeReason: 'Too long window',
      }).success
    ).toBe(false);

    expect(
      revealSupplierContactSchema.safeParse({
        reason: 'Checking final crate markings for BS-ORD-100022',
      }).success
    ).toBe(true);

    expect(revealSupplierContactSchema.safeParse({ reason: 'hi' }).success).toBe(false);
  });

  it('masks sensitive contacts, formats BS-SUP labels, and checks active grant bounds', () => {
    expect(maskContactPreview('export@factory.example')).toBe('ex***@f***.example');
    expect(maskContactPreview('+86 138 0000 1234')).toBe('+86 *** 234');
    expect(maskContactPreview('')).toBe('Not saved');

    expect(
      formatSupplierDisplayLabel({
        supplier_code: 'BS-SUP-1001',
        name: 'China Solar Partner A',
        country: 'China',
      })
    ).toBe('BS-SUP-1001 - China Solar Partner A (China)');

    const now = Date.parse('2026-12-05T12:00:00Z');
    expect(
      isGrantActive(
        {
          expires_at: '2026-12-06T12:00:00Z',
          revoked_at: null,
          reveal_count: 1,
          max_reveals: 3,
        },
        now
      )
    ).toBe(true);

    expect(
      isGrantActive(
        {
          expires_at: '2026-12-05T11:00:00Z',
          revoked_at: null,
          reveal_count: 0,
          max_reveals: 3,
        },
        now
      )
    ).toBe(false);

    expect(
      isGrantActive(
        {
          expires_at: '2026-12-06T12:00:00Z',
          revoked_at: '2026-12-05T10:00:00Z',
          reveal_count: 0,
          max_reveals: 3,
        },
        now
      )
    ).toBe(false);

    expect(
      isGrantActive(
        {
          expires_at: '2026-12-06T12:00:00Z',
          revoked_at: null,
          reveal_count: 3,
          max_reveals: 3,
        },
        now
      )
    ).toBe(false);
  });
});

describe('Phase 13 SQL migration security invariants and UI wiring', () => {
  it('enforces Owner-only Postgres RLS on supplier_contacts_vault, scrubs plaintext contacts, and enforces rate limits', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612050007_supplier_contact_vault.sql'),
      'utf-8'
    );

    expect(sql).toContain('CREATE SEQUENCE IF NOT EXISTS public.supplier_code_seq START WITH 1001');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.supplier_contacts_vault');
    expect(sql).toContain('ALTER TABLE public.supplier_contacts_vault ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain("USING (public.has_staff_role(ARRAY['owner']))");
    expect(sql).toContain('DROP POLICY IF EXISTS suppliers_write_staff ON public.suppliers');
    expect(sql).toContain('contact_name = NULL');
    expect(sql).toContain('contact_email = NULL');
    expect(sql).toContain('contact_phone = NULL');

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.supplier_access_grants');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.supplier_reveal_logs');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.upsert_supplier_vault(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.grant_supplier_access(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.revoke_supplier_access(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.reveal_supplier_contact(');
    expect(sql).toContain('IF v_daily_reveals >= 5 THEN');
    expect(sql).toContain("'supplier_vault_reveal'");
    expect(sql).toContain('REVOKE ALL ON TABLE public.supplier_contacts_vault FROM PUBLIC, anon');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.reveal_supplier_contact(uuid, text) FROM PUBLIC, anon');
    expect(sql).not.toContain('\u2014');

    // Ensure no unescaped % format specifier bugs inside any RAISE EXCEPTION literal
    const raiseMatches = sql.match(/RAISE EXCEPTION\s+'[^']*'/gi) ?? [];
    for (const stmt of raiseMatches) {
      expect(stmt).not.toContain('%');
    }
  });

  it('wires AdminSuppliersModule, AdminQuoteBuilder, and AdminAnalyticsModule to the Vault and BS-SUP codes without export buttons', () => {
    const suppliersUi = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminSuppliersModule.tsx'),
      'utf-8'
    );
    expect(suppliersUi).toContain("hasAdminPermission(staffRole, 'suppliers:vault')");
    expect(suppliersUi).toContain("rpc('upsert_supplier_vault'");
    expect(suppliersUi).toContain("rpc('grant_supplier_access'");
    expect(suppliersUi).toContain("rpc('revoke_supplier_access'");
    expect(suppliersUi).toContain("rpc('reveal_supplier_contact'");
    expect(suppliersUi).toContain('Logged to Owner');
    expect(suppliersUi).toContain('supplier_reveal_logs');
    expect(suppliersUi).not.toMatch(/Export\s+CSV|text\/csv|\.csv/i);

    const quoteBuilder = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminQuoteBuilder.tsx'),
      'utf-8'
    );
    expect(quoteBuilder).toContain('formatSupplierDisplayLabel');

    const analytics = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminAnalyticsModule.tsx'),
      'utf-8'
    );
    expect(analytics).toContain('sup.supplierCode');
  });
});
