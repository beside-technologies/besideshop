import { z } from 'zod';
import { SOURCING_CATEGORIES, SOURCING_COUNTRIES } from './sourcing.ts';
import type { PublicInquiryStatus, RequestStatus } from './database.types.ts';
import type { StatusTone } from '../components/ui/StatusBadge.tsx';

export const REQUEST_UNITS = ['units', 'pieces', 'cartons', 'sets', 'machines', 'kg'] as const;
export const REQUEST_CURRENCIES = ['NGN', 'USD'] as const;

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
  };
  return map[key] || key.replace(/_/g, ' ');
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
        : 'e.g. Volume, dimensions, material grade, and colour',
  };
}
