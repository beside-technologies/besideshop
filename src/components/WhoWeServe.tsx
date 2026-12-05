import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/Button.tsx';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';

interface WhoWeServeProps {
  onStartRequest?: (category?: string) => void;
}

interface AudienceGroup {
  id: string;
  num: string;
  tabLabel: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  image: string;
  imageAlt: string;
  proofBadge: string;
  proofTitle: string;
  proofMetrics: [string, string];
  points: string[];
  ctaLabel: string;
  inquiryPreset: string;
}

const AUDIENCE_INTERVAL_MS = 6000;

const AUDIENCES: AudienceGroup[] = [
  {
    id: 'industrial',
    num: '01',
    tabLabel: 'Factories & Contractors',
    eyebrow: 'For Factories & Contractors',
    title: 'Production lines and heavy site machinery sourced to spec',
    subtitle:
      'Operators sourcing toilet roll, plastic, and footwear machines or construction equipment directly from vetted overseas manufacturers.',
    image: '/images/audiences/industrial.jpg',
    imageAlt: 'Commercial construction tower cranes against a clear sky representing heavy machinery sourcing',
    proofBadge: 'Machinery & Site Gear',
    proofTitle: 'Voltage, output & video QC before sea dispatch',
    proofMetrics: ['Pre-shipment QC video', 'Port clearing handled'],
    points: [
      'Confirm power ratings, output capacity, and spare-part kits before ordering',
      'Review dated inspection photos and power-on videos right inside Order Chat',
      'Quote heavy sea freight, Nigerian port clearing, and door delivery under one order',
    ],
    ctaLabel: 'Start a machinery request',
    inquiryPreset: 'Heavy-Duty Machines',
  },
  {
    id: 'dealers',
    num: '02',
    tabLabel: 'Gadget, Auto & Solar Dealers',
    eyebrow: 'For Dealers & Installers',
    title: 'Fast restocking for gadget stores, auto parts, and solar installers',
    subtitle:
      'High-turnover wholesalers replenishing electronics accessories, car spare parts, panels, inverters, and lithium battery banks.',
    image: '/images/audiences/dealers.jpg',
    imageAlt: 'Wholesale distribution warehouse aisles stocked with wrapped export pallets and cartons',
    proofBadge: 'Wholesale Restock',
    proofTitle: 'Upload Excel/CSV lists & compare air vs sea quotes',
    proofMetrics: ['Bulk .xlsx / .csv lists', 'Saved repeat specs'],
    points: [
      'Match exact OEM part numbers, capacities, and retail packaging specs on every batch',
      'Compare air and sea freight landed costs side by side on one written quote',
      'Track verified budget savings and reorder saved specs in minutes',
    ],
    ctaLabel: 'Start a dealer request',
    inquiryPreset: 'Car Spare Parts & Gadgets',
  },
  {
    id: 'retail',
    num: '03',
    tabLabel: 'Retail, FMCG & Hospitality',
    eyebrow: 'For Retail, FMCG & Hospitality',
    title: 'Supermarkets, fashion labels, hotels, and consumer brands',
    subtitle:
      'Businesses sourcing Fast-Moving Consumer Goods (FMCG), cookware, bulk apparel, hotel supplies, and custom-branded packaging.',
    image: '/images/audiences/retail.jpg',
    imageAlt: 'Curated modern retail boutique display showcasing commercial fashion and retail stock',
    proofBadge: 'FMCG & Retail Stock',
    proofTitle: 'Sample sign-off & multi-SKU carton consolidation',
    proofMetrics: ['Sample approval step', 'Origin hub consolidation'],
    points: [
      'Approve sample photos or physical samples before bulk branded production runs',
      'Consolidate FMCG cartons, tableware, apparel, or packaging under one shipment',
      'Every fixed and estimated cost line is clearly tagged before you commit',
    ],
    ctaLabel: 'Start a wholesale request',
    inquiryPreset: 'Fast-Moving Consumer Goods (FMCG)',
  },
  {
    id: 'corporate',
    num: '04',
    tabLabel: 'Corporate & Personal Sourcing',
    eyebrow: 'For Organisations & Individuals',
    title: 'Direct corporate procurement and individual orders without friction',
    subtitle:
      'Offices, corporate teams, and individual buyers placing international orders with clean invoicing and Nigerian bank transfer payments.',
    image: '/images/audiences/corporate.jpg',
    imageAlt: 'Corporate procurement team reviewing specifications and spreadsheets together on laptops',
    proofBadge: 'Business & Personal',
    proofTitle: 'Official server PDFs & zero onboarding delay',
    proofMetrics: ['Official PDF invoices', 'CAC / TIN optional'],
    points: [
      'Individuals and businesses can submit requests immediately with zero paperwork barrier',
      'Add CAC and TIN details only when your organisation needs formal tax invoices',
      'Pay by Nigerian bank transfer against official invoices once you accept your quote',
    ],
    ctaLabel: 'Start a request',
    inquiryPreset: 'Corporate or Personal Sourcing',
  },
];

