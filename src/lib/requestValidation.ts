import { z } from 'zod';
import { SOURCING_CATEGORIES, SOURCING_COUNTRIES } from './sourcing.ts';
import type { PublicInquiryStatus, RequestStatus } from './database.types.ts';
import type { StatusTone } from '../components/ui/StatusBadge.tsx';

export const REQUEST_UNITS = ['units', 'pieces', 'cartons', 'sets', 'machines', 'kg'] as const;
export type RequestUnit = (typeof REQUEST_UNITS)[number];
export const REQUEST_CURRENCIES = ['NGN', 'USD'] as const;
export const MAX_MANUAL_REQUEST_ITEMS = 25;
export const SAMPLE_REQUEST_CSV_FILENAME = 'Besideshop_Bulk_Sourcing_Template.csv';

export const REQUEST_STATUS_META: Record<RequestStatus, { label: string; tone: StatusTone }> = {
  submitted: { label: 'Submitted', tone: 'neutral' },
  sourcing: { label: 'Sourcing', tone: 'info' },
  quoted: { label: 'Quote ready', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const INQUIRY_STATUS_META: Record<PublicInquiryStatus, { label: string; tone: StatusTone }> = {
  new: { label: 'New', tone: 'warning' },
  contacted: { label: 'Contacted', tone: 'info' },
  converted: { label: 'Converted', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const customerRequestStep1Schema = z.object({
  category: z.enum(SOURCING_CATEGORIES),
  title: z
    .string()
    .trim()
    .min(3, 'Enter a product name of at least 3 characters.')
    .max(180, 'Product name cannot exceed 180 characters.'),
  quantity: z
    .number()
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1.')
    .max(100_000_000, 'Quantity is too large.'),
  unit: z.enum(REQUEST_UNITS),
  preferredCountry: z
    .union([z.literal(''), z.enum(SOURCING_COUNTRIES)])
    .optional()
    .default(''),
  description: z.string().trim().max(4000, 'Specifications cannot exceed 4,000 characters.').default(''),
  powerOrCapacity: z.string().trim().max(200).optional().default(''),
  modelOrPartNumber: z.string().trim().max(200).optional().default(''),
  materialOrFinish: z.string().trim().max(200).optional().default(''),
  customBranding: z.boolean().optional().default(false),
});

export const customerRequestStep2Schema = z.object({
  deliveryCity: z
    .string()
    .trim()
    .min(2, 'Enter a delivery city in Nigeria.')
    .max(120, 'Delivery city cannot exceed 120 characters.'),
  deliveryAddress: z.string().trim().max(250).optional().default(''),
  targetDate: z
    .string()
    .trim()
    .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), 'Choose a valid calendar date.')
    .optional()
    .default(''),
  currency: z.enum(REQUEST_CURRENCIES),
  targetUnitPriceMinor: z.number().int().min(0).nullable().optional().default(null),
});

export const customerRequestSchema = customerRequestStep1Schema.merge(customerRequestStep2Schema);

export type CustomerRequestInput = z.infer<typeof customerRequestSchema>;

export const requestItemLineSchema = z.object({
  itemName: z
    .string()
    .trim()
    .min(2, 'Enter a product name of at least 2 characters for each item.')
    .max(180, 'Product name cannot exceed 180 characters.'),
  quantity: z
    .number()
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1 for each item.')
    .max(100_000_000, 'Quantity is too large.'),
  unit: z.enum(REQUEST_UNITS),
  notes: z.string().trim().max(600, 'Item notes cannot exceed 600 characters.').optional().default(''),
  targetUnitPriceMinor: z.number().int().min(0).nullable().optional().default(null),
});

export type RequestItemLineInput = z.infer<typeof requestItemLineSchema>;

export const customerMultiItemStep1Schema = z.object({
  category: z.enum(SOURCING_CATEGORIES),
  title: z.string().trim().max(180, 'Request title cannot exceed 180 characters.').optional().default(''),
  preferredCountry: z
    .union([z.literal(''), z.enum(SOURCING_COUNTRIES)])
    .optional()
    .default(''),
  description: z.string().trim().max(4000, 'Specifications cannot exceed 4,000 characters.').default(''),
  powerOrCapacity: z.string().trim().max(200).optional().default(''),
  modelOrPartNumber: z.string().trim().max(200).optional().default(''),
  materialOrFinish: z.string().trim().max(200).optional().default(''),
  customBranding: z.boolean().optional().default(false),
  items: z
    .array(requestItemLineSchema)
    .min(1, 'Add at least one product item to your sourcing brief.')
    .max(MAX_MANUAL_REQUEST_ITEMS, `Enter up to ${MAX_MANUAL_REQUEST_ITEMS} items manually, or switch to Upload Excel / CSV for larger lists.`),
});

export const customerSpreadsheetStep1Schema = z.object({
  category: z.enum(SOURCING_CATEGORIES),
  title: z
    .string()
    .trim()
    .min(3, 'Enter a brief title of at least 3 characters (e.g. Q2 Store Restock List).')
    .max(180, 'Brief title cannot exceed 180 characters.'),
  preferredCountry: z
    .union([z.literal(''), z.enum(SOURCING_COUNTRIES)])
    .optional()
    .default(''),
  estimatedItemCount: z
    .number()
    .int('Estimated item count must be a whole number.')
    .min(1, 'Estimated item count must be at least 1.')
    .max(100_000, 'Estimated item count is too large.')
    .nullable()
    .optional()
    .default(null),
  description: z.string().trim().max(4000, 'Specifications cannot exceed 4,000 characters.').default(''),
});

export const publicInquirySchema = z.object({
  source: z.enum(['quick_modal', 'contact_page']),
  fullName: z
    .string()
    .trim()
    .min(2, 'Please enter your full name.')
    .max(120, 'Name cannot exceed 120 characters.'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(200, 'Email cannot exceed 200 characters.'),
  phone: z.string().trim().max(40, 'Phone number is too long.').optional().default(''),
  category: z.string().trim().max(100).optional().default('General'),
  productName: z
    .string()
    .trim()
    .min(2, 'Please tell us what product or topic you are asking about.')
    .max(180, 'Product or topic cannot exceed 180 characters.'),
  quantityText: z.string().trim().max(120).optional().default(''),
  deliveryCity: z.string().trim().max(120).optional().default(''),
  preferredCountry: z
    .union([z.literal(''), z.enum(SOURCING_COUNTRIES)])
    .optional()
    .default(''),
  notes: z.string().trim().max(4000, 'Details cannot exceed 4,000 characters.').optional().default(''),
});

export type PublicInquiryInput = z.infer<typeof publicInquirySchema>;

export const supplierFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Enter the supplier company name.')
    .max(160, 'Supplier name cannot exceed 160 characters.'),
  country: z
    .string()
    .trim()
    .min(2, 'Select or enter the supplier country.')
    .max(80, 'Country name cannot exceed 80 characters.'),
  contactName: z.string().trim().max(120).optional().default(''),
  contactEmail: z
    .string()
    .trim()
    .refine((val) => !val || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val), 'Enter a valid supplier email.')
    .optional()
    .default(''),
  contactPhone: z.string().trim().max(40).optional().default(''),
  categories: z.array(z.string().trim().min(1)).default([]),
  internalNotes: z.string().trim().max(4000).optional().default(''),
  isActive: z.boolean().default(true),
});

