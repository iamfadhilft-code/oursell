import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import {
  BatchItemSnapshot,
  ExpandedLabel,
  ExportDpi,
  LabelLayoutConfig,
} from './types';
import {
  calculateLayoutMetrics,
  expandItemsToLabels,
  formatPriceLabel,
  mmToPx,
  ptToMm,
} from './layoutEngine';
import {
  EncodedBarcode,
  buildUniqueLabelFilename,
  encodeBarcodeToSegments,
  sanitizeFilename,
} from '@/utils/barcodeUtils';

export interface ExportProgress {
  phase: string;
  processed: number;
  total: number;
  percent: number;
}

export interface ExportOptions {
  dpi?: ExportDpi;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
  batchName?: string;
  productHints?: Map<string, string | null | undefined>;
}

const MAX_PDF_CONTINUOUS_HEIGHT_MM = 4800; // PDF viewers cap page height near ~5080 mm (200 in)

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Export cancelled by user.');
    err.name = 'AbortError';
    throw err;
  }
}

function hasNonWinAnsiChars(text: string): boolean {
  // Printable ASCII (32..126) only ensures 100% safe Helvetica rendering without missing ₹ or Indic/Arabic glyphs
  return /[^\x20-\x7E]/.test(text);
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEncodingCached(
  label: ExpandedLabel,
  cache: Map<string, EncodedBarcode | null>
): EncodedBarcode | null {
  if (!label.valid) return null;
  const key = `${label.effectiveFormat}:${label.normalizedBarcode}`;
  if (cache.has(key)) return cache.get(key) || null;
  try {
    const encoded = encodeBarcodeToSegments(label.effectiveFormat, label.normalizedBarcode);
    cache.set(key, encoded);
    return encoded;
  } catch {
    cache.set(key, null);
    return null;
  }
}

/**
 * Draws a single barcode label directly onto a Canvas 2D context in physical millimeter coordinates scaled by DPI.
 * Guarantees crisp integer-aligned bars, proper quiet zones, pure white background, and high contrast.
 */
export function drawLabelOnCanvasContext(
  ctx: CanvasRenderingContext2D,
  label: ExpandedLabel,
  config: LabelLayoutConfig,
  currency: string,
  originXMm: number,
  originYMm: number,
  widthMm: number,
  heightMm: number,
  dpi: number,
  encodingCache: Map<string, EncodedBarcode | null>
): void {
  const px = (mm: number) => mmToPx(mm, dpi);
  const ox = px(originXMm);
  const oy = px(originYMm);
  const w = px(widthMm);
  const h = px(heightMm);

  // Pure white background
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox, oy, w, h);

  if (config.showBorder) {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(1, px(0.2));
    ctx.strokeRect(ox + ctx.lineWidth / 2, oy + ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  }

  const padMm =
    config.formatType === 'THERMAL_ROLL'
      ? config.rollPaddingMm
      : Math.min(2.5, Math.max(1.2, Math.min(widthMm, heightMm) * 0.055));

  const innerX = ox + px(padMm);
  const innerW = Math.max(1, w - px(padMm * 2));
  let cursorY = oy + px(padMm);
  const bottomY = oy + h - px(padMm);

  const fontFamily = '"Montserrat", "Noto Sans Malayalam", "Segoe UI", Arial, sans-serif';
  const alignX =
    config.textAlign === 'left' ? innerX : config.textAlign === 'right' ? innerX + innerW : innerX + innerW / 2;

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#000000';

  // 1. Product Name
  if (config.showProductName) {
    const titleFontPx = Math.max(6, px(ptToMm(config.fontSizePt)));
    ctx.font = `700 ${titleFontPx}px ${fontFamily}`;
    ctx.textAlign = config.textAlign;

    let displayTitle = label.productName || 'Product';
    while (displayTitle.length > 3 && ctx.measureText(displayTitle).width > innerW) {
      displayTitle = displayTitle.slice(0, -2) + '…';
    }
    ctx.fillText(displayTitle, alignX, cursorY, innerW);
    cursorY += titleFontPx * 1.25 + px(0.4);
  }

  // Reserve footer space
  const footerFontPx = Math.max(6, px(ptToMm(Math.max(config.priceFontSizePt, config.fontSizePt * 0.92))));
  const showFooter = config.showPrice || config.showSku;
  const footerReserve = showFooter ? footerFontPx * 1.3 + px(0.9) : 0;

  // Reserve barcode digits space
  const digitsFontPx = Math.max(6, px(ptToMm(Math.max(5.5, config.fontSizePt * 0.88))));
  const digitsReserve = config.showBarcodeNumber ? digitsFontPx * 1.2 + px(0.4) : 0;

  // 2. Scannable Barcode with Quiet Zones
  const availableBarH = Math.max(px(4), bottomY - cursorY - footerReserve - digitsReserve);
  const desiredBarH = Math.min(availableBarH, px(config.barcodeHeightMm));
  const encoded = getEncodingCached(label, encodingCache);

  const quietMm = Math.max(config.quietZoneMm, 1.5);
  const barcodeTopY = cursorY + Math.max(0, (availableBarH - desiredBarH) / 2);

  if (encoded) {
    const quietX = px(quietMm);
    const barAreaW = Math.max(10, innerW - quietX * 2);
    const rawModuleW = barAreaW / encoded.totalModules;
    // Snap module width to clean pixels for razor-sharp edges at thermal DPIs
    const moduleW = dpi <= 300 ? Math.max(1, Math.floor(rawModuleW * 2) / 2) : rawModuleW;
    const actualBarsW = moduleW * encoded.totalModules;
    const finalModuleW = actualBarsW > barAreaW ? barAreaW / encoded.totalModules : moduleW;
    const drawW = finalModuleW * encoded.totalModules;
    const startX = innerX + (innerW - drawW) / 2;

    ctx.fillStyle = '#000000';
    let mx = startX;
    for (const seg of encoded.segments) {
      const segH = seg.isGuard && config.showBarcodeNumber ? desiredBarH + px(0.6) : desiredBarH;
      let runStart = -1;
      for (let i = 0; i <= seg.data.length; i++) {
        const bit = i < seg.data.length ? seg.data[i] : '0';
        if (bit === '1' && runStart === -1) {
          runStart = i;
        } else if (bit === '0' && runStart !== -1) {
          const rx = Math.round(mx + runStart * finalModuleW);
          const rxEnd = Math.round(mx + i * finalModuleW);
          ctx.fillRect(rx, Math.round(barcodeTopY), Math.max(1, rxEnd - rx), Math.round(segH));
          runStart = -1;
        }
      }
      mx += seg.data.length * finalModuleW;
    }

    // 3. Human-readable barcode number
    if (config.showBarcodeNumber) {
      ctx.fillStyle = '#000000';
      ctx.font = `600 ${digitsFontPx}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(encoded.value, innerX + innerW / 2, barcodeTopY + desiredBarH + px(0.45), innerW);
    }
  } else {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(1, px(0.25));
    ctx.setLineDash([px(1), px(1)]);
    ctx.strokeRect(innerX + px(1), barcodeTopY, innerW - px(2), desiredBarH);
    ctx.setLineDash([]);
    ctx.fillStyle = '#dc2626';
    ctx.font = `700 ${Math.max(6, px(ptToMm(6)))}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(label.barcodeValue ? 'INVALID FORMAT' : 'NO BARCODE', innerX + innerW / 2, barcodeTopY + desiredBarH / 2 - px(1), innerW);
  }

  // 4. Footer: SKU & Price
  if (showFooter) {
    const footerY = bottomY - footerFontPx * 1.1;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = Math.max(1, px(0.15));
    ctx.beginPath();
    ctx.moveTo(innerX, footerY - px(0.45));
    ctx.lineTo(innerX + innerW, footerY - px(0.45));
    ctx.stroke();

    ctx.fillStyle = '#000000';
    if (config.showSku && config.showPrice) {
      const skuFontPx = Math.max(5.5, px(ptToMm(Math.max(5.5, config.fontSizePt * 0.85))));
      ctx.font = `600 ${skuFontPx}px "Courier New", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(label.sku || '', innerX, footerY + (footerFontPx - skuFontPx) * 0.35, innerW * 0.56);

      ctx.font = `800 ${footerFontPx}px ${fontFamily}`;
      ctx.textAlign = 'right';
      ctx.fillText(formatPriceLabel(label.sellingPrice, currency), innerX + innerW, footerY, innerW * 0.44);
    } else if (config.showPrice) {
      ctx.font = `800 ${footerFontPx}px ${fontFamily}`;
      ctx.textAlign = config.textAlign;
      ctx.fillText(formatPriceLabel(label.sellingPrice, currency), alignX, footerY, innerW);
    } else if (config.showSku) {
      ctx.font = `600 ${footerFontPx}px "Courier New", monospace`;
      ctx.textAlign = config.textAlign;
      ctx.fillText(label.sku || '', alignX, footerY, innerW);
    }
  }

  ctx.restore();
}

/**
 * Renders a single label PNG blob at the selected DPI (default 300 DPI).
 */
export async function renderSingleLabelPngBlob(
  label: ExpandedLabel,
  config: LabelLayoutConfig,
  currency: string,
  dpi: ExportDpi = config.exportDpi || 300,
  encodingCache?: Map<string, EncodedBarcode | null>
): Promise<Blob> {
  const metrics = calculateLayoutMetrics(config, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(mmToPx(metrics.labelWidthMm, dpi)));
  canvas.height = Math.max(60, Math.round(mmToPx(metrics.labelHeightMm, dpi)));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  drawLabelOnCanvasContext(
    ctx,
    label,
    config,
    currency,
    0,
    0,
    metrics.labelWidthMm,
    metrics.labelHeightMm,
    dpi,
    encodingCache || new Map()
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode PNG image.'))),
      'image/png'
    );
  });
}

/**
 * Renders an entire A4 sheet page or thermal continuous strip to a single PNG blob.
 */
export async function renderSheetOrRollPngBlob(
  items: BatchItemSnapshot[],
  config: LabelLayoutConfig,
  currency: string,
  pageIndex = 0,
  options?: ExportOptions
): Promise<Blob> {
  const dpi = Math.min(300, options?.dpi || config.exportDpi || 300); // cap full-sheet PNG at 300 DPI to stay safe in RAM
  const labels = expandItemsToLabels(items, config, options?.productHints);
  if (labels.length === 0) throw new Error('No labels selected.');

  const metrics = calculateLayoutMetrics(config, labels.length);
  const encodingCache = new Map<string, EncodedBarcode | null>();

  const canvas = document.createElement('canvas');
  if (config.formatType === 'A4_SHEET') {
    const start = pageIndex * metrics.labelsPerPage;
    const pageLabels = labels.slice(start, start + metrics.labelsPerPage);
    if (pageLabels.length === 0) throw new Error('Requested page is empty.');

    canvas.width = Math.round(mmToPx(metrics.pageWidthMm, dpi));
    canvas.height = Math.round(mmToPx(metrics.pageHeightMm, dpi));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < pageLabels.length; i++) {
      checkAborted(options?.signal);
      const col = i % config.columns;
      const row = Math.floor(i / config.columns);
      const ox = config.marginLeftMm + col * (metrics.labelWidthMm + config.gapHorizontalMm);
      const oy = config.marginTopMm + row * (metrics.labelHeightMm + config.gapVerticalMm);
      drawLabelOnCanvasContext(ctx, pageLabels[i], config, currency, ox, oy, metrics.labelWidthMm, metrics.labelHeightMm, dpi, encodingCache);
      if (i % 20 === 0) {
        options?.onProgress?.({ phase: 'Rendering sheet', processed: i + 1, total: pageLabels.length, percent: Math.round(((i + 1) / pageLabels.length) * 100) });
        await yieldToBrowser();
      }
    }
  } else {
    // Thermal roll continuous PNG (cap slice at 120 labels or 16000px to avoid browser canvas limit!)
    const maxPx = 15000;
    const labelPitchPx = mmToPx(metrics.labelHeightMm + config.rollGapMm, dpi);
    const maxFit = Math.max(1, Math.floor(maxPx / Math.max(1, labelPitchPx)));
    const slice = labels.slice(0, Math.min(labels.length, maxFit));
    const stripHeightMm = slice.length * metrics.labelHeightMm + Math.max(0, slice.length - 1) * config.rollGapMm;

    canvas.width = Math.round(mmToPx(metrics.pageWidthMm, dpi));
    canvas.height = Math.max(60, Math.round(mmToPx(stripHeightMm, dpi)));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < slice.length; i++) {
      checkAborted(options?.signal);
      const oy = i * (metrics.labelHeightMm + config.rollGapMm);
      drawLabelOnCanvasContext(ctx, slice[i], config, currency, 0, oy, metrics.labelWidthMm, metrics.labelHeightMm, dpi, encodingCache);
      if (i % 15 === 0) {
        options?.onProgress?.({ phase: 'Rendering roll strip', processed: i + 1, total: slice.length, percent: Math.round(((i + 1) / slice.length) * 100) });
        await yieldToBrowser();
      }
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode PNG sheet.'))),
      'image/png'
    );
  });
}

/**
 * Rasterizes a single non-ASCII text line (e.g., ₹20, Malayalam, Arabic) to a crisp transparent PNG dataURL.
 * Cached by text + fontSize + width + align so 1,000 duplicate KitKat labels rasterize text only ONCE!
 */
function renderUnicodeTextToDataUrl(
  text: string,
  widthMm: number,
  fontSizePt: number,
  bold: boolean,
  align: 'left' | 'center' | 'right',
  mono: boolean,
  cache: Map<string, { dataUrl: string; heightMm: number }>
): { dataUrl: string; heightMm: number } {
  const key = `${text}|${widthMm.toFixed(1)}|${fontSizePt}|${bold ? 1 : 0}|${align}|${mono ? 1 : 0}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const dpi = 300;
  const wPx = Math.max(40, Math.round(mmToPx(widthMm, dpi)));
  const fontPx = Math.max(10, Math.round(mmToPx(ptToMm(fontSizePt), dpi)));
  const hPx = Math.ceil(fontPx * 1.45);
  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.font = `${bold ? '800' : '600'} ${fontPx}px ${
      mono ? '"Courier New", monospace' : '"Montserrat", "Noto Sans Malayalam", "Segoe UI", Arial, sans-serif'
    }`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    let display = text;
    while (display.length > 3 && ctx.measureText(display).width > wPx - 4) {
      display = display.slice(0, -2) + '…';
    }
    const x = align === 'left' ? 2 : align === 'right' ? wPx - 2 : wPx / 2;
    ctx.fillText(display, x, hPx / 2, wPx - 4);
  }
  const result = { dataUrl: canvas.toDataURL('image/png'), heightMm: (hPx * 25.4) / dpi };
  cache.set(key, result);
  return result;
}

/**
 * Draws a single barcode label directly into a jsPDF document using 100% VECTOR rectangles for barcode bars!
 * Zero raster blur, infinitely crisp at any printer DPI, ultra-fast for 1,000+ labels.
 */
function drawLabelInPdf(
  doc: jsPDF,
  label: ExpandedLabel,
  config: LabelLayoutConfig,
  currency: string,
  ox: number,
  oy: number,
  widthMm: number,
  heightMm: number,
  encodingCache: Map<string, EncodedBarcode | null>,
  textCache: Map<string, { dataUrl: string; heightMm: number }>
): void {
  // White fill background
  doc.setFillColor(255, 255, 255);
  doc.rect(ox, oy, widthMm, heightMm, 'F');

  if (config.showBorder) {
    doc.setDrawColor(190, 200, 212);
    doc.setLineWidth(0.18);
    doc.rect(ox, oy, widthMm, heightMm, 'S');
  }

  const padMm =
    config.formatType === 'THERMAL_ROLL'
      ? config.rollPaddingMm
      : Math.min(2.5, Math.max(1.2, Math.min(widthMm, heightMm) * 0.055));

  const innerX = ox + padMm;
  const innerW = Math.max(4, widthMm - padMm * 2);
  let cursorY = oy + padMm;
  const bottomY = oy + heightMm - padMm;

  const drawTextLine = (
    text: string,
    x: number,
    y: number,
    maxW: number,
    fontPt: number,
    bold: boolean,
    align: 'left' | 'center' | 'right',
    mono = false
  ): number => {
    const clean = text || '';
    if (!clean) return 0;
    if (hasNonWinAnsiChars(clean) && typeof document !== 'undefined') {
      const img = renderUnicodeTextToDataUrl(clean, maxW, fontPt, bold, align, mono, textCache);
      doc.addImage(img.dataUrl, 'PNG', x, y, maxW, img.heightMm, undefined, 'FAST');
      return img.heightMm;
    }

    doc.setTextColor(0, 0, 0);
    doc.setFont(mono ? 'courier' : 'helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontPt);
    const lineH = ptToMm(fontPt) * 1.2;

    let display = clean;
    while (display.length > 3 && doc.getTextWidth(display) > maxW) {
      display = display.slice(0, -2) + '...';
    }
    const tx = align === 'left' ? x : align === 'right' ? x + maxW : x + maxW / 2;
    doc.text(display, tx, y + ptToMm(fontPt) * 0.92, { align });
    return lineH;
  };

  // 1. Product Name
  if (config.showProductName) {
    const h = drawTextLine(label.productName, innerX, cursorY, innerW, config.fontSizePt, true, config.textAlign, false);
    cursorY += h + 0.45;
  }

  const showFooter = config.showPrice || config.showSku;
  const footerFontPt = Math.max(config.priceFontSizePt, config.fontSizePt * 0.92);
  const footerReserve = showFooter ? ptToMm(footerFontPt) * 1.45 + 0.8 : 0;
  const digitsFontPt = Math.max(5.5, config.fontSizePt * 0.88);
  const digitsReserve = config.showBarcodeNumber ? ptToMm(digitsFontPt) * 1.25 + 0.4 : 0;

  // 2. Pure Vector Barcode Bars + Proper Quiet Zone
  const availBarH = Math.max(4, bottomY - cursorY - footerReserve - digitsReserve);
  const barH = Math.min(availBarH, config.barcodeHeightMm);
  const barTopY = cursorY + Math.max(0, (availBarH - barH) / 2);

  const encoded = getEncodingCached(label, encodingCache);
  if (encoded) {
    const quietMm = Math.max(config.quietZoneMm, 1.5);
    const maxBarsW = Math.max(8, innerW - quietMm * 2);
    const moduleW = maxBarsW / encoded.totalModules;
    const drawW = moduleW * encoded.totalModules;
    const startX = innerX + (innerW - drawW) / 2;

    doc.setFillColor(0, 0, 0);
    let mx = startX;
    for (const seg of encoded.segments) {
      const segH = seg.isGuard && config.showBarcodeNumber ? barH + 0.6 : barH;
      let runStart = -1;
      for (let i = 0; i <= seg.data.length; i++) {
        const bit = i < seg.data.length ? seg.data[i] : '0';
        if (bit === '1' && runStart === -1) {
          runStart = i;
        } else if (bit === '0' && runStart !== -1) {
          doc.rect(mx + runStart * moduleW, barTopY, (i - runStart) * moduleW, segH, 'F');
          runStart = -1;
        }
      }
      mx += seg.data.length * moduleW;
    }

    if (config.showBarcodeNumber) {
      drawTextLine(encoded.value, innerX, barTopY + barH + 0.35, innerW, digitsFontPt, true, 'center', true);
    }
  } else {
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(0.25);
    doc.rect(innerX + 1, barTopY, innerW - 2, barH, 'S');
    drawTextLine(label.barcodeValue ? 'INVALID FORMAT' : 'NO BARCODE', innerX, barTopY + barH / 2 - 1.5, innerW, 6.5, true, 'center', false);
  }

  // 4. Footer: SKU & Selling Price
  if (showFooter) {
    const footerLineH = ptToMm(footerFontPt) * 1.3;
    const footerY = bottomY - footerLineH;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(innerX, footerY - 0.35, innerX + innerW, footerY - 0.35);

    if (config.showSku && config.showPrice) {
      drawTextLine(label.sku || '', innerX, footerY, innerW * 0.56, Math.max(5.5, config.fontSizePt * 0.85), false, 'left', true);
      drawTextLine(formatPriceLabel(label.sellingPrice, currency), innerX + innerW * 0.56, footerY, innerW * 0.44, footerFontPt, true, 'right', false);
    } else if (config.showPrice) {
      drawTextLine(formatPriceLabel(label.sellingPrice, currency), innerX, footerY, innerW, footerFontPt, true, config.textAlign, false);
    } else if (config.showSku) {
      drawTextLine(label.sku || '', innerX, footerY, innerW, footerFontPt, false, config.textAlign, true);
    }
  }
}

/**
 * Generates an exact-dimension vector-barcode PDF blob for the entire batch.
 * Chunked & cancellable so 1,000+ labels never freeze the browser tab.
 */
export async function generateBatchPdfBlob(
  items: BatchItemSnapshot[],
  config: LabelLayoutConfig,
  currency: string,
  options?: ExportOptions
): Promise<Blob> {
  const labels = expandItemsToLabels(items, config, options?.productHints);
  if (labels.length === 0) throw new Error('Select at least one product to export PDF.');

  const metrics = calculateLayoutMetrics(config, labels.length);
  const encodingCache = new Map<string, EncodedBarcode | null>();
  const textCache = new Map<string, { dataUrl: string; heightMm: number }>();

  let doc: jsPDF;
  if (config.formatType === 'A4_SHEET') {
    doc = new jsPDF({
      orientation: metrics.pageWidthMm > metrics.pageHeightMm ? 'landscape' : 'portrait',
      unit: 'mm',
      format: [metrics.pageWidthMm, metrics.pageHeightMm],
      compress: true,
    });

    for (let i = 0; i < labels.length; i++) {
      checkAborted(options?.signal);
      if (i > 0 && i % metrics.labelsPerPage === 0) {
        doc.addPage([metrics.pageWidthMm, metrics.pageHeightMm], metrics.pageWidthMm > metrics.pageHeightMm ? 'landscape' : 'portrait');
      }
      const idxInPage = i % metrics.labelsPerPage;
      const col = idxInPage % config.columns;
      const row = Math.floor(idxInPage / config.columns);
      const ox = config.marginLeftMm + col * (metrics.labelWidthMm + config.gapHorizontalMm);
      const oy = config.marginTopMm + row * (metrics.labelHeightMm + config.gapVerticalMm);

      drawLabelInPdf(doc, labels[i], config, currency, ox, oy, metrics.labelWidthMm, metrics.labelHeightMm, encodingCache, textCache);

      if (i % 40 === 0 || i === labels.length - 1) {
        options?.onProgress?.({
          phase: 'Building vector PDF',
          processed: i + 1,
          total: labels.length,
          percent: Math.round(((i + 1) / labels.length) * 100),
        });
        await yieldToBrowser();
      }
    }
  } else {
    // THERMAL_ROLL
    const useContinuousSinglePage =
      config.rollMode === 'continuous' && metrics.totalRollLengthMm <= MAX_PDF_CONTINUOUS_HEIGHT_MM;

    if (useContinuousSinglePage) {
      const stripH = Math.max(metrics.labelHeightMm, metrics.totalRollLengthMm);
      doc = new jsPDF({
        orientation: metrics.pageWidthMm > stripH ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [metrics.pageWidthMm, stripH],
        compress: true,
      });

      for (let i = 0; i < labels.length; i++) {
        checkAborted(options?.signal);
        const oy = i * (metrics.labelHeightMm + config.rollGapMm);
        drawLabelInPdf(doc, labels[i], config, currency, 0, oy, metrics.labelWidthMm, metrics.labelHeightMm, encodingCache, textCache);

        if (i % 40 === 0 || i === labels.length - 1) {
          options?.onProgress?.({
            phase: 'Building continuous roll PDF',
            processed: i + 1,
            total: labels.length,
            percent: Math.round(((i + 1) / labels.length) * 100),
          });
          await yieldToBrowser();
        }
      }
    } else {
      // Exact one-label-per-page mode (best compatibility for thermal printers & very large batches > 4.8m!)
      doc = new jsPDF({
        orientation: metrics.pageWidthMm > metrics.labelHeightMm ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [metrics.pageWidthMm, metrics.labelHeightMm],
        compress: true,
      });

      for (let i = 0; i < labels.length; i++) {
        checkAborted(options?.signal);
        if (i > 0) {
          doc.addPage([metrics.pageWidthMm, metrics.labelHeightMm], metrics.pageWidthMm > metrics.labelHeightMm ? 'landscape' : 'portrait');
        }
        drawLabelInPdf(doc, labels[i], config, currency, 0, 0, metrics.labelWidthMm, metrics.labelHeightMm, encodingCache, textCache);

        if (i % 40 === 0 || i === labels.length - 1) {
          options?.onProgress?.({
            phase: 'Building thermal roll PDF',
            processed: i + 1,
            total: labels.length,
            percent: Math.round(((i + 1) / labels.length) * 100),
          });
          await yieldToBrowser();
        }
      }
    }
  }

  return doc.output('blob');
}

/**
 * Generates a ZIP archive containing individual high-resolution PNG labels with collision-free filenames.
 * Caches rendered PNG blobs by unique product to make 1,000 duplicate KitKat labels finish rapidly!
 */
export async function generateBatchZipBlob(
  items: BatchItemSnapshot[],
  config: LabelLayoutConfig,
  currency: string,
  options?: ExportOptions
): Promise<Blob> {
  const dpi = options?.dpi || config.exportDpi || 300;
  const labels = expandItemsToLabels(items, config, options?.productHints);
  if (labels.length === 0) throw new Error('Select at least one product to export ZIP.');

  const zip = new JSZip();
  const encodingCache = new Map<string, EncodedBarcode | null>();
  const renderedBlobCache = new Map<string, Blob>();
  const usedNames = new Map<string, number>();

  for (let i = 0; i < labels.length; i++) {
    checkAborted(options?.signal);
    const lbl = labels[i];
    const cacheKey = `${lbl.productId}|${lbl.effectiveFormat}|${lbl.normalizedBarcode}|${lbl.productName}|${lbl.sellingPrice}|${lbl.sku}`;
    let blob = renderedBlobCache.get(cacheKey);
    if (!blob) {
      blob = await renderSingleLabelPngBlob(lbl, config, currency, dpi, encodingCache);
      renderedBlobCache.set(cacheKey, blob);
    }

    const filename = buildUniqueLabelFilename(lbl.productName, lbl.normalizedBarcode || lbl.barcodeValue, usedNames, 'png');
    zip.file(filename, blob);

    if (i % 20 === 0 || i === labels.length - 1) {
      options?.onProgress?.({
        phase: 'Packaging PNG labels',
        processed: i + 1,
        total: labels.length,
        percent: Math.round(((i + 1) / labels.length) * 75),
      });
      await yieldToBrowser();
    }
  }

  checkAborted(options?.signal);
  options?.onProgress?.({
    phase: 'Compressing ZIP archive',
    processed: labels.length,
    total: labels.length,
    percent: 85,
  });

  const zipBlob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } },
    (meta) => {
      options?.onProgress?.({
        phase: 'Compressing ZIP archive',
        processed: labels.length,
        total: labels.length,
        percent: 75 + Math.round((meta.percent / 100) * 25),
      });
    }
  );

  checkAborted(options?.signal);
  return zipBlob;
}

/**
 * Generates pure vector inline SVG markup for a barcode encoded via JsBarcode.
 * Used for direct browser print HTML so printed labels remain 100% vector sharp.
 */
function buildInlineBarcodeSvgMarkup(encoded: EncodedBarcode, barHeightMm: number, quietZoneMm: number): string {
  const totalW = encoded.totalModules;
  const rects: string[] = [];
  let mx = 0;

  for (const seg of encoded.segments) {
    const segH = seg.isGuard ? barHeightMm + 0.6 : barHeightMm;
    let runStart = -1;
    for (let i = 0; i <= seg.data.length; i++) {
      const bit = i < seg.data.length ? seg.data[i] : '0';
      if (bit === '1' && runStart === -1) {
        runStart = i;
      } else if (bit === '0' && runStart !== -1) {
        rects.push(`<rect x="${mx + runStart}" y="0" width="${i - runStart}" height="${segH.toFixed(2)}" />`);
        runStart = -1;
      }
    }
    mx += seg.data.length;
  }

  const vbH = (barHeightMm + 0.6).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${vbH}" preserveAspectRatio="none" shape-rendering="crispEdges" style="display:block;width:calc(100% - ${(quietZoneMm * 2).toFixed(2)}mm);height:${barHeightMm.toFixed(2)}mm;margin:0 auto;fill:#000000;background:#ffffff;">${rects.join('')}</svg>`;
}

/**
 * Builds dedicated print HTML document with physical mm dimensions & @page CSS.
 * Hides all app chrome, preserves exact barcode dimensions, and prevents unwanted page breaks.
 */
export function buildPrintHtmlDocument(
  items: BatchItemSnapshot[],
  config: LabelLayoutConfig,
  currency: string,
  options?: { isTestPrint?: boolean; productHints?: Map<string, string | null | undefined> }
): string {
  const expandedAll = expandItemsToLabels(items, config, options?.productHints);
  const labels = options?.isTestPrint ? expandedAll.slice(0, 1) : expandedAll;
  const metrics = calculateLayoutMetrics(config, labels.length);
  const encodingCache = new Map<string, EncodedBarcode | null>();
  const svgCache = new Map<string, string>();

  const renderLabelHtml = (lbl: ExpandedLabel, widthMm: number, heightMm: number) => {
    const encoded = getEncodingCached(lbl, encodingCache);
    let svgMarkup = '';
    if (encoded) {
      const key = `${encoded.format}:${encoded.value}:${config.barcodeHeightMm}:${config.quietZoneMm}`;
      svgMarkup = svgCache.get(key) || '';
      if (!svgMarkup) {
        svgMarkup = buildInlineBarcodeSvgMarkup(encoded, config.barcodeHeightMm, Math.max(config.quietZoneMm, 1.5));
        svgCache.set(key, svgMarkup);
      }
    } else {
      svgMarkup = `<div style="border:0.3mm dashed #dc2626;color:#dc2626;font-size:6pt;padding:2mm 1mm;text-align:center;">${escapeHtml(lbl.barcodeValue ? 'INVALID FORMAT' : 'NO BARCODE')}</div>`;
    }

    const padMm =
      config.formatType === 'THERMAL_ROLL'
        ? config.rollPaddingMm
        : Math.min(2.5, Math.max(1.2, Math.min(widthMm, heightMm) * 0.055));

    const borderStyle = config.showBorder ? 'border:0.2mm solid #cbd5e1;' : 'border:none;';
    const titleHtml = config.showProductName
      ? `<div class="lbl-title" style="font-size:${config.fontSizePt}pt;text-align:${config.textAlign};">${escapeHtml(lbl.productName)}</div>`
      : '';
    const digitsHtml =
      config.showBarcodeNumber && encoded
        ? `<div class="lbl-digits" style="font-size:${Math.max(5.5, config.fontSizePt * 0.88)}pt;">${escapeHtml(encoded.value)}</div>`
        : '';
    const footerHtml =
      config.showPrice || config.showSku
        ? `<div class="lbl-footer" style="justify-content:${config.showSku && config.showPrice ? 'space-between' : config.textAlign === 'left' ? 'flex-start' : config.textAlign === 'right' ? 'flex-end' : 'center'};">
            ${config.showSku ? `<span class="lbl-sku" style="font-size:${Math.max(5.5, config.fontSizePt * 0.85)}pt;">${escapeHtml(lbl.sku)}</span>` : ''}
            ${config.showPrice ? `<span class="lbl-price" style="font-size:${Math.max(config.priceFontSizePt, config.fontSizePt * 0.92)}pt;">${escapeHtml(formatPriceLabel(lbl.sellingPrice, currency))}</span>` : ''}
          </div>`
        : '';

    return `<div class="lbl-card" style="width:${widthMm}mm;height:${heightMm}mm;padding:${padMm}mm;${borderStyle}">
      ${titleHtml}
      <div class="lbl-barcode-wrap">${svgMarkup}${digitsHtml}</div>
      ${footerHtml}
    </div>`;
  };

  let pageCss = '';
  let bodyHtml = '';

  if (config.formatType === 'A4_SHEET') {
    const orient = config.paperPreset === 'A4' ? config.a4Orientation : `${metrics.pageWidthMm}mm ${metrics.pageHeightMm}mm`;
    pageCss = `
      @page { size: ${config.paperPreset === 'A4' ? `A4 ${orient}` : `${metrics.pageWidthMm}mm ${metrics.pageHeightMm}mm`}; margin: 0; }
      .sheet-page {
        width: ${metrics.pageWidthMm}mm;
        height: ${metrics.pageHeightMm}mm;
        padding: ${config.marginTopMm}mm ${config.marginRightMm}mm ${config.marginBottomMm}mm ${config.marginLeftMm}mm;
        display: grid;
        grid-template-columns: repeat(${config.columns}, ${metrics.labelWidthMm}mm);
        grid-auto-rows: ${metrics.labelHeightMm}mm;
        column-gap: ${config.gapHorizontalMm}mm;
        row-gap: ${config.gapVerticalMm}mm;
        page-break-after: always;
        break-after: page;
        background: #ffffff;
        overflow: hidden;
      }
      .sheet-page:last-child { page-break-after: auto; break-after: auto; }
    `;
    const pagesCount = Math.max(1, Math.ceil(labels.length / metrics.labelsPerPage));
    const pageBlocks: string[] = [];
    for (let p = 0; p < pagesCount; p++) {
      const slice = labels.slice(p * metrics.labelsPerPage, (p + 1) * metrics.labelsPerPage);
      pageBlocks.push(`<div class="sheet-page">${slice.map((l) => renderLabelHtml(l, metrics.labelWidthMm, metrics.labelHeightMm)).join('')}</div>`);
    }
    bodyHtml = pageBlocks.join('');
  } else {
    // THERMAL_ROLL (test print always 1 single exact-size label page)
    if (options?.isTestPrint || config.rollMode === 'single_label_pages') {
      pageCss = `
        @page { size: ${metrics.pageWidthMm}mm ${metrics.labelHeightMm}mm; margin: 0; }
        .roll-item { width: ${metrics.pageWidthMm}mm; height: ${metrics.labelHeightMm}mm; overflow: hidden; page-break-after: always; break-after: page; }
        .roll-item:last-child { page-break-after: auto; break-after: auto; }
      `;
      bodyHtml = labels.map((l) => `<div class="roll-item">${renderLabelHtml(l, metrics.labelWidthMm, metrics.labelHeightMm)}</div>`).join('');
    } else {
      const pitchMm = Number((metrics.labelHeightMm + config.rollGapMm).toFixed(2));
      pageCss = `
        @page { size: ${metrics.pageWidthMm}mm ${pitchMm}mm; margin: 0; }
        .roll-continuous { display: flex; flex-direction: column; width: ${metrics.pageWidthMm}mm; }
        .roll-continuous .roll-pitch { width: ${metrics.pageWidthMm}mm; height: ${pitchMm}mm; overflow: hidden; page-break-after: always; break-after: page; background: #ffffff; }
        .roll-continuous .roll-pitch:last-child { height: ${metrics.labelHeightMm}mm; page-break-after: auto; break-after: auto; }
      `;
      bodyHtml = `<div class="roll-continuous">${labels.map((l) => `<div class="roll-pitch">${renderLabelHtml(l, metrics.labelWidthMm, metrics.labelHeightMm)}</div>`).join('')}</div>`;
    }
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${options?.isTestPrint ? 'OURSELL Test Label' : 'OURSELL Barcode Batch'}</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #000000; font-family: "Montserrat", "Noto Sans Malayalam", -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; }
    ${pageCss}
    .lbl-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
      color: #000000;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .lbl-title {
      font-weight: 700;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      width: 100%;
    }
    .lbl-barcode-wrap {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 0;
    }
    .lbl-digits {
      font-family: "Courier New", monospace;
      font-weight: 700;
      letter-spacing: 0.04em;
      line-height: 1.1;
      margin-top: 0.35mm;
      text-align: center;
      white-space: nowrap;
    }
    .lbl-footer {
      display: flex;
      align-items: baseline;
      gap: 1.5mm;
      width: 100%;
      border-top: 0.15mm solid #e2e8f0;
      padding-top: 0.45mm;
      line-height: 1.1;
    }
    .lbl-sku {
      font-family: "Courier New", monospace;
      color: #111827;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lbl-price {
      font-weight: 800;
      color: #000000;
      white-space: nowrap;
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

/**
 * Triggers native browser print dialog using an isolated hidden iframe with exact physical mm CSS.
 * Never affects surrounding POS/dashboard DOM.
 */
export async function triggerBrowserPrint(
  items: BatchItemSnapshot[],
  config: LabelLayoutConfig,
  currency: string,
  options?: { isTestPrint?: boolean; productHints?: Map<string, string | null | undefined> }
): Promise<void> {
  const html = buildPrintHtmlDocument(items, config, currency, options);
  const existing = document.getElementById('oursell-barcode-studio-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'oursell-barcode-studio-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    throw new Error('Could not initialize browser print frame.');
  }

  doc.open();
  doc.write(html);
  doc.close();

  await new Promise<void>((resolve) => setTimeout(resolve, 260));
  try {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
  } finally {
    setTimeout(() => iframe.remove(), 3000);
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename.replace(/\.[^.]+$/, ''), 80) + (filename.match(/\.[^.]+$/)?.[0] || '');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
