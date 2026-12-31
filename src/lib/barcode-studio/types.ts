import { BarcodeFormatSelection, StudioBarcodeFormat } from '@/utils/barcodeUtils';

export type PaperFormatType = 'A4_SHEET' | 'THERMAL_ROLL';
export type A4Orientation = 'portrait' | 'landscape';
export type PaperPreset = 'A4' | 'CUSTOM';
export type RollPreset = '40' | '50' | '58' | '80' | 'CUSTOM';
export type RollPrintMode = 'continuous' | 'single_label_pages';
export type ExportType = 'PDF' | 'PNG' | 'PNG_SHEET' | 'ZIP' | 'PRINT' | 'TEST_PRINT';
export type LabelTextAlign = 'left' | 'center' | 'right';
export type ExportDpi = 203 | 300 | 600;

export interface LabelLayoutConfig {
  formatType: PaperFormatType;

  // A4 / Sheet settings (mm)
  a4Orientation: A4Orientation;
  paperPreset: PaperPreset;
  pageWidthMm: number;
  pageHeightMm: number;
  rows: number;
  columns: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapHorizontalMm: number;
  gapVerticalMm: number;

  // Thermal roll settings (mm)
  rollPreset: RollPreset;
  rollWidthMm: number;
  labelHeightMm: number;
  rollGapMm: number;
  rollPaddingMm: number;
  rollMode: RollPrintMode;

  // Barcode & element display settings
  barcodeFormat: BarcodeFormatSelection;
  showProductName: boolean;
  showPrice: boolean;
  showBarcodeNumber: boolean;
  showSku: boolean;
  fontSizePt: number;
  priceFontSizePt: number;
  barcodeHeightMm: number;
  quietZoneMm: number;
  showBorder: boolean;
  textAlign: LabelTextAlign;
  exportDpi: ExportDpi;
}

export interface StudioProduct {
  id: string;
  title: string;
  sku: string;
  barcode: string;
  barcodeType?: string | null;
  category: string;
  brand: string;
  unit: string;
  sellingPrice: number;
  mrp: number;
  stock: number;
  isActive: boolean;
  updatedAt?: string;
}

export interface BatchItemSnapshot {
  productId: string;
  productName: string;
  sku: string;
  barcodeValue: string;
  barcodeType: BarcodeFormatSelection;
  sellingPrice: number;
  quantity: number;
  productMissing?: boolean;
}

export interface ExpandedLabel {
  index: number;
  productId: string;
  productName: string;
  sku: string;
  barcodeValue: string;
  effectiveFormat: StudioBarcodeFormat;
  normalizedBarcode: string;
  valid: boolean;
  error?: string;
  warning?: string;
  sellingPrice: number;
}

