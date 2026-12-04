import { describe, it, expect } from 'vitest';
import { calculateServiceFee, formatNaira } from '../src/lib/pricing.ts';

describe('calculateServiceFee (guide.md Section 7)', () => {
  const cases: Array<[number, number]> = [
    [0, 10_000],
    [50_000, 10_000],
    [100_000, 10_000],
    [100_001, 25_000],
    [1_000_000, 25_000],
    [1_000_001, 50_000],
    [3_000_000, 50_000],
    [3_000_001, 100_000],
    [5_000_000, 100_000],
    [5_000_001, 150_000],
    [10_000_000, 150_000],
    [10_000_001, 200_000],
    [50_000_000, 200_000],
    [50_000_001, 250_000],
    [100_000_000, 250_000],
    [100_000_001, 300_000],
    [150_000_000, 300_000],
    [150_000_001, 400_000],
    [250_000_000, 400_000],
  ];

  it.each(cases)('returns exact integer Naira and kobo fee for NGN %i', (value, expectedFee) => {
    const result = calculateServiceFee(value);
    expect(result.kind).toBe('fixed');
    if (result.kind === 'fixed') {
      expect(result.feeNaira).toBe(expectedFee);
      expect(result.feeKobo).toBe(expectedFee * 100);
      expect(Number.isInteger(result.feeKobo)).toBe(true);
    }
  });

  it('returns custom for product values above NGN 250,000,000', () => {
    expect(calculateServiceFee(250_000_001).kind).toBe('custom');
    expect(calculateServiceFee(500_000_000).kind).toBe('custom');
  });

  it('formats Naira cleanly without decimals', () => {
    expect(formatNaira(2_500_000)).toBe('NGN 2,500,000');
  });
});
