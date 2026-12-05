import React from 'react';
import {
  HowItWorksPhoneShowcase,
  HowItWorksPhoneStep,
} from './HowItWorksPhoneShowcase.tsx';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';

interface HowItWorksProps {
  headingAs?: 'h1' | 'h2';
}

interface StepItem {
  id: HowItWorksPhoneStep;
  label: string;
  title: string;
  summary: string;
  details: string[];
}

const STEP_INTERVAL_MS = 6400;

const STEPS: StepItem[] = [
  {
    id: 'request',
    label: 'Request',
    title: 'Submit a brief or upload a bulk Excel/CSV list',
    summary:
      'Describe what you need or drop an Excel/CSV bulk order sheet with quantities, target budgets, and reference photos.',
    details: [
      'Supports bulk .xlsx, .xls, and .csv uploads alongside product photos and PDFs',
      'One workflow for both businesses and individual importers',
      'Optional target unit budgets let your dashboard track verified savings later',
    ],
  },
  {
    id: 'quote',
    label: 'Quote',
    title: 'Compare itemised quotes and live savings',
    summary:
      'Review air and sea options laid out line by line, with every cost marked fixed or estimated and quote savings highlighted clearly.',
    details: [
      'Breaks down product cost, service fee, freight, and Nigerian customs clearing',
      'Compares air and sea freight options side by side on your phone',
      'Clear validity window before you choose whether to accept',
    ],
  },
  {
    id: 'payment',
    label: 'Payment',
    title: 'Accept and pay against an official invoice',
    summary:
      'Accepting a quote automatically issues your official PDF invoice. Upload your bank transfer proof and receive your confirmed receipt.',
    details: [
      'Bank transfer details are issued only on an official order invoice',
      'Download official PDF invoices and receipts straight from your portal',
      'Supplier purchasing starts once cleared funds are confirmed',
    ],
  },
  {
    id: 'checks',
    label: 'Checks',
    title: 'Inspect photos, QC videos, and files right in Order Chat',
    summary:
      'Message our sourcing team directly on your order to review dated inspection photos, QC videos, and packing lists before dispatch.',
    details: [
      'View high-resolution inspection photos, QC videos, and Excel packing lists in chat',
      'Approve custom samples before factory mass production begins',
      'Automatic email reminders alert you if a staff message goes unread',
    ],
  },
  {
    id: 'shipping',
    label: 'Shipping',
    title: 'Origin warehouse handover, freight, and customs clearing',
    summary:
      'Follow every handover from our origin consolidation warehouse through air or sea transit and Nigerian customs clearing.',
    details: [
      'Carton counts and weight logged at origin warehouse check-in',
      'Customs clearing coordinated using confirmed product tariff codes',
      'Live milestone updates synced inside your portal and on /track',
    ],
  },
  {
    id: 'delivery',
    label: 'Delivery',
    title: 'Receive at your door and track verified savings',
    summary:
      'Goods arrive at your Nigerian business or personal address while your procurement dashboard tracks spend, savings, and reorder history.',
    details: [
      'Delivered directly to the address confirmed on your order',
      'Procurement analytics tracks confirmed spend and verified budget savings',
      'Export full CSV procurement history or reorder saved specs anytime',
    ],
  },
];

export const HowItWorks: React.FC<HowItWorksProps> = ({ headingAs = 'h2' }) => {
  const HeadingTag = headingAs;
  const {
    sectionRef,
    activeIndex,
    selectIndex,
    pause,
    isAutoplaying,
    pauseMotion,
    containerHandlers,
  } = useAutoplayTabs({
    count: STEPS.length,
    intervalMs: STEP_INTERVAL_MS,
  });

  const activeStep = STEPS[activeIndex];

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      {...containerHandlers}
      className={`py-12 md:py-16 bg-bg border-b border-line overflow-hidden ${
        pauseMotion ? 'bs-paused' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center space-y-2.5 mb-8">
          <HeadingTag className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            How it works
          </HeadingTag>
          <p className="text-sm sm:text-base text-ink-muted">
            Six clear steps inside your BesideShop portal, from bulk Excel or product briefs to inspection chat, live tracking, and door delivery.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Column: Sleek Borderless Stripe/Linear Vertical Timeline Rail */}
          <div
            role="tablist"
            aria-label="Sourcing steps"
            className="md:col-span-5 divide-y divide-line border-t border-b border-line"
          >
            {STEPS.map((step, idx) => {
              const isSelected = activeIndex === idx;
              const numLabel = String(idx + 1).padStart(2, '0');

              return (
                <div
                  key={step.id}
                  role="tab"
                  tabIndex={0}
                  id={`step-tab-${step.id}`}
                  aria-selected={isSelected}
                  aria-controls={`step-panel-${step.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectIndex(idx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectIndex(idx);
                    }
                  }}
                  className={`relative pl-4 pr-2 cursor-pointer transition-colors ${
                    isSelected ? 'py-4 bg-surface-soft' : 'py-3 hover:bg-surface-soft'
                  }`}
                >
                  {/* Animated Vertical Left Rail Indicator */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-0 bottom-0 w-[3px] transition-colors ${
                      isSelected ? 'bg-line' : 'bg-transparent'
                    }`}
                  />
                  {isSelected && (
                    <span
                      key={`step-prog-${activeIndex}-${isAutoplaying ? 'auto' : 'static'}`}
                      style={
                        isAutoplaying
                          ? ({ '--bs-tab-ms': `${STEP_INTERVAL_MS}ms` } as React.CSSProperties)
                          : undefined
                      }
                      className={`${
                        isAutoplaying ? 'bs-anim-vprogress' : ''
                      } absolute left-0 top-0 bottom-0 w-[3px] bg-accent`}
                    />
                  )}

                  <div className="flex items-baseline gap-3">
                    <span
                      className={`font-mono text-xs font-bold flex-shrink-0 ${
                        isSelected ? 'text-accent' : 'text-ink-muted'
                      }`}
                    >
                      {numLabel}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider ${
                            isSelected ? 'text-accent' : 'text-ink-muted'
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                      <h3
                        className={`text-sm sm:text-base font-bold leading-snug mt-0.5 ${
                          isSelected ? 'text-ink' : 'text-ink/80'
                        }`}
                      >
                        {step.title}
                      </h3>

                      {isSelected && (
                        <div
                          id={`step-panel-${step.id}`}
                          role="tabpanel"
                          aria-labelledby={`step-tab-${step.id}`}
                          className="bs-anim-panel mt-2 space-y-2"
                        >
                          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                            {step.summary}
                          </p>
                          <ul className="space-y-1 pt-0.5">
                            {step.details.map((detail) => (
                              <li
                                key={detail}
                                className="flex items-start gap-2 text-xs text-ink font-medium"
                              >
                                <span
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0 mt-1.5"
                                />
                                <span className="leading-snug">{detail}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Adaptive Titanium Smartphone + Layered Breakout Proof Stage */}
          <div className="md:col-span-7">
            <HowItWorksPhoneShowcase
              step={activeStep.id}
              onUserInteract={pause}
              onSelectStep={selectIndex}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
