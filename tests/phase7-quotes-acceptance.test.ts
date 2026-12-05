import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  getEffectiveQuoteStatus,
  isQuoteExpired,
  quoteChangesRequestSchema,
  quoteDraftPayloadSchema,
  suggestServiceFeeMinor,
  sumOptionLinesMinor,
} from '../src/lib/quoteValidation.ts';
import { SERVICE_FEE_TIERS } from '../src/lib/pricing.ts';

const ROOT = process.cwd();

describe('Phase 7 quote expiry, integer totals, currency safety, and validation', () => {
  it('accurately detects expired quotes by timestamp or status', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    expect(
      isQuoteExpired({ status: 'sent', valid_until: '2026-12-10T11:59:59Z' }, now)
    ).toBe(true);
    expect(
      getEffectiveQuoteStatus({ status: 'sent', valid_until: '2026-12-10T11:59:59Z' }, now)
    ).toBe('expired');

    expect(
      isQuoteExpired({ status: 'sent', valid_until: '2026-12-12T12:00:00Z' }, now)
    ).toBe(false);
    expect(
      getEffectiveQuoteStatus({ status: 'sent', valid_until: '2026-12-12T12:00:00Z' }, now)
    ).toBe('sent');

    expect(
      isQuoteExpired({ status: 'expired', valid_until: '2026-12-15T12:00:00Z' }, now)
    ).toBe(true);
  });

  it('sums integer option lines strictly in one currency and rejects mixed currencies or floats', () => {
    expect(
      sumOptionLinesMinor(
        [
          { amount_minor: 250_000_000, currency: 'NGN' },
          { amount_minor: 5_000_000, currency: 'NGN' },
          { amount_minor: 18_500_000, currency: 'NGN' },
        ],
        'NGN'
      )
    ).toBe(273_500_000);

    expect(() =>
      sumOptionLinesMinor(
        [
          { amount_minor: 250_000_000, currency: 'NGN' },
          { amount_minor: 45_000, currency: 'USD' },
        ],
        'NGN'
      )
    ).toThrow(/Cannot add different currencies together/);

    expect(() =>
      sumOptionLinesMinor([{ amount_minor: 12.5, currency: 'NGN' }], 'NGN')
    ).toThrow(/non-negative integer/);
  });

  it('suggests exact published NGN service fees in kobo and returns custom above NGN 250m', () => {
    const mid = suggestServiceFeeMinor(250_000_000, 'NGN', SERVICE_FEE_TIERS);
    expect(mid).toEqual({
      kind: 'fixed',
      feeMinor: 5_000_000,
      tierLabel: 'NGN 1,000,001 to NGN 3,000,000',
    });

    const high = suggestServiceFeeMinor(30_000_000_000, 'NGN', SERVICE_FEE_TIERS);
    expect(high?.kind).toBe('custom');

    expect(suggestServiceFeeMinor(100_000, 'USD', SERVICE_FEE_TIERS)).toBeNull();
  });

  it('validates multi-option quote drafts and rejects past expiry or currency mismatch', () => {
    const futureIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const pastIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const valid = quoteDraftPayloadSchema.safeParse({
      validUntilIso: futureIso,
      customerNotes: 'Freight confirmed against partner weight rate.',
      options: [
        {
          label: 'Air Freight Option',
          shipping_mode: 'air',
          currency: 'NGN',
          delivery_window_note: 'Confirmed with freight partner at booking',
          lines: [
            {
              label: 'Product purchase cost',
              line_type: 'product',
              amount_minor: 250_000_000,
              currency: 'NGN',
              pricing_kind: 'fixed',
              notes: '',
            },
            {
              label: 'BesideShop service fee',
              line_type: 'service_fee',
              amount_minor: 5_000_000,
              currency: 'NGN',
              pricing_kind: 'fixed',
              notes: '',
            },
          ],
        },
        {
          label: 'Sea Freight Option',
          shipping_mode: 'sea',
          currency: 'NGN',
          delivery_window_note: 'Confirmed with freight partner at booking',
          lines: [
            {
              label: 'Product purchase cost',
              line_type: 'product',
              amount_minor: 250_000_000,
              currency: 'NGN',
              pricing_kind: 'fixed',
              notes: '',
            },
            {
              label: 'Sea freight',
              line_type: 'freight',
              amount_minor: 14_000_000,
              currency: 'NGN',
              pricing_kind: 'estimate',
              notes: 'Based on 1.8 CBM',
            },
          ],
        },
      ],
      supplierCosts: [
        {
          supplier_id: null,
          supplier_cost_minor: 140_000,
          currency: 'USD',
          internal_notes: 'Factory quote FOB',
        },
      ],
    });
    expect(valid.success).toBe(true);

    const expiredDraft = quoteDraftPayloadSchema.safeParse({
      validUntilIso: pastIso,
      customerNotes: '',
      options: [
        {
          label: 'Air Option',
          shipping_mode: 'air',
          currency: 'NGN',
          delivery_window_note: '',
          lines: [
            {
              label: 'Product',
              line_type: 'product',
              amount_minor: 100_000,
              currency: 'NGN',
              pricing_kind: 'fixed',
              notes: '',
            },
          ],
        },
      ],
    });
    expect(expiredDraft.success).toBe(false);

    const mixedCurrency = quoteDraftPayloadSchema.safeParse({
      validUntilIso: futureIso,
      customerNotes: '',
      options: [
        {
          label: 'Mixed Option',
          shipping_mode: 'air',
          currency: 'NGN',
          delivery_window_note: '',
          lines: [
            {
              label: 'Product',
              line_type: 'product',
              amount_minor: 100_000,
              currency: 'USD',
              pricing_kind: 'fixed',
              notes: '',
            },
          ],
        },
      ],
    });
    expect(mixedCurrency.success).toBe(false);

    expect(quoteChangesRequestSchema.safeParse({ notes: 'no' }).success).toBe(false);
    expect(
      quoteChangesRequestSchema.safeParse({ notes: 'Please add a sea freight option as well.' })
        .success
    ).toBe(true);
  });
});

