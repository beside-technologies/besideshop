import React, { useEffect, useState } from 'react';
import { BrandLogo } from './ui/BrandLogo.tsx';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber.ts';

export type HowItWorksPhoneStep =
  | 'request'
  | 'quote'
  | 'payment'
  | 'checks'
  | 'shipping'
  | 'delivery';

interface HowItWorksPhoneShowcaseProps {
  step: HowItWorksPhoneStep;
  onUserInteract?: () => void;
  onSelectStep?: (index: number) => void;
}

const PHONE_DOCK_TABS: Array<{ step: HowItWorksPhoneStep; label: string; idx: number }> = [
  { step: 'request', label: 'Brief', idx: 0 },
  { step: 'quote', label: 'Quote', idx: 1 },
  { step: 'payment', label: 'Pay', idx: 2 },
  { step: 'checks', label: 'Chat', idx: 3 },
  { step: 'shipping', label: 'Track', idx: 4 },
  { step: 'delivery', label: 'Stats', idx: 5 },
];

interface RollingNgnProps {
  target: number;
  prefix?: string;
  className?: string;
}

const RollingNgn: React.FC<RollingNgnProps> = ({
  target,
  prefix = '+NGN ',
  className = '',
}) => {
  const [value, setValue] = useState(0);
  const animated = useAnimatedNumber(value, 850);

  useEffect(() => {
    setValue(0);
    const id = window.setTimeout(() => setValue(target), 70);
    return () => window.clearTimeout(id);
  }, [target]);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {prefix}
      {animated.toLocaleString('en-NG')}
    </span>
  );
};

interface ChatPreviewMedia {
  kind: 'photo' | 'video';
  src: string;
  caption: string;
  meta: string;
}

interface DynamicIslandPulse {
  label: string;
  tone: 'cyan' | 'emerald';
}

const STEP_ISLAND_ACTIVITY: Record<HowItWorksPhoneStep, DynamicIslandPulse> = {
  request: { label: 'Excel Attached', tone: 'emerald' },
  quote: { label: '2 Quote Options', tone: 'cyan' },
  payment: { label: 'Paid & Verified', tone: 'emerald' },
  checks: { label: 'QC Video Ready', tone: 'cyan' },
  shipping: { label: 'Customs Cleared', tone: 'cyan' },
  delivery: { label: 'Order Delivered', tone: 'emerald' },
};

