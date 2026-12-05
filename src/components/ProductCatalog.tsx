import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/Button.tsx';
import { GoodsArtId, GoodsIllustration } from './illustrations/BesideIllustrations.tsx';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';
import { SOURCING_COUNTRIES_TEXT } from '../lib/sourcing.ts';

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
    id: 'heavy-machines',
    name: 'Heavy-Duty Machines',
    tagline: 'Production and factory machinery sourced to your output capacity and power specifications.',
    items: [
      {
        artId: 'heavy-machine',
        name: 'Toilet roll machines',
        specs: 'Tissue rewinding, perforating, cutting, and sealing production lines.',
      },
      {
        artId: 'plastic-moulder',
        name: 'Plastic & moulding machines',
        specs: 'Nylon bag extruders, plastic crushers, blow moulders, and injection units.',
      },
      {
        artId: 'footwear-press',
        name: 'Slippers & footwear machines',
        specs: 'EVA and PVC sole cutting, moulding presses, and strap assembly equipment.',
      },
    ],
  },
  {
    id: 'construction',
    name: 'Construction Equipment',
    tagline: 'Site machinery, heavy tools, and building fittings sourced for contractors and developers.',
    items: [
      {
        artId: 'concrete-mixer',
        name: 'Mixers & block machines',
        specs: 'Concrete mixers, interlocking block machines, plate compactors, and hoists.',
      },
      {
        artId: 'power-drill',
        name: 'Industrial power tools',
        specs: 'Heavy-duty drills, cutting saws, welding sets, and site safety equipment.',
      },
      {
        artId: 'building-fixture',
        name: 'Sanitary & building fittings',
        specs: 'Modern bathroom fixtures, architectural hardware, smart locks, and electrical panels.',
      },
    ],
  },
  {
    id: 'gadgets',
    name: 'Gadget Stores',
    tagline: 'Fast-moving consumer electronics, phone accessories, and audio stock for retail stores.',
    items: [
      {
        artId: 'smartphone',
        name: 'Phone & tablet accessories',
        specs: 'Protective cases, tempered glass, stands, hubs, and content-creator kits.',
      },
      {
        artId: 'power-bank',
        name: 'Power banks & chargers',
        specs: 'High-capacity power banks, fast wall adapters, and durable charging cables.',
      },
      {
        artId: 'earbuds',
        name: 'Audio & wearables',
        specs: 'Wireless earbuds, portable speakers, smartwatches, and retail-packaged audio.',
      },
    ],
  },
  {
    id: 'car-parts',
    name: 'Car Spare Parts',
    tagline: 'Replacement mechanical, suspension, and electrical spares matched to part numbers.',
    items: [
      {
        artId: 'brake-disc',
        name: 'Brake & suspension parts',
        specs: 'Brake pads, rotors, shock absorbers, control arms, and wheel bearings.',
      },
      {
        artId: 'engine-part',
        name: 'Engine & service parts',
        specs: 'Oil and air filters, spark plugs, belts, fuel pumps, and replacement sensors.',
      },
      {
        artId: 'headlamp',
        name: 'Auto body & electrical',
        specs: 'Headlamps, alternators, starter motors, mirrors, and fleet maintenance kits.',
      },
    ],
  },
  {
    id: 'solar-power',
    name: 'Solar & Power',
    tagline: 'Backup power hardware for homes, installers, offices, and commercial sites.',
    items: [
      {
        artId: 'solar-panel',
        name: 'Solar panels',
        specs: 'High-efficiency monocrystalline solar panels sized for residential or commercial roofs.',
      },
      {
        artId: 'inverter',
        name: 'Inverters & controllers',
        specs: 'Pure sine-wave and hybrid inverters with MPPT solar charge controllers.',
      },
      {
        artId: 'battery-pack',
        name: 'Lithium & deep-cycle batteries',
        specs: 'Wall-mounted and rack LiFePO4 battery banks and tubular backup batteries.',
      },
    ],
  },
  {
    id: 'household',
    name: 'Household Items',
    tagline: 'Everyday cookware, organisers, and home appliances sourced in bulk for stores and homes.',
    items: [
      {
        artId: 'cookware',
        name: 'Cookware & kitchenware',
        specs: 'Non-stick cookware sets, vacuum flasks, food warmers, and utensil kits.',
      },
      {
        artId: 'storage-bin',
        name: 'Home storage & organisers',
        specs: 'Airtight food containers, stackable bins, wardrobe racks, and bathroom caddies.',
      },
      {
        artId: 'home-appliance',
        name: 'Small home appliances',
        specs: 'Blenders, electric kettles, air fryers, rechargeable fans, and lighting fixtures.',
      },
    ],
  },
  {
    id: 'fashion',
    name: 'Fashion',
    tagline: 'Apparel, footwear, fabrics, bags, and accessories sourced for clothing brands and fashion retailers.',
    items: [
      {
        artId: 't-shirt',
        name: 'Apparel & blanks',
        specs: 'T-shirts, hoodies, ready-to-wear stock, custom fabric weights, colourways, and woven labels.',
      },
      {
        artId: 'tote-bag',
        name: 'Bags & accessories',
        specs: 'Handbags, canvas totes, backpacks, caps, belts, and retail-ready fashion accessories.',
      },
      {
        artId: 'sneaker',
        name: 'Footwear & fabrics',
        specs: 'Sneakers, sandals, formal footwear runs, bulk textiles, and garment trims.',
      },
    ],
  },
  {
    id: 'hospitality',
    name: 'Hospitality & Packaging',
    tagline: 'Hotel equipment, commercial kitchenware, and branded containers for food and beauty brands.',
    items: [
      {
        artId: 'hotel-tray',
        name: 'Hotel & kitchen supplies',
        specs: 'Chafing dishes, commercial tableware, linens, and restaurant service gear.',
      },
      {
        artId: 'takeout-box',
        name: 'Food & drink packaging',
        specs: 'Custom-printed paper cups, grease-resistant takeout boxes, and kraft bags.',
      },
      {
        artId: 'cosmetic-jar',
        name: 'Beauty & retail packaging',
        specs: 'Glass and PET cosmetic jars, pump bottles, barrier pouches, and custom boxes.',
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
            What you can source
          </h2>
          <p className="text-base sm:text-lg text-ink-muted">
            Eight core categories we source directly from {SOURCING_COUNTRIES_TEXT}. Ask us about any other machine, spare part, or product you need.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Sourcing categories"
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2 mb-8"
        >
          {CATEGORIES.map((cat, idx) => {
            const isSelected = activeIndex === idx;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                id={`goods-tab-${cat.id}`}
                aria-selected={isSelected}
                aria-controls={`goods-panel-${cat.id}`}
                onClick={() => selectIndex(idx)}
                className={`min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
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
