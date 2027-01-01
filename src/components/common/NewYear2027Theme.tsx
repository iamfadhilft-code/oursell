'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Clock, PartyPopper, X } from 'lucide-react';
import {
  NEW_YEAR_START_MS,
  NEW_YEAR_MIDNIGHT_MS,
  NEW_YEAR_END_MS,
  evaluateNewYear2027Schedule,
} from '@/lib/schedule';

export { NEW_YEAR_START_MS, NEW_YEAR_MIDNIGHT_MS, NEW_YEAR_END_MS };

const SPARKLES = [
  { left: '5%', top: '12%', size: 8, color: '#FFD84D', delay: '0s', dur: '7s', shape: 'diamond' },
  { left: '14%', top: '36%', size: 6, color: '#25A56A', delay: '1.1s', dur: '8.5s', shape: 'circle' },
  { left: '24%', top: '18%', size: 9, color: '#6941E8', delay: '0.5s', dur: '9s', shape: 'diamond' },
  { left: '36%', top: '10%', size: 7, color: '#FFD84D', delay: '2.0s', dur: '7.5s', shape: 'circle' },
  { left: '49%', top: '20%', size: 8, color: '#25A56A', delay: '0.9s', dur: '8s', shape: 'diamond' },
  { left: '63%', top: '11%', size: 9, color: '#FFD84D', delay: '1.6s', dur: '9.5s', shape: 'circle' },
  { left: '76%', top: '26%', size: 7, color: '#6941E8', delay: '0.4s', dur: '7.2s', shape: 'diamond' },
  { left: '88%', top: '14%', size: 8, color: '#25A56A', delay: '1.9s', dur: '8.8s', shape: 'circle' },
  { left: '94%', top: '42%', size: 7, color: '#FFD84D', delay: '2.4s', dur: '8s', shape: 'diamond' },
  { left: '8%', top: '64%', size: 7, color: '#6941E8', delay: '1.3s', dur: '9.2s', shape: 'circle' },
  { left: '85%', top: '68%', size: 8, color: '#25A56A', delay: '0.8s', dur: '7.8s', shape: 'diamond' },
  { left: '42%', top: '78%', size: 6, color: '#FFD84D', delay: '2.6s', dur: '8.4s', shape: 'circle' },
  { left: '19%', top: '84%', size: 6, color: '#25A56A', delay: '1.5s', dur: '7.6s', shape: 'diamond' },
  { left: '71%', top: '82%', size: 7, color: '#FFD84D', delay: '0.3s', dur: '8.9s', shape: 'circle' },
];

const RISING_ORBS = [
  { left: '10%', size: 10, color: '#FFD84D', delay: '0s', dur: '6.5s', drift: '18px' },
  { left: '22%', size: 7, color: '#25A56A', delay: '1.4s', dur: '7.8s', drift: '-22px' },
  { left: '35%', size: 9, color: '#6941E8', delay: '2.6s', dur: '7.2s', drift: '14px' },
  { left: '52%', size: 8, color: '#FFD84D', delay: '0.8s', dur: '8.1s', drift: '-16px' },
  { left: '68%', size: 11, color: '#25A56A', delay: '2.1s', dur: '6.9s', drift: '20px' },
  { left: '81%', size: 7, color: '#6941E8', delay: '3.2s', dur: '7.5s', drift: '-18px' },
  { left: '91%', size: 9, color: '#FFD84D', delay: '1.1s', dur: '8.4s', drift: '-14px' },
];

const CONFETTI_COLORS = ['#25A56A', '#FFD84D', '#6941E8', '#1B8754', '#F5CB32', '#8B5CF6'];

interface CountdownParts {
  hours: string;
  minutes: string;
  seconds: string;
  totalMs: number;
  isNewYearLive: boolean;
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  tx: string;
  ty: string;
  rot: string;
  color: string;
  size: number;
  shape: 'rect' | 'circle' | 'diamond';
}

interface CursorSpark {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  diamond: boolean;
}

