import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/Button.tsx';
import { GoodsArtId, GoodsIllustration } from './illustrations/BesideIllustrations.tsx';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';

interface ProductCatalogProps {
  onOpenInquiry: (category?: string) => void;
}

interface CatalogCategory {
  id: string;
  name: string;
  tagline: string;
  items: {
    artId: GoodsArtId;
    name: string;
    specs: string;
  }[];
}

const CATEGORIES: CatalogCategory[] = [
  {
    id: 'packaging',
    name: 'Packaging',
    tagline: 'Containers, pouches, and custom cartons for beauty and food brands.',
    items: [
      {
        artId: 'cosmetic-jar',
        name: 'Cosmetic jars',
        specs: 'Glass, PET, or aluminium jars and bottles with pumps, caps, or droppers.',
      },
      {
        artId: 'food-pouch',
        name: 'Food pouches',
        specs: 'Stand-up barrier pouches, matte or gloss bags, and zip-lock packaging.',
      },
      {
        artId: 'custom-box',
        name: 'Custom boxes',
        specs: 'Printed retail cartons, rigid boxes, and corrugated shipping mailers.',
      },
    ],
  },
  {
    id: 'food-hospitality',
    name: 'Food & Hospitality',
    tagline: 'Takeaway containers, branded drink cups, and delivery bags for kitchens and cafes.',
    items: [
      {
        artId: 'coffee-cup',
        name: 'Drink cups',
        specs: 'Single or double-wall paper cups with matching lids and custom print.',
      },
      {
        artId: 'takeout-box',
        name: 'Takeout boxes',
        specs: 'Grease-resistant meal cartons and delivery containers sized to your menu.',
      },
      {
        artId: 'kraft-bag',
        name: 'Delivery bags',
        specs: 'Sturdy kraft paper bags with flat or twisted handles and logo printing.',
      },
    ],
  },
  {
    id: 'tech',
    name: 'Tech & Gadgets',
    tagline: 'Consumer electronics accessories and audio gear sourced to your specification.',
    items: [
      {
        artId: 'earbuds',
        name: 'Earbuds',
        specs: 'Wireless earbuds, charging cases, and custom protective sleeves.',
      },
      {
        artId: 'power-bank',
        name: 'Power banks',
        specs: 'Fast-charging power banks, wall adapters, and branded cables.',
      },
      {
        artId: 'speaker',
        name: 'Speakers',
        specs: 'Portable Bluetooth speakers and desktop audio accessories.',
      },
    ],
  },
  {
    id: 'fashion-merch',
    name: 'Fashion & Merch',
    tagline: 'Branded apparel, blanks, bags, and drinkware for customers and teams.',
    items: [
      {
        artId: 't-shirt',
        name: 'T-shirts',
        specs: 'Custom fabric weights, colourways, neck labels, and print finishes.',
      },
      {
        artId: 'tote-bag',
        name: 'Tote bags',
        specs: 'Canvas and woven tote bags built for retail packaging or events.',
      },
      {
        artId: 'mug',
        name: 'Mugs',
        specs: 'Ceramic mugs and insulated tumblers branded for retail or gifting.',
      },
    ],
  },
  {
    id: 'corporate',
    name: 'Corporate',
    tagline: 'Everyday branded materials, uniforms, and onboarding kits for organisations.',
    items: [
      {
        artId: 'id-card',
        name: 'ID cards',
        specs: 'Printed lanyards, badge holders, and staff access card accessories.',
      },
      {
        artId: 'notebook',
        name: 'Notebooks',
        specs: 'Hardcover notebooks, folders, and branded welcome kits for staff.',
      },
      {
        artId: 'pen',
        name: 'Pens',
        specs: 'Engraved metal or matte branded pens and office stationery sets.',
      },
    ],
  },
];

export const ProductCatalog: React.FC<ProductCatalogProps> = ({ onOpenInquiry }) => {
  const { sectionRef, activeIndex, selectIndex, pauseMotion, containerHandlers } = useAutoplayTabs({
    count: CATEGORIES.length,
    intervalMs: 4500,
  });

  const activeCategory = CATEGORIES[activeIndex];

  return (
    <section
      id="services"
      ref={sectionRef}
      {...containerHandlers}
      className={`py-16 md:py-24 bg-surface-soft border-b border-line ${pauseMotion ? 'bs-paused' : ''}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center space-y-3 mb-10">
          <h2 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            What you can buy
          </h2>
          <p className="text-base sm:text-lg text-ink-muted">
            Five common categories we source from international suppliers. Ask us about anything else you need.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Product categories"
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2 mb-8"
        >
          {CATEGORIES.map((cat, idx) => {
            const isSelected = activeIndex === idx;
            const spanLastOnMobile = idx === CATEGORIES.length - 1 && CATEGORIES.length % 2 === 1;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                id={`goods-tab-${cat.id}`}
                aria-selected={isSelected}
                aria-controls={`goods-panel-${cat.id}`}
                onClick={() => selectIndex(idx)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold border transition-colors ${
                  spanLastOnMobile ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  isSelected
                    ? 'bg-brand text-brand-ink border-brand'
                    : 'bg-surface hover:bg-surface-subtle text-ink border-line'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`goods-panel-${activeCategory.id}`}
          aria-labelledby={`goods-tab-${activeCategory.id}`}
          className="space-y-6"
        >
          <p className="text-center text-sm sm:text-base text-ink-muted max-w-2xl mx-auto">
            {activeCategory.tagline}
          </p>

          <ul
            key={activeCategory.id}
            className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6"
          >
            {activeCategory.items.map((item, idx) => (
              <li
                key={item.name}
                style={{ '--d': `${idx * 0.1}s` } as React.CSSProperties}
                className="bs-anim-rise bg-surface border border-line rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <GoodsIllustration
                    id={item.artId}
                    floatDelay={`${idx * 0.35}s`}
                    className="w-full h-32 sm:h-40"
                  />
                  <div className="text-center space-y-1.5">
                    <h3 className="text-lg font-bold text-ink">{item.name}</h3>
                    <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                      {item.specs}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-line flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">Confirmed on quote</span>
                  <button
                    type="button"
                    onClick={() => {
                      selectIndex(activeIndex);
                      onOpenInquiry(item.name);
                    }}
                    className="inline-flex items-center gap-1 font-bold text-accent hover:underline rounded-xl py-1"
                  >
                    <span>Request this</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-xs text-ink-muted text-center sm:text-left">
              Illustrations only. Availability and specifications are confirmed in your quote.
            </p>
            <Button
              variant="primary"
              className="flex-shrink-0"
              onClick={() => {
                selectIndex(activeIndex);
                onOpenInquiry(activeCategory.name);
              }}
            >
              <span>Request a custom item</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};
