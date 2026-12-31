import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  BatchItemSnapshot,
  ComputedLayoutMetrics,
  ExpandedLabel,
  LabelLayoutConfig,
  StudioProduct,
  normalizeLayoutConfig,
} from './types';
import { resolveEffectiveBarcode } from '@/utils/barcodeUtils';

export const MM_TO_PX_AT_96_DPI = 96 / 25.4;
export const PT_TO_MM = 25.4 / 72;

export function mmToPx(mm: number, dpi = 96): number {
  return (mm * dpi) / 25.4;
}

export function ptToMm(pt: number): number {
  return pt * PT_TO_MM;
}

/**
 * Formats selling price cleanly without breaking Indian Rupee / currency symbols.
 */
export function formatPriceLabel(price: number, currency = '₹'): string {
  const num = Number.isFinite(Number(price)) ? Number(price) : 0;
  const formatted = Number.isInteger(num) ? num.toString() : num.toFixed(2);
  return `${currency || '₹'}${formatted}`;
}

/**
 * Estimates minimum required label content height in mm based on active text & barcode settings.
 */
export function calculateRecommendedContentHeightMm(config: LabelLayoutConfig): number {
  const pad = config.formatType === 'THERMAL_ROLL' ? config.rollPaddingMm : Math.min(2.5, Math.max(1.2, config.gapVerticalMm * 0.4 + 1));
  const titleMm = config.showProductName ? ptToMm(config.fontSizePt) * 1.45 + 0.8 : 0;
  const barcodeMm = Math.max(5, config.barcodeHeightMm);
  const digitsMm = config.showBarcodeNumber ? ptToMm(Math.max(5.5, config.fontSizePt * 0.9)) * 1.25 + 0.5 : 0;
  const footerMm = config.showPrice || config.showSku ? ptToMm(Math.max(config.priceFontSizePt, config.fontSizePt * 0.95)) * 1.35 + 1.0 : 0;
  return Number((pad * 2 + titleMm + barcodeMm + digitsMm + footerMm).toFixed(1));
}

/**
 * Single source of truth for physical millimeter dimensions, pagination, and layout warnings.
 */
export function calculateLayoutMetrics(
  rawConfig: LabelLayoutConfig,
  totalLabels: number
): ComputedLayoutMetrics {
  const config = normalizeLayoutConfig(rawConfig);
  const safeTotal = Math.max(0, Math.floor(totalLabels || 0));
  const warnings: string[] = [];

  if (config.formatType === 'A4_SHEET') {
    const pageWidthMm =
      config.paperPreset === 'A4'
        ? config.a4Orientation === 'landscape'
          ? A4_HEIGHT_MM
          : A4_WIDTH_MM
        : config.pageWidthMm;
    const pageHeightMm =
      config.paperPreset === 'A4'
        ? config.a4Orientation === 'landscape'
          ? A4_WIDTH_MM
          : A4_HEIGHT_MM
        : config.pageHeightMm;

    const usableW = pageWidthMm - config.marginLeftMm - config.marginRightMm - (config.columns - 1) * config.gapHorizontalMm;
    const usableH = pageHeightMm - config.marginTopMm - config.marginBottomMm - (config.rows - 1) * config.gapVerticalMm;

    const labelWidthMm = Math.max(10, Number((usableW / config.columns).toFixed(2)));
    const labelHeightMm = Math.max(10, Number((usableH / config.rows).toFixed(2)));
    const labelsPerPage = Math.max(1, config.rows * config.columns);
    const estimatedPages = safeTotal > 0 ? Math.ceil(safeTotal / labelsPerPage) : 1;

    if (usableW <= 0 || usableH <= 0) {
      warnings.push('Margins and spacing exceed the selected paper dimensions. Reduce margins, gaps, or grid count.');
    }
    if (labelWidthMm < 28) {
      warnings.push(`Label width (${labelWidthMm} mm) is very narrow for standard EAN-13/UPC-A barcodes; consider fewer columns.`);
    }
    const minContentH = calculateRecommendedContentHeightMm(config);
    if (labelHeightMm < minContentH) {
      warnings.push(`Label height (${labelHeightMm} mm) is tight for current elements (recommended ≥ ${minContentH} mm).`);
    }

    const orientationLabel = config.a4Orientation === 'landscape' ? 'Landscape' : 'Portrait';
    const paperTitle = config.paperPreset === 'A4' ? `A4 ${orientationLabel}` : `Custom ${pageWidthMm}×${pageHeightMm}mm`;

    return {
      formatType: 'A4_SHEET',
      pageWidthMm,
      pageHeightMm,
      labelWidthMm,
      labelHeightMm,
      labelsPerPage,
      totalLabels: safeTotal,
      estimatedPages,
      totalRollLengthMm: 0,
      paddingMm: Math.min(2.5, Math.max(1.2, Math.min(labelWidthMm, labelHeightMm) * 0.055)),
      gapHorizontalMm: config.gapHorizontalMm,
      gapVerticalMm: config.gapVerticalMm,
      rows: config.rows,
      columns: config.columns,
      warnings,
      dimensionsSummary: `${paperTitle} (${pageWidthMm}×${pageHeightMm} mm) • ${config.columns}×${config.rows} (${labelsPerPage}/pg)`,
    };
  }

  // THERMAL_ROLL
  const rollWidthMm = config.rollWidthMm;
  const recommendedH = calculateRecommendedContentHeightMm(config);
  const labelHeightMm = Math.max(12, config.labelHeightMm);
  const pitchMm = labelHeightMm + config.rollGapMm;
  const countForLength = Math.max(1, safeTotal);
  const totalRollLengthMm = Number((countForLength * labelHeightMm + Math.max(0, countForLength - 1) * config.rollGapMm).toFixed(1));
  const estimatedPages = config.rollMode === 'single_label_pages' ? Math.max(1, safeTotal) : 1;

  if (rollWidthMm < 36) {
    warnings.push(`Roll width (${rollWidthMm} mm) is narrow; ensure barcode quiet zones remain scannable after test printing.`);
  }
  if (labelHeightMm < recommendedH) {
    warnings.push(`Label height (${labelHeightMm} mm) is tighter than recommended (${recommendedH} mm) for the enabled elements.`);
  }
  if (config.rollMode === 'continuous' && totalRollLengthMm > 5000) {
    warnings.push(`Continuous PDF height (${(totalRollLengthMm / 1000).toFixed(2)} m) exceeds PDF viewer limits (5 m). Switch to "One Label per Page" for 100% thermal printer compatibility.`);
  }

  return {
    formatType: 'THERMAL_ROLL',
    pageWidthMm: rollWidthMm,
    pageHeightMm: config.rollMode === 'single_label_pages' ? labelHeightMm : Math.max(labelHeightMm, totalRollLengthMm),
    labelWidthMm: rollWidthMm,
    labelHeightMm,
    labelsPerPage: 1,
    totalLabels: safeTotal,
    estimatedPages,
    totalRollLengthMm: Number((pitchMm * Math.max(0, safeTotal) - (safeTotal > 0 ? config.rollGapMm : 0)).toFixed(1)),
    paddingMm: config.rollPaddingMm,
    gapHorizontalMm: 0,
    gapVerticalMm: config.rollGapMm,
    rows: Math.max(1, safeTotal),
    columns: 1,
    warnings,
    dimensionsSummary: `${rollWidthMm} mm Roll • ${rollWidthMm}×${labelHeightMm} mm (${config.rollMode === 'continuous' ? 'Continuous' : 'Per-label'})`,
  };
}