export const WhoWeServe: React.FC<WhoWeServeProps> = ({ onStartRequest }) => {
  const {
    sectionRef,
    activeIndex,
    selectIndex,
    pause,
    isAutoplaying,
    pauseMotion,
    containerHandlers,
  } = useAutoplayTabs({
    count: AUDIENCES.length,
    intervalMs: AUDIENCE_INTERVAL_MS,
  });

  const current = AUDIENCES[activeIndex];

  return (
    <section
      id="who-we-serve"
      ref={sectionRef}
      {...containerHandlers}
      className={`py-10 md:py-14 bg-surface-soft border-b border-line overflow-hidden ${
        pauseMotion ? 'bs-paused' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Compact Header */}
        <div className="max-w-3xl mx-auto text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-ink tracking-tight">
            Who we serve
          </h2>
          <p className="text-sm sm:text-base text-ink-muted">
            One structured sourcing workflow for factories, dealers, supermarkets, retailers, corporate teams, and individuals across Nigeria.
          </p>
        </div>

        {/* Interactive 4-Segment Control Bar */}
        <div
          role="tablist"
          aria-label="Customer groups"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2"
        >
          {AUDIENCES.map((group, idx) => {
            const isSelected = activeIndex === idx;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                id={`audience-tab-${group.id}`}
                aria-selected={isSelected}
                aria-controls={`audience-panel-${group.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  selectIndex(idx);
                }}
                className={`relative overflow-hidden min-h-[44px] px-3.5 py-2.5 rounded-xl text-left border transition-colors ${
                  isSelected
                    ? 'bg-brand text-brand-ink border-brand shadow-sm'
                    : 'bg-surface hover:bg-surface-subtle text-ink border-line'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono text-[11px] font-bold flex-shrink-0 ${
                      isSelected ? 'text-[#31FFFF]' : 'text-ink-muted'
                    }`}
                  >
                    {group.num}
                  </span>
                  <span className="text-xs sm:text-sm font-bold truncate">{group.tabLabel}</span>
                </div>
                {isSelected && (
                  <span
                    key={`aud-prog-${activeIndex}-${isAutoplaying ? 'auto' : 'static'}`}
                    style={
                      isAutoplaying
                        ? ({ '--bs-tab-ms': `${AUDIENCE_INTERVAL_MS}ms` } as React.CSSProperties)
                        : undefined
                    }
                    className={`${
                      isAutoplaying ? 'bs-anim-progress' : ''
                    } absolute bottom-0 left-0 right-0 h-[3px] bg-[#31FFFF]`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Dynamic Persona Stage (fits cleanly in one laptop/tablet viewport) */}
        <div
          role="tabpanel"
          id={`audience-panel-${current.id}`}
          aria-labelledby={`audience-tab-${current.id}`}
          className="bg-surface rounded-2xl border border-line overflow-hidden shadow-sm"
        >
          <div
            key={current.id}
            className="bs-anim-panel grid grid-cols-1 md:grid-cols-12 items-stretch"
          >
            {/* Left: Real Editorial Photograph + Anchored Workflow Proof Overlay */}
            <div className="md:col-span-5 lg:col-span-6 relative min-h-[260px] md:min-h-[360px] overflow-hidden bg-inverse-bg">
              <img
                src={current.image}
                alt={current.imageAlt}
                width={960}
                height={640}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover bs-anim-hero-pan"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#111116]/90 via-[#111116]/25 to-transparent"
              />

              {/* Anchored Persona Workflow Proof Card */}
              <div className="absolute bottom-3.5 left-3.5 right-3.5 rounded-xl bg-surface border border-line-strong p-3.5 shadow-xl shadow-black/25 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                    {current.proofBadge}
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    {current.num} / 04
                  </span>
                </div>
                <div className="text-xs sm:text-sm font-bold text-ink">
                  {current.proofTitle}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {current.proofMetrics.map((metric) => (
                    <span
                      key={metric}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface-soft border border-line text-ink"
                    >
                      {metric}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Tailored Value Proposition & Direct Segment Action */}
            <div className="md:col-span-7 lg:col-span-6 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5">
              <div className="space-y-3.5">
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-accent">
                  {current.eyebrow}
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-ink tracking-tight leading-snug">
                  {current.title}
                </h3>
                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                  {current.subtitle}
                </p>

                <ul className="divide-y divide-line border-t border-b border-line pt-1">
                  {current.points.map((pt) => (
                    <li
                      key={pt}
                      className="py-2.5 flex items-start gap-2.5 text-xs sm:text-sm text-ink font-medium"
                    >
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0 mt-1.5"
                      />
                      <span className="leading-snug">{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {onStartRequest && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="primary"
                    className="min-h-[44px]"
                    onClick={(e) => {
                      e.stopPropagation();
                      pause();
                      onStartRequest(current.inquiryPreset);
                    }}
                  >
                    <span>{current.ctaLabel}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <span className="text-[11px] text-ink-muted">
                    Click any segment to pause or resume
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