export interface BarcodeTemplate {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  formatType: PaperFormatType;
  isDefault: boolean;
  isSystem: boolean;
  config: LabelLayoutConfig;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BarcodePrintBatch {
  id: string;
  businessId: string;
  batchName: string;
  formatType: PaperFormatType;
  paperDimensions: string;
  exportType: ExportType;
  totalLabels: number;
  totalProducts: number;
  estimatedPages: number;
  templateId?: string | null;
  templateName?: string | null;
  settings: LabelLayoutConfig;
  itemsSnapshot: BatchItemSnapshot[];
  status: 'COMPLETED' | 'CANCELLED' | 'FAILED';
  generatedByName: string;
  createdAt: string;
}

export interface BarcodePrintLogSummary {
  id: string;
  batchId?: string | null;
  productId?: string | null;
  productName: string;
  barcodeValue: string;
  labelCount: number;
  labelSize: string;
  exportType: string;
  paperFormat: string;
  dimensionsLabel: string;
  printedBy: string;
  printedAt: string;
}

export interface StudioDashboardStats {
  totalLabelsGenerated: number;
  totalBatches: number;
  totalProducts: number;
  productsWithBarcode: number;
  productsMissingBarcode: number;
  templateCount: number;
}

export interface BatchProductChange {
  productId: string;
  productName: string;
  barcodeValue?: string;
  previousName?: string;
  previousPrice?: number;
  currentPrice?: number;
  previousBarcode?: string;
  currentBarcode?: string;
  previousSku?: string;
  currentSku?: string;
  changeType: 'MODIFIED' | 'DELETED';
  fields: string[];
}

export interface ComputedLayoutMetrics {
  formatType: PaperFormatType;
  pageWidthMm: number;
  pageHeightMm: number;
  labelWidthMm: number;
  labelHeightMm: number;
  labelsPerPage: number;
  totalLabels: number;
  estimatedPages: number;
  totalRollLengthMm: number;
  paddingMm: number;
  gapHorizontalMm: number;
  gapVerticalMm: number;
  rows: number;
  columns: number;
  warnings: string[];
  dimensionsSummary: string;
}

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export const ROLL_WIDTH_PRESETS: Array<{ preset: RollPreset; label: string; widthMm: number; note: string }> = [
  { preset: '40', label: '40 mm', widthMm: 40, note: 'Compact jewelry / jar label rolls' },
  { preset: '50', label: '50 mm', widthMm: 50, note: 'Most common retail barcode label printers' },
  { preset: '58', label: '58 mm', widthMm: 58, note: 'Compact POS thermal roll printers' },
  { preset: '80', label: '80 mm', widthMm: 80, note: 'Wide retail / receipt thermal printers' },
  { preset: 'CUSTOM', label: 'Custom', widthMm: 50, note: 'Set exact physical roll width (mm)' },
];

export const DEFAULT_A4_CONFIG: LabelLayoutConfig = {
  formatType: 'A4_SHEET',
  a4Orientation: 'portrait',
  paperPreset: 'A4',
  pageWidthMm: 210,
  pageHeightMm: 297,
  rows: 8,
  columns: 3,
  marginTopMm: 10,
  marginRightMm: 8,
  marginBottomMm: 10,
  marginLeftMm: 8,
  gapHorizontalMm: 3,
  gapVerticalMm: 3,
  rollPreset: '50',
  rollWidthMm: 50,
  labelHeightMm: 30,
  rollGapMm: 2,
  rollPaddingMm: 2,
  rollMode: 'continuous',
  barcodeFormat: 'AUTO',
  showProductName: true,
  showPrice: true,
  showBarcodeNumber: true,
  showSku: true,
  fontSizePt: 8,
  priceFontSizePt: 10,
  barcodeHeightMm: 12,
  quietZoneMm: 2.5,
  showBorder: true,
  textAlign: 'center',
  exportDpi: 300,
};

export const DEFAULT_THERMAL_CONFIG: LabelLayoutConfig = {
  ...DEFAULT_A4_CONFIG,
  formatType: 'THERMAL_ROLL',
  rollPreset: '50',
  rollWidthMm: 50,
  labelHeightMm: 30,
  rollGapMm: 2,
  rollPaddingMm: 2,
  rollMode: 'continuous',
  fontSizePt: 8,
  priceFontSizePt: 9,
  barcodeHeightMm: 11,
  quietZoneMm: 2.5,
  showBorder: false,
};

export const TEST_PRINT_REMINDER =
  'Check barcode alignment, label dimensions and printer settings before bulk printing.';

export const THERMAL_PRINTER_COMPATIBILITY_NOTICE =
  'Not every thermal printer supports every roll width. Verify your printer driver paper size, media gap sensor, and scaling (set to 100% / Actual Size) before bulk printing.';

export function normalizeLayoutConfig(partial?: Partial<LabelLayoutConfig> | null): LabelLayoutConfig {
  const base = partial?.formatType === 'A4_SHEET' ? DEFAULT_A4_CONFIG : DEFAULT_THERMAL_CONFIG;
  const merged: LabelLayoutConfig = { ...base, ...(partial || {}) };

  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const val = Number(n);
    if (!Number.isFinite(val)) return fallback;
    return Math.min(max, Math.max(min, val));
  };

  merged.rows = Math.round(clamp(merged.rows, 1, 30, base.rows));
  merged.columns = Math.round(clamp(merged.columns, 1, 12, base.columns));
  merged.pageWidthMm = clamp(merged.pageWidthMm, 30, 500, base.pageWidthMm);
  merged.pageHeightMm = clamp(merged.pageHeightMm, 20, 1000, base.pageHeightMm);
  merged.marginTopMm = clamp(merged.marginTopMm, 0, 50, base.marginTopMm);
  merged.marginRightMm = clamp(merged.marginRightMm, 0, 50, base.marginRightMm);
  merged.marginBottomMm = clamp(merged.marginBottomMm, 0, 50, base.marginBottomMm);
  merged.marginLeftMm = clamp(merged.marginLeftMm, 0, 50, base.marginLeftMm);
  merged.gapHorizontalMm = clamp(merged.gapHorizontalMm, 0, 30, base.gapHorizontalMm);
  merged.gapVerticalMm = clamp(merged.gapVerticalMm, 0, 30, base.gapVerticalMm);
  merged.rollWidthMm = clamp(merged.rollWidthMm, 20, 210, base.rollWidthMm);
  merged.labelHeightMm = clamp(merged.labelHeightMm, 12, 200, base.labelHeightMm);
  merged.rollGapMm = clamp(merged.rollGapMm, 0, 30, base.rollGapMm);
  merged.rollPaddingMm = clamp(merged.rollPaddingMm, 0.5, 12, base.rollPaddingMm);
  merged.fontSizePt = clamp(merged.fontSizePt, 5, 18, base.fontSizePt);
  merged.priceFontSizePt = clamp(merged.priceFontSizePt, 5, 22, base.priceFontSizePt);
  merged.barcodeHeightMm = clamp(merged.barcodeHeightMm, 5, 60, base.barcodeHeightMm);
  merged.quietZoneMm = clamp(merged.quietZoneMm, 1, 10, base.quietZoneMm);

  if (merged.paperPreset === 'A4') {
    merged.pageWidthMm = merged.a4Orientation === 'landscape' ? A4_HEIGHT_MM : A4_WIDTH_MM;
    merged.pageHeightMm = merged.a4Orientation === 'landscape' ? A4_WIDTH_MM : A4_HEIGHT_MM;
  }

  return merged;
}