function getIstClock(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date(nowMs));
  } catch {
    return '';
  }
}

function getCountdownParts(diffMs: number): CountdownParts {
  if (diffMs <= 0) {
    return {
      hours: '00',
      minutes: '00',
      seconds: '00',
      totalMs: 0,
      isNewYearLive: true,
    };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return {
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
    totalMs: diffMs,
    isNewYearLive: false,
  };
}

function createBurstParticles(seed: number, x = 0, y = 0, count = 22): BurstParticle[] {
  return Array.from({ length: count }).map((_, i) => {
    const angle = (Math.PI * 2 * i) / count + ((seed + i) % 7) * 0.08;
    const dist = 75 + ((seed * 13 + i * 29) % 130);
    const tx = `${Math.round(Math.cos(angle) * dist)}px`;
    const ty = `${Math.round(Math.sin(angle) * dist - 40)}px`;
    const rot = `${140 + ((i * 67) % 280)}deg`;
    const shapes: Array<'rect' | 'circle' | 'diamond'> = ['rect', 'circle', 'diamond'];
    return {
      id: seed * 100 + i,
      x,
      y,
      tx,
      ty,
      rot,
      color: CONFETTI_COLORS[(seed + i) % CONFETTI_COLORS.length],
      size: 6 + ((i * 3) % 6),
      shape: shapes[i % shapes.length],
    };
  });
}

export function useNewYear2027() {
  const [state, setState] = useState<{
    isActive: boolean;
    isPreview: boolean;
    countdown: CountdownParts;
    istClock: string;
  }>({
    isActive: false,
    isPreview: false,
    countdown: {
      hours: '00',
      minutes: '00',
      seconds: '00',
      totalMs: 0,
      isNewYearLive: false,
    },
    istClock: '',
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleNext = (isLive: boolean) => {
      if (cancelled) return;
      // Avoid 1Hz re-renders across the entire app once 2027 is already live
      const delay = isLive ? 60_000 : 1000;
      timer = setTimeout(evaluate, delay);
    };

    const evaluate = () => {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('preview2027');
      if (q === '1') {
        try { sessionStorage.setItem('oursell_preview_2027', '1'); } catch {}
      } else if (q === '0') {
        try { sessionStorage.removeItem('oursell_preview_2027'); } catch {}
      }
      let storedPreview = false;
      try { storedPreview = sessionStorage.getItem('oursell_preview_2027') === '1'; } catch {}
      const isPreview = q === '1' || (q !== '0' && storedPreview);
      const now = Date.now();
      const schedule = evaluateNewYear2027Schedule(now);
      const isActive = isPreview || schedule.isActive;

      document.documentElement.dataset.oursellSeason = isActive ? 'newyear-2027' : 'default';

      setState({
        isActive,
        isPreview,
        countdown: schedule.countdown,
        istClock: schedule.istClock,
      });
      scheduleNext(schedule.countdown.isNewYearLive);
    };

    evaluate();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  return state;
}

/**
 * Grand Interactive 2027 Hero Showcase:
 * - 3D perspective tilt + moving radial spotlight on hover
 * - Click anywhere inside to burst confetti at cursor
 * - Orbital dashed rings, pulsing corner fireworks & rising golden/emerald orbs
 * - Ticking spring-pop IST countdown boxes
 * - Glossy light-sweep Celebrate button & infinite marquee ticker
 */
export function NewYear2027HeroShowcase() {
  const { isActive, isPreview, countdown, istClock } = useNewYear2027();
  const cardRef = useRef<HTMLDivElement>(null);
  const didMidnightSalvoRef = useRef(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const [bursts, setBursts] = useState<Array<{ seed: number; items: BurstParticle[] }>>([]);

  const fireBurstAt = useCallback((x: number, y: number, count = 24) => {
    const seed = Math.floor(Date.now() % 100000) + Math.floor(Math.random() * 999);
    const items = createBurstParticles(seed, x, y, count);
    setBursts((prev) => [...prev.slice(-4), { seed, items }]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.seed !== seed));
    }, 1350);
  }, []);

  const fireSalvo = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      const el = cardRef.current;
      const w = el?.offsetWidth ?? 600;
      const h = el?.offsetHeight ?? 360;
      fireBurstAt(w * 0.24, h * 0.36, 20);
      setTimeout(() => fireBurstAt(w * 0.76, h * 0.34, 20), 210);
      setTimeout(() => fireBurstAt(w * 0.5, h * 0.42, 30), 430);
    },
    [fireBurstAt]
  );

  // Auto welcoming burst on load
  useEffect(() => {
    if (!isActive) return;
    const t = setTimeout(() => fireSalvo(), 420);
    return () => clearTimeout(t);
  }, [isActive, fireSalvo]);

  // Auto grand salvo once when crossing Midnight (2027-01-01 00:00:00 IST)
  useEffect(() => {
    if (!isActive || !countdown.isNewYearLive || didMidnightSalvoRef.current) return;
    didMidnightSalvoRef.current = true;
    fireSalvo();
    const wave2 = setTimeout(() => fireSalvo(), 1600);
    return () => clearTimeout(wave2);
  }, [isActive, countdown.isNewYearLive, fireSalvo]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 5.5,
      ry: (px - 0.5) * 6.5,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    fireBurstAt(e.clientX - rect.left, e.clientY - rect.top, 20);
  };

  if (!isActive) return null;

  const isFinalMinute =
    !countdown.isNewYearLive && countdown.totalMs > 0 && countdown.totalMs <= 60_000;

  const tickerItems = [
    'WELCOME 2027',
    'SMARTER RETAIL',
    'FASTER BILLING',
    'ZERO LAG',
    'HAPPY NEW YEAR 2027',
    'LIVE IST SYNC',
  ];

  return (
    <div
      className="no-print relative z-10 max-w-5xl mx-auto px-1 sm:px-4 pt-2 sm:pt-3 pb-2"
      style={{ perspective: '1200px' }}
    >
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={handleCardClick}
        style={{
          transform: tilt.active
            ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.005)`
            : 'rotateX(0deg) rotateY(0deg) scale(1)',
          transition: tilt.active
            ? 'transform 90ms ease-out'
            : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
          transformStyle: 'preserve-3d',
        }}
        className={`relative overflow-hidden rounded-[26px] bg-white/95 backdrop-blur-md border cursor-pointer select-none ${
          isFinalMinute
            ? 'ny-final-minute-card border-[#25A56A]'
            : 'ny-aura-card border-[#FFD84D]'
        }`}
      >
        {/* Dynamic Cursor Spotlight Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: tilt.active ? 0.9 : 0,
            background: `radial-gradient(420px circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,216,77,0.22), rgba(37,165,106,0.08) 40%, transparent 70%)`,
          }}
        />

        {/* Ambient Floating Halos */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -start-16 w-64 h-64 rounded-full bg-[#25A56A]/18 blur-3xl animate-float-gentle"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -end-12 w-64 h-64 rounded-full bg-[#FFD84D]/28 blur-3xl animate-float-delayed"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 start-1/2 -translate-x-1/2 w-80 h-44 rounded-full bg-[#6941E8]/12 blur-3xl"
        />

        {/* Corner Firework Pulse Rings */}
        <span
          aria-hidden="true"
          className="ny-firework-pulse pointer-events-none absolute top-14 start-[14%] w-24 h-24 rounded-full border-2 border-[#25A56A]/40"
        />
        <span
          aria-hidden="true"
          className="ny-firework-pulse pointer-events-none absolute top-16 end-[12%] w-28 h-28 rounded-full border-2 border-[#FFD84D]/55"
          style={{ animationDelay: '1.2s' }}
        />
        <span
          aria-hidden="true"
          className="ny-firework-pulse pointer-events-none absolute bottom-20 start-[24%] w-20 h-20 rounded-full border-2 border-[#6941E8]/35"
          style={{ animationDelay: '2.1s' }}
        />

        {/* Rising Celebration Orbs */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {RISING_ORBS.map((orb, i) => (
            <span
              key={i}
              className="ny-rising-orb absolute bottom-6 rounded-full"
              style={
                {
                  left: orb.left,
                  width: orb.size,
                  height: orb.size,
                  backgroundColor: orb.color,
                  opacity: 0.45,
                  '--ny-orb-dur': orb.dur,
                  '--ny-orb-delay': orb.delay,
                  '--ny-drift-x': orb.drift,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Orbiting Dashed Rings Behind 2027 */}
        <div
          aria-hidden="true"
          className="ny-orbit-ring pointer-events-none absolute top-1/2 start-1/2 w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full border border-dashed border-[#25A56A]/25"
        />
        <div
          aria-hidden="true"
          className="ny-orbit-ring-rev pointer-events-none absolute top-1/2 start-1/2 w-[320px] h-[320px] sm:w-[430px] sm:h-[430px] rounded-full border border-dashed border-[#FFD84D]/35"
        />

        {/* Localized Click / Auto Confetti Bursts */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {bursts.map((burst) =>
            burst.items.map((p) => (
              <span
                key={`${burst.seed}-${p.id}`}
                className="ny-confetti-piece"
                style={
                  {
                    left: p.x,
                    top: p.y,
                    width: p.size,
                    height: p.shape === 'rect' ? p.size * 1.6 : p.size,
                    backgroundColor: p.color,
                    borderRadius: p.shape === 'circle' ? '9999px' : '2px',
                    '--ny-tx': p.tx,
                    '--ny-ty': p.ty,
                    '--ny-rot': p.rot,
                  } as React.CSSProperties
                }
              />
            ))
          )}
        </div>

        {/* Main Content */}
        <div className="relative z-10 px-5 sm:px-10 pt-7 sm:pt-9 pb-6 text-center flex flex-col items-center">
          {/* Top Status Row */}
          <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E9F8F0] border border-[#25A56A]/30 text-[#1B8754] text-[11px] font-bold tracking-wider uppercase animate-pulse-ring">
              <span className="w-2 h-2 rounded-full bg-[#25A56A] animate-pulse" />
              {countdown.isNewYearLive
                ? 'Happy New Year'
                : isFinalMinute
                  ? 'Final Countdown'
                  : 'Countdown to Midnight'}
            </span>
            {istClock && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF3E6] border border-[#E9E0D3] text-[#77716C] text-[11px] font-bold font-tabular">
                <Clock className="w-3 h-3 text-[#6941E8]" />
                <span>{istClock} IST</span>
              </span>
            )}
            {isPreview && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3EEFF] border border-[#6941E8]/30 text-[#6941E8] text-[10px] font-extrabold uppercase tracking-wider">
                Live Demo
              </span>
            )}
          </div>

          {/* GRAND UNMISTAKABLE 2027 */}
          <div className="relative flex items-center justify-center">
            <span
              className="ny-2027-text font-editorial font-black leading-[0.88] tracking-[-0.04em] text-[76px] sm:text-[108px] md:text-[134px]"
              aria-label="2027"
            >
              2027
            </span>
          </div>

          {/* Short Stylish Line */}
          <p className="mt-2 text-[14px] sm:text-[16px] font-semibold text-[#24212C] max-w-xl">
            New year. Faster billing.{' '}
            <span className="text-[#25A56A] font-extrabold">Bigger growth.</span>
          </p>
          <p className="mt-1 text-[11px] sm:text-[12px] text-[#77716C]">
            {countdown.isNewYearLive
              ? 'OURSELL wishes every store owner a prosperous 2027.'
              : 'Tap anywhere here for fireworks • Auto-live Dec 31, 11 PM IST → Jan 3, 12 AM IST'}
          </p>

          {/* Exact IST Countdown Blocks with Per-Second Tick Pop */}
          {!countdown.isNewYearLive && (
            <div className="mt-5 flex items-center justify-center gap-2 sm:gap-3">
              {[
                { label: 'HRS', value: countdown.hours, accent: 'border-[#25A56A]/40 text-[#1B8754]' },
                { label: 'MIN', value: countdown.minutes, accent: 'border-[#FFD84D] text-[#A16207]' },
                { label: 'SEC', value: countdown.seconds, accent: 'border-[#6941E8]/40 text-[#6941E8]' },
              ].map((unit, idx) => (
                <React.Fragment key={unit.label}>
                  {idx > 0 && (
                    <span className="text-xl sm:text-2xl font-black text-[#D6CCBD] pb-4 animate-pulse">
                      :
                    </span>
                  )}
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-[64px] sm:w-[78px] h-[58px] sm:h-[68px] rounded-[16px] bg-[#FFFCF6] border ${unit.accent} shadow-[0_8px_20px_rgba(20,35,60,0.07)] flex items-center justify-center font-tabular font-black text-[28px] sm:text-[34px] leading-none overflow-hidden`}
                    >
                      <span key={unit.value} className="ny-digit-tick inline-block">
                        {unit.value}
                      </span>
                    </div>
                    <span className="mt-1.5 text-[10px] font-extrabold tracking-[0.14em] text-[#77716C]">
                      {unit.label}
                    </span>
                  </div>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Glossy Light-Sweep Celebrate Button */}
          <div className="mt-5">
            <button
              type="button"
              onClick={fireSalvo}
              className="ny-sheen-btn btn-spring inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#24212C] hover:bg-[#17151D] text-white text-[12px] font-bold shadow-[0_10px_26px_rgba(20,35,60,0.18)] cursor-pointer"
            >
              <PartyPopper className="w-3.5 h-3.5 text-[#FFD84D]" />
              <span>{countdown.isNewYearLive ? 'Launch Fireworks' : 'Celebrate 2027'}</span>
            </button>
          </div>
        </div>

        {/* Smooth Infinite 2027 Marquee Ticker */}
        <div className="border-t border-[#E9E0D3] bg-[#FAF3E6]/85 py-2 overflow-hidden">
          <div className="ny-ticker-track">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex items-center gap-6 pe-6">
                {tickerItems.map((item) => (
                  <span
                    key={`${dup}-${item}`}
                    className="inline-flex items-center gap-2 text-[11px] font-extrabold tracking-[0.16em] text-[#24212C]/80 whitespace-nowrap"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#25A56A]" />
                    {item}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Global Scheduled 2027 Theme Engine:
 * - Cursor magic sparkle trail (desktop, throttled & lightweight)
 * - Top gradient scroll progress bar
 * - Scroll-parallax giant watermark "2027"
 * - Pop & bloom scroll animations on sections + cards
 * - Milestone scroll sparkle bursts
 * - Compact floating 2027 pill on scrolled / secondary pages
 */
export function NewYear2027Theme() {
  const pathname = usePathname();
  const { isActive, countdown, istClock } = useNewYear2027();
  const [isDismissed, setIsDismissed] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const [scrollBurst, setScrollBurst] = useState<{ seed: number; items: BurstParticle[] } | null>(null);
  const [cursorSparks, setCursorSparks] = useState<CursorSpark[]>([]);
  const hitMilestones = useRef<Set<number>>(new Set());
  const lastSparkRef = useRef(0);

  // Keep heavy celebration overlays off operational workspace routes so POS, chat, calls, and backoffice stay lag-free
  const isWorkspaceRoute = Boolean(
    pathname?.startsWith('/pos') ||
    pathname?.startsWith('/backoffice') ||
    pathname?.startsWith('/communication') ||
    pathname?.startsWith('/devcore') ||
    (pathname?.startsWith('/shop/') && pathname.includes('/admin'))
  );
  const isPosBilling = isWorkspaceRoute;

  // 1. Desktop Cursor Sparkle Trail (2027 celebration mode across the ENTIRE website!)
  useEffect(() => {
    if (typeof window === 'undefined' || !isActive || isPosBilling) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (prefersReduced || !isFinePointer) return;

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastSparkRef.current < 85) return;
      lastSparkRef.current = now;

      const id = Math.floor(now) + Math.floor(Math.random() * 100);
      const spark: CursorSpark = {
        id,
        x: e.clientX,
        y: e.clientY,
        color: CONFETTI_COLORS[id % CONFETTI_COLORS.length],
        size: 5 + (id % 5),
        diamond: id % 2 === 0,
      };
      setCursorSparks((prev) => [...prev.slice(-10), spark]);
      setTimeout(() => {
        setCursorSparks((prev) => prev.filter((s) => s.id !== id));
      }, 660);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [isActive, isPosBilling]);

  // 2. GPU scroll progress + parallax watermark + milestone pop bursts
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;

    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        const doc = document.documentElement;
        const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
        const y = window.scrollY;
        const pct = Math.min(100, Math.max(0, (y / maxScroll) * 100));
        setScrollProgress(pct);
        setScrollY(y);

        if (isActive && !isPosBilling) {
          [30, 60, 90].forEach((ms) => {
            if (pct >= ms && !hitMilestones.current.has(ms)) {
              hitMilestones.current.add(ms);
              const seed = Math.floor(Date.now() % 10000);
              setScrollBurst({ seed, items: createBurstParticles(seed, 0, 0, 16) });
              setTimeout(() => {
                setScrollBurst((cur) => (cur?.seed === seed ? null : cur));
              }, 1350);
            }
          });
        }

        rafId = 0;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pathname, isActive]);

  useEffect(() => {
    hitMilestones.current.clear();
  }, [pathname]);

  // 3. Pop & Bloom Scroll-Reveal for BOTH sections AND individual cards inside grids
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const isPublic =
      pathname === '/' || pathname === '/stores' || pathname === '/register-brand';
    if (!isPublic) return;

    const sections = Array.from(document.querySelectorAll('section, main > div')).slice(1);
    sections.forEach((el) => el.classList.add('ny-reveal-ready'));

    const cards = Array.from(
      document.querySelectorAll('section .grid > div, section .grid > a')
    );
    cards.forEach((card, i) => {
      const htmlEl = card as HTMLElement;
      htmlEl.classList.add('ny-pop-card');
      htmlEl.style.transitionDelay = `${(i % 4) * 75}ms`;
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('ny-reveal-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );

    sections.forEach((el) => observer.observe(el));
    cards.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname, isActive]);

  const showScrollBar = !isWorkspaceRoute && (isActive || pathname === '/' || pathname === '/stores');
  const showFloatingPill = !isWorkspaceRoute && !isDismissed && (pathname !== '/' || scrollY > 360);

  return (
    <>
      {/* Sleek Top Scroll Progress Bar (Entire Website in 2027 Mode) */}
      {showScrollBar && (
        <div
          aria-hidden="true"
          className="no-print fixed top-0 inset-x-0 z-[95] h-[4px] pointer-events-none bg-transparent"
        >
          <div
            className={`h-full origin-left transition-transform duration-100 ease-out ${
              isActive
                ? 'bg-gradient-to-r from-[#25A56A] via-[#FFD84D] to-[#6941E8]'
                : 'bg-[#25A56A]'
            }`}
            style={{ transform: `scaleX(${isActive ? Math.max(0.08, scrollProgress / 100) : scrollProgress / 100})` }}
          />
        </div>
      )}

      {/* FULL WEBSITE-WIDE Scheduled 2027 Celebration Mode */}
      {isActive && (
        <>
          {/* Cursor Magic Sparkle Trail (non-POS routes) */}
          {!isPosBilling &&
            cursorSparks.map((s) => (
              <span
                key={s.id}
                aria-hidden="true"
                className="ny-cursor-spark"
                style={{
                  left: s.x,
                  top: s.y,
                  width: s.size,
                  height: s.size,
                  backgroundColor: s.color,
                  borderRadius: s.diamond ? '2px' : '9999px',
                }}
              />
            ))}

          {/* Giant subtle scroll-parallax "2027" watermark across website */}
          {!isPosBilling && (
            <div
              aria-hidden="true"
              className="no-print pointer-events-none fixed inset-0 z-[2] overflow-hidden flex items-center justify-center"
            >
              <span
                className="font-editorial font-black text-[24vw] leading-none tracking-[-0.06em] text-[#25A56A]/[0.035] select-none transition-transform duration-150 ease-out"
                style={{
                  transform: `translate3d(${Math.sin(scrollProgress * 0.08) * 28}px, ${(scrollProgress - 50) * -2.2}px, 0) rotate(${(scrollProgress - 50) * 0.05}deg)`,
                }}
              >
                2027
              </span>
            </div>
          )}

          {/* Floating warm geometric dots/diamonds (public pages only to avoid workspace lag & overlap) */}
          {!isWorkspaceRoute && (
            <div
              aria-hidden="true"
              className="no-print pointer-events-none fixed inset-0 z-[5] overflow-hidden"
            >
              {SPARKLES.map((s, idx) => (
                <span
                  key={idx}
                  className="ny-sparkle absolute opacity-40"
                  style={{
                    left: s.left,
                    top: s.top,
                    width: s.size,
                    height: s.size,
                    backgroundColor: s.color,
                    borderRadius: s.shape === 'diamond' ? '2px' : '9999px',
                    transform: s.shape === 'diamond' ? 'rotate(45deg)' : undefined,
                    animationDelay: s.delay,
                    animationDuration: s.dur,
                  }}
                />
              ))}
            </div>
          )}

          {/* Scroll Milestone Burst Particles */}
          {scrollBurst && (
            <div
              aria-hidden="true"
              className="no-print pointer-events-none fixed top-1/2 start-1/2 z-[65] h-0 w-0"
            >
              {scrollBurst.items.map((p) => (
                <span
                  key={`${scrollBurst.seed}-${p.id}`}
                  className="ny-confetti-piece"
                  style={
                    {
                      width: p.size,
                      height: p.shape === 'rect' ? p.size * 1.5 : p.size,
                      backgroundColor: p.color,
                      borderRadius: p.shape === 'circle' ? '9999px' : '2px',
                      '--ny-tx': p.tx,
                      '--ny-ty': p.ty,
                      '--ny-rot': p.rot,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          {/* Pixel-perfect Centered Floating 2027 Pill */}
          {showFloatingPill && (
            <div className="no-print fixed top-20 sm:top-[76px] inset-x-0 z-[70] flex justify-center px-3 pointer-events-none">
              <div className="pointer-events-auto animate-hero-in inline-flex items-center gap-2.5 ps-3.5 pe-2 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-[#FFD84D] shadow-[0_8px_28px_rgba(20,35,60,0.10)] text-[#24212C] whitespace-nowrap">
                <span className="w-5 h-5 rounded-full bg-[#FFF3BF] text-[#A16207] flex items-center justify-center shrink-0">
                  <PartyPopper className="w-3 h-3" />
                </span>
                <span className="text-[11px] sm:text-[12px] font-bold tracking-tight">
                  {countdown.isNewYearLive ? (
                    <>
                      Happy New Year{' '}
                      <span className="text-[#25A56A] font-extrabold">2027</span>
                    </>
                  ) : (
                    <>
                      <span className="text-[#25A56A] font-extrabold">2027</span> in{' '}
                      <span className="font-tabular text-[#6941E8]">
                        {countdown.hours}:{countdown.minutes}:{countdown.seconds}
                      </span>
                      {istClock && (
                        <span className="hidden sm:inline text-[#77716C] font-semibold">
                          {' '}
                          IST
                        </span>
                      )}
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setIsDismissed(true)}
                  aria-label="Dismiss 2027 banner"
                  className="w-5 h-5 rounded-full hover:bg-[#FAF3E6] text-[#77716C] hover:text-[#24212C] flex items-center justify-center transition cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
