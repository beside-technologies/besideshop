import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { SOURCING_COUNTRIES_TEXT } from '../lib/sourcing.ts';

interface FaqSectionProps {
  headingAs?: 'h1' | 'h2';
}

export const FaqSection: React.FC<FaqSectionProps> = ({ headingAs = 'h2' }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const HeadingTag = headingAs;

  const faqs = [
    {
      id: 'countries',
      q: 'Which countries does BesideShop source from?',
      a: `We source directly from vetted suppliers in ${SOURCING_COUNTRIES_TEXT}, handling supplier quotes, sample and pre-shipment checks, origin warehouse consolidation, air or sea freight, Nigerian customs clearing, and door-to-door delivery.`,
    },
    {
      id: 'products',
      q: 'What types of products can BesideShop help me source?',
      a: 'We source heavy-duty production machines (toilet roll, plastic, and footwear lines), construction equipment, gadget store stock, car spare parts, solar and power hardware, household items, fashion, hospitality and custom packaging, and Fast-Moving Consumer Goods (FMCG). For any other lawful item, share your specs or photos and we will confirm availability in your quote.',
    },
    {
      id: 'bulk-upload',
      q: 'Can I upload a bulk Excel or CSV list instead of typing items one by one?',
      a: 'Yes. You can attach macro-free Excel (.xlsx, .xls) or CSV (.csv) bulk procurement sheets alongside product photos and PDFs directly in your sourcing request or Order Chat.',
    },
    {
      id: 'pricing',
      q: 'How are service fees, freight, and customs duties priced?',
      a: 'BesideShop service fees follow our published flat Naira tiers rather than hidden percentage markups. Freight is quoted using partner rates based on your actual cargo weight and volume, and customs duty is confirmed using the product tariff code with our clearing partner. Every quote line is marked fixed or estimated.',
    },
    {
      id: 'samples',
      q: 'Can I review samples, inspection photos, or QC videos before shipping?',
      a: 'Yes. Custom-branded or made-to-order runs include sample sign-off before bulk production, and we share dated inspection photos, QC videos, and packing lists directly inside your Order Chat before goods leave our origin warehouse.',
    },
    {
      id: 'payment',
      q: 'How do official invoices and payments work?',
      a: 'There is zero upfront charge to request a quote. Once you accept a written quote option, BesideShop automatically issues an Official PDF Invoice with bank transfer details. After you upload transfer proof and our team confirms cleared funds, your Official Receipt is issued and supplier purchasing begins.',
    },
    {
      id: 'registration',
      q: 'Do I need a registered company (CAC) to place a request?',
      a: 'No. Both individuals and businesses can submit sourcing requests immediately with zero onboarding barrier. Registered company documents such as CAC and TIN are only needed if your organisation requires corporate tax invoices or business verification.',
    },
  ];

  return (
    <section id="faqs" className="py-10 md:py-14 bg-bg border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Sticky Editorial Intro & Support Card */}
          <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
            <div className="space-y-2.5">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-accent block">
                Frequently Asked Questions
              </span>
              <HeadingTag className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                Plain answers before you source
              </HeadingTag>
              <p className="text-sm text-ink-muted leading-relaxed">
                Clear details on our sourcing countries, flat fees, bulk Excel uploads, inspection chat, and payment workflow.
              </p>
            </div>

            <div className="rounded-xl bg-surface-soft border border-line p-4 space-y-2.5">
              <div className="text-xs font-bold text-ink">Still have a specific question?</div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Reach our sourcing desk directly at{' '}
                <a
                  href="mailto:sales@besideshop.org"
                  className="font-semibold text-accent hover:underline"
                >
                  sales@besideshop.org
                </a>
                .
              </p>
              <div className="pt-1 border-t border-line">
                <Link
                  to="/track"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:underline"
                >
                  <span>Track an active shipment</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          {/* Right Calm Accordion List */}
          <div className="lg:col-span-8 bg-surface rounded-2xl border border-line divide-y divide-line overflow-hidden shadow-sm">
            {faqs.map((faq, idx) => {
              const isOpen = openIdx === idx;
              const buttonId = `faq-btn-${faq.id}`;
              const panelId = `faq-panel-${faq.id}`;

              return (
                <div key={faq.id} className="px-5 py-3.5 sm:px-6 sm:py-4">
                  <h3 className="m-0">
                    <button
                      id={buttonId}
                      type="button"
                      onClick={() => setOpenIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="w-full min-h-[40px] flex items-center justify-between text-left gap-4 py-0.5"
                    >
                      <span className="text-sm sm:text-base font-bold text-ink leading-snug">
                        {faq.q}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`w-4 h-4 text-ink-muted transition-transform duration-200 flex-shrink-0 ${
                          isOpen ? 'rotate-180 text-accent' : ''
                        }`}
                      />
                    </button>
                  </h3>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="pt-2 pb-1 pr-6 text-xs sm:text-sm text-ink-muted leading-relaxed">
                        {faq.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
