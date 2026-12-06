import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSampleRequestCsv,
  buildSpecificationsJson,
  customerMultiItemStep1Schema,
  customerRequestSchema,
  customerSpreadsheetStep1Schema,
  deriveMultiItemRequestTitle,
  getCategorySpecHints,
  normalizeRequestUnit,
  parseMajorCurrencyToMinor,
  parseRequestItemsCsv,
  publicInquirySchema,
  summarizeRequestItemsLabel,
  supplierFormSchema,
} from '../src/lib/requestValidation.ts';
import { canAccessAdminRoute, hasAdminPermission } from '../src/lib/rbac.ts';

const ROOT = process.cwd();

describe('Phase 6 validation, integer money parsing, and category specs', () => {
  it('parses major currency inputs to exact integer minor units without floating-point drift', () => {
    expect(parseMajorCurrencyToMinor('')).toBeNull();
    expect(parseMajorCurrencyToMinor('   ')).toBeNull();
    expect(parseMajorCurrencyToMinor('25000')).toBe(2_500_000);
    expect(parseMajorCurrencyToMinor('1,500.25')).toBe(150_025);
    expect(parseMajorCurrencyToMinor('19.99')).toBe(1999);
    expect(parseMajorCurrencyToMinor('12.5')).toBe(1250);
    expect(Number.isNaN(parseMajorCurrencyToMinor('-50'))).toBe(true);
    expect(Number.isNaN(parseMajorCurrencyToMinor('12.345'))).toBe(true);
    expect(Number.isNaN(parseMajorCurrencyToMinor('abc'))).toBe(true);
  });

  it('validates customer sourcing requests across approved categories and countries', () => {
    const valid = customerRequestSchema.safeParse({
      category: 'Heavy-Duty Machines',
      title: 'Automatic toilet roll rewinding line',
      quantity: 2,
      unit: 'machines',
      preferredCountry: 'China',
      description: '3-phase 380V with perforator and core loader.',
      powerOrCapacity: '380V 3-phase, 2 tons/day',
      deliveryCity: 'Lagos',
      deliveryAddress: 'Ikeja Industrial Estate',
      targetDate: '2027-02-15',
      currency: 'NGN',
      targetUnitPriceMinor: 850_000_000,
    });
    expect(valid.success).toBe(true);

    const badQty = customerRequestSchema.safeParse({
      category: 'Fashion',
      title: 'Cotton tees',
      quantity: 0,
      unit: 'units',
      deliveryCity: 'Abuja',
      currency: 'NGN',
    });
    expect(badQty.success).toBe(false);

    const badCountry = customerRequestSchema.safeParse({
      category: 'Fashion',
      title: 'Cotton tees',
      quantity: 100,
      unit: 'units',
      preferredCountry: 'Mars',
      deliveryCity: 'Abuja',
      currency: 'NGN',
    });
    expect(badCountry.success).toBe(false);
  });

  it('builds structured specification objects and provides tailored category spec hints', () => {
    const specs = buildSpecificationsJson({
      preferredCountry: 'Turkey',
      powerOrCapacity: '',
      materialOrFinish: '240gsm combed cotton',
      customBranding: true,
    });
    expect(specs).toEqual({
      preferred_country: 'Turkey',
      material_or_finish: '240gsm combed cotton',
      custom_branding: true,
    });

    expect(getCategorySpecHints('Heavy-Duty Machines').showPowerOrCapacity).toBe(true);
    expect(getCategorySpecHints('Car Spare Parts').showModelOrPartNumber).toBe(true);
    expect(getCategorySpecHints('Fashion').showCustomBranding).toBe(true);
  });

  it('validates public website inquiries and staff supplier forms', () => {
    expect(
      publicInquirySchema.safeParse({
        source: 'quick_modal',
        fullName: 'Chidi Okafor',
        email: 'chidi@example.com',
        phone: '+2348030000000',
        productName: '10kVA hybrid solar inverter',
        quantityText: '5 units',
        deliveryCity: 'Port Harcourt',
        preferredCountry: 'India',
        notes: 'Need lithium battery bundle.',
      }).success
    ).toBe(true);

    expect(
      publicInquirySchema.safeParse({
        source: 'contact_page',
        fullName: 'A',
        email: 'not-an-email',
        productName: 'X',
      }).success
    ).toBe(false);

    expect(
      supplierFormSchema.safeParse({
        name: 'Anatolia Textile Partners',
        country: 'Turkey',
        contactName: 'Leyla',
        contactEmail: 'export@anatolia.example',
        categories: ['Fashion'],
        internalNotes: 'MOQ 300 pcs per colour.',
        isActive: true,
      }).success
    ).toBe(true);

    expect(
      supplierFormSchema.safeParse({
        name: 'Test Supplier',
        country: 'China',
        contactEmail: 'invalid-email',
      }).success
    ).toBe(false);
  });
});

