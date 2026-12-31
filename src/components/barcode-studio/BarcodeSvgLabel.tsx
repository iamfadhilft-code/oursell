'use client';
import React, { useMemo } from 'react';
import { LabelLayoutConfig } from '@/lib/barcode-studio/types';
import { formatPriceLabel, MM_TO_PX_AT_96_DPI } from '@/lib/barcode-studio/layoutEngine';
import { EncodedBarcode, StudioBarcodeFormat, encodeBarcodeToSegments } from '@/utils/barcodeUtils';

const svgEncodingCache = new Map<string, EncodedBarcode | null>();

function getCachedEncoding(format: StudioBarcodeFormat, value: string): EncodedBarcode | null {
  const key = `${format}:${value}`;
  if (svgEncodingCache.has(key)) {
    return svgEncodingCache.get(key) || null;
  }
  try {
    const encoded = encodeBarcodeToSegments(format, value);
    if (svgEncodingCache.size > 400) {
      svgEncodingCache.clear();
    }
    svgEncodingCache.set(key, encoded);
    return encoded;
  } catch {
    svgEncodingCache.set(key, null);
    return null;
  }
}

interface BarcodeSvgLabelProps {
  productName: string;
  sku: string;
  sellingPrice: number;
  barcodeValue: string;
  effectiveFormat: StudioBarcodeFormat;
  normalizedBarcode: string;
  valid: boolean;
  error?: string;
  widthMm: number;
  heightMm: number;
  config: LabelLayoutConfig;
  currency: string;
  className?: string;
  selected?: boolean;
}

export const BarcodeSvgLabel = React.memo(function BarcodeSvgLabel({
  productName,
  sku,
  sellingPrice,
  barcodeValue,
  effectiveFormat,
  normalizedBarcode,
  valid,
  widthMm,
  heightMm,
  config,
  currency,
  className = '',
}: BarcodeSvgLabelProps) {
  const widthPx = widthMm * MM_TO_PX_AT_96_DPI;
  const heightPx = heightMm * MM_TO_PX_AT_96_DPI;
  const padMm =
    config.formatType === 'THERMAL_ROLL'
      ? config.rollPaddingMm
      : Math.min(2.5, Math.max(1.2, Math.min(widthMm, heightMm) * 0.055));

  const encoded = useMemo(() => {
    if (!valid || !normalizedBarcode) return null;
    return getCachedEncoding(effectiveFormat, normalizedBarcode);
  }, [valid, effectiveFormat, normalizedBarcode]);

  const barsMarkup = useMemo(() => {
    if (!encoded) return null;
    const rects: Array<{ x: number; w: number; h: number }> = [];
    let mx = 0;
    const barH = Math.max(5, config.barcodeHeightMm);

    for (const seg of encoded.segments) {
      const segH = seg.isGuard && config.showBarcodeNumber ? barH + 0.6 : barH;
      let runStart = -1;
      for (let i = 0; i <= seg.data.length; i++) {
        const bit = i < seg.data.length ? seg.data[i] : '0';
        if (bit === '1' && runStart === -1) {
          runStart = i;
        } else if (bit === '0' && runStart !== -1) {
          rects.push({ x: mx + runStart, w: i - runStart, h: segH });
          runStart = -1;
        }
      }
      mx += seg.data.length;
    }

    return {
      totalModules: encoded.totalModules,
      viewBoxH: barH + 0.6,
      rects,
    };
  }, [encoded, config.barcodeHeightMm, config.showBarcodeNumber]);

  const showFooter = config.showPrice || config.showSku;
  const digitsPt = Math.max(5.5, config.fontSizePt * 0.88);
  const pricePt = Math.max(config.priceFontSizePt, config.fontSizePt * 0.92);
  const skuPt = Math.max(5.5, config.fontSizePt * 0.85);
  const quietMm = Math.max(config.quietZoneMm, 1.5);

  return (
    <div
      style={{
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        padding: `${padMm}mm`,
        boxSizing: 'border-box',
      }}
      className={`bg-white text-black flex flex-col justify-between overflow-hidden select-none ${
        config.showBorder ? 'border border-slate-300' : 'border border-slate-200/70'
      } ${className}`}
    >
      {config.showProductName && (
        <div
          style={{
            fontSize: `${config.fontSizePt}pt`,
            textAlign: config.textAlign,
            lineHeight: 1.15,
          }}
          className="font-bold text-black truncate w-full shrink-0"
          title={productName}
        >
          {productName}
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center w-full overflow-hidden">
        {barsMarkup && encoded ? (
          <>
            <svg
              viewBox={`0 0 ${barsMarkup.totalModules} ${barsMarkup.viewBoxH}`}
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              style={{
                width: `calc(100% - ${(quietMm * 2).toFixed(2)}mm)`,
                height: `${Math.max(5, config.barcodeHeightMm)}mm`,
                maxHeight: '100%',
              }}
              className="block mx-auto bg-white"
              role="img"
              aria-label={`${effectiveFormat} barcode ${encoded.value}`}
            >
              {barsMarkup.rects.map((r, i) => (
                <rect key={i} x={r.x} y={0} width={r.w} height={r.h} fill="#000000" />
              ))}
            </svg>
            {config.showBarcodeNumber && (
              <div
                style={{
                  fontSize: `${digitsPt}pt`,
                  lineHeight: 1.1,
                }}
                className="font-mono font-bold text-black tracking-[0.04em] mt-[0.35mm] whitespace-nowrap"
              >
                {encoded.value}
              </div>
            )}
          </>
        ) : (
          <div className="w-[90%] border border-dashed border-red-400 bg-red-50/70 text-red-700 rounded px-1 py-1 text-center leading-tight">
            <div className="text-[7pt] font-bold">
              {barcodeValue ? 'INVALID FORMAT' : 'NO BARCODE'}
            </div>
            <div className="text-[5.5pt] truncate">{effectiveFormat}</div>
          </div>
        )}
      </div>

      {showFooter && (
        <div
          className={`w-full flex items-baseline gap-1 border-t border-slate-200 pt-[0.4mm] leading-none shrink-0 ${
            config.showSku && config.showPrice
              ? 'justify-between'
              : config.textAlign === 'left'
              ? 'justify-start'
              : config.textAlign === 'right'
              ? 'justify-end'
              : 'justify-center'
          }`}
        >
          {config.showSku && (
            <span
              style={{ fontSize: `${skuPt}pt` }}
              className="font-mono text-slate-800 truncate"
            >
              {sku}
            </span>
          )}
          {config.showPrice && (
            <span
              style={{ fontSize: `${pricePt}pt` }}
              className="font-extrabold text-black whitespace-nowrap"
            >
              {formatPriceLabel(sellingPrice, currency)}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