/**
 * Converts selected products + per-product quantities into compact snapshots (1 entry per product).
 */
export function buildBatchItemSnapshots(
  products: StudioProduct[],
  selectedIds: string[],
  quantities: Record<string, number>,
  config: LabelLayoutConfig
): BatchItemSnapshot[] {
  const idSet = new Set(selectedIds);
  const snapshots: BatchItemSnapshot[] = [];

  for (const prod of products) {
    if (!idSet.has(prod.id)) continue;
    const qty = Math.min(5000, Math.max(1, Math.floor(Number(quantities[prod.id]) || 1)));
    snapshots.push({
      productId: prod.id,
      productName: prod.title,
      sku: prod.sku,
      barcodeValue: prod.barcode || '',
      barcodeType: config.barcodeFormat,
      sellingPrice: Number(prod.sellingPrice) || 0,
      quantity: qty,
    });
  }

  return snapshots;
}

/**
 * Resolves validation metadata per unique product (avoids re-validating 1000 identical duplicates).
 */
export function resolveSnapshotLabelInfo(
  item: BatchItemSnapshot,
  config: LabelLayoutConfig,
  storedHint?: string | null
) {
  const resolved = resolveEffectiveBarcode(
    item.barcodeValue,
    config.barcodeFormat === 'AUTO' ? (item.barcodeType || 'AUTO') : config.barcodeFormat,
    storedHint
  );

  return {
    productId: item.productId,
    productName: item.productName,
    sku: item.sku,
    barcodeValue: item.barcodeValue,
    effectiveFormat: resolved.format,
    normalizedBarcode: resolved.normalized,
    valid: resolved.valid,
    error: resolved.error,
    warning: resolved.warning,
    sellingPrice: item.sellingPrice,
  };
}

/**
 * Expands compact product snapshots into virtual label descriptors lazily or for export.
 * Use `getLabelAtIndex` for ultra-fast O(products) virtualized preview scrolling!
 */
export function buildLabelPrefixOffsets(items: BatchItemSnapshot[]): {
  offsets: number[];
  totalLabels: number;
} {
  const offsets: number[] = [];
  let running = 0;
  for (const item of items) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    offsets.push(running);
    running += qty;
  }
  return { offsets, totalLabels: running };
}

export function getSnapshotAtVirtualIndex(
  items: BatchItemSnapshot[],
  offsets: number[],
  index: number
): BatchItemSnapshot | null {
  if (items.length === 0 || index < 0) return null;
  let lo = 0;
  let hi = items.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const start = offsets[mid];
    const end = start + Math.max(1, Math.floor(Number(items[mid].quantity) || 1));
    if (index < start) hi = mid - 1;
    else if (index >= end) lo = mid + 1;
    else return items[mid];
  }
  return null;
}

export function expandItemsToLabels(
  items: BatchItemSnapshot[],
  config: LabelLayoutConfig,
  productHints?: Map<string, string | null | undefined>
): ExpandedLabel[] {
  const labels: ExpandedLabel[] = [];
  let idx = 0;

  for (const item of items) {
    const info = resolveSnapshotLabelInfo(item, config, productHints?.get(item.productId));
    const count = Math.max(1, Math.floor(Number(item.quantity) || 1));
    for (let i = 0; i < count; i++) {
      labels.push({
        index: idx++,
        ...info,
      });
    }
  }

  return labels;
}

export function generateDefaultBatchName(items: BatchItemSnapshot[], config: LabelLayoutConfig): string {
  const total = items.reduce((s, it) => s + Math.max(1, Math.floor(Number(it.quantity) || 1)), 0);
  const fmt = config.formatType === 'A4_SHEET' ? `A4-${config.columns}x${config.rows}` : `${config.rollWidthMm}mm-Roll`;
  const lead = items.length === 1 ? items[0].productName.slice(0, 24) : `${items.length} Products`;
  const datePart = new Date().toISOString().slice(0, 10);
  return `${lead} (${total} labels • ${fmt} • ${datePart})`;
}
