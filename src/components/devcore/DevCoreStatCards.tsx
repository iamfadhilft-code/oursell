'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Store,
  CheckCircle2,
  ShieldAlert,
  Clock,
  ArrowUpRight,
} from 'lucide-react';

interface AnimatedNumberProps {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}

/**
 * Smoothly animates numeric values from their previous value to the target value.
 */
export function AnimatedNumber({
  value,
  duration = 650,
  prefix = '',
  suffix = '',
  decimals = 0,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const previousRef = useRef(0);

  useEffect(() => {
    const start = previousRef.current;
    const end = Number.isFinite(value) ? value : 0;
    if (start === end) {
      setDisplayValue(end);
      return;
    }

    let frameId: number;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = start + (end - start) * eased;
      setDisplayValue(current);

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousRef.current = end;
        setDisplayValue(end);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration]);

  const formatted =
    decimals > 0
      ? displayValue.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : Math.round(displayValue).toLocaleString();

  return (
    <span>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export interface StoreKpiGridProps {
  totalStores: number;
  activeStores: number;
  suspendedStores: number;
  pendingQueue: number;
  isDark: boolean;
  onCardClick?: (card: 'total' | 'active' | 'suspended' | 'queue') => void;
  activeFilter?: 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'QUEUE';
}

/**
 * Enterprise 4-card KPI grid for Registered, Active, Suspended Stores and Onboarding Queue.
 */
export function StoreKpiGrid({
  totalStores,
  activeStores,
  suspendedStores,
  pendingQueue,
  isDark,
  onCardClick,
  activeFilter,
}: StoreKpiGridProps) {
  const activeRate = totalStores > 0 ? Math.round((activeStores / totalStores) * 100) : 100;

  const cards: Array<{
    key: 'total' | 'active' | 'suspended' | 'queue';
    label: string;
    value: number;
    subtitle: string;
    icon: React.ElementType;
    accentGradient: string;
    iconBg: string;
    badgeText: string;
    badgeClass: string;
    ringClass: string;
    isSelected: boolean;
  }> = [
    {
      key: 'total',
      label: 'Registered Stores',
      value: totalStores,
      subtitle: 'Total tenant organizations',
      icon: Store,
      accentGradient: 'from-[#1769E8] to-[#3B82F6]',
      iconBg: isDark
        ? 'bg-[#1769E8]/20 text-[#60A5FA] border-[#1769E8]/30'
        : 'bg-[#EEF5FF] text-[#1769E8] border-[#DCEAFF]',
      badgeText: 'All Tenants',
      badgeClass: isDark
        ? 'bg-[#1769E8]/15 text-[#93C5FD]'
        : 'bg-[#EEF5FF] text-[#1769E8]',
      ringClass: 'ring-2 ring-[#1769E8]/40 border-[#1769E8]/50',
      isSelected: activeFilter === 'ALL',
    },
    {
      key: 'active',
      label: 'Active Stores',
      value: activeStores,
      subtitle: `${activeRate}% operational uptime`,
      icon: CheckCircle2,
      accentGradient: 'from-emerald-500 to-teal-500',
      iconBg: isDark
        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
        : 'bg-emerald-50 text-emerald-600 border-emerald-100',
      badgeText: 'Live',
      badgeClass: isDark
        ? 'bg-emerald-500/15 text-emerald-300'
        : 'bg-emerald-50 text-emerald-700',
      ringClass: 'ring-2 ring-emerald-500/40 border-emerald-500/50',
      isSelected: activeFilter === 'ACTIVE',
    },
    {
      key: 'suspended',
      label: 'Suspended Stores',
      value: suspendedStores,
      subtitle: suspendedStores === 0 ? 'No suspended accounts' : 'Access & POS disabled',
      icon: ShieldAlert,
      accentGradient: 'from-rose-500 to-amber-500',
      iconBg: isDark
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/25'
        : 'bg-amber-50 text-amber-600 border-amber-100',
      badgeText: suspendedStores > 0 ? 'Restricted' : 'Clear',
      badgeClass:
        suspendedStores > 0
          ? isDark
            ? 'bg-rose-500/15 text-rose-300'
            : 'bg-rose-50 text-rose-600'
          : isDark
          ? 'bg-slate-800 text-slate-400'
          : 'bg-slate-100 text-slate-500',
      ringClass: 'ring-2 ring-amber-500/40 border-amber-500/50',
      isSelected: activeFilter === 'SUSPENDED',
    },
    {
      key: 'queue',
      label: 'Onboarding Queue',
      value: pendingQueue,
      subtitle: pendingQueue > 0 ? 'Awaiting Super Admin review' : 'All applications processed',
      icon: Clock,
      accentGradient: 'from-indigo-500 to-[#1769E8]',
      iconBg: isDark
        ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25'
        : 'bg-indigo-50 text-indigo-600 border-indigo-100',
      badgeText: pendingQueue > 0 ? 'Action Needed' : 'Up to date',
      badgeClass:
        pendingQueue > 0
          ? isDark
            ? 'bg-amber-500/20 text-amber-300'
            : 'bg-amber-50 text-amber-700'
          : isDark
          ? 'bg-slate-800 text-slate-400'
          : 'bg-slate-100 text-slate-500',
      ringClass: 'ring-2 ring-indigo-500/40 border-indigo-500/50',
      isSelected: activeFilter === 'QUEUE',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        const clickable = Boolean(onCardClick);

        return (
          <div
            key={card.key}
            onClick={() => onCardClick?.(card.key)}
            role={clickable ? 'button' : undefined}
            tabIndex={clickable ? 0 : undefined}
            onKeyDown={(e) => {
              if (clickable && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onCardClick?.(card.key);
              }
            }}
            className={`group relative overflow-hidden rounded-2xl border p-5 text-left transition-all duration-200 ${
              clickable ? 'cursor-pointer hover:-translate-y-0.5' : ''
            } ${
              isDark
                ? 'bg-[#0F172A] border-slate-800/90 hover:border-slate-700 shadow-saas-sm'
                : 'bg-white border-slate-200/80 hover:border-slate-300/90 shadow-saas-sm hover:shadow-saas-md'
            } ${card.isSelected ? card.ringClass : ''}`}
          >
            {/* Top Subtle Gradient Accent Bar */}
            <div
              className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.accentGradient} opacity-90`}
            />

            {/* Soft Corner Ambient Glow */}
            <div
              className={`pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gradient-to-br ${card.accentGradient} opacity-[0.06] group-hover:opacity-[0.12] transition-opacity duration-300`}
            />

            <div className="flex items-start justify-between gap-3">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${card.iconBg}`}
              >
                <Icon className="w-5 h-5 stroke-[2.1]" />
              </div>

              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${card.badgeClass}`}
              >
                {card.key === 'active' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                )}
                {card.badgeText}
              </span>
            </div>

            <div className="mt-4">
              <p
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {card.label}
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span
                  className={`text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums ${
                    isDark ? 'text-white' : 'text-[#0B1220]'
                  }`}
                >
                  <AnimatedNumber value={card.value} />
                </span>
                {clickable && (
                  <ArrowUpRight
                    className={`w-4 h-4 opacity-0 group-hover:opacity-100 transition-all duration-200 -translate-x-1 group-hover:translate-x-0 ${
                      isDark ? 'text-slate-400' : 'text-[#1769E8]'
                    }`}
                  />
                )}
              </div>
              <p
                className={`mt-1.5 text-xs font-medium ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {card.subtitle}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
