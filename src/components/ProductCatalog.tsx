import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/Button.tsx';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';
import { SOURCING_COUNTRIES_TEXT } from '../lib/sourcing.ts';

interface ProductCatalogProps {
  onOpenInquiry: (category?: string) => void;
}

interface CatalogItem {
  slug: string;
  image: string;
  alt: string;
  name: string;
  specs: string;
}

interface CatalogCategory {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  items: [CatalogItem, CatalogItem, CatalogItem];
}

const TAB_INTERVAL_MS = 5500;

const CATEGORIES: CatalogCategory[] = [
  {
    id: 'heavy-machines',
    name: 'Heavy-Duty Machines',
    shortName: 'Heavy Machines',
    tagline: 'Production and factory machinery sourced to your output capacity and power specifications.',
    items: [
      {
        slug: 'toilet-roll-machine',
        image: '/images/catalog/toilet-roll-machine.jpg',
        alt: 'Industrial tissue paper rewinding and rolling production machine inside a modern mill',
        name: 'Toilet roll machines',
        specs: 'Tissue rewinding, perforating, cutting, and sealing production lines.',
      },
      {
        slug: 'plastic-moulder',
        image: '/images/catalog/plastic-moulder.jpg',
        alt: 'Automated industrial plastic injection moulding machine with conveyor output',
        name: 'Plastic & moulding machines',
        specs: 'Nylon bag extruders, plastic crushers, blow moulders, and injection units.',
      },
      {
        slug: 'footwear-press',
        image: '/images/catalog/footwear-press.jpg',
        alt: 'Heavy industrial belt press machinery inside a bright manufacturing plant',
        name: 'Slippers & footwear machines',
        specs: 'EVA and PVC sole cutting, moulding presses, and strap assembly equipment.',
      },
    ],
  },
  {
    id: 'construction',
    name: 'Construction Equipment',
    shortName: 'Construction',
    tagline: 'Site machinery, heavy tools, and building fittings sourced for contractors and developers.',
    items: [
      {
        slug: 'concrete-mixer',
        image: '/images/catalog/concrete-mixer.jpg',
        alt: 'Heavy construction boom lifting structural building panels on site',
        name: 'Mixers & site equipment',
        specs: 'Concrete mixers, interlocking block machines, plate compactors, and lifting hoists.',
      },
      {
        slug: 'power-tools',
        image: '/images/catalog/power-tools.jpg',
        alt: 'Precision industrial drill and driver bits arranged in a heavy-duty workshop kit',
        name: 'Industrial power tools',
        specs: 'Heavy-duty drills, cutting saws, welding sets, and site safety equipment.',
      },
      {
        slug: 'building-fittings',
        image: '/images/catalog/building-fittings.jpg',
        alt: 'Modern brushed chrome widespread bathroom faucet and architectural sanitary fixture',
        name: 'Sanitary & building fittings',
        specs: 'Modern bathroom fixtures, architectural hardware, smart locks, and electrical panels.',
      },
    ],
  },
  {
    id: 'gadgets',
    name: 'Gadget Stores',
    shortName: 'Gadgets',
    tagline: 'Consumer electronics, phone accessories, and audio stock for retail stores and resellers.',
    items: [
      {
        slug: 'phone-accessories',
        image: '/images/catalog/phone-accessories.jpg',
        alt: 'Minimalist tech accessories flatlay with smartwatch, laptop, and matte accessories',
        name: 'Phone & tablet accessories',
        specs: 'Protective cases, tempered glass, stands, hubs, and content-creator kits.',
      },
      {
        slug: 'power-banks',
        image: '/images/catalog/power-banks.jpg',
        alt: 'High-capacity multi-port power bank charging smartphones and laptop over USB cables',
        name: 'Power banks & chargers',
        specs: 'High-capacity power banks, fast wall adapters, and durable charging cables.',
      },
      {
        slug: 'audio-wearables',
        image: '/images/catalog/audio-wearables.jpg',
        alt: 'Matte black wireless earbuds beside an open compact charging case',
        name: 'Audio & wearables',
        specs: 'Wireless earbuds, portable speakers, smartwatches, and retail-packaged audio.',
      },
    ],
  },
  {
    id: 'car-parts',
    name: 'Car Spare Parts',
    shortName: 'Car Parts',
    tagline: 'Replacement mechanical, suspension, and electrical spares matched to part numbers.',
    items: [
      {
        slug: 'brake-suspension',
        image: '/images/catalog/brake-suspension.jpg',
        alt: 'Ventilated steel automotive disc brake rotor and caliper assembly on a vehicle hub',
        name: 'Brake & suspension parts',
        specs: 'Brake pads, rotors, shock absorbers, control arms, and wheel bearings.',
      },
      {
        slug: 'engine-parts',
        image: '/images/catalog/engine-parts.jpg',
        alt: 'Precision machined automotive engine gears and mechanical pump assembly',
        name: 'Engine & service parts',
        specs: 'Oil and air filters, spark plugs, belts, fuel pumps, and replacement sensors.',
      },
      {
        slug: 'auto-electrical',
        image: '/images/catalog/auto-electrical.jpg',
        alt: 'Modern clear-lens automotive LED projector headlamp assembly',
        name: 'Auto body & electrical',
        specs: 'Headlamps, alternators, starter motors, mirrors, and fleet maintenance kits.',
      },
    ],
  },
  {
    id: 'solar-power',
    name: 'Solar & Power',
    shortName: 'Solar & Power',
    tagline: 'Backup power hardware for homes, installers, offices, and commercial sites.',
    items: [
      {
        slug: 'solar-panels',
        image: '/images/catalog/solar-panels.jpg',
        alt: 'Monocrystalline silicon solar panel array mounted in bright daylight',
        name: 'Solar panels',
        specs: 'High-efficiency monocrystalline solar panels sized for residential or commercial roofs.',
      },
      {
        slug: 'inverters',
        image: '/images/catalog/inverters.jpg',
        alt: 'Dual hybrid solar inverter units connected to energy storage battery modules',
        name: 'Inverters & controllers',
        specs: 'Pure sine-wave and hybrid inverters with MPPT solar charge controllers.',
      },
      {
        slug: 'lithium-battery',
        image: '/images/catalog/lithium-battery.jpg',
        alt: 'Commercial lithium battery energy storage enclosures installed outdoors',
        name: 'Lithium & deep-cycle batteries',
        specs: 'Wall-mounted and rack LiFePO4 battery banks and commercial storage units.',
      },
    ],
  },
  {
    id: 'household',
    name: 'Household Items',
    shortName: 'Household',
    tagline: 'Everyday cookware, organisers, and home appliances sourced in bulk for stores and homes.',
    items: [
      {
        slug: 'cookware',
        image: '/images/catalog/cookware.jpg',
        alt: 'Non-stick frying pan and stainless-steel cookware arranged on a modern stovetop',
        name: 'Cookware & kitchenware',
        specs: 'Non-stick cookware sets, vacuum flasks, food warmers, and utensil kits.',
      },
      {
        slug: 'storage-organisers',
        image: '/images/catalog/storage-organisers.jpg',
        alt: 'Clear airtight glass food storage jars lined neatly on a wooden pantry shelf',
        name: 'Home storage & organisers',
        specs: 'Airtight food containers, stackable bins, wardrobe racks, and bathroom caddies.',
      },
      {
        slug: 'home-appliances',
        image: '/images/catalog/home-appliances.jpg',
        alt: 'Clean studio flatlay of kitchen food processor, blender components, and stainless mixing bowl',
        name: 'Small home appliances',
        specs: 'Blenders, electric kettles, air fryers, rechargeable fans, and lighting fixtures.',
      },
    ],
  },
  {
    id: 'fashion',
    name: 'Fashion',
    shortName: 'Fashion',
    tagline: 'Apparel, footwear, fabrics, bags, and accessories sourced for clothing brands and retailers.',
    items: [
      {
        slug: 'apparel-blanks',
        image: '/images/catalog/apparel-blanks.jpg',
        alt: 'Neatly folded stack of heavyweight plain cotton knit apparel in multiple colourways',
        name: 'Apparel & blanks',
        specs: 'T-shirts, hoodies, ready-to-wear stock, custom fabric weights, and woven labels.',
      },
      {
        slug: 'bags-accessories',
        image: '/images/catalog/bags-accessories.jpg',
        alt: 'Structured tan stitched leather handbag photographed in soft studio lighting',
        name: 'Bags & accessories',
        specs: 'Handbags, canvas totes, backpacks, caps, belts, and retail-ready accessories.',
      },
      {
        slug: 'footwear-fabrics',
        image: '/images/catalog/footwear-fabrics.jpg',
        alt: 'Minimalist white athletic sneakers on a dark neutral studio surface',
        name: 'Footwear & fabrics',
        specs: 'Sneakers, sandals, formal footwear runs, bulk textiles, and garment trims.',
      },
    ],
  },
  {
    id: 'hospitality',
    name: 'Hospitality & Packaging',
    shortName: 'Hospitality',
    tagline: 'Hotel equipment, commercial kitchenware, and branded containers for food and beauty brands.',
    items: [
      {
        slug: 'hotel-kitchen',
        image: '/images/catalog/hotel-kitchen.jpg',
        alt: 'Commercial hotel catering buffet table with stacked porcelain plates and serving ware',
        name: 'Hotel & kitchen supplies',
        specs: 'Chafing dishes, commercial tableware, linens, and restaurant service gear.',
      },
      {
        slug: 'food-packaging',
        image: '/images/catalog/food-packaging.jpg',
        alt: 'Clean unbranded brown kraft paper takeaway food boxes stacked for delivery',
        name: 'Food & drink packaging',
        specs: 'Custom-printed paper cups, grease-resistant takeout boxes, and kraft bags.',
      },
      {
        slug: 'cosmetic-packaging',
        image: '/images/catalog/cosmetic-packaging.jpg',
        alt: 'Blank amber glass cosmetic dropper bottle on a clean white studio surface',
        name: 'Beauty & retail packaging',
        specs: 'Glass and PET cosmetic jars, pump bottles, barrier pouches, and custom boxes.',
      },
    ],
  },
  {
    id: 'fmcg',
    name: 'Fast-Moving Consumer Goods (FMCG)',
    shortName: 'FMCG',
    tagline: 'High-turnover everyday essentials sourced in wholesale cartons for supermarkets and distributors.',
    items: [
      {
        slug: 'fmcg-personal-care',
        image: '/images/catalog/fmcg-personal-care.jpg',
        alt: 'Botanical bath soap bars stacked neatly in crisp studio lighting',
        name: 'Personal care & toiletries',
        specs: 'Bath soaps, body lotions, toothbrushes, grooming kits, and retail personal care stock.',
      },
      {
        slug: 'fmcg-baby-hygiene',
        image: '/images/catalog/fmcg-baby-hygiene.jpg',
        alt: 'Clean high-absorbency paper tissue roll photographed on a bright studio surface',
        name: 'Baby, tissue & hygiene essentials',
        specs: 'Baby diapers, wet wipes, facial tissues, sanitary care, and bulk paper goods.',
      },
      {
        slug: 'fmcg-home-care',
        image: '/images/catalog/fmcg-home-care.jpg',
        alt: 'Household cleaning spray bottles, dishwashing liquid, and microfiber cleaning cloths',
        name: 'Home care & cleaning supplies',
        specs: 'Laundry detergents, dishwashing liquids, surface sprays, sponges, and cleaning packs.',
      },
    ],
  },
];

