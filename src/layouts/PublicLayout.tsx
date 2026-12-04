import React, { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar.tsx';
import { Footer } from '../components/Footer.tsx';
import { QuickInquiryModal } from '../components/QuickInquiryModal.tsx';
import { CookieConsentBanner } from '../components/legal/CookieConsentBanner.tsx';
import { useScrollReveal } from '../hooks/useScrollReveal.ts';

export interface PublicOutletContext {
  openInquiry: (category?: string) => void;
  openCookiePreferences: () => void;
}

export const PublicLayout: React.FC = () => {
  const { pathname, hash } = useLocation();
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquiryCategory, setInquiryCategory] = useState<string | undefined>(undefined);
  const [cookiePreferencesOpen, setCookiePreferencesOpen] = useState(false);

  const containerRef = useScrollReveal(pathname);

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  const openInquiry = (category?: string) => {
    setInquiryCategory(category);
    setInquiryModalOpen(true);
  };

  return (
    <div ref={containerRef} className="min-h-screen bg-bg text-ink flex flex-col">
      <Navbar onStartRequest={() => openInquiry()} />

      <main className="flex-grow">
        <Outlet
          context={{
            openInquiry,
            openCookiePreferences: () => setCookiePreferencesOpen(true),
          } satisfies PublicOutletContext}
        />
      </main>

      <Footer
        onOpenCookiePreferences={() => setCookiePreferencesOpen(true)}
        onStartRequest={() => openInquiry()}
      />

      <QuickInquiryModal
        isOpen={inquiryModalOpen}
        onClose={() => setInquiryModalOpen(false)}
        defaultCategory={inquiryCategory}
      />

      <CookieConsentBanner
        preferencesModalOpen={cookiePreferencesOpen}
        onOpenPreferences={() => setCookiePreferencesOpen(true)}
        onClosePreferences={() => setCookiePreferencesOpen(false)}
      />
    </div>
  );
};
