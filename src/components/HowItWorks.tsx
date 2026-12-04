import React from 'react';
import { Check } from 'lucide-react';
import { HowItWorksScene, StepSceneId } from './illustrations/BesideIllustrations.tsx';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';

interface HowItWorksProps {
  headingAs?: 'h1' | 'h2';
}

interface StepItem {
  id: StepSceneId;
  label: string;
  title: string;
  summary: string;
  details: string[];
}

const STEPS: StepItem[] = [
  {
    id: 'request',
    label: 'Request',
    title: 'Describe what you need',
    summary: 'Describe the product, quantity, specifications, reference photos, and Nigerian delivery city.',
    details: [
      'One request form for both businesses and individuals',
      'Optional fields for packaging, tech, fashion, food, or corporate orders',
      'Attach reference images, artwork, or specification sheets',
    ],
  },
  {
    id: 'quote',
    label: 'Quote',
    title: 'Review your itemised quote',
    summary: 'See each cost laid out clearly, with every line item marked as fixed or estimated.',
    details: [
      'Breaks down product cost, service fee, freight, and customs clearing',
      'Compare air and sea freight options where available',
      'Clear validity window before you decide whether to proceed',
    ],
  },
  {
    id: 'payment',
    label: 'Payment',
    title: 'Accept and pay by bank transfer',
    summary: 'Accept your chosen quote option, receive an official invoice, and upload payment proof.',
    details: [
      'Payment details are issued only on an official order invoice',
      'Upload your transfer receipt for bank statement verification',
      'Supplier purchasing begins once cleared funds are confirmed',
    ],
  },
  {
    id: 'checks',
    label: 'Checks',
    title: 'Sample approval and quality checks',
    summary: 'Review a sample or dated photos and videos before bulk production or dispatch.',
    details: [
      'Sample approval step for custom-made or branded goods',
      'Dated photo or video evidence before goods leave the supplier',
      'Off-the-shelf items skip custom production steps when not required',
    ],
  },
  {
    id: 'shipping',
    label: 'Shipping',
    title: 'International freight and clearing',
    summary: 'Your goods travel by air or sea, with clear milestone updates through customs clearing.',
    details: [
      'Freight arranged through vetted shipping partners',
      'Customs clearing coordinated using the confirmed tariff code',
      'Status updates tied directly to your order timeline',
    ],
  },
  {
    id: 'delivery',
    label: 'Delivery',
    title: 'Receive your order at your address',
    summary: 'Goods arrive at your Nigerian business or personal address, ready to inspect and reorder.',
    details: [
      'Delivered to the address confirmed on your order',
      'Inspect goods on arrival under our refund and defect policy',
      'Saved specifications make repeat orders straightforward',
    ],
  },
];

export const HowItWorks: React.FC<HowItWorksProps> = ({ headingAs = 'h2' }) => {
  const HeadingTag = headingAs;
  const { sectionRef, activeIndex, selectIndex, pauseMotion, containerHandlers } = useAutoplayTabs({
    count: STEPS.length,
    intervalMs: 4500,
  });

  const activeStep = STEPS[activeIndex];

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      {...containerHandlers}
      className={`py-16 md:py-24 bg-bg border-b border-line ${pauseMotion ? 'bs-paused' : ''}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center space-y-3 mb-10">
          <HeadingTag className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            How it works
          </HeadingTag>
          <p className="text-base sm:text-lg text-ink-muted">
            Six clear steps from your initial product brief to delivery at your door.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Sourcing steps"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-8"
        >
          {STEPS.map((step, idx) => {
            const isSelected = activeIndex === idx;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                id={`step-tab-${step.id}`}
                aria-selected={isSelected}
                aria-controls={`step-panel-${step.id}`}
                onClick={() => selectIndex(idx)}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                  isSelected
                    ? 'bg-brand border-brand text-brand-ink'
                    : 'bg-surface border-line text-ink hover:bg-surface-subtle'
                }`}
              >
                <span
                  className={`text-[11px] font-mono block ${
                    isSelected ? 'text-brand-ink/80' : 'text-ink-muted'
                  }`}
                >
                  Step {idx + 1}
                </span>
                <span className="text-sm font-bold block mt-0.5">{step.label}</span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`step-panel-${activeStep.id}`}
          aria-labelledby={`step-tab-${activeStep.id}`}
          className="bg-surface-soft rounded-xl border border-line p-5 sm:p-8 lg:p-10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Animated SVG Stage */}
            <div className="lg:col-span-6 bg-surface rounded-xl border border-line p-4 sm:p-6 space-y-3">
              <HowItWorksScene scene={activeStep.id} />
              <p className="text-xs text-ink-muted text-center">
                Illustration only. Real timelines and documents are tracked inside your order.
              </p>
            </div>

            {/* Plain-language Step Explanation */}
            <div className="lg:col-span-6 space-y-4">
              <p className="text-xs font-mono font-bold uppercase tracking-wider text-accent">
                Step {activeIndex + 1} of {STEPS.length}
              </p>
              <h3 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                {activeStep.title}
              </h3>
              <p className="text-base text-ink-muted leading-relaxed">
                {activeStep.summary}
              </p>
              <ul className="space-y-3 pt-1">
                {activeStep.details.map((detail) => (
                  <li key={detail} className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-xl bg-tint border border-line flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Check className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                    </span>
                    <span className="text-sm text-ink font-medium">{detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
