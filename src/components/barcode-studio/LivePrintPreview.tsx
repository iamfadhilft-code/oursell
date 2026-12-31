'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatchItemSnapshot,
  ComputedLayoutMetrics,
  ExportType,
  LabelLayoutConfig,
  TEST_PRINT_REMINDER,
} from '@/lib/barcode-studio/types';
import {
  MM_TO_PX_AT_96_DPI,
  buildLabelPrefixOffsets,
  getSnapshotAtVirtualIndex,
  resolveSnapshotLabelInfo,
} from '@/lib/barcode-studio/layoutEngine';
import { ExportProgress } from '@/lib/barcode-studio/renderEngine';
import { BarcodeSvgLabel } from './BarcodeSvgLabel';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileImage,
  FileText,
  FlaskConical,
  Loader2,
  Maximize2,
  Printer,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface LivePrintPreviewProps {
  items: BatchItemSnapshot[];
  productHints: Map<string, string | null | undefined>;
  config: LabelLayoutConfig;
  metrics: ComputedLayoutMetrics;
  currency: string;
  batchName: string;
  onBatchNameChange: (name: string) => void;
  exportProgress: ExportProgress | null;
  onCancelExport: () => void;
  onExport: (type: ExportType, pageIndex?: number) => void;
  onTestPrint: () => void;
}

