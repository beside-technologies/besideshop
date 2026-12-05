import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAutoplayTabs } from '../hooks/useAutoplayTabs.ts';

const SHOWCASE_INTERVAL_MS = 5200;

const SHOWCASE_TABS = [
  { id: 'quote', shortLabel: '1. Written Quote' },
  { id: 'inspection', shortLabel: '2. Inspection' },
  { id: 'tracking', shortLabel: '3. Live Tracking' },
] as const;

const TRACKING_STAGES = [
  { label: 'Paid', done: true, active: false },
  { label: 'Factory', done: true, active: false },
  { label: 'Origin Hub', done: true, active: false },
  { label: 'In Transit', done: false, active: true },
  { label: 'Lagos Door', done: false, active: false },
] as const;

export const HeroLiveShowcase: React.FC = () => {
  const {
    sectionRef,
    activeIndex,
    selectIndex,
    isAutoplaying,
    pauseMotion,
    containerHandlers,
  } = useAutoplayTabs({
    count: SHOWCASE_TABS.length,
    intervalMs: SHOWCASE_INTERVAL_MS,
  });

  return (
    <aside
      ref={sectionRef}
      aria-label="BesideShop live portal preview"
      {...containerHandlers}
      className={`space-y-3 ${pauseMotion ? 'bs-paused' : ''}`}
    >
      <div className="relative rounded-2xl border border-line-strong bg-surface overflow-hidden shadow-lg shadow-black/[0.08]">
        {/* Top Real Editorial Photography Stage */}
        <div className="relative h-[220px] sm:h-[250px] lg:h-[268px] overflow-hidden bg-inverse-bg">
          <img
            src="/images/hero-warehouse.jpg"
            alt="BesideShop logistics quality inspector reviewing export cargo inside a consolidation warehouse"
            width={1200}
            height={896}
            fetchPriority="high"
            className="w-full h-full object-cover object-[center_56%] bs-anim-hero-pan"
          />

          {/* Subtle bottom contrast gradient strictly for overlaid UI legibility */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#141418]/85 via-[#141418]/20 to-[#141418]/25 pointer-events-none"
          />

          {/* Top floating label badges */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-[#141418]/85 border border-white/15 text-[11px] font-semibold text-white">
              BesideShop Portal Preview
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#141418]/85 border border-white/15 font-mono text-[11px] font-semibold text-[#31FFFF]">
              <span>BS-ORD-1042</span>
              <span className="text-white/50">|</span>
              <span className="text-white/90 font-sans">Sample</span>
            </div>
          </div>
        </div>

        {/* Anchored Real BesideShop Portal UI Panel */}
        <div className="-mt-7 sm:-mt-8 mx-3 sm:mx-3.5 mb-3 relative z-10 rounded-xl border border-line-strong bg-surface shadow-xl shadow-black/15 overflow-hidden">
          {/* Interactive Real-UI Tab Bar with Progress Indicator */}
          <div
            role="tablist"
            aria-label="BesideShop workflow preview stages"
            className="grid grid-cols-3 border-b border-line bg-surface-soft"
          >
            {SHOWCASE_TABS.map((tab, idx) => {
              const isActive = activeIndex === idx;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectIndex(idx);
                  }}
                  className={`relative px-2 sm:px-3 py-2.5 text-[11px] sm:text-xs font-bold flex items-center justify-center transition-colors ${
                    isActive
                      ? 'text-ink bg-surface'
                      : 'text-ink-muted hover:text-ink hover:bg-surface/60'
                  }`}
                >
                  <span className="truncate">{tab.shortLabel}</span>
                  {isActive && (
                    <span
                      key={`prog-${activeIndex}-${isAutoplaying ? 'auto' : 'static'}`}
                      style={
                        isAutoplaying
                          ? ({ '--bs-tab-ms': `${SHOWCASE_INTERVAL_MS}ms` } as React.CSSProperties)
                          : undefined
                      }
                      className={`${
                        isAutoplaying ? 'bs-anim-progress' : ''
                      } absolute bottom-0 left-0 right-0 h-[2.5px] bg-accent`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Animated Real Portal Panel Body */}
          <div className="p-3 sm:p-3.5 min-h-[172px] sm:min-h-[168px] flex flex-col justify-between">
            {activeIndex === 0 && (
              <div key="panel-quote" className="bs-anim-panel space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-ink">
                    Compare itemised quote options
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full status-info border">
                    Quote v1 | Sample
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl border-2 border-brand bg-tint space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-ink">Air Freight</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded status-success border">
                        Recommended
                      </span>
                    </div>
                    <div className="font-mono text-sm font-bold text-ink">NGN 4,180,000</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-ink-muted">
                      <span className="px-1.5 py-0.5 rounded status-success border font-semibold">
                        Product: Fixed
                      </span>
                      <span className="px-1.5 py-0.5 rounded status-warning border font-semibold">
                        Freight: Estimate
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl border border-line bg-surface-soft space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-ink">Sea Freight</span>
                      <span className="text-[10px] font-semibold text-ink-muted">Bulk option</span>
                    </div>
                    <div className="font-mono text-sm font-bold text-ink">NGN 3,340,000</div>
                    <div className="text-[10px] text-ink-muted">
                      Lower landed unit cost for heavier cargo
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 text-[11px] text-ink-muted border-t border-line">
                  <span>Official invoice issued only after you accept a quote</span>
                </div>
              </div>
            )}

            {activeIndex === 1 && (
              <div key="panel-inspection" className="bs-anim-panel space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-ink">
                    Pre-dispatch quality & count check
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full status-success border">
                    Cleared for shipping
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                  <div className="sm:col-span-5 relative rounded-lg overflow-hidden border border-line aspect-[16/10] bg-surface-soft">
                    <img
                      src="/images/hero-inspection.jpg"
                      alt="Quality inspection of stainless hardware in protective export foam packaging"
                      width={960}
                      height={536}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#141418]/80 text-[9px] font-mono font-semibold text-white">
                      Origin Warehouse QC
                    </span>
                  </div>

                  <div className="sm:col-span-7 space-y-2 text-xs">
                    {[
                      'Unit count & dimensions checked against specs',
                      'Protective export carton & seal verified',
                      'Dated photos & videos uploaded to your portal',
                    ].map((checkText) => (
                      <div key={checkText} className="flex items-start gap-2 text-ink">
                        <span
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1.5"
                          style={{ backgroundColor: 'var(--status-success-ink)' }}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] leading-snug">{checkText}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-ink-muted border-t border-line">
                  <span>Custom orders wait for your sample approval before production</span>
                </div>
              </div>
            )}

            {activeIndex === 2 && (
              <div key="panel-tracking" className="bs-anim-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-ink">BS-ORD-1042</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full status-info border">
                      In Transit to Nigeria
                    </span>
                  </div>
                  <Link
                    to="/track"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-accent hover:underline"
                  >
                    <span>Open Tracker</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>

                {/* Animated Milestone Progress Track */}
                <div className="pt-2 pb-1 space-y-2.5">
                  <div className="relative h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                    <div className="bs-anim-route h-full w-[76%] rounded-full bg-brand" />
                  </div>

                  <div className="grid grid-cols-5 gap-1 text-center">
                    {TRACKING_STAGES.map((stage) => (
                      <div key={stage.label} className="space-y-1.5">
                        <div className="flex justify-center">
                          {stage.done ? (
                            <span className="w-3 h-3 rounded-full bg-brand" />
                          ) : stage.active ? (
                            <span className="w-3 h-3 rounded-full border-2 border-brand bg-tint flex items-center justify-center">
                              <span className="w-1 h-1 rounded-full bg-brand animate-pulse" />
                            </span>
                          ) : (
                            <span className="w-3 h-3 rounded-full border border-line-strong bg-surface-soft" />
                          )}
                        </div>
                        <div
                          className={`text-[10px] leading-tight ${
                            stage.active
                              ? 'font-bold text-accent'
                              : stage.done
                              ? 'font-semibold text-ink'
                              : 'text-ink-muted'
                          }`}
                        >
                          {stage.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 text-[11px] text-ink-muted border-t border-line">
                  <span>Origin Warehouse to Air Cargo to Lagos Delivery</span>
                  <span className="font-semibold text-ink">Carrier link synced</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-xs text-ink-muted text-center lg:text-left">
        Sample portal preview. Real written quotes, dated inspection photos, and live shipment updates appear in your account.
      </p>
    </aside>
  );
};
