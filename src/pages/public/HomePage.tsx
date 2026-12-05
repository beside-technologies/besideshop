import React from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PublicOutletContext } from '../../layouts/PublicLayout.tsx';
import { Hero } from '../../components/Hero.tsx';
import { ProductCatalog } from '../../components/ProductCatalog.tsx';
import { HowItWorks } from '../../components/HowItWorks.tsx';
import { WhoWeServe } from '../../components/WhoWeServe.tsx';
import { FeeCalculator } from '../../components/FeeCalculator.tsx';
import { ComparisonTable } from '../../components/ComparisonTable.tsx';
import { FaqSection } from '../../components/FaqSection.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';

export const HomePage: React.FC = () => {
  const { openInquiry } = useOutletContext<PublicOutletContext>();

  return (
    <>
      <Hero onStartRequest={() => openInquiry()} />
      <ProductCatalog onOpenInquiry={(cat) => openInquiry(cat)} />
      <HowItWorks />
      <WhoWeServe onStartRequest={(cat) => openInquiry(cat)} />
      <FeeCalculator onStartRequest={(cat) => openInquiry(cat)} />
      <ComparisonTable />
      <FaqSection />

      {/* Section 8: Framed Editorial Final Call to Action */}
      <section className="py-10 md:py-14 bg-surface-soft">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-surface border-2 border-brand shadow-lg shadow-black/[0.06] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-accent block">
                  Start Sourcing Today
                </span>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-ink tracking-tight leading-tight">
                  Ready to source your next order?
                </h2>
                <p className="text-sm sm:text-base text-ink-muted max-w-xl leading-relaxed">
                  Share your product brief, attach reference photos, or upload a bulk Excel/CSV list with your delivery city in Nigeria. We will come back with an itemised written quote.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <Button
                    variant="primary"
                    className="group px-6 py-3 min-h-[46px] text-sm sm:text-base"
                    onClick={() => openInquiry()}
                  >
                    <span>Start a request</span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Button>
                  <LinkButton
                    to="/pricing"
                    variant="secondary"
                    className="px-6 py-3 min-h-[46px] text-sm sm:text-base"
                  >
                    View service fee schedule
                  </LinkButton>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-line text-xs text-ink-muted">
                  <span>
                    <strong className="text-ink">6 countries</strong> sourced directly
                  </span>
                  <span>
                    <strong className="text-ink">Flat tiers</strong> published upfront
                  </span>
                  <Link to="/track" className="font-bold text-accent hover:underline">
                    Track an active shipment
                  </Link>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[300px] overflow-hidden bg-inverse-bg">
              <img
                src="/images/hero-warehouse.jpg"
                alt="BesideShop origin consolidation warehouse team preparing verified export cargo"
                width={1200}
                height={896}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover object-[center_56%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#111116]/75 via-transparent to-transparent"
              />
              <div className="absolute bottom-3.5 left-3.5 right-3.5 rounded-xl bg-surface border border-line-strong px-4 py-3 shadow-lg shadow-black/20 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                    BesideShop Managed Sourcing
                  </div>
                  <div className="text-xs font-bold text-ink mt-0.5">
                    Written quotes, pre-dispatch QC & door delivery in Nigeria
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
