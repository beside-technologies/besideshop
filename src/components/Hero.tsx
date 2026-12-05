import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/Button.tsx';
import { HeroLiveShowcase } from './HeroLiveShowcase.tsx';

interface HeroProps {
  onStartRequest: () => void;
}

const HERO_ASSURANCES = [
  {
    title: 'Clear written quotes',
    detail: 'Every line marked fixed or estimated upfront.',
  },
  {
    title: 'Checked before dispatch',
    detail: 'Dated inspection photos and sample sign-off.',
  },
  {
    title: 'Door-to-door Nigeria',
    detail: 'One team from factory to customs and delivery.',
  },
] as const;

export const Hero: React.FC<HeroProps> = ({ onStartRequest }) => {
  return (
    <section
      id="top"
      className="py-7 sm:py-10 lg:py-12 bg-bg border-b border-line overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Column: High-clarity messaging & dual-path conversion actions */}
          <div className="lg:col-span-6 space-y-5 text-left">
            <div className="bs-anim-rise space-y-3.5">
              <h1 className="text-3xl sm:text-4xl lg:text-[44px] xl:text-[50px] font-bold text-ink tracking-tight leading-[1.08]">
                Tell us what you need.
                <br className="hidden sm:inline" /> We help you source it here.
              </h1>

              <p className="text-sm sm:text-base lg:text-[17px] text-ink-muted max-w-xl leading-relaxed">
                Managed international sourcing to Nigeria. From heavy-duty machines and spare parts to gadgets, solar hardware, and wholesale stock, we quote clearly, inspect before dispatch, clear customs, and deliver to your door.
              </p>
            </div>

            <div
              style={{ '--d': '0.12s' } as React.CSSProperties}
              className="bs-anim-rise flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1"
            >
              <Button
                variant="primary"
                className="group px-6 py-3 min-h-[48px] text-base"
                onClick={onStartRequest}
              >
                <span>Start a request</span>
                <ArrowRight
                  className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Button>

              <a
                href="#services"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl text-base font-bold bg-surface hover:bg-surface-subtle text-ink border border-line-strong transition-colors"
              >
                See what you can source
              </a>
            </div>

            <div
              style={{ '--d': '0.16s' } as React.CSSProperties}
              className="bs-anim-rise flex flex-wrap items-center gap-2 text-xs sm:text-sm text-ink-muted"
            >
              <span>Already have an active order?</span>
              <Link
                to="/track"
                className="font-bold text-accent hover:underline inline-flex items-center gap-1"
              >
                <span>Track a shipment</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>

            <ul
              style={{ '--d': '0.2s' } as React.CSSProperties}
              className="bs-anim-rise grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-3.5 border-t border-line"
            >
              {HERO_ASSURANCES.map((item) => (
                <li key={item.title} className="space-y-1">
                  <div className="text-xs sm:text-sm font-bold text-ink">{item.title}</div>
                  <p className="text-xs text-ink-muted leading-snug">{item.detail}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* Right Column: Real editorial photography + interactive animated BesideShop portal UI */}
          <div style={{ '--d': '0.14s' } as React.CSSProperties} className="lg:col-span-6 bs-anim-rise">
            <HeroLiveShowcase />
          </div>
        </div>
      </div>
    </section>
  );
};
