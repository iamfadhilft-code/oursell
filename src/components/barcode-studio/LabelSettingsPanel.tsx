'use client';
import React, { useState } from 'react';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  BarcodeTemplate,
  ExportDpi,
  LabelLayoutConfig,
  ROLL_WIDTH_PRESETS,
} from '@/lib/barcode-studio/types';
import { calculateRecommendedContentHeightMm } from '@/lib/barcode-studio/layoutEngine';
import { BarcodeFormatSelection } from '@/utils/barcodeUtils';
import { BookmarkPlus, ChevronDown, SlidersHorizontal } from 'lucide-react';

interface LabelSettingsPanelProps {
  config: LabelLayoutConfig;
  templates: BarcodeTemplate[];
  activeTemplateId: string | null;
  onChange: (patch: Partial<LabelLayoutConfig>) => void;
  onApplyTemplate: (template: BarcodeTemplate) => void;
  onSaveAsTemplate: () => void;
}

export function LabelSettingsPanel({
  config,
  templates,
  activeTemplateId,
  onChange,
  onApplyTemplate,
  onSaveAsTemplate,
}: LabelSettingsPanelProps) {
  const [openSection, setOpenSection] = useState<'paper' | 'barcode' | 'design'>('paper');
  const recommendedHeight = calculateRecommendedContentHeightMm(config);

  const numInput = (label: string, value: number, key: keyof LabelLayoutConfig, min: number, max: number, step = 1, unit = 'mm') => (
    <label className="block space-y-1">
      <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">{label}</span>
      <div className="relative">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) {
              onChange({ [key]: parsed } as Partial<LabelLayoutConfig>);
            }
          }}
          className="w-full px-2.5 py-1.5 pr-8 rounded-lg border border-slate-200 bg-white font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
        />
        {unit && (
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-400">
            {unit}
          </span>
        )}
      </div>
    </label>
  );

  return (
    <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      {/* Header + Quick Template Picker */}
      <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#1769E8]" />
          <h2 className="text-sm font-bold text-slate-900">3. Label &amp; Page Settings</h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {templates.length > 0 && (
            <select
              value={activeTemplateId || ''}
              onChange={(e) => {
                const tpl = templates.find((t) => t.id === e.target.value);
                if (tpl) onApplyTemplate(tpl);
              }}
              aria-label="Apply saved template"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-[#1769E8] max-w-[180px]"
            >
              <option value="">Load Template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.isDefault ? '★' : ''}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onSaveAsTemplate}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1769E8]/30 bg-[#EFF5FF] hover:bg-[#DCE9FF] text-[#1769E8] text-[11px] font-bold cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Save Template
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {/* SECTION A: PAPER / ROLL DIMENSIONS */}
        <div>
          <button
            type="button"
            onClick={() => setOpenSection(openSection === 'paper' ? 'barcode' : 'paper')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <span>{config.formatType === 'A4_SHEET' ? 'A4 Sheet Grid, Margins & Spacing' : 'Thermal Roll Dimensions & Gap'}</span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition ${openSection === 'paper' ? 'rotate-180' : ''}`} />
          </button>

          {openSection === 'paper' && (
            <div className="px-4 pb-4 space-y-3 bg-slate-50/40">
              {config.formatType === 'A4_SHEET' ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <label className="block space-y-1 col-span-2">
                      <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">Paper Mode</span>
                      <select
                        value={config.paperPreset === 'CUSTOM' ? 'CUSTOM' : config.a4Orientation}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'portrait') {
                            onChange({ paperPreset: 'A4', a4Orientation: 'portrait', pageWidthMm: A4_WIDTH_MM, pageHeightMm: A4_HEIGHT_MM });
                          } else if (v === 'landscape') {
                            onChange({ paperPreset: 'A4', a4Orientation: 'landscape', pageWidthMm: A4_HEIGHT_MM, pageHeightMm: A4_WIDTH_MM });
                          } else {
                            onChange({ paperPreset: 'CUSTOM' });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
                      >
                        <option value="portrait">A4 Portrait (210 × 297 mm)</option>
                        <option value="landscape">A4 Landscape (297 × 210 mm)</option>
                        <option value="CUSTOM">Custom Dimensions (mm)</option>
                      </select>
                    </label>
                    {numInput('Columns', config.columns, 'columns', 1, 12, 1, 'col')}
                    {numInput('Rows', config.rows, 'rows', 1, 30, 1, 'row')}
                  </div>

                  {config.paperPreset === 'CUSTOM' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {numInput('Page Width', config.pageWidthMm, 'pageWidthMm', 30, 500, 1, 'mm')}
                      {numInput('Page Height', config.pageHeightMm, 'pageHeightMm', 20, 1000, 1, 'mm')}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {numInput('Top Margin', config.marginTopMm, 'marginTopMm', 0, 50, 0.5, 'mm')}
                    {numInput('Bottom Margin', config.marginBottomMm, 'marginBottomMm', 0, 50, 0.5, 'mm')}
                    {numInput('Left Margin', config.marginLeftMm, 'marginLeftMm', 0, 50, 0.5, 'mm')}
                    {numInput('Right Margin', config.marginRightMm, 'marginRightMm', 0, 50, 0.5, 'mm')}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {numInput('Horizontal Spacing', config.gapHorizontalMm, 'gapHorizontalMm', 0, 30, 0.5, 'mm')}
                    {numInput('Vertical Spacing', config.gapVerticalMm, 'gapVerticalMm', 0, 30, 0.5, 'mm')}
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <label className="block space-y-1 col-span-2">
                      <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">Roll Width Preset</span>
                      <select
                        value={config.rollPreset}
                        onChange={(e) => {
                          const p = e.target.value as LabelLayoutConfig['rollPreset'];
                          const found = ROLL_WIDTH_PRESETS.find((r) => r.preset === p);
                          onChange({
                            rollPreset: p,
                            ...(found && p !== 'CUSTOM' ? { rollWidthMm: found.widthMm } : {}),
                          });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
                      >
                        {ROLL_WIDTH_PRESETS.map((r) => (
                          <option key={r.preset} value={r.preset}>
                            {r.label} — {r.note}
                          </option>
                        ))}
                      </select>
                    </label>
                    {numInput('Width', config.rollWidthMm, 'rollWidthMm', 20, 210, 1, 'mm')}
                    {numInput('Height', config.labelHeightMm, 'labelHeightMm', 12, 200, 1, 'mm')}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {numInput('Gap Between Labels', config.rollGapMm, 'rollGapMm', 0, 30, 0.5, 'mm')}
                    {numInput('Inner Padding', config.rollPaddingMm, 'rollPaddingMm', 0.5, 12, 0.5, 'mm')}
                    <label className="block space-y-1">
                      <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">Output Mode</span>
                      <select
                        value={config.rollMode}
                        onChange={(e) => onChange({ rollMode: e.target.value as LabelLayoutConfig['rollMode'] })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
                      >
                        <option value="continuous">Continuous Roll</option>
                        <option value="single_label_pages">1 Label / Page</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[11px]">
                    <span className="text-slate-600">
                      Auto content height for current elements: <strong className="font-mono text-slate-900">{recommendedHeight} mm</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange({ labelHeightMm: Math.max(15, Math.ceil(recommendedHeight)) })}
                      className="text-[#1769E8] font-bold hover:underline cursor-pointer shrink-0"
                    >
                      Auto-Fit Height
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* SECTION B: BARCODE FORMAT & QUIET ZONE */}
        <div>
          <button
            type="button"
            onClick={() => setOpenSection(openSection === 'barcode' ? 'design' : 'barcode')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <span>Barcode Symbology, Height &amp; Export DPI</span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition ${openSection === 'barcode' ? 'rotate-180' : ''}`} />
          </button>

          {openSection === 'barcode' && (
            <div className="px-4 pb-4 space-y-3 bg-slate-50/40">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">Barcode Standard</span>
                  <select
                    value={config.barcodeFormat}
                    onChange={(e) => onChange({ barcodeFormat: e.target.value as BarcodeFormatSelection })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
                  >
                    <option value="AUTO">Preserve Product Format (Auto)</option>
                    <option value="EAN13">EAN-13 (13 numeric digits + checksum)</option>
                    <option value="EAN8">EAN-8 (8 numeric digits + checksum)</option>
                    <option value="UPCA">UPC-A (12 numeric digits + checksum)</option>
                    <option value="CODE128">Code 128 (Alphanumeric ASCII)</option>
                    <option value="CODE39">Code 39 (Uppercase A–Z / 0–9)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">PNG / ZIP Resolution</span>
                  <select
                    value={config.exportDpi}
                    onChange={(e) => onChange({ exportDpi: Number(e.target.value) as ExportDpi })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
                  >
                    <option value={203}>203 DPI (Standard Thermal)</option>
                    <option value={300}>300 DPI (High Quality Retail)</option>
                    <option value={600}>600 DPI (Ultra Crisp Print)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {numInput('Barcode Height', config.barcodeHeightMm, 'barcodeHeightMm', 5, 60, 0.5, 'mm')}
                {numInput('Quiet Zone', config.quietZoneMm, 'quietZoneMm', 1.5, 10, 0.5, 'mm')}
              </div>
              <p className="text-[10px] text-slate-500">
                Strict validation enabled: arbitrary SKUs are never misrepresented as EAN or UPC codes. PDF exports always keep 100% vector barcode bars.
              </p>
            </div>
          )}
        </div>

        {/* SECTION C: VISIBLE ELEMENTS & TYPOGRAPHY */}
        <div>
          <button
            type="button"
            onClick={() => setOpenSection(openSection === 'design' ? 'paper' : 'design')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <span>Label Elements &amp; Typography</span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition ${openSection === 'design' ? 'rotate-180' : ''}`} />
          </button>

          {openSection === 'design' && (
            <div className="px-4 pb-4 space-y-3 bg-slate-50/40">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {([
                  ['showProductName', 'Product Name'],
                  ['showPrice', 'Selling Price'],
                  ['showBarcodeNumber', 'Barcode Number'],
                  ['showSku', 'SKU Code'],
                  ['showBorder', 'Cut Border Guide'],
                ] as Array<[keyof LabelLayoutConfig, string]>).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer hover:border-[#1769E8]/40"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(config[key])}
                      onChange={(e) => onChange({ [key]: e.target.checked } as Partial<LabelLayoutConfig>)}
                      className="w-3.5 h-3.5 accent-[#1769E8]"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {numInput('Text Size', config.fontSizePt, 'fontSizePt', 5, 18, 0.5, 'pt')}
                {numInput('Price Size', config.priceFontSizePt, 'priceFontSizePt', 5, 22, 0.5, 'pt')}
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wide">Alignment</span>
                  <select
                    value={config.textAlign}
                    onChange={(e) => onChange({ textAlign: e.target.value as LabelLayoutConfig['textAlign'] })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#1769E8]"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
