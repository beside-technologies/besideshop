import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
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
      a: `We source directly from suppliers in ${SOURCING_COUNTRIES_TEXT}, handling supplier quotes, sample and pre-shipment checks, air or sea freight, Nigerian customs clearing, and door-to-door delivery.`,
    },
    {
      id: 'products',
      q: 'What types of products can BesideShop help me source?',
      a: 'We source heavy-duty production machines (such as toilet roll, plastic, and slippers machines), construction equipment, gadget store stock, car spare parts, solar and power hardware, household items, fashion and merchandise, and hospitality or brand packaging. If you have specifications or photos for another lawful item, share your brief and we will confirm availability in your quote.',
    },
    {
      id: 'pricing',
      q: 'How are freight and customs duties priced?',
      a: 'We do not guess freight or customs duty as a flat percentage of your product value. Freight is quoted using partner rates based on your shipment weight and volume, and customs duty is confirmed using the product tariff code with our clearing partner. Every quote clearly marks each line as fixed or estimated.',
    },
    {
      id: 'samples',
      q: 'Can I review samples or photos before bulk production or shipping?',
      a: 'Yes. For custom-branded or made-to-order goods and machinery, we include sample approval or dated photo and video inspection checks before goods leave the supplier. Off-the-shelf items can skip custom production steps where they are not needed.',
    },
    {
      id: 'payment',
      q: 'How do I pay for an accepted quote?',
      a: 'Once you accept a written quotation, BesideShop issues an official invoice with bank transfer details. You upload your proof of transfer, and purchasing begins once our team confirms cleared payment against the bank statement.',
    },
    {
      id: 'registration',
      q: 'Do I need a registered company (CAC) to place a request?',
      a: 'No. Both individuals and businesses can submit sourcing requests immediately. Registered business documents such as CAC and TIN are only needed if you require corporate tax invoices or business credit terms.',
    },
    {
      id: 'contact',
      q: 'How can I contact the BesideShop team?',
      a: 'BesideShop is a product of the BesideBanq group. You can reach our sourcing team directly at sales@besideshop.org with your product brief or order questions.',
    },
  ];

  return (
    <section id="faqs" className="py-16 md:py-24 bg-bg border-b border-line">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center space-y-3 mb-12">
          <HeadingTag className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            Frequently asked questions
          </HeadingTag>
          <p className="text-base sm:text-lg text-ink-muted">
            Plain answers about sourcing, quoting, payments, and delivery with BesideShop.
          </p>
        </div>

        <div className="bg-surface-soft rounded-xl border border-line divide-y divide-line">
          {faqs.map((faq, idx) => {
            const isOpen = openIdx === idx;
            const buttonId = `faq-btn-${faq.id}`;
            const panelId = `faq-panel-${faq.id}`;

            return (
              <div key={faq.id} className="px-5 py-4 sm:px-6 sm:py-5">
                <h3 className="m-0">
                  <button
                    id={buttonId}
                    type="button"
                    onClick={() => setOpenIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="w-full min-h-[44px] flex items-center justify-between text-left gap-4 rounded-xl py-1"
                  >
                    <span className="text-base font-bold text-ink">{faq.q}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-5 h-5 text-ink-muted transition-transform duration-200 flex-shrink-0 ${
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
                    <p className="pt-2.5 pb-1 pr-6 text-sm sm:text-base text-ink-muted leading-relaxed">
                      {faq.a}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
