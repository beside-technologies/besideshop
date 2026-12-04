import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCloudinaryPrivateDownloadUrl,
  createSignedUploadPayload,
  validateUploadRequest,
} from '../supabase/functions/_shared/cloudinary.ts';
import { canAccessAdminRoute, hasAdminPermission } from '../src/lib/rbac.ts';
import { SERVICE_FEE_TIERS } from '../src/lib/pricing.ts';

const ROOT = process.cwd();

describe('Phase 4 database schema, RLS, RBAC, and Cloudinary security rules', () => {
  const schemaSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612040001_core_schema.sql'),
    'utf-8'
  );
  const rlsSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612040002_rls_and_functions.sql'),
    'utf-8'
  );
  const seedSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612040003_seed_pricing_tiers.sql'),
    'utf-8'
  );
  const paymentAccountsSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612040004_payment_accounts.sql'),
    'utf-8'
  );
  const grantsSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612040005_table_grants.sql'),
    'utf-8'
  );
  const allMigrationsSql = `${schemaSql}\n${rlsSql}\n${seedSql}\n${paymentAccountsSql}\n${grantsSql}`;

  it('creates all required tables including payment_accounts and enables Row-Level Security on every table', () => {
    const tableMatches = Array.from(
      allMigrationsSql.matchAll(/CREATE TABLE public\.([a-z_]+)\s*\(/g)
    ).map((m) => m[1]);

    const requiredTables = [
      'profiles',
      'organizations',
      'organization_members',
      'kyb_submissions',
      'staff',
      'requests',
      'request_items',
      'attachments',
      'suppliers',
      'supplier_quote_costs',
      'quotes',
      'quote_options',
      'quote_lines',
      'orders',
      'order_milestones',
      'evidence',
      'sample_approvals',
      'payments',
      'payment_events',
      'payment_accounts',
      'invoices',
      'receipts',
      'messages',
      'notifications',
      'pricing_tiers',
      'audit_log',
    ];

    for (const tbl of requiredTables) {
      expect(tableMatches, `Missing CREATE TABLE public.${tbl}`).toContain(tbl);
      expect(
        allMigrationsSql,
        `Missing ENABLE ROW LEVEL SECURITY for public.${tbl}`
      ).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`);
    }

    for (const tbl of tableMatches) {
      expect(allMigrationsSql).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('stores all money strictly in integer bigint minor units with zero floats and hides supplier costs from quote_lines', () => {
    expect(schemaSql).not.toMatch(/\b(float4|float8|real|double precision|numeric\s*\(|decimal\s*\()/i);
    expect(schemaSql).toContain('amount_minor bigint');
    expect(schemaSql).toContain('total_minor bigint');
    expect(schemaSql).toContain('UNIQUE (provider, provider_event_id)');

    const quoteLinesBlock = schemaSql
      .split('CREATE TABLE public.quote_lines')[1]
      .split('CREATE TABLE public.')[0];
    expect(quoteLinesBlock).not.toMatch(/supplier_cost/i);
  });

  it('enforces immutable sent quotes, append-only audit_log, dynamic payment_accounts, least-privilege grants, and RBAC RPCs', () => {
    expect(rlsSql).toContain('CREATE TRIGGER trg_quotes_immutable');
    expect(rlsSql).toContain('CREATE TRIGGER trg_quote_options_immutable');
    expect(rlsSql).toContain('CREATE TRIGGER trg_quote_lines_immutable');
    expect(rlsSql).toContain('CREATE TRIGGER trg_audit_log_append_only');

    expect(paymentAccountsSql).toContain('idx_payment_accounts_default_currency');
    expect(paymentAccountsSql).toContain('public.upsert_payment_account(');
    expect(paymentAccountsSql).toContain('public.issue_order_invoice(');
    expect(paymentAccountsSql).toContain("'upsert_payment_account'");

    // Least-privilege SQL grants: anon only gets SELECT on pricing_tiers; authenticated gets SELECT only on payments/audit_log
    expect(grantsSql).toContain('GRANT SELECT ON public.pricing_tiers TO anon;');
    expect(grantsSql).toContain('GRANT SELECT ON public.payments TO authenticated;');
    expect(grantsSql).toContain('GRANT SELECT ON public.audit_log TO authenticated;');
    expect(grantsSql).not.toMatch(/GRANT\s+.*INSERT.*ON\s+public\.(payments|audit_log|payment_events|orders)\s+TO/i);

    expect(allMigrationsSql).not.toContain('9920184719');
    expect(allMigrationsSql).not.toMatch(/Providus/i);

    for (const fn of [
      'public.accept_quote(',
      'public.request_quote_changes(',
      'public.submit_payment_proof(',
      'public.confirm_payment(',
      'public.review_kyb_submission(',
      'public.manage_staff_member(',
      'public.respond_to_sample_approval(',
    ]) {
      expect(allMigrationsSql).toContain(fn);
    }

    for (const tier of SERVICE_FEE_TIERS) {
      expect(seedSql).toContain(tier.label);
      if (tier.feeNaira !== null) {
        expect(seedSql).toContain(String(tier.feeNaira * 100));
      }
    }
  });

  it('enforces least-privilege Admin RBAC matrix including Owner-only staff and settlement bank account writes', () => {
    expect(hasAdminPermission('owner', 'staff:manage')).toBe(true);
    expect(hasAdminPermission('owner', 'payment_accounts:manage')).toBe(true);

    for (const nonOwner of ['admin', 'sourcing_agent', 'finance', 'compliance', 'support'] as const) {
      expect(hasAdminPermission(nonOwner, 'staff:manage')).toBe(false);
      expect(hasAdminPermission(nonOwner, 'payment_accounts:manage')).toBe(false);
    }

    expect(hasAdminPermission('finance', 'payment_accounts:read')).toBe(true);
    expect(hasAdminPermission('finance', 'payments:confirm')).toBe(true);
    expect(hasAdminPermission('finance', 'suppliers:manage')).toBe(false);
    expect(hasAdminPermission('finance', 'pricing:manage')).toBe(false);

    expect(hasAdminPermission('sourcing_agent', 'quotes:manage')).toBe(true);
    expect(hasAdminPermission('sourcing_agent', 'payments:confirm')).toBe(false);
    expect(hasAdminPermission('sourcing_agent', 'kyb:review')).toBe(false);

    expect(hasAdminPermission('compliance', 'kyb:review')).toBe(true);
    expect(hasAdminPermission('compliance', 'payments:confirm')).toBe(false);
    expect(hasAdminPermission('compliance', 'pricing:manage')).toBe(false);

    expect(hasAdminPermission('support', 'messages:reply')).toBe(true);
    expect(hasAdminPermission('support', 'quotes:manage')).toBe(false);
    expect(hasAdminPermission('support', 'payments:confirm')).toBe(false);
    expect(canAccessAdminRoute('support', '/admin/audit-log')).toBe(false);

    expect(canAccessAdminRoute(null, '/admin')).toBe(false);
    expect(canAccessAdminRoute(undefined, '/admin/payments')).toBe(false);
  });

  it('signs Cloudinary authenticated uploads and short-lived private downloads without leaking apiSecret', async () => {
    const fakeSecret = 'unit_test_signing_material_only';

    const badMime = validateUploadRequest({
      purpose: 'kyb_document',
      mimeType: 'text/html',
      byteSize: 1024,
      filename: 'payload.html',
    });
    expect(badMime.ok).toBe(false);

    const tooLarge = validateUploadRequest({
      purpose: 'payment_proof',
      mimeType: 'application/pdf',
      byteSize: 20 * 1024 * 1024,
      filename: 'receipt.pdf',
    });
    expect(tooLarge.ok).toBe(false);

    const upload = await createSignedUploadPayload({
      cloudName: 'besideshop-demo',
      apiKey: '1234567890',
      apiSecret: fakeSecret,
      purpose: 'kyb_document',
      recordId: 'org-1234',
      filename: 'cac-certificate.pdf',
      mimeType: 'application/pdf',
      byteSize: 245000,
      nowSeconds: 1733330000,
      uniqueToken: 'abc123',
    });

    expect(upload.type).toBe('authenticated');
    expect(upload.resourceType).toBe('raw');
    expect(upload.folder).toBe('besideshop/kyb_document/org-1234');
    expect(upload.signature).toMatch(/^[a-f0-9]{40}$/);
    expect(JSON.stringify(upload)).not.toContain(fakeSecret);

    const download = await buildCloudinaryPrivateDownloadUrl({
      cloudName: 'besideshop-demo',
      apiKey: '1234567890',
      apiSecret: fakeSecret,
      publicId: 'besideshop/kyb_document/org-1234/abc123.pdf',
      resourceType: 'raw',
      attachment: true,
      ttlSeconds: 300,
      nowSeconds: 1733330000,
    });

    expect(download.expiresAt).toBe(1733330300);
    expect(download.url).toContain('type=authenticated');
    expect(download.url).toContain('expires_at=1733330300');
    expect(download.url).toContain('attachment=true');
    expect(download.url).not.toContain(fakeSecret);
  });
});
