import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCrmLeadsExportCsv,
  buildLeadDedupeKey,
  buildWhatsAppUrl,
  computeLeadScore,
  computeWeightedPipeline,
  normalizeNigeriaPhone,
  parseCrmLeadsCsv,
  sanitizeCrmEmail,
} from '../src/lib/crm.ts';
import { canAccessAdminRoute, hasAdminPermission } from '../src/lib/rbac.ts';
import type { CrmLeadRow } from '../src/lib/database.types.ts';

const ROOT = process.cwd();

describe('Phase 16 ERP Command Shell & B2B CRM Pipeline', () => {
  const migrationSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612100001_phase16_erp_crm.sql'),
    'utf-8'
  );

  it('creates all CRM tables with strict staff-only RLS, bigint money, FK indexes, and atomic RPCs', () => {
    for (const tbl of ['crm_leads', 'crm_activities', 'crm_tasks']) {
      expect(migrationSql).toContain(`CREATE TABLE IF NOT EXISTS public.${tbl}`);
      expect(migrationSql).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`);
      expect(migrationSql).toContain(`trg_${tbl}_updated_at`);
    }

    // Strict integer minor-unit money (zero float/decimal columns)
    expect(migrationSql).toContain('estimated_value_minor bigint NOT NULL DEFAULT 0');
    expect(migrationSql).not.toMatch(/\b(float4|float8|real|double precision|numeric\s*\(|decimal\s*\()/i);

    // Performance-cached staff RLS policies and zero anon grants
    expect(migrationSql).toContain('(SELECT public.is_active_staff())');
    expect(migrationSql).toContain("(SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support']))");
    expect(migrationSql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(migrationSql).toContain('REVOKE ALL ON public.crm_leads, public.crm_activities, public.crm_tasks FROM PUBLIC, anon;');

    // Atomic SECURITY DEFINER RPCs
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.crm_move_lead_stage(');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.crm_bulk_import_leads(');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.crm_sync_portal_records()');
    expect(migrationSql).toContain("PERFORM public.write_audit_log(\n      'crm_lead_stage_moved'");
  });

  it('enforces least-privilege CRM & ERP route permissions across all 6 staff roles', () => {
    expect(canAccessAdminRoute(null, '/admin/crm')).toBe(false);
    expect(canAccessAdminRoute(null, '/admin/requests')).toBe(false);

    for (const managerRole of ['owner', 'admin', 'sourcing_agent', 'support'] as const) {
      expect(canAccessAdminRoute(managerRole, '/admin')).toBe(true);
      expect(canAccessAdminRoute(managerRole, '/admin/crm')).toBe(true);
      expect(canAccessAdminRoute(managerRole, '/admin/requests')).toBe(true);
      expect(hasAdminPermission(managerRole, 'crm:read')).toBe(true);
      expect(hasAdminPermission(managerRole, 'crm:manage')).toBe(true);
    }

    // Finance & Compliance get read-only CRM visibility without mutation escalation
    for (const readOnlyRole of ['finance', 'compliance'] as const) {
      expect(canAccessAdminRoute(readOnlyRole, '/admin/crm')).toBe(true);
      expect(hasAdminPermission(readOnlyRole, 'crm:read')).toBe(true);
      expect(hasAdminPermission(readOnlyRole, 'crm:manage')).toBe(false);
    }
  });

  it('parses Lagos & Ogun lead CSV exports, scrubs placeholder emails, normalizes phones, and deduplicates cleanly', () => {
    const sampleCsv = [
      'Priority Tier,Lead Score,Company Name,BesideShop Category,Contact Name,Job Title,Email,Additional Emails,Phone (+234),Website,Domain,State,Hub / City,Address,LinkedIn URL,Google Maps Link,Source File(s)',
      'Hot,70,"Kora Packaging Ltd","Packaging & Containers","","","procurement@korapack.ng","sales@korapack.ng; filler@godaddy.com","08031234567","https://korapack.ng","korapack.ng","Lagos","Ikeja","12 Oba Akran Ave, Ikeja","","https://maps.google.com/?q=1","besideshop_master_leads.csv"',
      'Hot,70,"Kora Packaging Duplicate","Packaging & Containers","Adaeze Okafor","Head of Procurement","procurement@korapack.ng","","08031234567","https://korapack.ng","korapack.ng","Lagos","Ikeja","12 Oba Akran Ave, Ikeja","","","besideshop_master_leads.csv"',
      'Warm,45,"Ota Agro Mills","Agribusiness & Cold Chain","","","info@mysite.com","18d2f96d279149989b95faf0a4b41882@sentry-next.wixpress.com","+2348091112233","https://otaagromills.com","otaagromills.com","Ogun","Ota","Km 5 Idiroko Rd, Ota","","","besideshop_master_leads.csv"',
    ].join('\r\n');

    const parsed = parseCrmLeadsCsv(sampleCsv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.duplicateRowsMerged).toBe(1);
    expect(parsed.withEmailCount).toBe(1);
    expect(parsed.withPhoneCount).toBe(2);

    const kora = parsed.rows.find((r) => r.email === 'procurement@korapack.ng');
    expect(kora).toBeDefined();
    expect(kora?.phone).toBe('+2348031234567');
    expect(kora?.additional_emails).toBe('sales@korapack.ng');
    expect(kora?.contact_name).toBe('Adaeze Okafor');
    expect(kora?.priority_tier).toBe('Hot');

    const ota = parsed.rows.find((r) => r.company_name === 'Ota Agro Mills');
    expect(ota?.email).toBe('');
    expect(ota?.dedupe_key).toBe('dom:otaagromills.com');

    expect(sanitizeCrmEmail('u003eadmin@dazzlingstores.com')).toBe('admin@dazzlingstores.com');
    expect(sanitizeCrmEmail('filler@godaddy.com')).toBe('');
    expect(normalizeNigeriaPhone('0803 123 4567')).toBe('+2348031234567');
    expect(buildWhatsAppUrl('08031234567')).toBe('https://wa.me/2348031234567');
    expect(buildLeadDedupeKey({ companyName: 'Test Co', state: 'Lagos' })).toBe('co:testco:lagos');
  });

  it('scores leads accurately, computes weighted NGN pipeline forecasts, and exports clean CSVs', () => {
    const hotScore = computeLeadScore({
      email: 'procurement@lagosfoods.com',
      phone: '08030001111',
      website: 'https://lagosfoods.com',
      contactName: 'Chidi Eze',
      jobTitle: 'Head of Procurement',
      state: 'Lagos',
      hubCity: 'Ikeja',
    });
    expect(hotScore.score).toBe(100);
    expect(hotScore.priorityTier).toBe('Hot');

    const baseLead: CrmLeadRow = {
      id: '1',
      dedupe_key: 'email:a@test.ng',
      company_name: 'Alpha Foods',
      contact_name: '',
      job_title: '',
      email: 'a@test.ng',
      additional_emails: '',
      phone: '+2348030001111',
      whatsapp_phone: '+2348030001111',
      website: 'https://test.ng',
      domain: 'test.ng',
      category: 'Fast-Moving Consumer Goods (FMCG)',
      state: 'Lagos',
      hub_city: 'Ikeja',
      address: '',
      linkedin_url: null,
      maps_url: null,
      stage: 'quote_sent', // 45% weight
      priority_tier: 'Hot',
      lead_score: 70,
      estimated_value_minor: 100_000_000, // NGN 1,000,000
      currency: 'NGN',
      source: 'csv_import',
      source_batch: null,
      consent_basis: 'corporate_role_inbox',
      email_opt_out: false,
      assigned_staff_id: null,
      linked_user_id: null,
      linked_organization_id: null,
      linked_request_id: null,
      linked_inquiry_id: null,
      last_contacted_at: null,
      next_follow_up_at: null,
      notes: '',
      created_by: null,
      created_at: '2026-12-10T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z',
    };

    const lostLead: CrmLeadRow = {
      ...baseLead,
      id: '2',
      dedupe_key: 'email:b@test.ng',
      company_name: 'Lost Prospect',
      stage: 'lost',
      estimated_value_minor: 500_000_000,
    };

    const summary = computeWeightedPipeline([baseLead, lostLead]);
    expect(summary.totalLeads).toBe(2);
    expect(summary.totalEstimatedNgnMinor).toBe(100_000_000);
    expect(summary.weightedForecastNgnMinor).toBe(45_000_000);

    const exported = buildCrmLeadsExportCsv([baseLead]);
    expect(exported.startsWith('\uFEFFPriority Tier,Lead Score,Stage')).toBe(true);
    expect(exported).toContain('Alpha Foods');
    expect(exported).toContain('1000000');
  });

  it('wires Executive Overview, CRM Pipeline, Request Queue, grouped sidebar, and Cmd+K palette', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('AdminOverviewPage');
    expect(appSrc).toContain('AdminCrmPage');
    expect(appSrc).toContain('<Route index element={<AdminOverviewPage />} />');
    expect(appSrc).toContain('<Route path="crm" element={<AdminCrmPage />} />');
    expect(appSrc).toContain('<Route path="requests" element={<AdminQueuePage />} />');

    const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/layouts/AdminLayout.tsx'), 'utf-8');
    expect(layoutSrc).toContain('AdminCommandPalette');
    expect(layoutSrc).toContain('CRM & Growth');
    expect(layoutSrc).toContain('Sourcing & Ops');
  });
});
