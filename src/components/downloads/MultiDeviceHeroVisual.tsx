'use client';

import React from 'react';
import { Monitor, Tablet, Smartphone, CheckCircle2, TrendingUp, ShoppingCart } from 'lucide-react';

export function MultiDeviceHeroVisual() {
  return (
    <div className="relative w-full max-w-2xl mx-auto select-none" aria-label="OURSELL running on desktop, tablet, and smartphone">
      {/* Ambient Emerald Glow */}
      <div className="absolute -inset-4 bg-gradient-to-tr from-[#10B981]/20 via-teal-500/10 to-transparent rounded-[18px] blur-2xl pointer-events-none" />

      <div className="relative bg-white border border-[#E9E0D3] rounded-[18px] p-4 sm:p-6 shadow-[0_14px_40px_rgba(20,35,60,0.09)]">
        {/* Desktop Frame */}
        <div className="bg-[#FAF3E6] border border-[#E9E0D3] rounded-[14px] overflow-hidden shadow-lg">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E9E0D3] bg-[#FAF3E6]">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#25A56A]">
              <Monitor className="w-3.5 h-3.5" />
              <span>OURSELL Desktop POS</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E9F8F0] text-[#167A4B] font-semibold">
              SYNCED
            </span>
          </div>

          <div className="p-4 grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#77716C]">Today&apos;s Revenue</p>
                  <p className="text-lg sm:text-xl font-black text-[#24212C]">₹48,920.00</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#25A56A] bg-[#E9F8F0] px-2 py-1 rounded-lg">
                  <TrendingUp className="w-3 h-3" /> +18.4%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#FAF3E6] border border-[#E9E0D3] rounded-xl p-2.5">
                  <p className="text-[10px] text-[#77716C]">Active Orders</p>
                  <p className="text-sm font-bold text-[#24212C] mt-0.5">24 Live</p>
                </div>
                <div className="bg-[#FAF3E6] border border-[#E9E0D3] rounded-xl p-2.5">
                  <p className="text-[10px] text-[#77716C]">Offline Queue</p>
                  <p className="text-sm font-bold text-[#25A56A] mt-0.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> 0 Pending
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-[#FAF3E6] border border-[#E9E0D3] rounded-xl p-2.5 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#167A4B]">
                <ShoppingCart className="w-3 h-3" />
                <span>Register #1</span>
              </div>
              <div className="space-y-1 my-2">
                <div className="h-1.5 rounded bg-emerald-500/30 w-full" />
                <div className="h-1.5 rounded bg-slate-700/70 w-4/5" />
                <div className="h-1.5 rounded bg-slate-700/70 w-3/5" />
              </div>
              <div className="text-[10px] font-bold text-center py-1 rounded-lg bg-[#25A56A] text-white">
                Charge ₹840
              </div>
            </div>
          </div>
        </div>

        {/* Tablet & Smartphone Row */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-stretch">
          {/* Tablet */}
          <div className="sm:col-span-3 bg-[#FAF3E6] border border-[#E9E0D3] rounded-[14px] p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#E9F8F0] border border-[#25A56A]/30 flex items-center justify-center text-[#25A56A] shrink-0">
                <Tablet className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#24212C]">Tablet Kiosk &amp; Kitchen</p>
                <p className="text-[11px] text-[#77716C]">iPadOS &amp; Android Tablets</p>
              </div>
            </div>
            <span className="text-[10px] font-mono text-[#25A56A] bg-[#E9F8F0] px-2 py-1 rounded-md">
              PWA / Native
            </span>
          </div>

          {/* Smartphone */}
          <div className="sm:col-span-2 bg-[#FAF3E6] border border-[#E9E0D3] rounded-[14px] p-3 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-[#A16207] shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#24212C] truncate">Mobile POS</p>
              <p className="text-[11px] text-[#77716C] truncate">iOS &amp; Android</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
