'use client';
import React from 'react';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  LabelLayoutConfig,
  PaperFormatType,
  ROLL_WIDTH_PRESETS,
  THERMAL_PRINTER_COMPATIBILITY_NOTICE,
} from '@/lib/barcode-studio/types';
import { CheckCircle2, FileSpreadsheet, Info, Receipt } from 'lucide-react';

interface FormatSelectorCardsProps {
  config: LabelLayoutConfig;
  onChange: (patch: Partial<LabelLayoutConfig>) => void;
}

export function FormatSelectorCards({ config, onChange }: FormatSelectorCardsProps) {
  const selectFormat = (formatType: PaperFormatType) => {
    if (formatType === 'A4_SHEET') {
      onChange({
        formatType: 'A4_SHEET',
        paperPreset: config.paperPreset || 'A4',
        pageWidthMm: config.a4Orientation === 'landscape' ? A4_HEIGHT_MM : A4_WIDTH_MM,
        pageHeightMm: config.a4Orientation === 'landscape' ? A4_WIDTH_MM : A4_HEIGHT_MM,
      });
    } else {
      onChange({
        formatType: 'THERMAL_ROLL',
      });
    }
  };

  const isA4 = config.formatType === 'A4_SHEET';
  const isThermal = config.formatType === 'THERMAL_ROLL';

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">1. Choose Printing Format</h2>
          <p className="text-xs text-slate-500">Select your sticker sheet or continuous thermal roll layout.</p>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {/* A4 BARCODE SHEET CARD */}
        <button
          type="button"
          onClick={() => selectFormat('A4_SHEET')}
          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col gap-2.5 ${
            isA4
              ? 'border-[#1769E8] bg-[#EFF5FF] shadow-sm ring-1 ring-[#1769E8]/20'
              : 'border-slate-200 bg-white hover:border-[#1769E8]/40 hover:bg-slate-50/70'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isA4 ? 'bg-[#1769E8] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            {isA4 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#1769E8] text-white">
                <CheckCircle2 className="w-3 h-3" /> Selected
              </span>
            )}
          </div>
          <div>
            <div className="font-bold text-sm text-slate-900">A4 Barcode Sheet</div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
              Portrait, Landscape, or custom sheets with auto-arranged rows, columns, margins, spacing &amp; pagination.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(['portrait', 'landscape'] as const).map((orient) => {
              const active = isA4 && config.paperPreset === 'A4' && config.a4Orientation === orient;
              return (
                <span
                  key={orient}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange({
                      formatType: 'A4_SHEET',
                      paperPreset: 'A4',
                      a4Orientation: orient,
                      pageWidthMm: orient === 'landscape' ? A4_HEIGHT_MM : A4_WIDTH_MM,
                      pageHeightMm: orient === 'landscape' ? A4_WIDTH_MM : A4_HEIGHT_MM,
                    });
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold capitalize border transition ${
                    active
                      ? 'bg-[#1769E8] text-white border-[#1769E8]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#1769E8]/50'
                  }`}
                >
                  A4 {orient}
                </span>
              );
            })}
            <span
              onClick={(e) => {
                e.stopPropagation();
                onChange({ formatType: 'A4_SHEET', paperPreset: 'CUSTOM' });
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition ${
                isA4 && config.paperPreset === 'CUSTOM'
                  ? 'bg-[#1769E8] text-white border-[#1769E8]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#1769E8]/50'
              }`}
            >
              Custom
            </span>
          </div>
        </button>

        {/* CONTINUOUS THERMAL BARCODE ROLL CARD */}
        <button
          type="button"
          onClick={() => selectFormat('THERMAL_ROLL')}
          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col gap-2.5 ${
            isThermal
              ? 'border-[#1769E8] bg-[#EFF5FF] shadow-sm ring-1 ring-[#1769E8]/20'
              : 'border-slate-200 bg-white hover:border-[#1769E8]/40 hover:bg-slate-50/70'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isThermal ? 'bg-[#1769E8] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <Receipt className="w-5 h-5" />
            </div>
            {isThermal && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#1769E8] text-white">
                <CheckCircle2 className="w-3 h-3" /> Selected
              </span>
            )}
          </div>
          <div>
            <div className="font-bold text-sm text-slate-900">Continuous Thermal Roll</div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
              40mm, 50mm, 58mm, 80mm or custom width rolls printed sequentially with configurable height &amp; gaps.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {ROLL_WIDTH_PRESETS.map((r) => {
              const active = isThermal && config.rollPreset === r.preset;
              return (
                <span
                  key={r.preset}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange({
                      formatType: 'THERMAL_ROLL',
                      rollPreset: r.preset,
                      ...(r.preset !== 'CUSTOM' ? { rollWidthMm: r.widthMm } : {}),
                    });
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition ${
                    active
                      ? 'bg-[#1769E8] text-white border-[#1769E8]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#1769E8]/50'
                  }`}
                >
                  {r.label}
                </span>
              );
            })}
          </div>
        </button>
      </div>

      {isThermal && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
          <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>{THERMAL_PRINTER_COMPATIBILITY_NOTICE}</span>
        </div>
      )}
    </section>
  );
}