export const HowItWorksPhoneShowcase: React.FC<HowItWorksPhoneShowcaseProps> = ({
  step,
  onUserInteract,
  onSelectStep,
}) => {
  const [chatStage, setChatStage] = useState<0 | 1 | 2>(0);
  const [customChatReply, setCustomChatReply] = useState<string | null>(null);
  const [uploadDone, setUploadDone] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [activeMedia, setActiveMedia] = useState<ChatPreviewMedia | null>(null);
  const [selectedQuoteMode, setSelectedQuoteMode] = useState<'air' | 'sea'>('air');
  const [quoteAccepted, setQuoteAccepted] = useState(false);
  const [paymentTab, setPaymentTab] = useState<'invoices' | 'proofs' | 'receipts'>('invoices');
  const [islandActivity, setIslandActivity] = useState<DynamicIslandPulse | null>(null);

  const [tilt, setTilt] = useState<{
    rx: number;
    ry: number;
    glareX: number;
    glareY: number;
    active: boolean;
  }>({
    rx: 0,
    ry: 0,
    glareX: 30,
    glareY: 20,
    active: false,
  });

  const triggerIsland = (pulse: DynamicIslandPulse, durationMs = 2300) => {
    setIslandActivity(pulse);
    return window.setTimeout(() => {
      setIslandActivity((prev) => (prev?.label === pulse.label ? null : prev));
    }, durationMs);
  };

  // Reset per-step interactive states cleanly when switching steps
  useEffect(() => {
    setActiveMedia(null);
    setQuoteAccepted(false);
    setCustomChatReply(null);
    setPaymentTab('invoices');
  }, [step]);

  // Dynamic Island Live Activity expansion synced with each step's milestone
  useEffect(() => {
    setIslandActivity(null);
    const delayMs = step === 'request' ? 1250 : step === 'payment' ? 1350 : 600;
    let clearTimer: number | null = null;
    const showTimer = window.setTimeout(() => {
      clearTimer = triggerIsland(STEP_ISLAND_ACTIVITY[step], 2400);
    }, delayMs);

    return () => {
      window.clearTimeout(showTimer);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, [step]);

  useEffect(() => {
    if (step !== 'request') {
      setUploadDone(false);
      return;
    }
    setUploadDone(false);
    const t = window.setTimeout(() => setUploadDone(true), 1250);
    return () => window.clearTimeout(t);
  }, [step]);

  useEffect(() => {
    if (step !== 'payment') {
      setPaymentConfirmed(false);
      return;
    }
    setPaymentConfirmed(false);
    const t = window.setTimeout(() => setPaymentConfirmed(true), 1350);
    return () => window.clearTimeout(t);
  }, [step]);

  useEffect(() => {
    if (step !== 'checks') {
      setChatStage(0);
      return;
    }
    setChatStage(0);
    const t1 = window.setTimeout(() => setChatStage(1), 1300);
    const t2 = window.setTimeout(() => setChatStage(2), 2550);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [step]);

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setTilt({
      ry: (nx - 0.5) * 10,
      rx: (0.5 - ny) * 8,
      glareX: Math.round(nx * 100),
      glareY: Math.round(ny * 100),
      active: true,
    });
  };

  const handleStageMouseLeave = () => {
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  const quoteSavingsTarget = selectedQuoteMode === 'sea' ? 840000 : 320000;
  const quoteSavingsNote =
    selectedQuoteMode === 'sea'
      ? 'Saved by choosing Sea Freight vs Air Freight on this brief.'
      : 'Saved vs target unit budget with faster 7 to 12 day Air Freight.';

  const displayedCustomerReply =
    customChatReply ?? 'Video looks great. Approved for air dispatch!';

  return (
    <div className="space-y-3">
      {/* Clean Adaptive Editorial Stage with subtle magnetic 3D phone tilt */}
      <div
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
        className="relative rounded-3xl bg-surface-soft border border-line bs-stage-grid px-4 py-6 sm:px-6 sm:py-7 overflow-hidden"
      >
        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
          {/* Primary Focus: Keynote-Grade Machined Titanium Smartphone Frame */}
          <div className="xl:col-span-7 flex flex-col items-center">
            <div
              className="bs-phone-tilt w-full max-w-[314px]"
              style={
                tilt.active
                  ? {
                      transform: `perspective(1200px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translateZ(6px)`,
                    }
                  : undefined
              }
            >
              <div className="bs-anim-phone-sway relative w-full">
                {/* Left Physical Titanium Buttons (Action switch + Volume Up / Down) */}
                <span
                  aria-hidden="true"
                  className="bs-phone-button absolute -left-[4px] top-[76px] w-[4px] h-5 rounded-l-[3px]"
                />
                <span
                  aria-hidden="true"
                  className="bs-phone-button absolute -left-[4px] top-[112px] w-[4px] h-10 rounded-l-[3px]"
                />
                <span
                  aria-hidden="true"
                  className="bs-phone-button absolute -left-[4px] top-[162px] w-[4px] h-10 rounded-l-[3px]"
                />
                {/* Right Physical Titanium Power Button */}
                <span
                  aria-hidden="true"
                  className="bs-phone-button absolute -right-[4px] top-[128px] w-[4px] h-14 rounded-r-[3px]"
                />

                {/* Outer Machined Titanium Chassis with Authentic Antenna Break-Lines */}
                <div className="bs-phone-chassis relative rounded-[44px] p-[3.5px]">
                  <span aria-hidden="true" className="absolute left-0 top-[54px] w-[3.5px] h-[2px] bg-[#141418]/70" />
                  <span aria-hidden="true" className="absolute right-0 top-[54px] w-[3.5px] h-[2px] bg-[#141418]/70" />
                  <span aria-hidden="true" className="absolute left-0 bottom-[54px] w-[3.5px] h-[2px] bg-[#141418]/70" />
                  <span aria-hidden="true" className="absolute right-0 bottom-[54px] w-[3.5px] h-[2px] bg-[#141418]/70" />

                  {/* Inner Jet-Black Glass OLED Bezel + Top Earpiece Micro-Slit */}
                  <div className="relative rounded-[40.5px] bg-[#08080C] p-[7.5px] ring-1 ring-white/15">
                    <span
                      aria-hidden="true"
                      className="absolute top-[3.5px] left-1/2 -translate-x-1/2 w-11 h-[2px] rounded-full bg-white/15"
                    />

                    {/* Inner Phone OLED Display Viewport */}
                    <div className="relative rounded-[33px] bg-bg overflow-hidden flex flex-col h-[456px] ring-1 ring-white/10">
                      {/* Dynamic Cursor-Responsive Glass Specular Sheen */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-300"
                        style={{
                          background: `radial-gradient(circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(255,255,255,${tilt.active ? '0.10' : '0.05'}) 0%, rgba(255,255,255,0) 58%)`,
                        }}
                      />

                      {/* Authentic iOS Status Bar + Animated Dynamic Island Live Activity */}
                      <div className="bg-surface px-4 pt-2 pb-1.5 flex items-center justify-between text-[10px] font-mono font-bold text-ink flex-shrink-0">
                        <span className="tracking-tight w-8">9:41</span>

                        {/* Smoothly Expanding / Contracting Dynamic Island Pill */}
                        <div
                          aria-live="polite"
                          className={`h-[20px] rounded-full bg-[#060609] ring-1 ring-white/15 px-2 flex items-center justify-between gap-1.5 shadow-inner overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            islandActivity ? 'w-[144px]' : 'w-[76px]'
                          }`}
                        >
                          {islandActivity ? (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                  islandActivity.tone === 'emerald'
                                    ? 'bg-emerald-400'
                                    : 'bg-[#31FFFF]'
                                }`}
                              />
                              <span className="text-[8.5px] font-sans font-bold text-white truncate">
                                {islandActivity.label}
                              </span>
                            </div>
                          ) : (
                            <span className="w-2.5 h-1 rounded-full bg-white/[0.08]" />
                          )}
                          <span className="w-2.5 h-2.5 rounded-full bg-[#15203E] ring-1 ring-white/25 flex items-center justify-center flex-shrink-0">
                            <span className="w-1 h-1 rounded-full bg-[#4F78FF]/75" />
                          </span>
                        </div>

                        <span className="inline-flex items-center justify-end gap-1 text-ink w-8" aria-hidden="true">
                          <svg width="12" height="8" viewBox="0 0 13 9" fill="currentColor">
                            <rect x="0" y="6" width="2" height="3" rx="0.5" />
                            <rect x="3.5" y="4.2" width="2" height="4.8" rx="0.5" />
                            <rect x="7" y="2.2" width="2" height="6.8" rx="0.5" />
                            <rect x="10.5" y="0" width="2" height="9" rx="0.5" />
                          </svg>
                          <svg width="16" height="8" viewBox="0 0 18 9" fill="none">
                            <rect x="0.6" y="0.6" width="14.2" height="7.8" rx="2" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
                            <rect x="2" y="2" width="10.4" height="5" rx="1" fill="currentColor" />
                            <rect x="15.8" y="2.7" width="1.5" height="3.6" rx="0.6" fill="currentColor" fillOpacity="0.55" />
                          </svg>
                        </span>
                      </div>

                      {/* Authentic BesideShop Mobile App Top Bar (AppLayout.tsx) */}
                      <div className="bg-surface border-b border-line px-3.5 py-1.5 flex items-center justify-between gap-2 flex-shrink-0">
                        <BrandLogo className="h-[18px] w-auto" />
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-md border border-line bg-surface-soft font-mono text-[10px] font-bold text-ink">
                            2
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-brand text-brand-ink text-[10px] font-bold">
                            + New
                          </span>
                        </div>
                      </div>

                      {/* Interactive In-Phone Media Preview Lightbox (Step 4 photo/video tap) */}
                      {activeMedia && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMedia(null);
                          }}
                          className="bs-anim-panel absolute inset-0 z-30 bg-[#141418]/95 p-4 flex flex-col justify-between text-white cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-[11px] pt-4">
                            <span className="font-mono font-semibold text-[#31FFFF]">
                              {activeMedia.kind === 'video' ? 'QC Video Clip' : 'Inspection Photo'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMedia(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-bold"
                            >
                              Close
                            </button>
                          </div>

                          <div className="space-y-2">
                            <div className="relative rounded-xl overflow-hidden border border-white/15 aspect-[4/3]">
                              <img
                                src={activeMedia.src}
                                alt={activeMedia.caption}
                                className="w-full h-full object-cover"
                              />
                              {activeMedia.kind === 'video' && (
                                <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                                  <span className="px-3 py-1 rounded-full bg-[#141418]/85 border border-white/25 font-mono text-[10px] font-bold text-white">
                                    0:24 QC Inspection Clip
                                  </span>
                                </div>
                              )}
                            </div>
                            <div className="text-xs font-bold">{activeMedia.caption}</div>
                            <div className="text-[11px] text-white/75">{activeMedia.meta}</div>
                          </div>

                          <div className="text-[10px] text-white/60 text-center pb-1">
                            Tap anywhere to return to Order Chat
                          </div>
                        </div>
                      )}

                      {/* Spacious, Interactive Mobile Screen Body */}
                      <div className="flex-1 bg-surface-soft px-3.5 py-2.5 flex flex-col justify-between overflow-y-auto">
                        {/* STEP 1: REQUEST */}
                        {step === 'request' && (
                          <div key="phone-req" className="bs-anim-phone-screen space-y-2.5 h-full flex flex-col justify-between">
                            <div className="space-y-2">
                              <div className="bs-anim-toast rounded-xl border border-brand/30 bg-surface px-3 py-1.5 flex items-center justify-between gap-2 shadow-sm">
                                <span className="text-[11px] font-bold text-ink truncate">
                                  BS-REQ-1042 saved
                                </span>
                                <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full status-success border flex-shrink-0">
                                  Submitted
                                </span>
                              </div>

                              <div className="bg-surface rounded-xl border border-line p-2.5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-ink">Sourcing Brief</span>
                                  <span className="text-[9.5px] font-semibold px-2 py-0.5 rounded status-info border">
                                    Solar & Power
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                                  <div className="rounded-lg bg-surface-soft border border-line px-2 py-1.5">
                                    <div className="text-[9.5px] text-ink-muted">Destination</div>
                                    <div className="font-bold text-ink">Lagos, NG</div>
                                  </div>
                                  <div className="rounded-lg bg-surface-soft border border-line px-2 py-1.5">
                                    <div className="text-[9.5px] text-ink-muted">Bulk list</div>
                                    <div className="font-mono font-bold text-ink">14 SKUs</div>
                                  </div>
                                </div>

                                <div className="rounded-lg border border-dashed border-brand bg-tint px-2.5 py-2 space-y-1.5">
                                  <div className="flex items-center justify-between text-[10.5px]">
                                    <span className="font-mono font-bold text-ink truncate">
                                      q4-bulk-order.xlsx
                                    </span>
                                    <span
                                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                        uploadDone ? 'status-success' : 'status-info'
                                      }`}
                                    >
                                      {uploadDone ? 'Attached' : 'Uploading'}
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                                    <div className="bs-anim-upload h-full w-full rounded-full bg-brand" />
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="bg-surface rounded-xl border border-line p-2 flex items-center gap-2.5">
                              <img
                                src="/images/catalog/solar-panels.jpg"
                                alt="Solar panel reference"
                                width={800}
                                height={600}
                                loading="lazy"
                                className="w-11 h-8 rounded-lg object-cover border border-line flex-shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-[10.5px] font-bold text-ink truncate">
                                  product-spec-photo.jpg
                                </div>
                                <div className="text-[9.5px] text-ink-muted">Reference attached</div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* STEP 2: INTERACTIVE QUOTE SELECTION */}
                        {step === 'quote' && (
                          <div key="phone-quote" className="bs-anim-phone-screen space-y-2 h-full flex flex-col justify-between">
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <div>
                                  <div className="text-xs font-bold text-ink">Written Quotation v1</div>
                                  <div className="text-[9.5px] text-ink-muted">Tap an option to compare</div>
                                </div>
                                <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full status-info border">
                                  2 Options
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUserInteract?.();
                                  setSelectedQuoteMode('air');
                                  setQuoteAccepted(false);
                                  triggerIsland({ label: 'Air: 7-12 Days', tone: 'cyan' }, 1800);
                                }}
                                className={`w-full text-left bg-surface rounded-xl p-2.5 space-y-1 transition-all ${
                                  selectedQuoteMode === 'air'
                                    ? 'border-2 border-brand shadow-sm'
                                    : 'border border-line hover:border-line-strong'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-bold text-ink">Air Freight</span>
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded status-success border">
                                    Faster
                                  </span>
                                </div>
                                <div className="font-mono text-sm font-bold text-ink">
                                  NGN 4,180,000
                                </div>
                                <div className="flex flex-wrap gap-1 text-[9.5px] font-semibold">
                                  <span className="px-1.5 py-0.5 rounded status-success border">
                                    Product: Fixed
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded status-warning border">
                                    Freight: Estimate
                                  </span>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUserInteract?.();
                                  setSelectedQuoteMode('sea');
                                  setQuoteAccepted(false);
                                  triggerIsland({ label: 'Saved NGN 840k', tone: 'emerald' }, 1800);
                                }}
                                className={`w-full text-left bg-surface rounded-xl p-2.5 space-y-1 transition-all ${
                                  selectedQuoteMode === 'sea'
                                    ? 'border-2 border-brand shadow-sm'
                                    : 'border border-line hover:border-line-strong'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-bold text-ink">Sea Freight</span>
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded status-info border">
                                    Save NGN 840k
                                  </span>
                                </div>
                                <div className="font-mono text-sm font-bold text-ink">
                                  NGN 3,340,000
                                </div>
                                <div className="text-[9.5px] text-ink-muted">
                                  Lower landed cost for heavier bulk cargo
                                </div>
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUserInteract?.();
                                setQuoteAccepted(true);
                                triggerIsland({ label: 'BS-INV-1042 Issued', tone: 'emerald' }, 2200);
                              }}
                              className={`w-full rounded-xl py-2 text-center text-[11px] font-bold transition-colors ${
                                quoteAccepted
                                  ? 'status-success border'
                                  : 'bg-brand text-brand-ink hover:bg-brand-hover'
                              }`}
                            >
                              {quoteAccepted
                                ? 'Accepted | Official Invoice Issued'
                                : `Accept ${selectedQuoteMode === 'air' ? 'Air' : 'Sea'} Option`}
                            </button>
                          </div>
                        )}

                        {/* STEP 3: INTERACTIVE PAYMENTS, INVOICES & RECEIPTS TABS */}
                        {step === 'payment' && (
                          <div key="phone-payment" className="bs-anim-phone-screen space-y-2.5 h-full flex flex-col justify-between">
                            <div className="space-y-2.5">
                              <div className="text-xs font-bold text-ink">
                                Payments, Invoices & Receipts
                              </div>

                              {/* Tappable Real Segmented Tabs */}
                              <div className="grid grid-cols-3 p-1 rounded-xl bg-surface border border-line text-[9.5px] font-bold text-center">
                                {(
                                  [
                                    { id: 'invoices', label: 'Invoices' },
                                    { id: 'proofs', label: 'Proofs' },
                                    { id: 'receipts', label: 'Receipts' },
                                  ] as const
                                ).map((tab) => (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUserInteract?.();
                                      setPaymentTab(tab.id);
                                      triggerIsland(
                                        {
                                          label:
                                            tab.id === 'invoices'
                                              ? 'BS-INV-1042 PDF'
                                              : tab.id === 'proofs'
                                              ? 'Transfer Matched'
                                              : 'Official Receipt',
                                          tone: tab.id === 'invoices' ? 'cyan' : 'emerald',
                                        },
                                        1800
                                      );
                                    }}
                                    className={`py-1 rounded-lg transition-colors ${
                                      paymentTab === tab.id
                                        ? 'bg-brand text-brand-ink'
                                        : 'text-ink-muted hover:text-ink'
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                ))}
                              </div>

                              {paymentTab === 'invoices' && (
                                <div className="bs-anim-panel space-y-2">
                                  <div className="bg-surface rounded-xl border border-line p-3 space-y-1.5">
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono text-xs font-bold text-ink">BS-INV-1042</span>
                                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full status-info border">
                                        Official PDF
                                      </span>
                                    </div>
                                    <div className="font-mono text-base font-bold text-ink">
                                      NGN 4,180,000
                                    </div>
                                    <div className="text-[10px] text-ink-muted">
                                      Itemised invoice with bank transfer account details
                                    </div>
                                  </div>

                                  <div className="bg-surface rounded-xl border border-line p-2.5 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono text-[10.5px] font-bold text-ink truncate">
                                        transfer-proof.pdf
                                      </span>
                                      <span
                                        className={`text-[9px] font-bold px-2 py-0.5 rounded-full border flex-shrink-0 ${
                                          paymentConfirmed ? 'status-success' : 'status-warning'
                                        }`}
                                      >
                                        {paymentConfirmed ? 'Confirmed' : 'Verifying'}
                                      </span>
                                    </div>
                                    <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                                      <div className="bs-anim-upload h-full w-full rounded-full bg-brand" />
                                    </div>
                                  </div>
                                </div>
                              )}

                              {paymentTab === 'proofs' && (
                                <div className="bs-anim-panel bg-surface rounded-xl border border-line p-3 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono text-xs font-bold text-ink">
                                      transfer-proof.pdf
                                    </span>
                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full status-success border">
                                      Verified
                                    </span>
                                  </div>
                                  <div className="font-mono text-sm font-bold text-ink">
                                    NGN 4,180,000
                                  </div>
                                  <p className="text-[10px] text-ink-muted leading-snug">
                                    Bank statement transfer verified by BesideShop finance. Supplier purchasing unlocked.
                                  </p>
                                </div>
                              )}

                              {paymentTab === 'receipts' && (
                                <div className="bs-anim-panel bg-surface rounded-xl border border-brand p-3 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono text-xs font-bold text-ink">
                                      BS-REC-1042
                                    </span>
                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full status-success border">
                                      Official Receipt
                                    </span>
                                  </div>
                                  <div className="font-mono text-base font-bold text-ink">
                                    NGN 4,180,000
                                  </div>
                                  <p className="text-[10px] text-ink-muted leading-snug">
                                    Paid in full. Download official server-issued PDF receipt anytime.
                                  </p>
                                </div>
                              )}
                            </div>

                            <div className="text-[10px] text-center font-semibold text-ink-muted">
                              Tap Invoices, Proofs, or Receipts above
                            </div>
                          </div>
                        )}

                        {/* STEP 4: INTERACTIVE ORDER CHAT WITH PHOTO, VIDEO & QUICK REPLY */}
                        {step === 'checks' && (
                          <div key="phone-checks" className="bs-anim-phone-screen h-full flex flex-col justify-between gap-1.5">
                            <div className="bg-surface rounded-xl border border-line px-2.5 py-1.5 flex items-center justify-between flex-shrink-0">
                              <span className="text-[10.5px] font-bold text-ink">
                                Order Chat | BS-ORD-1042
                              </span>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded status-success border">
                                Live
                              </span>
                            </div>

                            <div className="flex-1 flex flex-col justify-end space-y-1.5 min-h-0">
                              <div className="bs-anim-chat max-w-[95%] self-start rounded-2xl rounded-tl-sm bg-surface border border-line p-2 space-y-1.5 shadow-sm">
                                <div className="flex items-center justify-between text-[9.5px]">
                                  <span className="font-bold text-accent">BesideShop Sourcing</span>
                                  <span className="text-ink-muted">10:14</span>
                                </div>

                                <p className="text-[10.5px] text-ink leading-snug">
                                  120 units inspected & sealed. Tap photo or QC video to review.
                                </p>

                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUserInteract?.();
                                      setActiveMedia({
                                        kind: 'photo',
                                        src: '/images/hero-inspection.jpg',
                                        caption: 'Origin Hub QC Photo (1 of 4)',
                                        meta: 'Unit count, protective foam, and export seals verified.',
                                      });
                                    }}
                                    className="group relative rounded-lg overflow-hidden border border-line aspect-[16/10] text-left"
                                  >
                                    <img
                                      src="/images/hero-inspection.jpg"
                                      alt="Inspection photo"
                                      width={960}
                                      height={536}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#141418]/85 text-[8px] font-mono font-bold text-white">
                                      Photo
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUserInteract?.();
                                      setActiveMedia({
                                        kind: 'video',
                                        src: '/images/catalog/inverters.jpg',
                                        caption: 'Power-on Load Test & Sealing Clip',
                                        meta: '0:24 dated QC video uploaded from origin warehouse.',
                                      });
                                    }}
                                    className="group relative rounded-lg overflow-hidden border border-line aspect-[16/10] text-left"
                                  >
                                    <img
                                      src="/images/catalog/inverters.jpg"
                                      alt="Inspection video preview"
                                      width={800}
                                      height={600}
                                      className="w-full h-full object-cover brightness-90 group-hover:scale-105 transition-transform duration-300"
                                    />
                                    <span className="absolute inset-0 flex items-center justify-center">
                                      <span className="w-5 h-5 rounded-full bg-[#141418]/85 border border-white/40 flex items-center justify-center">
                                        <span className="ml-0.5 w-0 h-0 border-y-[3.5px] border-y-transparent border-l-[5px] border-l-white" />
                                      </span>
                                    </span>
                                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#141418]/85 text-[8px] font-mono font-bold text-[#31FFFF]">
                                      0:24
                                    </span>
                                  </button>
                                </div>
                              </div>

                              {chatStage === 1 && !customChatReply && (
                                <div className="bs-anim-chat self-end rounded-2xl rounded-tr-sm bg-brand px-3 py-1.5 flex items-center gap-1">
                                  <span style={{ '--d': '0s' } as React.CSSProperties} className="bs-anim-dot w-1.5 h-1.5 rounded-full bg-brand-ink" />
                                  <span style={{ '--d': '0.15s' } as React.CSSProperties} className="bs-anim-dot w-1.5 h-1.5 rounded-full bg-brand-ink" />
                                  <span style={{ '--d': '0.3s' } as React.CSSProperties} className="bs-anim-dot w-1.5 h-1.5 rounded-full bg-brand-ink" />
                                </div>
                              )}

                              {(chatStage === 2 || customChatReply) && (
                                <div
                                  key={displayedCustomerReply}
                                  className="bs-anim-chat max-w-[88%] self-end rounded-2xl rounded-tr-sm bg-brand text-brand-ink px-2.5 py-1.5 space-y-0.5 shadow-sm"
                                >
                                  <p className="text-[10.5px] leading-snug">{displayedCustomerReply}</p>
                                  <div className="text-[8.5px] text-brand-ink/75 text-right font-mono">
                                    10:16 | Sent
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Interactive Quick-Reply Chips */}
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {[
                                { short: 'Approve dispatch', full: 'Video looks great. Approved for air dispatch!' },
                                { short: 'Check weight', full: 'Thanks! Please confirm gross carton weight too.' },
                              ].map((chip) => (
                                <button
                                  key={chip.short}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUserInteract?.();
                                    setCustomChatReply(chip.full);
                                    triggerIsland({ label: 'Reply Sent', tone: 'emerald' }, 1700);
                                  }}
                                  className="flex-1 px-2 py-1 rounded-lg bg-surface border border-line hover:border-brand text-[9px] font-bold text-ink truncate transition-colors"
                                >
                                  {chip.short}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* STEP 5: SHIPPING */}
                        {step === 'shipping' && (
                          <div key="phone-ship" className="bs-anim-phone-screen space-y-2.5 h-full flex flex-col justify-between">
                            <div className="space-y-2.5">
                              <div className="bg-surface rounded-xl border border-line p-2.5 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-mono text-xs font-bold text-ink">BS-ORD-1042</span>
                                  <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full status-info border">
                                    In Transit
                                  </span>
                                </div>
                                <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                                  <div className="bs-anim-route h-full w-[78%] rounded-full bg-brand" />
                                </div>
                                <div className="grid grid-cols-4 text-[9px] font-semibold text-center">
                                  <span className="text-ink">Origin</span>
                                  <span className="text-ink">Air</span>
                                  <span className="text-accent font-bold">Customs</span>
                                  <span className="text-ink-muted">Door</span>
                                </div>
                              </div>

                              <div className="bg-surface rounded-xl border border-line p-2.5 space-y-2">
                                {[
                                  { label: 'Cleared Lagos customs review', time: 'Today, 09:10', active: true },
                                  { label: 'Departed origin consolidation hub', time: '2 days ago', active: false },
                                  { label: 'Checked in: 4 cartons (186 kg)', time: '4 days ago', active: false },
                                ].map((ev, idx) => (
                                  <div
                                    key={ev.label}
                                    style={{ '--d': `${idx * 0.12}s` } as React.CSSProperties}
                                    className="bs-anim-chat flex items-start gap-2 text-[10.5px]"
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${
                                        ev.active ? 'bg-brand animate-pulse' : 'bg-line-strong'
                                      }`}
                                    />
                                    <div>
                                      <div className={ev.active ? 'font-bold text-ink' : 'text-ink-muted'}>
                                        {ev.label}
                                      </div>
                                      <div className="text-[9px] font-mono text-ink-muted">{ev.time}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="bg-surface rounded-xl border border-line px-3 py-1.5 flex items-center justify-between text-[10.5px]">
                              <span className="text-ink-muted">Carrier tracker</span>
                              <span className="font-mono font-bold text-accent">/track live</span>
                            </div>
                          </div>
                        )}

                        {/* STEP 6: DELIVERY & ANALYTICS */}
                        {step === 'delivery' && (
                          <div key="phone-deliv" className="bs-anim-phone-screen space-y-2 h-full flex flex-col justify-between">
                            <div className="space-y-2">
                              <div className="bs-anim-toast rounded-xl border status-success px-2.5 py-1.5 flex items-center justify-between">
                                <div>
                                  <div className="text-[10.5px] font-bold">Order Delivered</div>
                                  <div className="text-[9px] opacity-90">Victoria Island, Lagos</div>
                                </div>
                                <span className="font-mono text-[9.5px] font-bold">BS-ORD-1042</span>
                              </div>

                              <div className="text-xs font-bold text-ink">Procurement Analytics</div>

                              <div className="grid grid-cols-2 gap-2">
                                <div className="bg-surface rounded-xl border border-line p-2 space-y-0.5">
                                  <div className="text-[9.5px] text-ink-muted">Confirmed spend</div>
                                  <div className="font-mono text-xs font-bold text-ink">NGN 18.45M</div>
                                </div>
                                <div className="bg-surface rounded-xl border border-line p-2 space-y-0.5">
                                  <div className="text-[9.5px] text-ink-muted">Delivered</div>
                                  <div className="font-mono text-xs font-bold text-ink">6 / 6</div>
                                </div>
                              </div>

                              <div className="bg-surface rounded-xl border border-line p-2.5 space-y-0.5">
                                <div className="text-[9.5px] font-semibold text-ink-muted">
                                  Verified savings vs budget
                                </div>
                                <div
                                  className="text-base font-bold"
                                  style={{ color: 'var(--status-success-ink)' }}
                                >
                                  <RollingNgn target={1420000} />
                                </div>
                              </div>
                            </div>

                            <div className="rounded-xl bg-brand text-brand-ink py-2 text-center text-[11px] font-bold">
                              Reorder with Saved Specs
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Interactive BesideShop App Bottom Tab Bar + iOS Home Indicator */}
                      <div className="bg-surface border-t border-line px-2 pt-1.5 pb-1.5 flex-shrink-0 space-y-1.5">
                        <div className="grid grid-cols-6 gap-0.5 text-center">
                          {PHONE_DOCK_TABS.map((tab) => {
                            const isCurrent = tab.step === step;
                            return (
                              <button
                                key={tab.step}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectStep?.(tab.idx);
                                }}
                                className={`py-1 rounded-lg text-[9px] font-bold transition-colors ${
                                  isCurrent
                                    ? 'bg-tint text-accent'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                {tab.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex justify-center">
                          <span aria-hidden="true" className="w-24 h-1 rounded-full bg-line-strong" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Synced Ground Shadow under the Levitating Phone */}
            <div
              aria-hidden="true"
              className="bs-anim-phone-shadow mt-3.5 h-3 w-48 rounded-full bg-black blur-md"
            />
          </div>

          {/* Layered Side Breakout Proof Column (synced live with phone taps!) */}
          <div className="hidden xl:flex xl:col-span-5 flex-col justify-center gap-3.5">
            {step === 'request' && (
              <div key="bo-req" className="bs-anim-breakout space-y-3">
                <div className="bs-anim-callout rounded-2xl bg-surface border border-line-strong p-4 space-y-3 shadow-lg shadow-black/[0.06]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                      Bulk Spreadsheet
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full status-success border">
                      .xlsx / .csv
                    </span>
                  </div>
                  <div className="space-y-1.5 font-mono text-[11px]">
                    {[
                      { sku: '550W Solar Panel', qty: '40 pcs' },
                      { sku: '5kVA Hybrid Inverter', qty: '10 pcs' },
                      { sku: '48V LiFePO4 Pack', qty: '20 pcs' },
                    ].map((row) => (
                      <div
                        key={row.sku}
                        className="flex items-center justify-between rounded-lg bg-surface-soft border border-line px-2.5 py-1.5"
                      >
                        <span className="font-sans font-medium text-ink truncate">{row.sku}</span>
                        <span className="text-accent font-bold flex-shrink-0">{row.qty}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-ink-muted leading-snug">
                    Upload your full Excel/CSV procurement sheet instead of typing items one by one.
                  </p>
                </div>
              </div>
            )}

            {step === 'quote' && (
              <div key={`bo-quote-${selectedQuoteMode}`} className="bs-anim-breakout space-y-3">
                <div className="bs-anim-callout rounded-2xl bg-surface border border-line-strong p-4 space-y-2 shadow-lg shadow-black/[0.06]">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                    {selectedQuoteMode === 'sea'
                      ? 'Competitive Quote Savings'
                      : 'Verified Savings vs Budget'}
                  </div>
                  <div
                    className="text-2xl font-bold"
                    style={{ color: 'var(--status-success-ink)' }}
                  >
                    <RollingNgn target={quoteSavingsTarget} />
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {quoteSavingsNote}
                  </p>
                </div>
                <div className="rounded-xl bg-surface border border-line px-3.5 py-2.5 text-[11px] text-ink-muted shadow-sm">
                  Tap <span className="font-bold text-ink">Air Freight</span> or{' '}
                  <span className="font-bold text-ink">Sea Freight</span> inside the phone to compare.
                </div>
              </div>
            )}

            {step === 'payment' && (
              <div key="bo-pay" className="bs-anim-breakout space-y-3">
                <div className="bs-anim-callout rounded-2xl bg-surface border border-line-strong p-4 space-y-2.5 shadow-lg shadow-black/[0.06]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                      Official Server PDF
                    </span>
                    <span className="font-mono text-[10px] text-ink-muted">BS-INV-1042</span>
                  </div>
                  <div className="text-sm font-bold text-ink">Invoice & Receipt auto-issued</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div className="rounded-lg bg-surface-soft border border-line p-2">
                      <div className="text-[10px] text-ink-muted">On accept</div>
                      <div className="font-bold text-ink mt-0.5">Official Invoice</div>
                    </div>
                    <div className="rounded-lg bg-surface-soft border border-line p-2">
                      <div className="text-[10px] text-ink-muted">On confirm</div>
                      <div
                        className="font-bold mt-0.5"
                        style={{ color: 'var(--status-success-ink)' }}
                      >
                        Official Receipt
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === 'checks' && (
              <div key="bo-checks" className="bs-anim-breakout space-y-3">
                <div className="bs-anim-callout rounded-2xl bg-surface border border-line-strong p-4 space-y-2.5 shadow-lg shadow-black/[0.06]">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                    Inside Order Chat
                  </div>
                  <div className="text-sm font-bold text-ink">Photos, QC video & Excel sheets</div>
                  <div className="rounded-lg bg-surface-soft border border-line px-3 py-2 flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-ink truncate">
                      packing-list.xlsx
                    </span>
                    <span className="text-accent font-bold flex-shrink-0">68 KB</span>
                  </div>
                  <p className="text-[11px] text-ink-muted leading-snug">
                    Tap the photo, 0:24 clip, or quick-reply buttons inside the phone to try the chat live.
                  </p>
                </div>
              </div>
            )}

            {step === 'shipping' && (
              <div key="bo-ship" className="bs-anim-breakout space-y-3">
                <div className="bs-anim-callout rounded-2xl bg-surface border border-line-strong p-4 space-y-2.5 shadow-lg shadow-black/[0.06]">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                    Origin Consolidation Hub
                  </div>
                  <div className="text-sm font-bold text-ink">Real weight & handover logs</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg bg-surface-soft border border-line p-2">
                      <div className="text-[10px] text-ink-muted">Checked in</div>
                      <div className="font-mono font-bold text-ink mt-0.5">4 cartons</div>
                    </div>
                    <div className="rounded-lg bg-surface-soft border border-line p-2">
                      <div className="text-[10px] text-ink-muted">Gross weight</div>
                      <div className="font-mono font-bold text-accent mt-0.5">186 kg</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-ink-muted leading-snug">
                    Synced live with carrier tracking and your public /track page.
                  </p>
                </div>
              </div>
            )}

            {step === 'delivery' && (
              <div key="bo-deliv" className="bs-anim-breakout space-y-3">
                <div className="bs-anim-callout rounded-2xl bg-surface border border-line-strong p-4 space-y-2 shadow-lg shadow-black/[0.06]">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
                    Verified Budget Savings
                  </div>
                  <div
                    className="text-2xl font-bold"
                    style={{ color: 'var(--status-success-ink)' }}
                  >
                    <RollingNgn target={1420000} />
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Every completed order builds your procurement history with one-click CSV export and saved specs.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-xs text-ink-muted text-center">
        Sample mobile portal preview. Tap inside the phone to try quotes, invoices, or chat, or click any step to pause and resume.
      </p>
    </div>
  );
};