export const ProductCatalog: React.FC<ProductCatalogProps> = ({ onOpenInquiry }) => {
  const {
    sectionRef,
    activeIndex,
    selectIndex,
    pause,
    isAutoplaying,
    pauseMotion,
    containerHandlers,
  } = useAutoplayTabs({
    count: CATEGORIES.length,
    intervalMs: TAB_INTERVAL_MS,
  });

  const activeCategory = CATEGORIES[activeIndex];

  return (
    <section
      id="services"
      ref={sectionRef}
      {...containerHandlers}
      className={`py-10 md:py-14 bg-surface-soft border-b border-line overflow-hidden ${
        pauseMotion ? 'bs-paused' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Clean Editorial Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="max-w-2xl space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
              What you can source
            </h2>
            <p className="text-sm sm:text-base text-ink-muted">
              Nine core categories including Fast-Moving Consumer Goods, sourced directly from {SOURCING_COUNTRIES_TEXT}.
            </p>
          </div>
          <div className="text-xs sm:text-sm font-mono font-semibold text-ink-muted">
            {String(activeIndex + 1).padStart(2, '0')} / {String(CATEGORIES.length).padStart(2, '0')}
            <span className="mx-2 text-line-strong">|</span>
            <span className="font-sans text-ink font-bold">{activeCategory.name}</span>
          </div>
        </div>

        {/* Mobile & Tablet Category Selector Pills (hidden on lg+ where Expanding Accordion acts as stage) */}
        <div
          role="tablist"
          aria-label="Sourcing categories"
          className="flex lg:hidden flex-wrap items-center gap-1.5"
        >
          {CATEGORIES.map((cat, idx) => {
            const isSelected = activeIndex === idx;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                id={`goods-mobile-tab-${cat.id}`}
                aria-selected={isSelected}
                aria-controls={`goods-panel-${cat.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  selectIndex(idx);
                }}
                className={`relative overflow-hidden min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold border transition-colors ${
                  isSelected
                    ? 'bg-brand text-brand-ink border-brand'
                    : 'bg-surface hover:bg-surface-subtle text-ink border-line'
                }`}
              >
                <span>{cat.shortName}</span>
                {isSelected && (
                  <span
                    key={`mprog-${activeIndex}-${isAutoplaying ? 'auto' : 'static'}`}
                    style={
                      isAutoplaying
                        ? ({ '--bs-tab-ms': `${TAB_INTERVAL_MS}ms` } as React.CSSProperties)
                        : undefined
                    }
                    className={`${
                      isAutoplaying ? 'bs-anim-progress' : ''
                    } absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#31FFFF]`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Stage 1 (Desktop lg+): Compact Cinematic 9-Panel Expanding Editorial Photo Accordion */}
        <div
          role="tablist"
          aria-label="Sourcing categories showcase"
          className="hidden lg:flex h-[240px] xl:h-[260px] w-full gap-2"
        >
          {CATEGORIES.map((cat, idx) => {
            const isActive = activeIndex === idx;
            const coverItem = cat.items[2];
            const indexLabel = String(idx + 1).padStart(2, '0');

            return (
              <div
                key={cat.id}
                role="tab"
                tabIndex={0}
                id={`goods-tab-${cat.id}`}
                aria-selected={isActive}
                aria-controls={`goods-panel-${cat.id}`}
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
                className={`bs-accordion-blade group relative rounded-2xl overflow-hidden cursor-pointer border select-none ${
                  isActive
                    ? 'flex-[5.4] border-brand/70 shadow-lg shadow-black/15'
                    : 'flex-[0.65] hover:flex-[0.95] border-line-strong/60 hover:border-brand/50'
                }`}
              >
                <img
                  src={coverItem.image}
                  alt={coverItem.alt}
                  width={800}
                  height={600}
                  loading="lazy"
                  decoding="async"
                  className={`absolute inset-0 w-full h-full object-cover transition-all duration-700 ${
                    isActive
                      ? 'brightness-90 bs-anim-hero-pan'
                      : 'brightness-[0.62] saturate-[0.85] group-hover:brightness-[0.82] group-hover:saturate-100 group-hover:scale-105'
                  }`}
                />

                <div
                  aria-hidden="true"
                  className={`absolute inset-0 transition-opacity duration-500 ${
                    isActive
                      ? 'bg-gradient-to-t from-[#111116]/95 via-[#111116]/45 to-[#111116]/10'
                      : 'bg-gradient-to-t from-[#111116]/90 via-[#111116]/35 to-[#111116]/25'
                  }`}
                />

                {!isActive && (
                  <div className="absolute inset-0 p-2.5 flex flex-col items-center justify-between text-white">
                    <span className="font-mono text-[10px] font-bold text-white/75 group-hover:text-[#31FFFF] transition-colors">
                      {indexLabel}
                    </span>
                    <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-bold tracking-wide text-white/95 whitespace-nowrap">
                      {cat.shortName}
                    </span>
                  </div>
                )}

                {isActive && (
                  <div
                    key={`blade-content-${cat.id}`}
                    className="bs-anim-panel absolute inset-0 p-5 flex flex-col justify-between min-w-[320px]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#141418]/80 border border-white/15 font-mono text-[10px] font-semibold text-[#31FFFF]">
                        {indexLabel} / {String(CATEGORIES.length).padStart(2, '0')}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#141418]/80 border border-white/15 text-[10px] font-semibold text-white/90">
                        3 core product lines below
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-4">
                      <div className="space-y-1 max-w-md">
                        <h3 className="text-xl xl:text-2xl font-bold text-white tracking-tight">
                          {cat.name}
                        </h3>
                        <p className="text-xs sm:text-sm text-white/85 leading-snug">
                          {cat.tagline}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          pause();
                          onOpenInquiry(cat.name);
                        }}
                        className="flex-shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#141418] hover:bg-[#ECEBF9] text-xs font-bold transition-colors"
                      >
                        <span>Request {cat.shortName}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                {isActive && (
                  <span
                    key={`blade-prog-${activeIndex}-${isAutoplaying ? 'auto' : 'static'}`}
                    style={
                      isAutoplaying
                        ? ({ '--bs-tab-ms': `${TAB_INTERVAL_MS}ms` } as React.CSSProperties)
                        : undefined
                    }
                    className={`${
                      isAutoplaying ? 'bs-anim-progress' : ''
                    } absolute bottom-0 left-0 right-0 h-[3px] bg-[#31FFFF]`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Stage 2: Compact Synchronized 3-Photo Product Row (visible together with Accordion on one screen) */}
        <div
          role="tabpanel"
          id={`goods-panel-${activeCategory.id}`}
          aria-labelledby={`goods-tab-${activeCategory.id}`}
          className="space-y-4"
        >
          <p className="lg:hidden text-xs sm:text-sm text-ink-muted leading-relaxed">
            {activeCategory.tagline}
          </p>

          <div
            key={activeCategory.id}
            className="grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            {activeCategory.items.map((item, idx) => (
              <article
                key={item.slug}
                style={{ '--d': `${idx * 0.07}s` } as React.CSSProperties}
                className="group bs-anim-bento bg-surface border border-line hover:border-line-strong rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-300 hover:shadow-md hover:shadow-black/[0.06]"
              >
                <div>
                  <div className="relative h-[145px] sm:h-[155px] overflow-hidden bg-surface-subtle border-b border-line">
                    <img
                      src={item.image}
                      alt={item.alt}
                      width={800}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </div>
                  <div className="p-3.5 sm:p-4 space-y-1">
                    <h3 className="text-sm sm:text-base font-bold text-ink">{item.name}</h3>
                    <p className="text-xs text-ink-muted leading-snug">
                      {item.specs}
                    </p>
                  </div>
                </div>

                <div className="px-3.5 sm:px-4 pb-3 pt-2.5 border-t border-line flex items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] text-ink-muted">Confirmed on quote</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      pause();
                      onOpenInquiry(item.name);
                    }}
                    className="inline-flex items-center gap-1 font-bold text-accent hover:underline"
                  >
                    <span>Request this</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>

          {/* Bottom Disclaimer & Custom Request Bar */}
          <div className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-ink-muted text-center sm:text-left">
              Sample product photography. Exact models, specifications, and availability are confirmed in your written quote.
            </p>
            <Button
              variant="primary"
              className="flex-shrink-0 min-h-[40px] py-2 text-xs sm:text-sm"
              onClick={(e) => {
                e.stopPropagation();
                pause();
                onOpenInquiry(activeCategory.name);
              }}
            >
              <span>Request a custom item</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};
