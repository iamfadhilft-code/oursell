'use client';

import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import {
  DEFAULT_HOME_HOURS,
  OperatingHoursMap,
  buildWeeklyScheduleRows,
  getZonedNowParts,
  isStoreOpenNow,
} from '@/lib/schedule';

interface WeeklyScheduleCardProps {
  title?: string;
  subtitle?: string;
  hours?: OperatingHoursMap | unknown;
  fallbackHours?: OperatingHoursMap;
  className?: string;
}

export function WeeklyScheduleCard({
  title = 'Weekly Schedule',
  subtitle = 'Open all days including national holidays.',
  hours,
  fallbackHours = DEFAULT_HOME_HOURS,
  className = '',
}: WeeklyScheduleCardProps) {
  // Use a stable initial timestamp after mount to avoid hydration mismatches across timezones
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextTick = () => {
      const now = Date.now();
      setNowMs(now);
      // Align refresh to the next exact minute boundary so midnight rollover (e.g. Thu -> Fri) is immediate
      const msUntilNextMinute = 60_000 - (now % 60_000) + 50;
      timeoutId = setTimeout(scheduleNextTick, msUntilNextMinute);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (timeoutId) clearTimeout(timeoutId);
        scheduleNextTick();
      }
    };

    scheduleNextTick();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const effectiveNow = nowMs ?? Date.parse('2026-12-31T12:00:00+05:30');
  const rows = buildWeeklyScheduleRows(hours, effectiveNow, 'Asia/Kolkata', fallbackHours);
  const openInfo = isStoreOpenNow(hours, effectiveNow, 'Asia/Kolkata', fallbackHours);
  const istParts = getZonedNowParts(effectiveNow, 'Asia/Kolkata');

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E9E0D3]">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#25A56A]" />
          <h3 className="font-bold text-base text-[#24212C]">{title}</h3>
        </div>
        <div className="flex items-center gap-2">
          {nowMs !== null && (
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                openInfo.isOpen
                  ? 'bg-[#E9F8F0] text-[#1B8754] border-[#25A56A]/30'
                  : 'bg-[#FFF4EC] text-[#B45309] border-[#F59E0B]/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  openInfo.isOpen ? 'bg-[#25A56A] animate-pulse' : 'bg-[#D97706]'
                }`}
              />
              {openInfo.statusText}
            </span>
          )}
          <span className="text-[11px] text-[#77716C]">{subtitle}</span>
        </div>
      </div>

      <div className="divide-y divide-[#E9E0D3]/60 text-xs font-mono">
        {rows.map((row) =>
          nowMs !== null && row.isToday ? (
            <div
              key={row.key}
              className="py-3 px-3 bg-[#E9F8F0] rounded-xl border border-[#25A56A]/30 flex items-center justify-between font-bold my-1"
            >
              <div className="flex items-center gap-2">
                <span className="text-[#25A56A]">{row.label}</span>
                <span className="bg-[#25A56A] text-white text-[10px] uppercase px-2 py-0.5 rounded-full font-black">
                  TODAY
                </span>
                <span className="hidden sm:inline text-[10px] font-semibold text-[#1B8754]/80">
                  {istParts.formattedDate}
                </span>
              </div>
              <span className={row.isClosed ? 'text-amber-700' : 'text-[#24212C]'}>
                {row.rangeLabel}
              </span>
            </div>
          ) : (
            <div
              key={row.key}
              className="py-3 flex items-center justify-between text-[#77716C]"
            >
              <span>{row.label}</span>
              <span className={row.isClosed ? 'text-amber-700 font-semibold' : 'text-[#24212C] font-semibold'}>
                {row.rangeLabel}
              </span>
            </div>
          )
        )}
      </div>
    </div>
  );
}
