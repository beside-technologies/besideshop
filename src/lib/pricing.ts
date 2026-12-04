export interface ServiceFeeTier {
  maxValueNaira: number | null;
  feeNaira: number | null;
  label: string;
}

export const SERVICE_FEE_TIERS: ServiceFeeTier[] = [
  { maxValueNaira: 100_000, feeNaira: 10_000, label: 'Up to NGN 100,000' },
  { maxValueNaira: 1_000_000, feeNaira: 25_000, label: 'NGN 100,001 to NGN 1,000,000' },
  { maxValueNaira: 3_000_000, feeNaira: 50_000, label: 'NGN 1,000,001 to NGN 3,000,000' },
  { maxValueNaira: 5_000_000, feeNaira: 100_000, label: 'NGN 3,000,001 to NGN 5,000,000' },
  { maxValueNaira: 10_000_000, feeNaira: 150_000, label: 'NGN 5,000,001 to NGN 10,000,000' },
  { maxValueNaira: 50_000_000, feeNaira: 200_000, label: 'NGN 10,000,001 to NGN 50,000,000' },
  { maxValueNaira: 100_000_000, feeNaira: 250_000, label: 'NGN 50,000,001 to NGN 100,000,000' },
  { maxValueNaira: 150_000_000, feeNaira: 300_000, label: 'NGN 100,000,001 to NGN 150,000,000' },
  { maxValueNaira: 250_000_000, feeNaira: 400_000, label: 'NGN 150,000,001 to NGN 250,000,000' },
  { maxValueNaira: null, feeNaira: null, label: 'Above NGN 250,000,000' },
];

export type ServiceFeeResult =
  | { kind: 'fixed'; feeNaira: number; feeKobo: number; tierLabel: string }
  | { kind: 'custom'; tierLabel: string };

/**
 * Computes the BesideShop sourcing service fee from integer product value in Naira.
 * Freight and customs duty are never guessed as percentages; they are confirmed per quote.
 */
export function calculateServiceFee(productValueNaira: number): ServiceFeeResult {
  const safeValue = Math.max(0, Math.floor(productValueNaira));

  for (const tier of SERVICE_FEE_TIERS) {
    if (tier.maxValueNaira !== null && tier.feeNaira !== null && safeValue <= tier.maxValueNaira) {
      return {
        kind: 'fixed',
        feeNaira: tier.feeNaira,
        feeKobo: tier.feeNaira * 100,
        tierLabel: tier.label,
      };
    }
  }

  return {
    kind: 'custom',
    tierLabel: 'Above NGN 250,000,000',
  };
}

export function formatNaira(amountNaira: number): string {
  return `NGN ${Math.floor(amountNaira).toLocaleString('en-NG')}`;
}
