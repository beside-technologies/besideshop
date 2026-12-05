import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildNrsUblJsonPayload,
  companyTaxProfileSchema,
  nrsClearanceSchema,
  orderLogisticsSchema,
} from '../src/lib/nrsInvoice.ts';
import { buildCarrierTrackingLink } from '../src/lib/carrierTracking.ts';
import {
  buildProcurementHistoryCsv,
  computeProcurementMetrics,
  computeSupplierPerformance,
} from '../src/lib/procurementAnalytics.ts';
import { quoteOptionPayloadSchema } from '../src/lib/quoteValidation.ts';
import type {
  InvoiceRow,
  OrderRow,
  PaymentRow,
  RequestItemRow,
  RequestRow,
  SupplierQuoteCostRow,
  SupplierRow,
} from '../src/lib/database.types.ts';

describe('Phase 12: NRS Tax Profile, Invoice UBL JSON, Logistics & Competitive Quotes', () => {
  it('validates NRS Company Tax Profile, NRS IRN clearance, and Order Logistics schemas', () => {
    expect(
      companyTaxProfileSchema.safeParse({
        legalName: 'BesideBanq Technologies Limited',
        tradingName: 'BesideShop',
        nrsTaxId: '23456789-0001',
        cacRcNumber: 'RC 1849201',
        registeredAddress: '14 Admiralty Way, Lekki Phase 1, Lagos',
        contactEmail: 'sales@besideshop.org',
        vatRegistered: true,
        defaultVatRatePercent: 7.5,
        vatCategoryCode: 'S',
      }).success
    ).toBe(true);

    expect(nrsClearanceSchema.safeParse({ nrsIrn: '', nrsCsid: '', status: 'cleared' }).success).toBe(
      false
    );
    expect(
      nrsClearanceSchema.safeParse({
        nrsIrn: 'NRS-IRN-2026-881203',
        nrsCsid: 'CSID-9910',
        status: 'cleared',
      }).success
    ).toBe(true);

    expect(
      orderLogisticsSchema.safeParse({
        originCountry: 'China',
        originWarehouseLocation: 'Guangzhou Consolidated Warehouse',
        carrierName: 'Ethiopian Cargo',
        trackingNumber: 'AWB-071-882910',
        estimatedArrivalDate: '2026-12-20',
      }).success
    ).toBe(true);

    expect(
      orderLogisticsSchema.safeParse({
        estimatedArrivalDate: '20/12/2026',
      }).success
    ).toBe(false);
  });

  it('supports competitive supplier comparison rationale fields on quote options', () => {
    const parsed = quoteOptionPayloadSchema.safeParse({
      label: 'Supplier Option A (OEM Factory - Air Freight)',
      shipping_mode: 'air',
      currency: 'NGN',
      delivery_window_note: '10 to 14 days after inspection',
      comparison_rationale:
        'Uses original brushless copper motor with 12-month warranty compared to Option B standard alloy motor.',
      quality_tier: 'OEM Factory Grade',
      warranty_note: '12-month factory replacement warranty',
      is_recommended: true,
      lines: [
        {
          label: 'Product purchase cost',
          line_type: 'product',
          amount_minor: 250000000,
          currency: 'NGN',
          pricing_kind: 'fixed',
          notes: '',
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.is_recommended).toBe(true);
      expect(parsed.data.quality_tier).toBe('OEM Factory Grade');
    }
  });

  it('builds a standard NRS MBS UBL 2.1 JSON invoice payload with exact integer-derived totals', () => {
    const invoice: InvoiceRow = {
      id: 'inv-1',
      invoice_number: 'BS-INV-100012',
      order_id: 'ord-1',
      currency: 'NGN',
      total_minor: 107500000, // NGN 1,075,000.00
      subtotal_minor: 100000000, // NGN 1,000,000.00
      vat_rate_bps: 750,
      vat_amount_minor: 7500000, // NGN 75,000.00
      vat_category_code: 'S',
      invoice_type_code: '380',
      supply_date: '2026-12-05',
      supplier_legal_name: 'BesideBanq Technologies Limited',
      supplier_tax_id: '23456789-0001',
      supplier_cac_number: 'RC 1849201',
      supplier_address: 'Lagos, Nigeria',
      buyer_legal_name: 'Huge Partners Nigeria Ltd',
      buyer_tax_id: '98765432-0001',
      buyer_address: 'Victoria Island, Lagos',
      nrs_irn: 'NRS-IRN-2026-0001',
      nrs_csid: 'CSID-ABC',
      nrs_clearance_status: 'cleared',
      nrs_cleared_at: '2026-12-05T08:00:00Z',
      bank_name: 'Providus Bank',
      account_name: 'BesideBanq Technologies Ltd',
      account_number: '1301234567',
      payment_reference: 'BS-ORD-100012',
      due_at: '2026-12-08T08:00:00Z',
      status: 'issued',
      cloudinary_public_id: null,
      cloudinary_resource_type: null,
      issued_by: null,
      created_at: '2026-12-05T08:00:00Z',
      updated_at: '2026-12-05T08:00:00Z',
    };

    const order: OrderRow = {
      id: 'ord-1',
      reference: 'BS-ORD-100012',
      request_id: 'req-1',
      quote_id: 'q-1',
      quote_option_id: 'qo-1',
      user_id: 'u-1',
      organization_id: 'org-1',
      currency: 'NGN',
      snapshot_total_minor: 107500000,
      snapshot_lines: [
        {
          label: 'Solar inverter pack',
          line_type: 'product',
          amount_minor: 95000000,
          currency: 'NGN',
          pricing_kind: 'fixed',
          notes: '',
        },
        {
          label: 'BesideShop service fee',
          line_type: 'service_fee',
          amount_minor: 12500000,
          currency: 'NGN',
          pricing_kind: 'fixed',
          notes: '',
        },
      ],
      shipping_mode: 'air',
      delivery_city: 'Lagos',
      delivery_address: 'Victoria Island',
      is_custom_production: false,
      status: 'origin_warehouse',
      assigned_staff_id: null,
      created_at: '2026-12-05T08:00:00Z',
      updated_at: '2026-12-05T08:00:00Z',
    };

    const ubl = buildNrsUblJsonPayload(invoice, order);
    expect(ubl.Standard).toBe('NRS-MBS-UBL-2.1');
    expect(ubl.InvoiceTypeCode).toBe('380');
    expect(ubl.AccountingSupplierParty.PartyTaxScheme.CompanyID).toBe('23456789-0001');
    expect(ubl.AccountingCustomerParty.PartyTaxScheme.CompanyID).toBe('98765432-0001');
    expect(ubl.TaxTotal.TaxAmount).toBe(75000);
    expect(ubl.LegalMonetaryTotal.TaxExclusiveAmount).toBe(1000000);
    expect(ubl.LegalMonetaryTotal.PayableAmount).toBe(1075000);
    expect(ubl.NRSExtension.IRN).toBe('NRS-IRN-2026-0001');
  });
});

describe('Phase 12: Procurement & Supplier Analytics Calculations', () => {
  it('computes expenditure strictly per currency, tracks target savings, warehouse counts, and supplier wins', () => {
    const requests: RequestRow[] = [
      {
        id: 'r1',
        reference: 'BS-REQ-100001',
        user_id: 'u1',
        organization_id: null,
        category: 'Solar & Power',
        title: '10kVA Hybrid Inverters',
        description: '',
        delivery_city: 'Lagos',
        delivery_address: null,
        target_date: null,
        status: 'accepted',
        assigned_staff_id: null,
        source: 'portal',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 'r2',
        reference: 'BS-REQ-100002',
        user_id: 'u1',
        organization_id: null,
        category: 'Heavy-Duty Machines',
        title: 'Industrial Packaging Sealer',
        description: '',
        delivery_city: 'Abuja',
        delivery_address: null,
        target_date: null,
        status: 'accepted',
        assigned_staff_id: null,
        source: 'portal',
        created_at: '2026-12-02T10:00:00Z',
        updated_at: '2026-12-02T10:00:00Z',
      },
    ];

    const requestItems: RequestItemRow[] = [
      {
        id: 'ri1',
        request_id: 'r1',
        item_name: '10kVA Inverter',
        quantity: 2,
        unit: 'units',
        specifications: {},
        target_unit_price_minor: 50000000, // NGN 500,000 * 2 = NGN 1,000,000 target
        currency: 'NGN',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];

    const orders: OrderRow[] = [
      {
        id: 'o1',
        reference: 'BS-ORD-100001',
        request_id: 'r1',
        quote_id: 'q1',
        quote_option_id: 'qo1',
        user_id: 'u1',
        organization_id: null,
        currency: 'NGN',
        snapshot_total_minor: 95000000,
        snapshot_lines: [
          {
            label: 'Inverter product cost',
            line_type: 'product',
            amount_minor: 85000000, // Saved NGN 150,000 vs NGN 1,000,000 target!
            currency: 'NGN',
            pricing_kind: 'fixed',
            notes: '',
          },
          {
            label: 'Service fee',
            line_type: 'service_fee',
            amount_minor: 10000000,
            currency: 'NGN',
            pricing_kind: 'fixed',
            notes: '',
          },
        ],
        shipping_mode: 'air',
        delivery_city: 'Lagos',
        delivery_address: null,
        is_custom_production: false,
        status: 'origin_warehouse',
        origin_country: 'China',
        origin_warehouse_location: 'Guangzhou Hub',
        assigned_staff_id: null,
        created_at: '2026-12-02T10:00:00Z',
        updated_at: '2026-12-02T10:00:00Z',
      },
      {
        id: 'o2',
        reference: 'BS-ORD-100002',
        request_id: 'r2',
        quote_id: 'q2',
        quote_option_id: 'qo2',
        user_id: 'u1',
        organization_id: null,
        currency: 'USD',
        snapshot_total_minor: 420000, // USD 4,200.00
        snapshot_lines: [],
        shipping_mode: 'sea',
        delivery_city: 'Abuja',
        delivery_address: null,
        is_custom_production: false,
        status: 'delivered',
        assigned_staff_id: null,
        created_at: '2026-12-03T10:00:00Z',
        updated_at: '2026-12-03T10:00:00Z',
      },
    ];

    const payments: PaymentRow[] = [
      {
        id: 'p1',
        order_id: 'o1',
        user_id: 'u1',
        organization_id: null,
        method: 'bank_transfer',
        currency: 'NGN',
        expected_amount_minor: 95000000,
        submitted_amount_minor: 95000000,
        confirmed_amount_minor: 95000000,
        status: 'confirmed',
        transfer_reference: 'NIP-1',
        storage_provider: 'cloudinary',
        proof_cloudinary_public_id: null,
        proof_cloudinary_resource_type: null,
        proof_cloudinary_delivery_type: null,
        proof_original_filename: null,
        proof_mime_type: null,
        proof_byte_size: null,
        reviewed_by: null,
        reviewed_at: null,
        review_notes: null,
        created_at: '2026-12-02T12:00:00Z',
        updated_at: '2026-12-02T12:00:00Z',
      },
      {
        id: 'p2',
        order_id: 'o2',
        user_id: 'u1',
        organization_id: null,
        method: 'bank_transfer',
        currency: 'USD',
        expected_amount_minor: 420000,
        submitted_amount_minor: 420000,
        confirmed_amount_minor: 420000,
        status: 'confirmed',
        transfer_reference: 'WIRE-2',
        storage_provider: 'cloudinary',
        proof_cloudinary_public_id: null,
        proof_cloudinary_resource_type: null,
        proof_cloudinary_delivery_type: null,
        proof_original_filename: null,
        proof_mime_type: null,
        proof_byte_size: null,
        reviewed_by: null,
        reviewed_at: null,
        review_notes: null,
        created_at: '2026-12-03T12:00:00Z',
        updated_at: '2026-12-03T12:00:00Z',
      },
    ];

    const metrics = computeProcurementMetrics({ requests, requestItems, orders, payments });
    expect(metrics.totalOrders).toBe(2);
    expect(metrics.deliveredOrders).toBe(1);
    expect(metrics.conversionRatePercent).toBe(100);
    expect(metrics.logistics.atOriginWarehouse).toBe(1);
    expect(metrics.logistics.delivered).toBe(1);
    // Currencies are strictly never combined
    expect(metrics.confirmedSpend).toEqual([
      { currency: 'NGN', amountMinor: 95000000 },
      { currency: 'USD', amountMinor: 420000 },
    ]);
    expect(metrics.savingsVsTarget).toEqual([
      {
        currency: 'NGN',
        targetTotalMinor: 100000000,
        actualProductMinor: 85000000,
        savedMinor: 15000000,
        verifiedSavingsMinor: 15000000,
        ordersBeatingTarget: 1,
        ordersAboveInitialEstimate: 0,
        matchedOrders: 1,
      },
    ]);

    const suppliers: SupplierRow[] = [
      {
        id: 's1',
        name: 'Shenzhen Solar Factory',
        country: 'China',
        contact_name: null,
        contact_email: null,
        contact_phone: null,
        categories: ['Solar & Power'],
        internal_notes: '',
        is_active: true,
        created_by: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ];

    const supplierCosts: SupplierQuoteCostRow[] = [
      {
        id: 'sc1',
        request_id: 'r1',
        quote_option_id: 'qo1',
        supplier_id: 's1',
        supplier_cost_minor: 52000,
        currency: 'USD',
        internal_notes: '',
        created_by: 'staff-1',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ];

    const perf = computeSupplierPerformance({ suppliers, supplierCosts, orders });
    expect(perf[0].quotesLogged).toBe(1);
    expect(perf[0].ordersWon).toBe(1);
    expect(perf[0].deliveredOrders).toBe(0);

    const csv = buildProcurementHistoryCsv(
      orders,
      new Map(requests.map((r) => [r.id, r]))
    );
    expect(csv).toContain('BS-ORD-100001');
    expect(csv).toContain('Guangzhou Hub');
  });
});

describe('Phase 12: SQL migration & PDF NRS guards', () => {
  const root = process.cwd();

  it('Phase 12 migration adds origin_warehouse, comparison_rationale, company_tax_profiles, and NRS triggers', () => {
    const sql = fs.readFileSync(
      path.join(root, 'supabase', 'migrations', '202612050006_phase12_logistics_quotes_nrs.sql'),
      'utf8'
    );

    expect(sql).toContain("'origin_warehouse'");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.update_order_logistics');
    expect(sql).toContain('comparison_rationale');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.company_tax_profiles');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.upsert_company_tax_profile');
    expect(sql).toContain('trg_invoices_populate_nrs_tax');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.record_invoice_nrs_clearance');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.upsert_company_tax_profile');
    expect(sql).not.toContain('\u2014');
  });

  it('generate-order-document renders NRS Tax Invoice headings, VAT subtotal, and IRN stamp', () => {
    const pdfFn = fs.readFileSync(
      path.join(root, 'supabase', 'functions', 'generate-order-document', 'index.ts'),
      'utf8'
    );
    expect(pdfFn).toContain('OFFICIAL TAX INVOICE');
    expect(pdfFn).toContain('Net Taxable Subtotal:');
    expect(pdfFn).toContain('Nigeria VAT');
    expect(pdfFn).toContain('NRS IRN:');
    expect(pdfFn).not.toContain('\u2014');
  });

  it('auto-generates safe live carrier tracking links for DHL, MSC, FedEx, and custom HTTPS forwarders', () => {
    const dhl = buildCarrierTrackingLink('DHL Express', '1234567890');
    expect(dhl?.carrierLabel).toBe('DHL');
    expect(dhl?.url).toContain('dhl.com');
    expect(dhl?.url).toContain('1234567890');
    expect(dhl?.isUniversalFallback).toBe(false);

    const msc = buildCarrierTrackingLink('MSC', 'MSCU1234567');
    expect(msc?.carrierLabel).toBe('MSC');
    expect(msc?.url).toBe('https://www.msc.com/en/track-a-shipment?trackingNumber=MSCU1234567');

    const fedex = buildCarrierTrackingLink('FedEx', '99887766');
    expect(fedex?.url).toContain('fedex.com');

    const consolidated = buildCarrierTrackingLink('Consolidated Air Cargo', 'BS-WH-01');
    expect(consolidated).toBeNull();

    const directHttps = buildCarrierTrackingLink('Partner Hub', 'https://track.example.com/abc');
    expect(directHttps?.url).toBe('https://track.example.com/abc');

    const unsafeJs = buildCarrierTrackingLink('Partner Hub', 'javascript:alert(1)');
    expect(unsafeJs?.url.startsWith('https://')).toBe(true);
  });

  it('track-shipment Edge Function enforces email match, rate limits, hides prices, and is in config.toml', () => {
    const fnCode = fs.readFileSync(
      path.join(root, 'supabase', 'functions', 'track-shipment', 'index.ts'),
      'utf8'
    );
    const configToml = fs.readFileSync(path.join(root, 'supabase', 'config.toml'), 'utf8');

    expect(fnCode).toContain('isRateLimited');
    expect(fnCode).toContain('BS-ORD-');
    expect(fnCode).toContain("eq('is_customer_visible', true)");
    expect(fnCode).not.toContain('snapshot_total_minor');
    expect(fnCode).not.toContain('snapshot_lines');
    expect(fnCode).not.toContain('\u2014');
    expect(configToml).toContain('[functions.track-shipment]');
  });

  it('prevents unrealistic low target budgets from showing negative verified savings and calculates median competitive quote savings', () => {
    const metrics = computeProcurementMetrics({
      requests: [
        {
          id: 'req-low',
          reference: 'BS-REQ-500',
          user_id: 'u-1',
          organization_id: null,
          category: 'Heavy-Duty Machines',
          title: 'Extrusion machine',
          description: '',
          delivery_city: 'Lagos',
          delivery_address: null,
          target_date: null,
          status: 'accepted',
          assigned_staff_id: null,
          source: 'portal',
          created_at: '2026-12-05T08:00:00Z',
          updated_at: '2026-12-05T08:00:00Z',
        },
      ],
      requestItems: [
        {
          id: 'ri-low',
          request_id: 'req-low',
          item_name: 'Extrusion machine',
          quantity: 1,
          unit: 'machines',
          specifications: {},
          // Buyer unrealistically guessed NGN 100,000 for an NGN 5,000,000 machine
          target_unit_price_minor: 10_000_000,
          currency: 'NGN',
          created_at: '2026-12-05T08:00:00Z',
          updated_at: '2026-12-05T08:00:00Z',
        },
      ],
      orders: [
        {
          id: 'ord-low',
          reference: 'BS-ORD-500',
          request_id: 'req-low',
          quote_id: 'q-500',
          quote_option_id: 'opt-chosen',
          user_id: 'u-1',
          organization_id: null,
          currency: 'NGN',
          snapshot_total_minor: 520_000_000,
          snapshot_lines: [
            {
              label: 'Machine',
              line_type: 'product',
              amount_minor: 500_000_000,
              currency: 'NGN',
              pricing_kind: 'fixed',
              notes: '',
            },
          ],
          shipping_mode: 'sea',
          delivery_city: 'Lagos',
          delivery_address: null,
          is_custom_production: false,
          status: 'paid',
          assigned_staff_id: null,
          created_at: '2026-12-05T09:00:00Z',
          updated_at: '2026-12-05T09:00:00Z',
        },
      ],
      payments: [],
      quoteOptions: [
        {
          id: 'opt-chosen',
          quote_id: 'q-500',
          label: 'Supplier B (Recommended)',
          shipping_mode: 'sea',
          currency: 'NGN',
          total_minor: 520_000_000,
          delivery_window_note: '',
          is_selected: true,
          created_at: '2026-12-05T08:30:00Z',
          updated_at: '2026-12-05T08:30:00Z',
        },
        {
          id: 'opt-alt-1',
          quote_id: 'q-500',
          label: 'Supplier A',
          shipping_mode: 'sea',
          currency: 'NGN',
          total_minor: 580_000_000,
          delivery_window_note: '',
          is_selected: false,
          created_at: '2026-12-05T08:30:00Z',
          updated_at: '2026-12-05T08:30:00Z',
        },
        {
          id: 'opt-alt-2',
          quote_id: 'q-500',
          label: 'Supplier C (Inflated)',
          shipping_mode: 'air',
          currency: 'NGN',
          total_minor: 950_000_000,
          delivery_window_note: '',
          is_selected: false,
          created_at: '2026-12-05T08:30:00Z',
          updated_at: '2026-12-05T08:30:00Z',
        },
        {
          id: 'opt-alt-3',
          quote_id: 'q-500',
          label: 'Supplier D',
          shipping_mode: 'sea',
          currency: 'NGN',
          total_minor: 600_000_000,
          delivery_window_note: '',
          is_selected: false,
          created_at: '2026-12-05T08:30:00Z',
          updated_at: '2026-12-05T08:30:00Z',
        },
      ],
    });

    // Verified savings stays 0 (never negative) despite buyer's unrealistic guess
    expect(metrics.savingsVsTarget[0]?.verifiedSavingsMinor).toBe(0);
    expect(metrics.savingsVsTarget[0]?.ordersAboveInitialEstimate).toBe(1);

    // Median of alternatives [580M, 600M, 950M] is 600M (not inflated 950M!) -> 600M - 520M = 80M saved
    expect(metrics.competitiveQuoteSavings).toEqual([
      {
        currency: 'NGN',
        savedVsMedianMinor: 80_000_000,
        comparedOrders: 1,
      },
    ]);
  });
});
