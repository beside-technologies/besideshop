import React, { useState, useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from './ui/BrandLogo.tsx';
import { ThemeSwitcher } from './ui/ThemeSwitcher.tsx';
import { useAuth } from '../context/AuthContext.tsx';

interface NavbarProps {
  onStartRequest: () => void;
}

const NAV_LINKS = [
  { to: '/how-it-works', homeSectionId: 'how-it-works', label: 'How It Works' },
  { to: '/pricing', homeSectionId: 'calculator', label: 'Pricing' },
  { to: '/track', homeSectionId: '', label: 'Track Order' },
  { to: '/faq', homeSectionId: 'faqs', label: 'FAQ' },
  { to: '/contact', homeSectionId: '', label: 'Contact' },
];

export const Navbar: React.FC<NavbarProps> = ({ onStartRequest }) => {
  const { pathname } = useLocation();
  const { user, isStaff } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeHomeSection, setActiveHomeSection] = useState<string>('');

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (pathname !== '/' || typeof IntersectionObserver === 'undefined') {
      setActiveHomeSection('');
      return;
    }

    const sectionIds = ['how-it-works', 'calculator', 'faqs'];
    const targets = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveHomeSection(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35] }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  const portalTarget = user ? '/app' : '/app/sign-in';
  const portalLabel = user ? 'Portal' : 'Sign in';

  return (
    <header
      className={`sticky top-0 z-40 bg-inverse-bg text-inverse-ink border-b border-inverse-border transition-shadow duration-200 ${
        scrolled ? 'shadow-md' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center flex-shrink-0 rounded-xl"
            aria-label="BesideShop Home"
          >
            <BrandLogo variant="dark" className="h-8 sm:h-9 w-auto" />
          </Link>

          <nav
            className="hidden lg:flex items-center gap-1 text-sm font-semibold"
            aria-label="Main navigation"
          >
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => {
                  const sectionActive =
                    pathname === '/' &&
                    item.homeSectionId !== '' &&
                    activeHomeSection === item.homeSectionId;
                  return `px-3.5 py-2 rounded-xl transition-colors whitespace-nowrap ${
                    isActive || sectionActive
                      ? 'bg-inverse-surface text-inverse-ink font-bold'
                      : 'text-inverse-muted hover:text-inverse-ink hover:bg-inverse-surface'
                  }`;
                }}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 flex-shrink-0">
            <ThemeSwitcher compact inverse />

            <div className="hidden sm:flex items-center gap-2">
              {isStaff && (
                <Link
                  to="/admin"
                  className="inline-flex items-center justify-center min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold text-inverse-accent hover:bg-inverse-surface transition-colors"
                >
                  Admin
                </Link>
              )}
              <Link
                to={portalTarget}
                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold bg-inverse-surface hover:bg-inverse-border text-inverse-ink border border-inverse-border transition-colors"
              >
                {portalLabel}
              </Link>
              <button
                type="button"
                onClick={onStartRequest}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#5149D0] hover:bg-[#625AE0] text-white border border-[#5149D0] transition-colors"
              >
                Start a request
              </button>
            </div>

            <Link
              to={portalTarget}
              className="sm:hidden inline-flex items-center justify-center min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-inverse-surface hover:bg-inverse-border text-inverse-ink border border-inverse-border transition-colors"
            >
              {portalLabel}
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 h-10 w-10 sm:h-11 sm:w-11 flex items-center justify-center text-inverse-ink bg-inverse-surface rounded-xl border border-inverse-border hover:bg-inverse-border transition-colors"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Smooth animated mobile menu transition */}
        <div
          id="mobile-nav-drawer"
          className={`lg:hidden grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            mobileMenuOpen ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          }`}
        >
          <div className="overflow-hidden">
            <div className="pt-4 pb-2 border-t border-inverse-border space-y-4">
              <nav className="flex flex-col space-y-1 text-base font-semibold" aria-label="Mobile navigation">
                <NavLink
                  to="/"
                  end
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `px-3 py-2.5 rounded-xl transition-colors ${
                      isActive
                        ? 'bg-inverse-surface text-inverse-ink font-bold'
                        : 'text-inverse-muted hover:text-inverse-ink hover:bg-inverse-surface'
                    }`
                  }
                >
                  Home
                </NavLink>
                {NAV_LINKS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    tabIndex={mobileMenuOpen ? 0 : -1}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `px-3 py-2.5 rounded-xl transition-colors ${
                        isActive
                          ? 'bg-inverse-surface text-inverse-ink font-bold'
                          : 'text-inverse-muted hover:text-inverse-ink hover:bg-inverse-surface'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </nav>

              <div className="pt-2 flex flex-col gap-2.5 sm:hidden">
                <button
                  type="button"
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onStartRequest();
                  }}
                  className="w-full inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#5149D0] hover:bg-[#625AE0] text-white border border-[#5149D0] transition-colors"
                >
                  Start a request
                </button>
                <Link
                  to={portalTarget}
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-inverse-surface hover:bg-inverse-border text-inverse-ink border border-inverse-border transition-colors"
                >
                  {user ? 'Open customer portal' : 'Sign in'}
                </Link>
                {isStaff && (
                  <Link
                    to="/admin"
                    tabIndex={mobileMenuOpen ? 0 : -1}
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-inverse-surface hover:bg-inverse-border text-inverse-accent border border-inverse-border transition-colors"
                  >
                    Open admin console
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
