'use client';

import React from 'react';
import { Monitor, Tablet, Smartphone, CheckCircle2, TrendingUp, ShoppingCart } from 'lucide-react';

export function MultiDeviceHeroVisual() {
  return (
    <div className="relative w-full max-w-2xl mx-auto select-none" aria-label="OURSELL running on desktop, tablet, and smartphone">
      {/* Ambient Emerald Glow */}
      <div className="absolute -inset-4 bg-gradient-to-tr from-[#10B981]/20 via-teal-500/10 to-transparent rounded-3xl blur-2xl pointer-events-none" />

      <div className="relative bg-[#0E1413] border border-[#1f2824] rounded-3xl p-4 sm:p-6 shadow-2xl">
        {/* Desktop Frame */}
        <div className="bg-[#080B0B] border border-[#24312C] rounded-2xl overflow-hidden shadow-lg">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1f2824] bg-[#0B100F]">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
              <Monitor className="w-3.5 h-3.5" />
              <span>OURSELL Desktop POS</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold">
              SYNCED
            </span>
          </div>

          <div className="p-4 grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Today&apos;s Revenue</p>
                  <p className="text-lg sm:text-xl font-black text-white">₹48,920.00</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg">
                  <TrendingUp className="w-3 h-3" /> +18.4%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#111917] border border-[#1f2824] rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-400">Active Orders</p>
                  <p className="text-sm font-bold text-white mt-0.5">24 Live</p>
                </div>
                <div className="bg-[#111917] border border-[#1f2824] rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-400">Offline Queue</p>
                  <p className="text-sm font-bold text-emerald-400 mt-0.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> 0 Pending
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-[#111917] border border-[#1f2824] rounded-xl p-2.5 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-300">
                <ShoppingCart className="w-3 h-3" />
                <span>Register #1</span>
              </div>
              <div className="space-y-1 my-2">
                <div className="h-1.5 rounded bg-emerald-500/30 w-full" />
                <div className="h-1.5 rounded bg-slate-700/70 w-4/5" />
                <div className="h-1.5 rounded bg-slate-700/70 w-3/5" />
              </div>
              <div className="text-[10px] font-bold text-center py-1 rounded-lg bg-[#10B981] text-slate-950">
                Charge ₹840
              </div>
            </div>
          </div>
        </div>

        {/* Tablet & Smartphone Row */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-stretch">
          {/* Tablet */}
          <div className="sm:col-span-3 bg-[#080B0B] border border-[#24312C] rounded-2xl p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Tablet className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">Tablet Kiosk &amp; Kitchen</p>
                <p className="text-[11px] text-slate-400">iPadOS &amp; Android Tablets</p>
              </div>
            </div>
            <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-md">
              PWA / Native
            </span>
          </div>

          {/* Smartphone */}
          <div className="sm:col-span-2 bg-[#080B0B] border border-[#24312C] rounded-2xl p-3 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">Mobile POS</p>
              <p className="text-[11px] text-slate-400 truncate">iOS &amp; Android</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
