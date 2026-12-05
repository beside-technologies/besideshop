import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { BrandLogo } from './ui/BrandLogo.tsx';
import { ThemeSwitcher } from './ui/ThemeSwitcher.tsx';
import { SOURCING_COUNTRIES_TEXT } from '../lib/sourcing.ts';

interface FooterProps {
  onOpenCookiePreferences: () => void;
  onStartRequest: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenCookiePreferences,
  onStartRequest,
}) => {
  return (
    <footer className="bg-inverse-bg text-inverse-ink border-t border-inverse-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-inverse-border">
          {/* Brand & Summary */}
          <div className="lg:col-span-4 space-y-4">
            <Link to="/" className="inline-block rounded-xl" aria-label="BesideShop Home">
              <BrandLogo variant="dark" className="h-9 w-auto" />
            </Link>
            <p className="text-sm text-inverse-muted leading-relaxed max-w-sm">
              Managed international sourcing from {SOURCING_COUNTRIES_TEXT} to Nigeria for businesses and individuals.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onStartRequest}
                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl bg-[#5149D0] hover:bg-[#625AE0] text-white text-xs font-bold transition-colors"
              >
                Start a sourcing request
              </button>
            </div>
          </div>

          {/* Categories */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-bold text-inverse-ink uppercase tracking-wider">
              What You Can Source
            </h3>
            <ul className="space-y-2.5 text-sm text-inverse-muted">
              <li>
                <Link to="/#services" className="hover:text-inverse-ink transition-colors">
                  Heavy-Duty Machines
                </Link>
              </li>
              <li>
                <Link to="/#services" className="hover:text-inverse-ink transition-colors">
                  Construction Equipment
                </Link>
              </li>
              <li>
                <Link to="/#services" className="hover:text-inverse-ink transition-colors">
                  Gadget Stores
                </Link>
              </li>
              <li>
                <Link to="/#services" className="hover:text-inverse-ink transition-colors">
                  Car Spare Parts
                </Link>
              </li>
              <li>
                <Link to="/#services" className="hover:text-inverse-ink transition-colors">
                  Solar & Household
                </Link>
              </li>
              <li>
                <Link to="/#services" className="hover:text-inverse-ink transition-colors">
                  Fashion & Hospitality
                </Link>
              </li>
            </ul>
          </div>

          {/* Platform */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-bold text-inverse-ink uppercase tracking-wider">
              Platform
            </h3>
            <ul className="space-y-2.5 text-sm text-inverse-muted">
              <li>
                <Link to="/how-it-works" className="hover:text-inverse-ink transition-colors">
                  How It Works
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="hover:text-inverse-ink transition-colors">
                  Service Fee Schedule
                </Link>
              </li>
              <li>
                <Link to="/track" className="hover:text-inverse-ink transition-colors">
                  Track Shipment
                </Link>
              </li>
              <li>
                <Link to="/faq" className="hover:text-inverse-ink transition-colors">
                  Frequently Asked Questions
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-inverse-ink transition-colors">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link to="/app/sign-in" className="hover:text-inverse-ink transition-colors">
                  Customer Portal
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact & Compliance */}
          <div className="lg:col-span-3 space-y-4">
            <h3 className="text-xs font-bold text-inverse-ink uppercase tracking-wider">
              Contact & Compliance
            </h3>
            <div className="space-y-2.5 text-sm text-inverse-muted">
              <a
                href="mailto:sales@besideshop.org"
                className="flex items-center gap-2 hover:text-inverse-ink transition-colors break-all"
              >
                <Mail className="w-4 h-4 text-inverse-accent flex-shrink-0" />
                <span>sales@besideshop.org</span>
              </a>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-inverse-accent flex-shrink-0" />
                <span>Nigeria</span>
              </div>
              <div className="flex items-start gap-2 text-xs text-inverse-muted pt-1">
                <ShieldCheck className="w-4 h-4 text-inverse-accent flex-shrink-0 mt-0.5" />
                <span>NDPA 2023 aligned privacy and cookie controls</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-inverse-muted">
          <div>
            &copy; {new Date().getFullYear()} BesideShop, a product of the BesideBanq group. All rights reserved.
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link to="/terms" className="hover:text-inverse-ink transition-colors rounded">
              Terms of Service
            </Link>
            <Link to="/privacy" className="hover:text-inverse-ink transition-colors rounded">
              Privacy Policy
            </Link>
            <Link to="/refund-policy" className="hover:text-inverse-ink transition-colors rounded">
              Refund and Defect Policy
            </Link>
            <button
              type="button"
              onClick={onOpenCookiePreferences}
              className="inline-flex items-center gap-1.5 text-inverse-accent hover:underline font-semibold transition-colors rounded"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Cookie Preferences</span>
            </button>
            <ThemeSwitcher compact inverse />
          </div>
        </div>
      </div>
    </footer>
  );
};