export type SupplierFormInput = z.infer<typeof supplierFormSchema>;

export function buildSpecificationsJson(input: {
  preferredCountry?: string;
  powerOrCapacity?: string;
  modelOrPartNumber?: string;
  materialOrFinish?: string;
  customBranding?: boolean;
}): Record<string, string | boolean> {
  const specs: Record<string, string | boolean> = {};
  if (input.preferredCountry && input.preferredCountry.trim()) {
    specs.preferred_country = input.preferredCountry.trim();
  }
  if (input.powerOrCapacity && input.powerOrCapacity.trim()) {
    specs.power_or_capacity = input.powerOrCapacity.trim();
  }
  if (input.modelOrPartNumber && input.modelOrPartNumber.trim()) {
    specs.model_or_part_number = input.modelOrPartNumber.trim();
  }
  if (input.materialOrFinish && input.materialOrFinish.trim()) {
    specs.material_or_finish = input.materialOrFinish.trim();
  }
  if (input.customBranding) {
    specs.custom_branding = true;
  }
  return specs;
}

/**
 * Converts a user-typed whole or decimal major currency string (e.g. "25000" or "12.50")
 * into exact integer minor units (kobo / cents) without floating-point drift.
 */
export function parseMajorCurrencyToMinor(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return Number.NaN;
  }
  const [majorStr, fracStr = ''] = cleaned.split('.');
  const major = Number.parseInt(majorStr, 10);
  const minor = Number.parseInt(fracStr.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor)) {
    return Number.NaN;
  }
  const total = major * 100 + minor;
  return Number.isSafeInteger(total) ? total : Number.NaN;
}