export function LivePrintPreview({
  items,
  productHints,
  config,
  metrics,
  currency,
  batchName,
  onBatchNameChange,
  exportProgress,
  onCancelExport,
  onExport,
  onTestPrint,
}: LivePrintPreviewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number>(0.8);
  const [currentPage, setCurrentPage] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [isPngMenuOpen, setIsPngMenuOpen] = useState(false);

  const { offsets, totalLabels } = useMemo(() => buildLabelPrefixOffsets(items), [items]);
  const totalPages = config.formatType === 'A4_SHEET' ? Math.max(1, metrics.estimatedPages) : 1;

  // Keep page index in bounds
  useEffect(() => {
    if (currentPage >= totalPages) setCurrentPage(Math.max(0, totalPages - 1));
  }, [currentPage, totalPages]);

  // Cache resolved barcode validation per unique product (never re-validates duplicates!)
  const resolvedByProductId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveSnapshotLabelInfo>>();
    for (const item of items) {
      map.set(item.productId, resolveSnapshotLabelInfo(item, config, productHints.get(item.productId)));
    }
    return map;
  }, [items, config, productHints]);

  const invalidCount = useMemo(() => {
    let n = 0;
    for (const item of items) {
      if (!resolvedByProductId.get(item.productId)?.valid) n++;
    }
    return n;
  }, [items, resolvedByProductId]);

  const fitToPage = () => {
    const container = viewportRef.current;
    if (!container) {
      setZoom(config.formatType === 'A4_SHEET' ? 0.65 : 1.15);
      return;
    }
    const availW = Math.max(240, container.clientWidth - 40);
    const targetMm = config.formatType === 'A4_SHEET' ? metrics.pageWidthMm : metrics.labelWidthMm;
    const rawW = targetMm * MM_TO_PX_AT_96_DPI;
    const fitted =
      config.formatType === 'A4_SHEET'
        ? availW / rawW
        : Math.min(1.6, availW / (rawW * 1.15));
    setZoom(Number(Math.min(2.2, Math.max(0.25, fitted)).toFixed(2)));
  };

  // Auto-fit when switching format or paper width
  useEffect(() => {
    fitToPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.formatType, metrics.pageWidthMm]);

  // Compute virtualized slice for A4 page OR thermal continuous roll
  const a4VisibleLabels = useMemo(() => {
    if (config.formatType !== 'A4_SHEET' || totalLabels === 0) return [];
    const start = currentPage * metrics.labelsPerPage;
    const end = Math.min(totalLabels, start + metrics.labelsPerPage);
    const list: Array<{ key: string; snapshot: BatchItemSnapshot; info: ReturnType<typeof resolveSnapshotLabelInfo> }> = [];
    for (let i = start; i < end; i++) {
      const snap = getSnapshotAtVirtualIndex(items, offsets, i);
      if (!snap) continue;
      const info = resolvedByProductId.get(snap.productId);
      if (info) list.push({ key: `${i}-${snap.productId}`, snapshot: snap, info });
    }
    return list;
  }, [config.formatType, totalLabels, currentPage, metrics.labelsPerPage, items, offsets, resolvedByProductId]);

  // Virtual windowing for thermal roll (renders at most ~24 labels even for 1,000+ batch!)
  const thermalWindow = useMemo(() => {
    if (config.formatType !== 'THERMAL_ROLL' || totalLabels === 0) {
      return { totalPx: 0, startIndex: 0, endIndex: 0, topSpacerPx: 0, visible: [] as Array<{ key: string; info: ReturnType<typeof resolveSnapshotLabelInfo> }> };
    }
    const labelPx = metrics.labelHeightMm * MM_TO_PX_AT_96_DPI * zoom;
    const gapPx = config.rollGapMm * MM_TO_PX_AT_96_DPI * zoom;
    const pitchPx = Math.max(8, labelPx + gapPx);
    const viewportH = viewportRef.current?.clientHeight || 520;
    const overscan = 4;
    const startIndex = Math.max(0, Math.floor(scrollTop / pitchPx) - overscan);
    const visibleCount = Math.min(30, Math.ceil(viewportH / pitchPx) + overscan * 2);
    const endIndex = Math.min(totalLabels, startIndex + visibleCount);

    const visible: Array<{ key: string; info: ReturnType<typeof resolveSnapshotLabelInfo> }> = [];
    for (let i = startIndex; i < endIndex; i++) {
      const snap = getSnapshotAtVirtualIndex(items, offsets, i);
      if (!snap) continue;
      const info = resolvedByProductId.get(snap.productId);
      if (info) visible.push({ key: `${i}-${snap.productId}`, info });
    }

    return {
      totalPx: totalLabels * pitchPx,
      startIndex,
      endIndex,
      topSpacerPx: startIndex * pitchPx,
      visible,
    };
  }, [config.formatType, config.rollGapMm, metrics.labelHeightMm, totalLabels, zoom, scrollTop, items, offsets, resolvedByProductId]);

  const busy = Boolean(exportProgress);
  const canExport = totalLabels > 0 && !busy;

  return (
    <div className="bg-white border border-[#E9E0D3] rounded-2xl shadow-sm flex flex-col h-full overflow-hidden">
      {/* Top Preview Toolbar */}
      <div className="px-4 py-3 border-b border-[#E9E0D3] flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#24212C]">Live Print Preview</h2>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#E9F8F0] text-[#25A56A]">
              {metrics.labelWidthMm}×{metrics.labelHeightMm} mm
            </span>
          </div>
          <p className="text-[10px] text-[#77716C] truncate">{metrics.dimensionsSummary}</p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Number(Math.max(0.25, z - 0.15).toFixed(2)))}
            title="Zoom Out"
            className="p-1.5 rounded-lg border border-[#E9E0D3] hover:bg-[#FFF8ED] text-[#5A544E] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono font-bold text-[#5A544E] w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Number(Math.min(2.2, z + 0.15).toFixed(2)))}
            title="Zoom In"
            className="p-1.5 rounded-lg border border-[#E9E0D3] hover:bg-[#FFF8ED] text-[#5A544E] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToPage}
            title="Fit to Page"
            className="px-2 py-1.5 rounded-lg border border-[#E9E0D3] hover:bg-[#FFF8ED] text-[#5A544E] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" /> Fit
          </button>
        </div>
      </div>

      {/* Warnings Bar */}
      {(metrics.warnings.length > 0 || invalidCount > 0) && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 space-y-1 text-[11px] text-amber-900">
          {invalidCount > 0 && (
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                {invalidCount} selected product{invalidCount > 1 ? 's have' : ' has'} missing or invalid barcode values for {config.barcodeFormat === 'AUTO' ? 'auto-detected' : config.barcodeFormat}. Switch format to Code 128 or update product barcode.
              </span>
            </div>
          )}
          {metrics.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* A4 Page Pagination Strip */}
      {config.formatType === 'A4_SHEET' && totalLabels > 0 && (
        <div className="px-4 py-1.5 bg-[#FFF8ED] border-b border-[#E9E0D3] flex items-center justify-between text-[11px]">
          <span className="text-[#77716C] font-medium">
            Showing page <strong className="text-[#24212C]">{currentPage + 1}</strong> of{' '}
            <strong className="text-[#24212C]">{totalPages}</strong> ({totalLabels} labels total)
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 0}
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              className="p-1 rounded border border-[#E9E0D3] bg-white hover:bg-[#F5EFE4] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages - 1}
              onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
              className="p-1 rounded border border-[#E9E0D3] bg-white hover:bg-[#F5EFE4] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Virtualized Canvas Viewport */}
      <div
        ref={viewportRef}
        onScroll={(e) => {
          if (config.formatType === 'THERMAL_ROLL') {
            setScrollTop(e.currentTarget.scrollTop);
          }
        }}
        className="relative flex-1 min-h-[360px] max-h-[540px] xl:max-h-[600px] overflow-auto bg-[#FAF3E6] p-5 flex justify-center items-start"
      >
        {/* Export Progress Overlay */}
        {exportProgress && (
          <div className="sticky top-4 z-30 w-full max-w-sm mx-auto bg-white/95 backdrop-blur border border-[#25A56A]/30 rounded-2xl shadow-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#24212C]">
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 text-[#25A56A] animate-spin" />
                {exportProgress.phase}
              </span>
              <span className="font-mono text-[#25A56A]">{exportProgress.percent}%</span>
            </div>
            <div className="w-full h-2 bg-[#F5EFE4] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#25A56A] transition-all duration-150"
                style={{ width: `${exportProgress.percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#77716C]">
              <span className="font-mono">
                {exportProgress.processed} / {exportProgress.total} labels
              </span>
              <button
                type="button"
                onClick={onCancelExport}
                className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-bold cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" /> Cancel
              </button>
            </div>
          </div>
        )}

        {!exportProgress && totalLabels === 0 && (
          <div className="m-auto text-center max-w-xs py-16 space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-white border border-[#E9E0D3] flex items-center justify-center mx-auto text-[#25A56A] shadow-xs">
              <Printer className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#24212C]">Select products to preview</h3>
            <p className="text-xs text-[#77716C]">
              Your exact physical print layout updates here immediately when you choose products or adjust dimensions.
            </p>
          </div>
        )}

        {/* A4 SHEET PHYSICAL SCALE PREVIEW */}
        {!exportProgress && totalLabels > 0 && config.formatType === 'A4_SHEET' && (
          <div
            style={{
              width: `${metrics.pageWidthMm * MM_TO_PX_AT_96_DPI * zoom}px`,
              height: `${metrics.pageHeightMm * MM_TO_PX_AT_96_DPI * zoom}px`,
              flexShrink: 0,
            }}
            className="relative"
          >
            <div
              style={{
                width: `${metrics.pageWidthMm * MM_TO_PX_AT_96_DPI}px`,
                height: `${metrics.pageHeightMm * MM_TO_PX_AT_96_DPI}px`,
                padding: `${config.marginTopMm}mm ${config.marginRightMm}mm ${config.marginBottomMm}mm ${config.marginLeftMm}mm`,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                display: 'grid',
                gridTemplateColumns: `repeat(${config.columns}, ${metrics.labelWidthMm}mm)`,
                gridAutoRows: `${metrics.labelHeightMm}mm`,
                columnGap: `${config.gapHorizontalMm}mm`,
                rowGap: `${config.gapVerticalMm}mm`,
              }}
              className="bg-white shadow-xl border border-[#D6CCBD] overflow-hidden"
            >
              {a4VisibleLabels.map(({ key, info }) => (
                <BarcodeSvgLabel
                  key={key}
                  productName={info.productName}
                  sku={info.sku}
                  sellingPrice={info.sellingPrice}
                  barcodeValue={info.barcodeValue}
                  effectiveFormat={info.effectiveFormat}
                  normalizedBarcode={info.normalizedBarcode}
                  valid={info.valid}
                  error={info.error}
                  widthMm={metrics.labelWidthMm}
                  heightMm={metrics.labelHeightMm}
                  config={config}
                  currency={currency}
                />
              ))}
            </div>
          </div>
        )}

        {/* VIRTUALIZED CONTINUOUS THERMAL ROLL PREVIEW */}
        {!exportProgress && totalLabels > 0 && config.formatType === 'THERMAL_ROLL' && (
          <div
            className="relative flex flex-col items-center shrink-0"
            style={{
              width: `${metrics.labelWidthMm * MM_TO_PX_AT_96_DPI * zoom}px`,
              height: `${thermalWindow.totalPx}px`,
            }}
          >
            <div
              className="flex flex-col items-center"
              style={{
                position: 'absolute',
                top: `${thermalWindow.topSpacerPx}px`,
                left: 0,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                gap: `${config.rollGapMm}mm`,
              }}
            >
              {thermalWindow.visible.map(({ key, info }) => (
                <BarcodeSvgLabel
                  key={key}
                  productName={info.productName}
                  sku={info.sku}
                  sellingPrice={info.sellingPrice}
                  barcodeValue={info.barcodeValue}
                  effectiveFormat={info.effectiveFormat}
                  normalizedBarcode={info.normalizedBarcode}
                  valid={info.valid}
                  error={info.error}
                  widthMm={metrics.labelWidthMm}
                  heightMm={metrics.labelHeightMm}
                  config={config}
                  currency={currency}
                  className="shadow-md"
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Batch Name + Actions Footer */}
      <div className="p-4 border-t border-[#E9E0D3] bg-white space-y-3">
        {totalLabels > 0 && config.formatType === 'THERMAL_ROLL' && totalLabels > 24 && (
          <div className="text-[10px] text-[#77716C] text-center">
            Virtualized preview active: rendering labels {thermalWindow.startIndex + 1}–{thermalWindow.endIndex} of {totalLabels} for smooth scrolling. All {totalLabels} labels are included in exports.
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <input
            type="text"
            value={batchName}
            onChange={(e) => onBatchNameChange(e.target.value)}
            placeholder="Batch name (optional, auto-named if blank)"
            className="flex-1 px-3 py-2 rounded-xl border border-[#E9E0D3] text-xs focus:outline-none focus:border-[#25A56A]"
          />
          <button
            type="button"
            disabled={!canExport}
            onClick={onTestPrint}
            className="px-3.5 py-2 rounded-xl border-2 border-[#25A56A] text-[#25A56A] hover:bg-[#E9F8F0] disabled:opacity-40 font-extrabold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            PRINT TEST LABEL
          </button>
        </div>

        {/* Exact required test-print reminder */}
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
          {TEST_PRINT_REMINDER}
        </p>

        {/* Four Primary Export & Print Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            disabled={!canExport}
            onClick={() => onExport('PDF')}
            className="px-3 py-2.5 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Download PDF
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={!canExport}
              onClick={() => setIsPngMenuOpen((v) => !v)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:bg-[#FFF8ED] disabled:opacity-40 text-[#24212C] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <FileImage className="w-3.5 h-3.5 text-[#25A56A]" />
              <span>PNG</span>
              <ChevronDown className="w-3 h-3 text-[#A19A90]" />
            </button>
            {isPngMenuOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-1.5 bg-white border border-[#E9E0D3] rounded-xl shadow-xl py-1 z-30 text-xs min-w-[170px]">
                <button
                  type="button"
                  onClick={() => {
                    setIsPngMenuOpen(false);
                    onExport('PNG');
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#E9F8F0] text-[#5A544E] font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#25A56A]" /> Single Label PNG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPngMenuOpen(false);
                    onExport('PNG_SHEET', currentPage);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#E9F8F0] text-[#5A544E] font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <FileImage className="w-3.5 h-3.5 text-[#25A56A]" />
                  {config.formatType === 'A4_SHEET' ? `Sheet Page ${currentPage + 1} PNG` : 'Roll Strip PNG'}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canExport}
            onClick={() => onExport('ZIP')}
            className="px-3 py-2.5 rounded-xl border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:bg-[#FFF8ED] disabled:opacity-40 text-[#24212C] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileArchive className="w-3.5 h-3.5 text-[#25A56A]" />
            Download ZIP
          </button>

          <button
            type="button"
            disabled={!canExport}
            onClick={() => onExport('PRINT')}
            className="px-3 py-2.5 rounded-xl bg-[#24212C] hover:bg-[#17151D] disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Direct Print
          </button>
        </div>
      </div>
    </div>
  );
}
