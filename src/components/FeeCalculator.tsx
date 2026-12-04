import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import {
  calculateServiceFeeWithTiers,
  formatNaira,
  mapPricingTierRowsToTiers,
  SERVICE_FEE_TIERS,
} from '../lib/pricing.ts';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber.ts';
import { getSupabaseClient } from '../lib/supabase.ts';
import type { PricingTierRow } from '../lib/database.types.ts';

interface FeeCalculatorProps {
  headingAs?: 'h1' | 'h2';
}

export const FeeCalculator: React.FC<FeeCalculatorProps> = ({ headingAs = 'h2' }) => {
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

  const handleNumberInputChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    setInputText(digitsOnly);
    const parsed = digitsOnly ? parseInt(digitsOnly, 10) : 0;
    setProductValue(parsed);
  };

  const handleSliderChange = (val: number) => {
    setProductValue(val);
    setInputText(String(val));
  };

  const handlePreset = (val: number) => {
    setProductValue(val);
    setInputText(String(val));
  };

  const sliderValue = Math.min(productValue, 50_000_000);

  return (
    <section id="calculator" className="py-16 md:py-24 bg-bg border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center space-y-3 mb-12">
          <HeadingTag className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            BesideShop service fee calculator
          </HeadingTag>
          <p className="text-base sm:text-lg text-ink-muted">
            Our sourcing service fee follows published product value tiers in Nigerian Naira. Freight and customs duty are quoted separately using actual weight, volume, and tariff code.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Controls Column */}
          <div className="lg:col-span-6 bg-surface-soft rounded-xl p-6 sm:p-8 border border-line space-y-6">
            <div className="space-y-2">
              <label htmlFor="product-value-input" className="text-sm font-bold text-ink block">
                Product value (NGN)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-ink-muted">
                  NGN
                </span>
                <input
                  id="product-value-input"
                  type="text"
                  inputMode="numeric"
                  value={inputText ? Number(inputText).toLocaleString('en-NG') : ''}
                  onChange={(e) => handleNumberInputChange(e.target.value)}
                  placeholder="Enter product value in Naira"
                  className="w-full pl-14 pr-4 py-3 text-base font-mono font-bold tabular-nums rounded-xl border border-line-strong bg-surface text-ink"
                />
              </div>
              <p className="text-xs text-ink-muted">
                Enter any amount, including orders above NGN 50,000,000 or NGN 250,000,000.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs text-ink-muted font-medium">
                <span>Quick slider (up to NGN 50M)</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {formatNaira(animatedProductValue)}
                </span>
              </div>
              <input
                type="range"
                aria-label="Product value slider in Naira"
                min={50_000}
                max={50_000_000}
                step={50_000}
                value={sliderValue}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                className="w-full h-2 bg-surface-subtle rounded-xl appearance-none cursor-pointer accent-brand"
              />
              <div className="flex justify-between text-xs text-ink-muted font-mono">
                <span>50k</span>
                <span>10M</span>
                <span>25M</span>
                <span>50M+</span>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-ink-muted block">Quick presets</span>
              <div className="flex flex-wrap gap-2">
                {[100_000, 1_000_000, 3_000_000, 10_000_000, 50_000_000, 260_000_000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handlePreset(preset)}
                    className={`px-3 py-2 min-h-[40px] rounded-xl text-xs font-mono font-semibold border transition-colors ${
                      productValue === preset
                        ? 'bg-brand text-brand-ink border-brand'
                        : 'bg-surface border-line text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    {formatNaira(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 bg-surface rounded-xl border border-line text-xs text-ink-muted flex items-start gap-3">
              <Info className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                This calculator shows the BesideShop service fee only. We do not guess freight or customs duty as a percentage of product value. Freight depends on actual weight and volume, and duty depends on the product tariff code confirmed with our clearing partner.
              </p>
            </div>
          </div>

          {/* Result & Schedule Column */}
          <div className="lg:col-span-6 space-y-6">
            <div className="bg-inverse-bg text-inverse-ink rounded-xl p-6 sm:p-8 border border-inverse-border space-y-5">
              <div className="space-y-1">
                <span className="text-xs font-mono uppercase tracking-wider text-inverse-accent block font-semibold">
                  BesideShop service fee
                </span>
                <div
                  aria-live="polite"
                  className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-inverse-ink"
                >
                  {feeResult.kind === 'fixed' ? formatNaira(animatedFeeNaira) : 'Custom quote'}
                </div>
                <p className="text-xs text-inverse-muted font-mono">
                  Tier: {feeResult.tierLabel}
                </p>
              </div>

              <div className="pt-4 border-t border-inverse-border space-y-2.5 text-sm">
                <div className="flex justify-between gap-4 text-inverse-muted">
                  <span>Entered product value</span>
                  <span className="font-mono font-semibold text-inverse-ink whitespace-nowrap tabular-nums">
                    {formatNaira(animatedProductValue)}
                  </span>
                </div>
                <div className="flex justify-between gap-4 text-inverse-muted">
                  <span>Service fee</span>
                  <span className="font-mono font-semibold text-inverse-accent whitespace-nowrap tabular-nums">
                    {feeResult.kind === 'fixed' ? formatNaira(animatedFeeNaira) : 'Quoted per order'}
                  </span>
                </div>
                <div className="flex justify-between gap-4 text-inverse-muted text-xs pt-2 border-t border-inverse-border">
                  <span>International freight (air or sea)</span>
                  <span className="font-mono text-right">Quoted by weight & volume</span>
                </div>
                <div className="flex justify-between gap-4 text-inverse-muted text-xs">
                  <span>Customs duty and local delivery</span>
                  <span className="font-mono text-right">Quoted by tariff code & city</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-soft rounded-xl border border-line p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">Full service fee schedule</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {activeTiers.map((tier) => (
                  <div
                    key={tier.label}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
                      feeResult.tierLabel === tier.label
                        ? 'bg-brand text-brand-ink border-brand font-semibold'
                        : 'bg-surface text-ink border-line'
                    }`}
                  >
                    <span className="leading-snug">{tier.label}</span>
                    <span className="font-mono whitespace-nowrap flex-shrink-0 tabular-nums">
                      {tier.feeNaira !== null ? formatNaira(tier.feeNaira) : 'Custom'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
