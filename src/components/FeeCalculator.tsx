import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import {
  calculateServiceFeeWithTiers,
  formatNaira,
  mapPricingTierRowsToTiers,
  SERVICE_FEE_TIERS,
  type ServiceFeeTier,
} from '../lib/pricing.ts';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber.ts';
import { getSupabaseClient } from '../lib/supabase.ts';
import { Button } from './ui/Button.tsx';
import type { PricingTierRow } from '../lib/database.types.ts';

interface FeeCalculatorProps {
  headingAs?: 'h1' | 'h2';
  onStartRequest?: (preset?: string) => void;
}

// Piecewise anchor stops (slider 0..1000 -> Naira 50k..260M) so every tier gets smooth control
const SLIDER_STOPS: Array<{ pos: number; val: number; step: number }> = [
  { pos: 0, val: 50_000, step: 25_000 },
  { pos: 250, val: 1_000_000, step: 25_000 },
  { pos: 500, val: 10_000_000, step: 250_000 },
  { pos: 750, val: 50_000_000, step: 1_000_000 },
  { pos: 1000, val: 260_000_000, step: 5_000_000 },
];

function sliderPosToNaira(pos: number): number {
  const clamped = Math.max(0, Math.min(1000, pos));
  for (let i = 0; i < SLIDER_STOPS.length - 1; i++) {
    const a = SLIDER_STOPS[i];
    const b = SLIDER_STOPS[i + 1];
    if (clamped <= b.pos) {
      const ratio = (clamped - a.pos) / (b.pos - a.pos);
      const raw = a.val + ratio * (b.val - a.val);
      return Math.round(raw / b.step) * b.step;
    }
  }
  return SLIDER_STOPS[SLIDER_STOPS.length - 1].val;
}

function nairaToSliderPos(val: number): number {
  if (val <= SLIDER_STOPS[0].val) return 0;
  const last = SLIDER_STOPS[SLIDER_STOPS.length - 1];
  if (val >= last.val) return 1000;
  for (let i = 0; i < SLIDER_STOPS.length - 1; i++) {
    const a = SLIDER_STOPS[i];
    const b = SLIDER_STOPS[i + 1];
    if (val <= b.val) {
      const ratio = (val - a.val) / (b.val - a.val);
      return Math.round(a.pos + ratio * (b.pos - a.pos));
    }
  }
  return 1000;
}

function formatCompactRange(tier: ServiceFeeTier): string {
  const short = (n: number): string => {
    if (n >= 1_000_000) {
      const m = n / 1_000_000;
      return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
    }
    if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
    return String(n);
  };

  if (tier.maxValueNaira === null) {
    const minVal = tier.minValueNaira ? Math.max(0, tier.minValueNaira - 1) : 250_000_000;
    return `Above ${short(minVal)}`;
  }
  if (!tier.minValueNaira || tier.minValueNaira <= 1) {
    return `Up to ${short(tier.maxValueNaira)}`;
  }
  const cleanFloor = tier.minValueNaira > 1 ? tier.minValueNaira - 1 : 0;
  return `${short(cleanFloor)} to ${short(tier.maxValueNaira)}`;
}

function representativeValueForTier(tier: ServiceFeeTier): number {
  if (tier.maxValueNaira === null) {
    return (tier.minValueNaira ?? 250_000_001) + 9_999_999;
  }
  if (!tier.minValueNaira || tier.minValueNaira <= 1) {
    return tier.maxValueNaira;
  }
  return Math.round(((tier.minValueNaira + tier.maxValueNaira) / 2) / 50_000) * 50_000;
}

const PRESET_AMOUNTS: Array<{ value: number; label: string }> = [
  { value: 100_000, label: '100k' },
  { value: 1_000_000, label: '1M' },
  { value: 2_500_000, label: '2.5M' },
  { value: 10_000_000, label: '10M' },
  { value: 50_000_000, label: '50M' },
  { value: 150_000_000, label: '150M' },
  { value: 260_000_000, label: '250M+' },
];

