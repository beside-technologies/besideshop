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
    id: 'industrial',
    tabLabel: 'Factories & Contractors',
    title: 'Factories, manufacturers, and contractors',
    subtitle: 'Operators sourcing heavy-duty production lines (toilet roll, plastic, slippers machines) and construction site equipment.',
    points: [
      'Match voltage, output capacity, and spare-part kits before ordering from international suppliers',
      'Receive pre-shipment photo and video machine checks before sea freight dispatch',
      'Quote heavy freight, port clearing, and Nigerian delivery transparently under one order',
    ],
    inquiryPreset: 'Heavy-Duty Machines',
  },
  {
    id: 'dealers',
    tabLabel: 'Gadget, Auto & Solar Dealers',
    title: 'Gadget stores, auto parts dealers, and solar installers',
    subtitle: 'High-turnover wholesalers and retail outlets restocking phones accessories, car spare parts, panels, inverters, and batteries.',
    points: [
      'Match exact OEM part numbers, capacities, and retail packaging specs on every batch',
      'Compare air and sea freight timelines side by side on your written quote',
      'Keep approved specifications saved for straightforward repeat restocking',
    ],
    inquiryPreset: 'Car Spare Parts & Gadgets',
  },
  {
    id: 'retail',
    tabLabel: 'Retail, Fashion & Hospitality',
    title: 'Household stores, fashion labels, hotels, and food brands',
    subtitle: 'Businesses sourcing cookware, home organisers, bulk apparel, hotel supplies, and custom packaging.',
    points: [
      'Review sample photos or physical samples before bulk production runs proceed',
      'Consolidate tableware, packaging, household stock, or apparel under one written quote',
      'Every fixed and estimated cost line is clearly marked before you pay',
    ],
    inquiryPreset: 'Household, Fashion & Hospitality',
  },
  {
    id: 'corporate',
    tabLabel: 'Corporate & Personal Sourcing',
    title: 'Corporate teams and individual sourcing requests',
    subtitle: 'Organisations, offices, and individuals placing direct international orders without paperwork bottlenecks.',
    points: [
      'Individuals and businesses can submit sourcing requests immediately with zero onboarding friction',
      'Add CAC and TIN details only when your company needs formal tax invoices or credit',
      'Pay by Nigerian bank transfer against official invoices once you approve your quote',
    ],
    inquiryPreset: 'Corporate or Personal Sourcing',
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
            One structured sourcing workflow for factories, dealers, retailers, organisations, and individuals across Nigeria.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Customer groups"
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
                className={`min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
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