describe('Phase 7 SQL transactional guarantees, email function, and customer/staff UI isolation', () => {
  it('enforces expired-quote rejection, ownership checks, immutability, and awaiting_payment in Phase 7 SQL', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612050002_phase7_quotes.sql'),
      'utf-8'
    );

    for (const fn of [
      'CREATE OR REPLACE FUNCTION public.save_quote_draft(',
      'CREATE OR REPLACE FUNCTION public.send_quote(',
      'CREATE OR REPLACE FUNCTION public.request_quote_changes(',
      'CREATE OR REPLACE FUNCTION public.decline_quote(',
      'CREATE OR REPLACE FUNCTION public.accept_quote(',
    ]) {
      expect(sql).toContain(fn);
    }

    // Core Phase 7 Exit Criteria in accept_quote
    expect(sql).toContain('v_request.user_id = auth.uid()');
    expect(sql).toContain("IF v_quote.status <> 'sent' THEN");
    expect(sql).toContain("IF v_quote.valid_until <= timezone('utc', now()) THEN");
    expect(sql).toContain('WHERE id = p_option_id');
    expect(sql).toContain('AND quote_id = v_quote.id');
    expect(sql).toContain('EXISTS (SELECT 1 FROM public.orders o WHERE o.quote_id = v_quote.id OR o.request_id = v_request.id)');
    expect(sql).toContain("'awaiting_payment'");

    // Immutability & currency consistency
    expect(sql).toContain("IF v_quote.status <> 'draft' THEN");
    expect(sql).toContain('v_line_currency <> v_opt_currency');
    expect(sql).toContain('ql.currency <> v_option.currency');
    expect(sql).toContain('SET search_path = public');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.save_quote_draft');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.send_quote');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.decline_quote');
    expect(sql).not.toContain('\u2014');
  });

  it('registers notify-quote-sent Edge Function with staff RBAC and JWT verification', () => {
    const fn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/notify-quote-sent/index.ts'),
      'utf-8'
    );
    const configToml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf-8');

    expect(fn).toContain("authHeader.startsWith('Bearer ')");
    expect(fn).toContain("['owner', 'admin', 'sourcing_agent']");
    expect(fn).toContain('sendResendEmail');
    expect(fn).not.toContain('\u2014');

    expect(configToml).toContain('[functions.notify-quote-sent]');
    expect(configToml).toContain('verify_jwt = true');
  });

  it('keeps supplier costs strictly inside Admin UI and wires animated customer quote comparison', () => {
    const customerPanel = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/QuoteComparisonPanel.tsx'),
      'utf-8'
    );
    const workspace = fs.readFileSync(
      path.join(ROOT, 'src/pages/app/AppWorkspacePages.tsx'),
      'utf-8'
    );
    const adminBuilder = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminQuoteBuilder.tsx'),
      'utf-8'
    );

    expect(customerPanel).toContain('useAnimatedNumber');
    expect(customerPanel).toContain("rpc('accept_quote'");
    expect(customerPanel).toContain("rpc('request_quote_changes'");
    expect(customerPanel).toContain("rpc('decline_quote'");
    expect(customerPanel).toContain('isQuoteExpired');
    expect(customerPanel).not.toContain('supplier_quote_costs');

    expect(workspace).toContain(".neq('status', 'draft')");
    expect(workspace).not.toContain('supplier_quote_costs');
    expect(workspace).not.toContain("from('suppliers')");

    expect(adminBuilder).toContain("rpc('save_quote_draft'");
    expect(adminBuilder).toContain("rpc('send_quote'");
    expect(adminBuilder).toContain("invoke('notify-quote-sent'");
    expect(adminBuilder).toContain('supplier_quote_costs');
  });
});
