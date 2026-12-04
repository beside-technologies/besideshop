import type { PricingTierRow } from './database.types.ts';

export interface ServiceFeeTier {
  minValueNaira?: number;
  maxValueNaira: number | null;
  feeNaira: number | null;
  label: string;
}

export const SERVICE_FEE_TIERS: ServiceFeeTier[] = [
  { minValueNaira: 0, maxValueNaira: 100_000, feeNaira: 10_000, label: 'Up to NGN 100,000' },
  { minValueNaira: 100_001, maxValueNaira: 1_000_000, feeNaira: 25_000, label: 'NGN 100,001 to NGN 1,000,000' },
  { minValueNaira: 1_000_001, maxValueNaira: 3_000_000, feeNaira: 50_000, label: 'NGN 1,000,001 to NGN 3,000,000' },
  { minValueNaira: 3_000_001, maxValueNaira: 5_000_000, feeNaira: 100_000, label: 'NGN 3,000,001 to NGN 5,000,000' },
  { minValueNaira: 5_000_001, maxValueNaira: 10_000_000, feeNaira: 150_000, label: 'NGN 5,000,001 to NGN 10,000,000' },
  { minValueNaira: 10_000_001, maxValueNaira: 50_000_000, feeNaira: 200_000, label: 'NGN 10,000,001 to NGN 50,000,000' },
  { minValueNaira: 50_000_001, maxValueNaira: 100_000_000, feeNaira: 250_000, label: 'NGN 50,000,001 to NGN 100,000,000' },
  { minValueNaira: 100_000_001, maxValueNaira: 150_000_000, feeNaira: 300_000, label: 'NGN 100,000,001 to NGN 150,000,000' },
  { minValueNaira: 150_000_001, maxValueNaira: 250_000_000, feeNaira: 400_000, label: 'NGN 150,000,001 to NGN 250,000,000' },
  { minValueNaira: 250_000_001, maxValueNaira: null, feeNaira: null, label: 'Above NGN 250,000,000' },
];

export type ServiceFeeResult =
  | { kind: 'fixed'; feeNaira: number; feeKobo: number; tierLabel: string }
  | { kind: 'custom'; tierLabel: string };

export function nairaToKobo(amountNaira: number): number {
  return Math.max(0, Math.round(amountNaira)) * 100;
}

export function koboToNaira(amountMinor: number): number {
  return Math.max(0, Math.round(amountMinor / 100));
}

export function mapPricingTierRowsToTiers(rows: PricingTierRow[]): ServiceFeeTier[] {
  return [...rows]
    .filter((row) => row.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((row) => ({
      minValueNaira: koboToNaira(row.min_value_minor),
      maxValueNaira: row.max_value_minor !== null ? koboToNaira(row.max_value_minor) : null,
      feeNaira: row.is_custom || row.fee_minor === null ? null : koboToNaira(row.fee_minor),
      label: row.label,
    }));
}

/**
 * Computes the BesideShop sourcing service fee from integer product value in Naira
 * against a supplied tier schedule (live Postgres tiers or built-in fallback).
 * Freight and customs duty are never guessed as percentages; they are confirmed per quote.
 */
export function calculateServiceFeeWithTiers(
  productValueNaira: number,
  tiers: ServiceFeeTier[]
): ServiceFeeResult {
  const safeValue = Math.max(0, Math.floor(productValueNaira));
  const activeTiers = tiers.length > 0 ? tiers : SERVICE_FEE_TIERS;

  for (const tier of activeTiers) {
    if (tier.maxValueNaira !== null && safeValue <= tier.maxValueNaira) {
      if (tier.feeNaira !== null) {
        return {
          kind: 'fixed',
          feeNaira: tier.feeNaira,
          feeKobo: nairaToKobo(tier.feeNaira),
          tierLabel: tier.label,
        };
      }
      return {
        kind: 'custom',
        tierLabel: tier.label,
      };
    }
  }

  const openEnded = activeTiers.find((t) => t.maxValueNaira === null);
  if (openEnded && openEnded.feeNaira !== null) {
    return {
      kind: 'fixed',
      feeNaira: openEnded.feeNaira,
      feeKobo: nairaToKobo(openEnded.feeNaira),
      tierLabel: openEnded.label,
    };
  }

  return {
    kind: 'custom',
    tierLabel: openEnded?.label ?? 'Above NGN 250,000,000',
  };
}

export function calculateServiceFee(productValueNaira: number): ServiceFeeResult {
  return calculateServiceFeeWithTiers(productValueNaira, SERVICE_FEE_TIERS);
}

export function formatNaira(amountNaira: number): string {
  return `NGN ${Math.floor(amountNaira).toLocaleString('en-NG')}`;
}
