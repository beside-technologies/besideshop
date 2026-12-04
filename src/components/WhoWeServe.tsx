import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { AudienceScene, AudienceSceneId } from './illustrations/BesideIllustrations.tsx';
import { Button } from './ui/Button.tsx';

interface WhoWeServeProps {
  onStartRequest?: (category?: string) => void;
}

interface AudienceGroup {
  id: AudienceSceneId;
  tabLabel: string;
  title: string;
  subtitle: string;
  points: string[];
  inquiryPreset: string;
}

const AUDIENCES: AudienceGroup[] = [
  {
    id: 'brands',
    tabLabel: 'Beauty & Food Brands',
    title: 'Beauty, food, and retail brands',
    subtitle: 'Skincare, cosmetics, food, beverage, and consumer product businesses ordering custom packaging and containers.',
    points: [
      'Source jars, pouches, takeaway cartons, and branded boxes directly from international suppliers',
      'Review sample photos or physical samples before bulk production runs proceed',
      'Keep approved product specifications on file for faster reorders',
    ],
    inquiryPreset: 'Packaging',
  },
  {
    id: 'tech',
    tabLabel: 'Tech Sellers & Teams',
    title: 'Tech sellers and product teams',
    subtitle: 'Businesses sourcing consumer gadgets, charging gear, audio accessories, and protective cases.',
    points: [
      'Source accessories and branded hardware matched to your specification sheet',
      'Compare air and sea freight options side by side on your written quote',
      'Receive dated photo and video checks before goods leave the supplier',
    ],
    inquiryPreset: 'Tech & Gadgets',
  },
  {
    id: 'corporate',
    tabLabel: 'Corporate Organisations',
    title: 'Corporate organisations and institutions',
    subtitle: 'Companies, agencies, schools, and hospitality groups sourcing branded materials at scale.',
    points: [
      'Submit requests immediately without onboarding blockers or long paperwork',
      'Add CAC and TIN details only when you need corporate tax invoices or business credit',
      'Order staff ID kits, notebooks, uniforms, and event merchandise under one invoice',
    ],
    inquiryPreset: 'Corporate',
  },
  {
    id: 'individuals',
    tabLabel: 'Individuals & Traders',
    title: 'Individuals and independent traders',
    subtitle: 'Solo founders, boutique owners, and personal buyers placing direct international orders.',
    points: [
      'No registered company required to request a quote or place an order',
      'Plain-English quotes showing every fixed and estimated cost upfront',
      'Pay by Nigerian bank transfer once you review and approve your quote',
    ],
    inquiryPreset: 'Personal or boutique sourcing',
  },
];

export const WhoWeServe: React.FC<WhoWeServeProps> = ({ onStartRequest }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = AUDIENCES[activeIdx];

  return (
    <section id="who-we-serve" className="py-16 md:py-24 bg-surface-soft border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center space-y-3 mb-10">
          <h2 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            Who we serve
          </h2>
          <p className="text-base sm:text-lg text-ink-muted">
            One clear sourcing workflow for businesses, organisations, and individuals across Nigeria.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Buyer groups"
          className="grid grid-cols-2 lg:flex lg:flex-wrap items-center justify-center gap-2 mb-8"
        >
          {AUDIENCES.map((group, idx) => {
            const isSelected = activeIdx === idx;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                id={`audience-tab-${group.id}`}
                aria-selected={isSelected}
                aria-controls={`audience-panel-${group.id}`}
                onClick={() => setActiveIdx(idx)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold border transition-colors ${
                  isSelected
                    ? 'bg-brand text-brand-ink border-brand'
                    : 'bg-surface hover:bg-surface-subtle text-ink border-line'
                }`}
              >
                {group.tabLabel}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`audience-panel-${current.id}`}
          aria-labelledby={`audience-tab-${current.id}`}
          className="bg-surface rounded-xl border border-line p-5 sm:p-8 lg:p-10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 bg-surface-soft rounded-xl border border-line p-5 space-y-2">
              <AudienceScene scene={current.id} />
              <p className="text-xs text-ink-muted text-center">Illustration only.</p>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                {current.title}
              </h3>
              <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                {current.subtitle}
              </p>

              <ul className="space-y-3 pt-1">
                {current.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-xl bg-tint border border-line flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Check className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                    </span>
                    <span className="text-sm text-ink font-medium">{pt}</span>
                  </li>
                ))}
              </ul>

              {onStartRequest && (
                <div className="pt-2">
                  <Button
                    variant="primary"
                    onClick={() => onStartRequest(current.inquiryPreset)}
                  >
                    <span>Start a request</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