export function formatMinorMoney(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString('en-US')}`;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatSpecLabel(key: string): string {
  const map: Record<string, string> = {
    preferred_country: 'Preferred sourcing country',
    power_or_capacity: 'Power or output capacity',
    model_or_part_number: 'Model or part number',
    material_or_finish: 'Material, size, or finish',
    custom_branding: 'Custom branding / private label',
    item_notes: 'Item specifications / notes',
    submission_mode: 'Submission format',
    spreadsheet_files: 'Attached spreadsheet(s)',
    detected_csv_rows: 'Detected CSV rows',
    reorder_from_order: 'Reordered from',
    converted_from_inquiry: 'Imported from website inquiry',
    original_quantity_text: 'Original quantity text',
  };
  return map[key] || key.replace(/_/g, ' ');
}

export function deriveMultiItemRequestTitle(
  customTitle: string,
  items: ReadonlyArray<{ itemName: string }>
): string {
  const cleanedCustom = customTitle.trim();
  if (cleanedCustom.length >= 3) {
    return cleanedCustom.slice(0, 180);
  }
  const first = items[0]?.itemName.trim() ?? '';
  if (!first) return '';
  if (items.length <= 1) {
    return first.slice(0, 180);
  }
  const restCount = items.length - 1;
  const suffix = ` + ${restCount} more item${restCount === 1 ? '' : 's'}`;
  const maxBase = Math.max(10, 180 - suffix.length);
  return `${first.slice(0, maxBase)}${suffix}`;
}

export function summarizeRequestItemsLabel(
  items?: ReadonlyArray<{ quantity: number; unit: string }> | null
): string {
  if (!items || items.length === 0) return 'See brief';
  if (items.length === 1) {
    const only = items[0];
    if (only.unit === 'spreadsheet list') {
      return 'Excel / CSV item list';
    }
    if (only.unit === 'items (spreadsheet)') {
      return `${only.quantity.toLocaleString('en-US')} ${only.quantity === 1 ? 'item' : 'items'} (Excel / CSV)`;
    }
    return `${only.quantity.toLocaleString('en-US')} ${only.unit}`;
  }
  const totalQty = items.reduce((sum, item) => sum + (Number.isFinite(item.quantity) ? item.quantity : 0), 0);
  return `${items.length} items (${totalQty.toLocaleString('en-US')} total)`;
}

export function normalizeRequestUnit(raw: string | null | undefined): RequestUnit {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (!cleaned) return 'units';
  if (cleaned === 'units' || cleaned === 'unit' || cleaned === 'ea' || cleaned === 'each') return 'units';
  if (cleaned === 'pieces' || cleaned === 'piece' || cleaned === 'pcs' || cleaned === 'pc') return 'pieces';
  if (
    cleaned === 'cartons' ||
    cleaned === 'carton' ||
    cleaned === 'ctn' ||
    cleaned === 'ctns' ||
    cleaned === 'box' ||
    cleaned === 'boxes' ||
    cleaned === 'case' ||
    cleaned === 'cases'
  ) {
    return 'cartons';
  }
  if (cleaned === 'sets' || cleaned === 'set' || cleaned === 'packs' || cleaned === 'pack') return 'sets';
  if (cleaned === 'machines' || cleaned === 'machine') return 'machines';
  if (cleaned === 'kg' || cleaned === 'kgs' || cleaned === 'kilogram' || cleaned === 'kilograms') return 'kg';
  return 'units';
}

export interface ParsedCsvRequestItem {
  itemName: string;
  quantity: number;
  unit: RequestUnit;
  notes: string;
  targetUnitPriceText: string;
  targetUnitPriceMinor: number | null;
}

export interface CsvRequestParseResult {
  items: ParsedCsvRequestItem[];
  totalDataRows: number;
  skippedRows: number;
  warnings: string[];
}

export function buildSampleRequestCsv(): string {
  const rows = [
    ['Product Name', 'Quantity', 'Unit', 'Specifications', 'Target Unit Price', 'Notes'],
    [
      '5kVA Hybrid Solar Inverter',
      '10',
      'units',
      '48V MPPT, pure sine wave, 2-year warranty',
      '380000',
      'Prefer verified factory in China or India',
    ],
    [
      '48V 200Ah LiFePO4 Battery',
      '20',
      'units',
      'Rack-mount lithium battery with BMS',
      '920000',
      'Include cycle test datasheet',
    ],
    [
      '550W Monocrystalline Solar Panel',
      '60',
      'pieces',
      'Tier-1 half-cut cell, aluminum frame',
      '115000',
      'Palletized for sea freight to Lagos',
    ],
  ];

  const escapeCsvCell = (value: string): string => {
    if (/[",\r\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  };

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
}

function splitCsvRecords(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      records.push(row);
    }
  }

  return records;
}

export function parseRequestItemsCsv(csvText: string): CsvRequestParseResult {
  const records = splitCsvRecords(csvText);
  if (records.length === 0) {
    return {
      items: [],
      totalDataRows: 0,
      skippedRows: 0,
      warnings: ['This CSV file appears to be empty.'],
    };
  }

  const normalizeHeader = (value: string) =>
    value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const headerCandidates = records[0].map(normalizeHeader);
  const findCol = (aliases: readonly string[]): number =>
    headerCandidates.findIndex((h) => aliases.some((alias) => h === alias || h.includes(alias)));

  const nameCol = findCol(['product name', 'item name', 'product', 'item', 'description', 'sku name', 'name']);
  const qtyCol = findCol(['quantity', 'qty', 'count', 'order qty', 'volume']);
  const unitCol = findCol(['unit', 'uom', 'pack unit', 'measure']);
  const specCol = findCol(['specifications', 'specification', 'specs', 'spec', 'details', 'model', 'size']);
  const priceCol = findCol(['target unit price', 'target budget', 'unit price', 'target price', 'budget', 'price']);
  const notesCol = findCol(['notes', 'note', 'remarks', 'comment', 'comments']);

  const hasHeader = nameCol !== -1 || qtyCol !== -1;
  const dataRows = hasHeader ? records.slice(1) : records;
  const resolvedNameCol = hasHeader ? (nameCol !== -1 ? nameCol : 0) : 0;
  const resolvedQtyCol = hasHeader ? (qtyCol !== -1 ? qtyCol : 1) : 1;
  const resolvedUnitCol = hasHeader ? unitCol : 2;
  const resolvedSpecCol = hasHeader ? specCol : 3;
  const resolvedPriceCol = hasHeader ? priceCol : 4;
  const resolvedNotesCol = hasHeader ? notesCol : 5;

  const items: ParsedCsvRequestItem[] = [];
  let skippedRows = 0;

  for (const row of dataRows) {
    const rawName = (row[resolvedNameCol] ?? '').trim();
    if (rawName.length < 2) {
      skippedRows += 1;
      continue;
    }

    const rawQtyCell = (row[resolvedQtyCol] ?? '').replace(/,/g, '').trim();
    const qtyMatch = rawQtyCell.match(/\d+/);
    const parsedQty = qtyMatch ? Number.parseInt(qtyMatch[0], 10) : 1;
    const quantity = Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= 100_000_000 ? parsedQty : 1;

    const unit = normalizeRequestUnit(resolvedUnitCol >= 0 ? row[resolvedUnitCol] : 'units');

    const specPart = resolvedSpecCol >= 0 ? (row[resolvedSpecCol] ?? '').trim() : '';
    const notePart = resolvedNotesCol >= 0 ? (row[resolvedNotesCol] ?? '').trim() : '';
    const combinedNotes = [specPart, notePart].filter(Boolean).join(' | ').slice(0, 600);

    const rawPriceCell =
      resolvedPriceCol >= 0
        ? (row[resolvedPriceCol] ?? '').replace(/(ngn|usd|₦|\$|,|\s)/gi, '').trim()
        : '';
    const parsedPriceMinor = rawPriceCell ? parseMajorCurrencyToMinor(rawPriceCell) : null;
    const validPriceMinor =
      parsedPriceMinor !== null && !Number.isNaN(parsedPriceMinor) ? parsedPriceMinor : null;

    items.push({
      itemName: rawName.slice(0, 180),
      quantity,
      unit,
      notes: combinedNotes,
      targetUnitPriceText: validPriceMinor !== null ? rawPriceCell : '',
      targetUnitPriceMinor: validPriceMinor,
    });
  }

  const warnings: string[] = [];
  if (items.length === 0) {
    warnings.push(
      'Could not detect structured item columns automatically. Your CSV will still be attached privately for our sourcing team.'
    );
  } else if (skippedRows > 0) {
    warnings.push(`${skippedRows} incomplete row${skippedRows === 1 ? '' : 's'} skipped during preview.`);
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedRows,
    warnings,
  };
}

export function getCategorySpecHints(category: string): {
  showPowerOrCapacity: boolean;
  showModelOrPartNumber: boolean;
  showMaterialOrFinish: boolean;
  showCustomBranding: boolean;
  powerPlaceholder: string;
  modelPlaceholder: string;
  materialPlaceholder: string;
} {
  if (
    category === 'Heavy-Duty Machines' ||
    category === 'Construction Equipment' ||
    category === 'Solar & Power'
  ) {
    return {
      showPowerOrCapacity: true,
      showModelOrPartNumber: true,
      showMaterialOrFinish: false,
      showCustomBranding: false,
      powerPlaceholder:
        category === 'Solar & Power'
          ? 'e.g. 5kVA hybrid inverter, 48V 200Ah lithium battery'
          : 'e.g. 3-phase 380V, 2 tons/day output capacity',
      modelPlaceholder: 'e.g. Machine model code or reference link (optional)',
      materialPlaceholder: '',
    };
  }

  if (category === 'Car Spare Parts' || category === 'Gadget Stores') {
    return {
      showPowerOrCapacity: false,
      showModelOrPartNumber: true,
      showMaterialOrFinish: true,
      showCustomBranding: category === 'Gadget Stores',
      powerPlaceholder: '',
      modelPlaceholder:
        category === 'Car Spare Parts'
          ? 'e.g. OEM part number, vehicle make, model, and year'
          : 'e.g. Device compatibility, storage, or chipset spec',
      materialPlaceholder: 'e.g. Colour mix, retail box packaging, warranty notes',
    };
  }

  return {
    showPowerOrCapacity: false,
    showModelOrPartNumber: false,
    showMaterialOrFinish: true,
    showCustomBranding: true,
    powerPlaceholder: '',
    modelPlaceholder: '',
    materialPlaceholder:
      category === 'Fashion'
        ? 'e.g. 240gsm cotton, size breakdown (S to XXL), colourways'
        : category === 'Fast-Moving Consumer Goods (FMCG)'
        ? 'e.g. Pack weight, shelf-life requirement, units per carton'
        : 'e.g. Volume, dimensions, material grade, and colour',
  };
}
