import React from 'react';
import { useOutletContext } from 'react-router-dom';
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
      <FeeCalculator />
      <ComparisonTable />
      <FaqSection />

      {/* Final Call to Action */}
      <section className="py-16 md:py-24 bg-surface-soft">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            Ready to source your next order?
          </h2>
          <p className="text-base sm:text-lg text-ink-muted max-w-2xl mx-auto leading-relaxed">
            Share what you want to source, your target quantity, and your delivery city in Nigeria. We will come back with an itemised written quote.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <Button
              variant="primary"
              className="px-6 py-3 min-h-[48px] text-base"
              onClick={() => openInquiry()}
            >
              <span>Start a request</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <LinkButton
              to="/pricing"
              variant="secondary"
              className="px-6 py-3 min-h-[48px] text-base"
            >
              View service fee schedule
            </LinkButton>
          </div>
        </div>
      </section>
    </>
  );
};