describe('Phase 6 RBAC, SQL migration security, Edge Functions, and UI wiring', () => {
  it('allows dynamic /admin/requests/:reference routes for staff while staying deny-by-default', () => {
    expect(canAccessAdminRoute('owner', '/admin/requests/BS-REQ-100001')).toBe(true);
    expect(canAccessAdminRoute('sourcing_agent', '/admin/requests/BS-REQ-100001')).toBe(true);
    expect(canAccessAdminRoute('support', '/admin/requests/BS-REQ-100001')).toBe(true);
    expect(canAccessAdminRoute('owner', '/admin/unknown-route')).toBe(false);
    expect(canAccessAdminRoute(null, '/admin/requests/BS-REQ-100001')).toBe(false);

    expect(hasAdminPermission('sourcing_agent', 'requests:manage')).toBe(true);
    expect(hasAdminPermission('sourcing_agent', 'suppliers:manage')).toBe(true);
    expect(hasAdminPermission('support', 'requests:manage')).toBe(false);
    expect(hasAdminPermission('finance', 'suppliers:manage')).toBe(false);
    expect(hasAdminPermission('finance', 'suppliers:read')).toBe(true);
  });

  it('enforces RLS, least-privilege grants, and atomic SECURITY DEFINER RPCs in the Phase 6 SQL migration', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612050001_phase6_requests_inquiries.sql'),
      'utf-8'
    );

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.public_inquiries');
    expect(sql).toContain('ALTER TABLE public.public_inquiries ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON public.public_inquiries FROM PUBLIC, anon, authenticated');
    expect(sql).toContain('GRANT ALL ON public.public_inquiries TO service_role');
    expect(sql).not.toMatch(/GRANT\s+[^;]+\s+ON\s+public\.public_inquiries\s+TO\s+anon/i);

    for (const fn of [
      'CREATE OR REPLACE FUNCTION public.create_customer_request(',
      'CREATE OR REPLACE FUNCTION public.update_request_triage(',
      'CREATE OR REPLACE FUNCTION public.update_public_inquiry(',
      'CREATE OR REPLACE FUNCTION public.upsert_supplier(',
    ]) {
      expect(sql).toContain(fn);
    }

    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = public');
    expect(sql).toContain('public.write_audit_log(');
    expect(sql).toContain("v_next_status NOT IN ('submitted', 'sourcing', 'closed')");
    expect(sql).not.toContain('\u2014');
  });

  it('configures submit-inquiry and notify-request-received Edge Functions with Resend, bot protection, and RLS', () => {
    const submitFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/submit-inquiry/index.ts'),
      'utf-8'
    );
    const notifyFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/notify-request-received/index.ts'),
      'utf-8'
    );
    const emailShared = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/_shared/email.ts'),
      'utf-8'
    );
    const configToml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf-8');

    expect(submitFn).toContain('body.website');
    expect(submitFn).toContain('elapsedMs');
    expect(submitFn).toContain('MAX_PER_HOUR');
    expect(submitFn).toContain('ip_hash');
    expect(submitFn).toContain('public_inquiries');

    expect(notifyFn).toContain("authHeader.startsWith('Bearer ')");
    expect(notifyFn).toContain('SUPABASE_ANON_KEY');
    expect(notifyFn).toContain('sendResendEmail');

    expect(emailShared).toContain('https://api.resend.com/emails');
    expect(emailShared).toContain('reply_to');
    expect(emailShared).toContain("'User-Agent': 'besideshop/1.0'");
    expect(emailShared).toContain('escapeHtml');
    expect(emailShared).toContain('BesideShop, a product of the BesideBanq group.');
    expect(emailShared).toContain('sales@besideshop.org');
    expect(emailShared).not.toContain('\u2014');

    expect(configToml).toContain('[functions.submit-inquiry]');
    expect(configToml).toContain('verify_jwt = false');
    expect(configToml).toContain('[functions.notify-request-received]');
    expect(configToml).toContain('verify_jwt = true');
  });

  it('wires customer request creation, private Cloudinary uploads, public inquiry forms, and Admin queue/suppliers live', () => {
    const wizard = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/NewRequestModal.tsx'),
      'utf-8'
    );
    expect(wizard).toContain("rpc('create_customer_request'");
    expect(wizard).toContain('uploadPrivateAsset');
    expect(wizard).toContain("invoke('notify-request-received'");
    expect(wizard).not.toContain('.ai,.eps');
    expect(wizard).not.toContain('mailto:');

    const detail = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/RequestDetailPage.tsx'),
      'utf-8'
    );
    expect(detail).toContain('getSignedDownloadUrl');
    expect(detail).toContain('uploadPrivateAsset');

    const quickModal = fs.readFileSync(
      path.join(ROOT, 'src/components/QuickInquiryModal.tsx'),
      'utf-8'
    );
    expect(quickModal).toContain("invoke('submit-inquiry'");
    expect(quickModal).toContain('inq-website');
    expect(quickModal).not.toContain('connects to the server in Phase 6');

    const publicPages = fs.readFileSync(
      path.join(ROOT, 'src/pages/public/PublicPages.tsx'),
      'utf-8'
    );
    expect(publicPages).toContain("invoke('submit-inquiry'");
    expect(publicPages).toContain('contact-website');
    expect(publicPages).not.toContain('connects to our server in Phase 6');

    const adminRequests = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminRequestsModule.tsx'),
      'utf-8'
    );
    expect(adminRequests).toContain('public_inquiries');
    expect(adminRequests).toContain("rpc('update_request_triage'");
    expect(adminRequests).toContain("rpc('update_public_inquiry'");
    expect(adminRequests).toContain('getSignedDownloadUrl');

    const adminSuppliers = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminSuppliersModule.tsx'),
      'utf-8'
    );
    expect(adminSuppliers).toContain("rpc('upsert_supplier_vault'");
    expect(adminSuppliers).toContain("hasAdminPermission(staffRole, 'suppliers:vault')");
  });

  it('validates multi-item manual requests, bulk spreadsheet briefs, and RFC-4180 CSV parsing', () => {
    const multiValid = customerMultiItemStep1Schema.safeParse({
      category: 'Fast-Moving Consumer Goods (FMCG)',
      title: '',
      preferredCountry: 'China',
      description: 'Need fresh production dates.',
      items: [
        {
          itemName: '500ml Sparkling Water Cases',
          quantity: 120,
          unit: 'cartons',
          notes: '24 bottles per carton',
          targetUnitPriceMinor: 850_000,
        },
        {
          itemName: 'Laundry Detergent 2kg Packs',
          quantity: 200,
          unit: 'cartons',
          notes: '10 packs per carton',
          targetUnitPriceMinor: null,
        },
      ],
    });
    expect(multiValid.success).toBe(true);

    expect(
      deriveMultiItemRequestTitle('', [
        { itemName: '5kVA Hybrid Solar Inverter' },
        { itemName: '48V 200Ah Battery' },
        { itemName: '550W Solar Panel' },
      ])
    ).toBe('5kVA Hybrid Solar Inverter + 2 more items');

    expect(
      deriveMultiItemRequestTitle('Q2 Solar Bundle', [
        { itemName: '5kVA Hybrid Solar Inverter' },
        { itemName: '48V 200Ah Battery' },
      ])
    ).toBe('Q2 Solar Bundle');

    expect(
      summarizeRequestItemsLabel([
        { quantity: 10, unit: 'units' },
        { quantity: 25, unit: 'pieces' },
      ])
    ).toBe('2 items (35 total)');
    expect(summarizeRequestItemsLabel([{ quantity: 1, unit: 'spreadsheet list' }])).toBe(
      'Excel / CSV item list'
    );
    expect(summarizeRequestItemsLabel([{ quantity: 14, unit: 'items (spreadsheet)' }])).toBe(
      '14 items (Excel / CSV)'
    );

    const sheetValid = customerSpreadsheetStep1Schema.safeParse({
      category: 'Car Spare Parts',
      title: 'Q2 Brake Pads & Filters List',
      preferredCountry: '',
      estimatedItemCount: 18,
      description: 'OEM grade preferred.',
    });
    expect(sheetValid.success).toBe(true);

    // Sample template round-trip parsing
    const sampleCsv = buildSampleRequestCsv();
    const sampleParsed = parseRequestItemsCsv(sampleCsv);
    expect(sampleParsed.items).toHaveLength(3);
    expect(sampleParsed.items[0].itemName).toBe('5kVA Hybrid Solar Inverter');
    expect(sampleParsed.items[0].quantity).toBe(10);
    expect(sampleParsed.items[0].unit).toBe('units');
    expect(sampleParsed.items[0].targetUnitPriceMinor).toBe(38_000_000);
    expect(sampleParsed.items[2].unit).toBe('pieces');

    // Flexible headers, UTF-8 BOM, quoted commas, currency prefixes, and unit aliases
    const messyCsv =
      '\uFEFFItem,Qty,UOM,Specs,Budget\r\n' +
      '"Brake Pad Set, Front",45,pcs,"Toyota Camry 2018-2022","NGN 18,500"\r\n' +
      'Oil Filter Cartridge,120,ctns,OEM 04152-YZZA1,$4.50\r\n' +
      ' ,5,units,blank name row,\r\n';
    const messyParsed = parseRequestItemsCsv(messyCsv);
    expect(messyParsed.items).toHaveLength(2);
    expect(messyParsed.skippedRows).toBe(1);
    expect(messyParsed.items[0].itemName).toBe('Brake Pad Set, Front');
    expect(messyParsed.items[0].unit).toBe('pieces');
    expect(messyParsed.items[0].targetUnitPriceMinor).toBe(1_850_000);
    expect(messyParsed.items[1].unit).toBe('cartons');
    expect(messyParsed.items[1].targetUnitPriceMinor).toBe(450);

    expect(normalizeRequestUnit('kgs')).toBe('kg');
    expect(normalizeRequestUnit('boxes')).toBe('cartons');
    expect(normalizeRequestUnit('unknown')).toBe('units');

    // Static wiring verification for Step 1 multi-item + bulk Excel/CSV flow
    const wizard = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/NewRequestModal.tsx'),
      'utf-8'
    );
    expect(wizard).toContain('Upload Excel / CSV');
    expect(wizard).toContain('Add another item');
    expect(wizard).toContain('Download sample CSV template');
    expect(wizard).toContain("from('request_items').insert");
    expect(wizard).toContain('SPREADSHEET_FILE_ACCEPT');
    expect(wizard).not.toContain('\u2014');

    const detail = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/RequestDetailPage.tsx'),
      'utf-8'
    );
    expect(detail).toContain('Requested items');
    expect(detail).not.toContain('\u2014');

    const adminRequests = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminRequestsModule.tsx'),
      'utf-8'
    );
    expect(adminRequests).toContain('summarizeRequestItemsLabel');
    expect(adminRequests).toContain('Requested items');
    expect(adminRequests).toContain("rpc('convert_public_inquiry_to_request'");
    expect(adminRequests).not.toContain('\u2014');
  });

  it('enforces verified-email customer claiming, anti-duplicate locking, and staff conversion in SQL migration 202612060001', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612060001_public_inquiry_claim_conversion.sql'),
      'utf-8'
    );
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS converted_request_id uuid');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS dismissed_by_user_id uuid');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.list_claimable_public_inquiries(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_public_inquiry(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.dismiss_public_inquiry(');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.convert_public_inquiry_to_request(');
    expect(sql).toContain('u.email_confirmed_at');
    expect(sql).toContain('v_confirmed_at IS NULL');
    expect(sql).toContain('FOR UPDATE');
    expect(sql).toContain("'public_inquiry'");
    expect(sql).toContain("ARRAY['owner', 'admin', 'sourcing_agent']");
    expect(sql).toContain('public.write_audit_log(');
    expect(sql).not.toMatch(/GRANT\s+[^;]+\s+ON\s+public\.public_inquiries\s+TO\s+anon/i);
    expect(sql).not.toContain('\u2014');

    const banner = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/ClaimableInquiriesBanner.tsx'),
      'utf-8'
    );
    expect(banner).toContain("rpc('list_claimable_public_inquiries')");
    expect(banner).toContain("rpc('claim_public_inquiry'");
    expect(banner).toContain("rpc('dismiss_public_inquiry'");
    expect(banner).toContain('Import to my requests');
    expect(banner).not.toContain('\u2014');

    const workspace = fs.readFileSync(
      path.join(ROOT, 'src/pages/app/AppWorkspacePages.tsx'),
      'utf-8'
    );
    expect(workspace).toContain('<ClaimableInquiriesBanner />');
  });
});