export const FeeCalculator: React.FC<FeeCalculatorProps> = ({
  headingAs = 'h2',
  onStartRequest,
}) => {
  const [productValue, setProductValue] = useState<number>(2_500_000);
  const [inputText, setInputText] = useState<string>('2500000');
  const HeadingTag = headingAs;

  const liveTiersQuery = useQuery<PricingTierRow[]>({
    queryKey: ['public-pricing-tiers'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return [];
      const { data, error } = await supabase
        .from('pricing_tiers')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) return [];
      return (data as PricingTierRow[]) ?? [];
    },
    staleTime: 60_000,
  });

  const activeTiers = useMemo(() => {
    const mapped = liveTiersQuery.data ? mapPricingTierRowsToTiers(liveTiersQuery.data) : [];
    return mapped.length > 0 ? mapped : SERVICE_FEE_TIERS;
  }, [liveTiersQuery.data]);

  const feeResult = calculateServiceFeeWithTiers(productValue, activeTiers);
  const animatedProductValue = useAnimatedNumber(productValue, 220);
  const animatedFeeNaira = useAnimatedNumber(
    feeResult.kind === 'fixed' ? feeResult.feeNaira : 0,
    220
  );

  const sliderPos = nairaToSliderPos(productValue);
  const sliderPercent = (sliderPos / 1000) * 100;

  const effectiveRateLabel = useMemo(() => {
    if (feeResult.kind !== 'fixed' || productValue <= 0) return null;
    const pct = (feeResult.feeNaira / productValue) * 100;
    if (pct < 0.05) return 'Under 0.05% of product value';
    return `${pct.toFixed(pct >= 1 ? 1 : 2)}% of product value`;
  }, [feeResult, productValue]);

  const handleNumberInputChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    setInputText(digitsOnly);
    const parsed = digitsOnly ? parseInt(digitsOnly, 10) : 0;
    setProductValue(parsed);
  };

  const setAmount = (val: number) => {
    setProductValue(val);
    setInputText(String(val));
  };

  return (
    <section id="calculator" className="py-10 md:py-14 bg-bg border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Compact Section Header */}
        <div className="max-w-3xl mx-auto text-center space-y-2">
          <HeadingTag className="text-2xl sm:text-3xl lg:text-4xl font-bold text-ink tracking-tight">
            Transparent flat-tier service fees
          </HeadingTag>
          <p className="text-sm sm:text-base text-ink-muted">
            Know your exact BesideShop service fee upfront in Naira. No hidden percentage markups; freight and customs duty are quoted strictly on actual weight, volume, and tariff code.
          </p>
        </div>

        {/* Unified Wise/Stripe 2-Column Calculator Card (equal height, adaptive light/dark, zero black block) */}
        <div className="rounded-2xl border border-line-strong bg-surface shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
            {/* Left Half: Dual Input + Smooth Logarithmic Slider + Quick Presets */}
            <div className="md:col-span-6 p-5 sm:p-7 border-b md:border-b-0 md:border-r border-line flex flex-col justify-between gap-5">
              <div className="space-y-5">
                {/* Direct Numeric Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="product-value-input"
                      className="text-xs sm:text-sm font-bold text-ink"
                    >
                      Estimated product value (NGN)
                    </label>
                    <span className="text-[11px] text-ink-muted">Type any exact amount</span>
                  </div>

                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-accent">
                      NGN
                    </span>
                    <input
                      id="product-value-input"
                      type="text"
                      inputMode="numeric"
                      value={inputText ? Number(inputText).toLocaleString('en-NG') : ''}
                      onChange={(e) => handleNumberInputChange(e.target.value)}
                      placeholder="2,500,000"
                      className="w-full pl-14 pr-4 py-3 text-lg sm:text-xl font-mono font-bold tabular-nums rounded-xl border border-line-strong bg-surface-soft text-ink"
                    />
                  </div>
                </div>

                {/* Piecewise Smooth Slider across ALL 10 Tiers (50k -> 250M+) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>Slide across all published tiers</span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {formatNaira(animatedProductValue)}
                    </span>
                  </div>

                  <div className="relative flex items-center h-6">
                    <div className="w-full h-2 rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand transition-[width] duration-75"
                        style={{ width: `${sliderPercent}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Product value slider in Naira"
                      min={0}
                      max={1000}
                      step={5}
                      value={sliderPos}
                      onChange={(e) => setAmount(sliderPosToNaira(Number(e.target.value)))}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-surface border-[3px] border-brand shadow-md"
                      style={{ left: `${sliderPercent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
                    <span>50k</span>
                    <span>1M</span>
                    <span>10M</span>
                    <span>50M</span>
                    <span>250M+</span>
                  </div>
                </div>

                {/* Compact Quick Amount Pills */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-ink-muted block">
                    Quick amounts
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_AMOUNTS.map((preset) => {
                      const isActive = productValue === preset.value;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setAmount(preset.value)}
                          className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-mono font-bold border transition-colors ${
                            isActive
                              ? 'bg-brand text-brand-ink border-brand'
                              : 'bg-surface-soft border-line text-ink hover:bg-surface-subtle'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <p className="text-xs text-ink-muted leading-relaxed pt-3 border-t border-line">
                Freight and Nigerian customs clearing are never guessed as flat percentages. We quote them separately using your actual cargo weight, volume, and confirmed tariff code.
              </p>
            </div>

            {/* Right Half: Wise-Style Transparent Breakdown & Effective Rate Proof */}
            <div className="md:col-span-6 p-5 sm:p-7 bg-surface-soft flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-accent block">
                      Flat BesideShop Service Fee
                    </span>
                    <div
                      aria-live="polite"
                      className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-ink tracking-tight"
                    >
                      {feeResult.kind === 'fixed' ? formatNaira(animatedFeeNaira) : 'Custom quote'}
                    </div>
                  </div>

                  {effectiveRateLabel ? (
                    <span className="px-2.5 py-1 rounded-full status-success border font-mono text-[11px] font-bold">
                      {effectiveRateLabel}
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full status-info border font-mono text-[11px] font-bold">
                      Enterprise tier
                    </span>
                  )}
                </div>

                <div className="text-xs text-ink-muted">
                  Active bracket: <span className="font-semibold text-ink">{feeResult.tierLabel}</span>
                </div>

                {/* Wise-style Connected Cost Breakdown Ladder */}
                <div className="relative pl-4 border-l-2 border-line-strong space-y-2.5 text-xs sm:text-sm py-0.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-ink-muted">Product cost (to supplier)</span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {formatNaira(animatedProductValue)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-ink font-semibold">+ BesideShop service fee</span>
                    <span className="font-mono font-bold text-accent tabular-nums">
                      {feeResult.kind === 'fixed' ? formatNaira(animatedFeeNaira) : 'Custom quote'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 text-xs pt-2 border-t border-line">
                    <span className="text-ink-muted">+ International freight (air or sea)</span>
                    <span className="font-mono text-ink-muted text-right">
                      By weight & volume
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-ink-muted">+ Customs duty & door delivery</span>
                    <span className="font-mono text-ink-muted text-right">
                      By tariff code & city
                    </span>
                  </div>
                </div>
              </div>

              {onStartRequest && (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="primary"
                    className="min-h-[44px]"
                    onClick={() => onStartRequest()}
                  >
                    <span>Get an exact written quote</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <span className="text-[11px] text-ink-muted">
                    Zero fee until you accept
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Clickable 10-Tier Published Schedule Strip (click any tier to preview instantly) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <h3 className="font-bold text-ink">Published fee tiers (click any tier to preview)</h3>
            <span className="text-ink-muted hidden sm:inline">
              Synced live with BesideShop schedule
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {activeTiers.map((tier) => {
              const isSelected = feeResult.tierLabel === tier.label;
              return (
                <button
                  key={tier.label}
                  type="button"
                  onClick={() => setAmount(representativeValueForTier(tier))}
                  className={`px-3 py-2 rounded-xl border text-left transition-colors ${
                    isSelected
                      ? 'bg-brand text-brand-ink border-brand shadow-sm'
                      : 'bg-surface hover:bg-surface-soft text-ink border-line'
                  }`}
                >
                  <div
                    className={`text-[10px] font-medium truncate ${
                      isSelected ? 'text-brand-ink/80' : 'text-ink-muted'
                    }`}
                  >
                    {formatCompactRange(tier)}
                  </div>
                  <div
                    className={`font-mono text-xs font-bold tabular-nums mt-0.5 ${
                      isSelected ? 'text-[#31FFFF]' : 'text-ink'
                    }`}
                  >
                    {tier.feeNaira !== null ? formatNaira(tier.feeNaira) : 'Custom'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
