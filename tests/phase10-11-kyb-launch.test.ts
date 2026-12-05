import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getMissingRequiredKybDocs,
  kybReviewDecisionSchema,
  kybSubmissionFormSchema,
} from '../src/lib/kybValidation.ts';
import type { KybDocKind } from '../src/lib/database.types.ts';

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 10: Nigerian Business Verification (KYB) validation rules', () => {
  it('validates Nigerian CAC/TIN/signatory form inputs', () => {
    expect(
      kybSubmissionFormSchema.safeParse({
        entityType: 'rc_company',
        cacNumber: 'RC 1849201',
        tin: '23104921-0001',
        tinOnCacCertificate: false,
        signatoryName: 'Adaeze Okafor',
        signatoryRole: 'Managing Director',
      }).success
    ).toBe(true);

    expect(
      kybSubmissionFormSchema.safeParse({
        entityType: 'bn_business_name',
        cacNumber: 'BN',
        tin: '',
        tinOnCacCertificate: false,
        signatoryName: 'Adaeze Okafor',
        signatoryRole: 'Proprietor',
      }).success
    ).toBe(false);
  });

  it('requires all 4 CAMA 2020 core documents and requires TIN certificate when TIN is separate from CAC', () => {
    const missingAll = getMissingRequiredKybDocs({
      uploadedKinds: new Set<KybDocKind>(),
      tin: '',
      tinOnCacCertificate: false,
    });
    expect(missingAll).toEqual([
      'cac_certificate',
      'cac_status_report',
      'director_id',
      'address_proof',
    ]);

    const coreOnly = new Set<KybDocKind>([
      'cac_certificate',
      'cac_status_report',
      'director_id',
      'address_proof',
    ]);

    // When TIN is entered and NOT printed on CAC, tin_certificate must be uploaded
    expect(
      getMissingRequiredKybDocs({
        uploadedKinds: coreOnly,
        tin: '23104921-0001',
        tinOnCacCertificate: false,
      })
    ).toEqual(['tin_certificate']);

    // When TIN IS printed directly on CAC certificate, no duplicate TIN upload is forced
    expect(
      getMissingRequiredKybDocs({
        uploadedKinds: coreOnly,
        tin: '23104921-0001',
        tinOnCacCertificate: true,
      })
    ).toEqual([]);

    // When TIN certificate is uploaded separately, submission is complete
    const withTin = new Set<KybDocKind>([...coreOnly, 'tin_certificate']);
    expect(
      getMissingRequiredKybDocs({
        uploadedKinds: withTin,
        tin: '23104921-0001',
        tinOnCacCertificate: false,
      })
    ).toEqual([]);
  });

  it('enforces clear notes on KYB rejection and allows optional notes on approval', () => {
    expect(kybReviewDecisionSchema.safeParse({ decision: 'approved', notes: '' }).success).toBe(
      true
    );
    expect(kybReviewDecisionSchema.safeParse({ decision: 'rejected', notes: '' }).success).toBe(
      false
    );
    expect(
      kybReviewDecisionSchema.safeParse({
        decision: 'rejected',
        notes: 'Uploaded CAC Status Report is outdated; please upload current Active report.',
      }).success
    ).toBe(true);
  });
});

describe('Phase 10 & 11: SQL security, Edge Function download policy, and Launch Hardening', () => {
  const root = process.cwd();

  it('Phase 10 KYB SQL migration creates kyb_documents, enforces required docs, and restricts review RBAC', () => {
    const sql = fs.readFileSync(
      path.join(root, 'supabase', 'migrations', '202612050005_phase10_kyb_submission.sql'),
      'utf8'
    );

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.kyb_documents');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.submit_kyb_submission');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.review_kyb_submission');
    expect(sql).toContain("ARRAY['owner', 'admin', 'compliance']");
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.submit_kyb_submission');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.review_kyb_submission');
    expect(sql).not.toContain('\u2014');
  });

  it('cloudinary-sign-download allows signed private access to kyb_documents under RLS', () => {
    const fn = fs.readFileSync(
      path.join(root, 'supabase', 'functions', 'cloudinary-sign-download', 'index.ts'),
      'utf8'
    );
    expect(fn).toContain("'kyb_documents'");
  });

  it('App.tsx uses ErrorBoundary and React.lazy route code-splitting', () => {
    const appCode = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    expect(appCode).toContain('<ErrorBoundary>');
    expect(appCode).toContain('Suspense');
    expect(appCode).toContain('lazy(');
  });

  it('vercel.json includes HSTS, CSP, X-Frame-Options, Permissions-Policy, and noindex on private routes', () => {
    const vercelRaw = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
    const vercel = JSON.parse(vercelRaw) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    const globalHeaders = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
    const headerKeys = globalHeaders.map((h) => h.key);
    expect(headerKeys).toContain('Strict-Transport-Security');
    expect(headerKeys).toContain('Content-Security-Policy');
    expect(headerKeys).toContain('X-Frame-Options');
    expect(headerKeys).toContain('X-Content-Type-Options');
    expect(headerKeys).toContain('Referrer-Policy');
    expect(headerKeys).toContain('Permissions-Policy');

    const csp = globalHeaders.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(csp).toContain('https://*.supabase.co');
    expect(csp).toContain('wss://*.supabase.co');
    expect(csp).toContain('https://api.cloudinary.com');
    expect(csp).toContain("frame-ancestors 'none'");

    const appHeaders = vercel.headers.find((h) => h.source === '/app/(.*)')?.headers ?? [];
    const adminHeaders = vercel.headers.find((h) => h.source === '/admin/(.*)')?.headers ?? [];
    expect(appHeaders.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex'))).toBe(
      true
    );
    expect(adminHeaders.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex'))).toBe(
      true
    );
  });

  it('robots.txt disallows /app/ and /admin/, sitemap.xml lists public pages, and index.html has OpenGraph tags', () => {
    const robots = fs.readFileSync(path.join(root, 'public', 'robots.txt'), 'utf8');
    const sitemap = fs.readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

    expect(robots).toContain('Disallow: /app/');
    expect(robots).toContain('Disallow: /admin/');
    expect(robots).toContain('https://besideshop.org/sitemap.xml');
    expect(sitemap).toContain('https://besideshop.org/');
    expect(sitemap).toContain('https://besideshop.org/pricing');
    expect(sitemap).not.toContain('/app/');
    expect(sitemap).not.toContain('/admin/');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('rel="canonical"');
    expect(html).not.toContain('\u2014');
  });

  it('leaves zero unfinished "connects in Phase" placeholders and zero em dashes across src/', () => {
    const files = walkFiles(path.join(root, 'src'), ['.ts', '.tsx']);
    const stalePlaceholders: string[] = [];
    const emDashHits: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/connects in Phase\s+\d+/i.test(content)) {
        stalePlaceholders.push(path.relative(root, file));
      }
      if (content.includes('\u2014')) {
        emDashHits.push(path.relative(root, file));
      }
    }

    expect(stalePlaceholders).toEqual([]);
    expect(emDashHits).toEqual([]);
  });
});
