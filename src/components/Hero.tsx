import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Button } from './ui/Button.tsx';
import { GoodsArtId, GoodsIllustration } from './illustrations/BesideIllustrations.tsx';

interface HeroProps {
  onStartRequest: () => void;
}

const HERO_TILES: { id: GoodsArtId; label: string; delay: string }[] = [
  { id: 'cosmetic-jar', label: 'Packaging jars', delay: '0s' },
  { id: 'custom-box', label: 'Custom cartons', delay: '0.1s' },
  { id: 'earbuds', label: 'Tech accessories', delay: '0.2s' },
  { id: 't-shirt', label: 'Branded apparel', delay: '0.3s' },
  { id: 'mug', label: 'Merchandise', delay: '0.4s' },
  { id: 'notebook', label: 'Corporate kits', delay: '0.5s' },
];

export const Hero: React.FC<HeroProps> = ({ onStartRequest }) => {
  return (
    <section id="top" className="py-12 sm:py-16 lg:py-20 bg-bg border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Column: Immediate above-the-fold paint */}
          <div className="lg:col-span-7 space-y-6 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">
              BesideShop by BesideBanq
            </p>

            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold text-ink tracking-tight leading-[1.1]">
              Tell us what you need.
              <br className="hidden sm:inline" /> We help you get it here.
            </h1>

            <p className="text-base sm:text-lg text-ink-muted max-w-2xl leading-relaxed">
              Managed sourcing for Nigerian businesses and individuals, from request to delivery. We work with international suppliers to quote clearly, check your goods before dispatch, and deliver straight to your door.
            </p>

            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm text-ink font-medium pt-1">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-xl bg-tint border border-line flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                </span>
                <span>One team from request to delivery</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-xl bg-tint border border-line flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                </span>
                <span>Quotes marked fixed or estimated</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-xl bg-tint border border-line flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                </span>
                <span>Sample and photo checks before dispatch</span>
              </li>
            </ul>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <Button variant="primary" className="px-6 py-3 min-h-[48px] text-base" onClick={onStartRequest}>
                <span>Start a request</span>
                <ArrowRight className="w-4 h-4" />
              </Button>

              <a
                href="#services"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl text-base font-bold bg-surface hover:bg-surface-subtle text-ink border border-line-strong transition-colors"
              >
                See what you can buy
              </a>
            </div>
          </div>

          {/* Right Column: Ported 6-tile geometric goods art grid */}
          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-3 gap-3" aria-hidden="true">
              {HERO_TILES.map((tile) => (
                <div
                  key={tile.id}
                  style={{ '--d': tile.delay } as React.CSSProperties}
                  className="bs-anim-rise bg-surface-soft border border-line rounded-xl px-2 py-3 sm:py-4 flex flex-col items-center justify-center"
                >
                  <GoodsIllustration
                    id={tile.id}
                    showShadow={false}
                    floatDelay={tile.delay}
                    className="w-full h-20 sm:h-28"
                  />
                  <span className="mt-1.5 text-[11px] font-semibold text-ink-muted text-center leading-tight">
                    {tile.label}
                  </span>
                </div>
              ))}
            </div>
            <p className="text-xs text-ink-muted text-center lg:text-left">
              Illustrations only. Specifications and quantities are confirmed in your written quote.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
