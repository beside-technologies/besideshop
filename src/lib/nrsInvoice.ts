import { z } from 'zod';
import type { InvoiceRow, OrderRow } from './database.types.ts';

export const companyTaxProfileSchema = z.object({
  legalName: z.string().trim().min(2, 'Enter the registered legal entity name.').max(160),
  tradingName: z.string().trim().min(2, 'Enter the trading name.').max(120).default('BesideShop'),
  nrsTaxId: z.string().trim().max(60).default(''),
  cacRcNumber: z.string().trim().max(60).default(''),
  registeredAddress: z.string().trim().min(3, 'Enter the registered office address.').max(240),
  contactEmail: z.string().trim().email('Enter a valid contact email.').max(120),
  vatRegistered: z.boolean().default(false),
  defaultVatRatePercent: z.number().min(0, 'VAT rate cannot be negative.').max(25, 'VAT rate cannot exceed 25%.').default(0),
  vatCategoryCode: z.enum(['S', 'Z', 'E']).default('E'),
});

export const orderLogisticsSchema = z.object({
  originCountry: z.string().trim().max(80).default(''),
  originWarehouseLocation: z.string().trim().max(160).default(''),
  carrierName: z.string().trim().max(120).default(''),
  trackingNumber: z.string().trim().max(120).default(''),
  estimatedArrivalDate: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use YYYY-MM-DD date format.')
    .default(''),
});

export const nrsClearanceSchema = z
  .object({
    nrsIrn: z.string().trim().max(160).default(''),
    nrsCsid: z.string().trim().max(240).default(''),
    status: z.enum(['ready', 'submitted', 'cleared']),
  })
  .superRefine((val, ctx) => {
    if (val.status === 'cleared' && val.nrsIrn.length < 4) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter the NRS Invoice Reference Number (IRN) before marking cleared.',
        path: ['nrsIrn'],
      });
    }
  });

export function formatVatRateFromBps(vatRateBps: number | undefined): string {
  const bps = vatRateBps ?? 0;
  if (bps <= 0) return '0%';
  const pct = bps / 100;
  return `${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(2).replace(/0$/, '')}%`;
}

export function formatMajorDecimal(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

/**
 * Builds a Nigeria Revenue Service (NRS) / UBL 2.1 structured JSON payload for
 * submission to an accredited NRS Access Point Provider (APP) / Merchant-Buyer Solution (MBS).
 */
export function buildNrsUblJsonPayload(invoice: InvoiceRow, order: OrderRow) {
  const subtotalMinor = invoice.subtotal_minor ?? invoice.total_minor;
  const vatRateBps = invoice.vat_rate_bps ?? 0;
  const vatAmountMinor = invoice.vat_amount_minor ?? 0;
  const vatCategoryCode = invoice.vat_category_code ?? (vatRateBps > 0 ? 'S' : 'E');
  const vatPercent = Number((vatRateBps / 100).toFixed(2));

  return {
    Standard: 'NRS-MBS-UBL-2.1',
    InvoiceTypeCode: invoice.invoice_type_code || '380',
    ID: invoice.invoice_number,
    IssueDate: invoice.created_at.slice(0, 10),
    IssueTime: invoice.created_at.slice(11, 19) + 'Z',
    SupplyDate: invoice.supply_date || invoice.created_at.slice(0, 10),
    DueDate: invoice.due_at ? invoice.due_at.slice(0, 10) : null,
    DocumentCurrencyCode: invoice.currency,
    OrderReference: {
      ID: order.reference,
    },
    AccountingSupplierParty: {
      PartyLegalEntity: {
        RegistrationName: invoice.supplier_legal_name || 'BesideShop (BesideBanq Group)',
        CompanyID: invoice.supplier_cac_number || null,
      },
      PartyTaxScheme: {
        CompanyID: invoice.supplier_tax_id || null,
        TaxScheme: { ID: 'NRS-VAT' },
      },
      PostalAddress: {
        StreetName: invoice.supplier_address || 'Lagos, Nigeria',
        Country: { IdentificationCode: 'NG' },
      },
    },
    AccountingCustomerParty: {
      PartyLegalEntity: {
        RegistrationName: invoice.buyer_legal_name || 'BesideShop Customer',
      },
      PartyTaxScheme: {
        CompanyID: invoice.buyer_tax_id || null,
        TaxScheme: { ID: 'NRS-TIN' },
      },
      PostalAddress: {
        StreetName: invoice.buyer_address || order.delivery_city,
        CityName: order.delivery_city,
        Country: { IdentificationCode: 'NG' },
      },
    },
    PaymentMeans: {
      PaymentMeansCode: '30',
      PaymentID: invoice.payment_reference,
      PayeeFinancialAccount: {
        ID: invoice.account_number,
        Name: invoice.account_name,
        FinancialInstitutionBranch: {
          Name: invoice.bank_name,
        },
      },
    },
    TaxTotal: {
      TaxAmount: formatMajorDecimal(vatAmountMinor),
      Currency: invoice.currency,
      TaxSubtotal: [
        {
          TaxableAmount: formatMajorDecimal(subtotalMinor),
          TaxAmount: formatMajorDecimal(vatAmountMinor),
          TaxCategory: {
            ID: vatCategoryCode,
            Percent: vatPercent,
            TaxScheme: { ID: 'VAT' },
          },
        },
      ],
    },
    LegalMonetaryTotal: {
      LineExtensionAmount: formatMajorDecimal(subtotalMinor),
      TaxExclusiveAmount: formatMajorDecimal(subtotalMinor),
      TaxInclusiveAmount: formatMajorDecimal(invoice.total_minor),
      PayableAmount: formatMajorDecimal(invoice.total_minor),
      Currency: invoice.currency,
    },
    InvoiceLine: (order.snapshot_lines ?? []).map((line, index) => ({
      ID: String(index + 1),
      InvoicedQuantity: {
        Value: 1,
        UnitCode: 'EA',
      },
      LineExtensionAmount: formatMajorDecimal(line.amount_minor),
      Currency: line.currency || invoice.currency,
      Item: {
        Name: line.label,
        Description: line.notes || line.line_type,
        PricingBasis: line.pricing_kind,
      },
    })),
    NRSExtension: {
      ClearanceStatus: invoice.nrs_clearance_status || 'ready',
      IRN: invoice.nrs_irn || null,
      CSID: invoice.nrs_csid || null,
      ClearedAt: invoice.nrs_cleared_at || null,
    },
  };
}
