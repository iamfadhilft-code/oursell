'use client';
import React, { useMemo, useState } from 'react';
import { StudioProduct, DEFAULT_THERMAL_CONFIG } from '@/lib/barcode-studio/types';
import {
  StudioBarcodeFormat,
  detectBarcodeFormat,
  generateCompliantBarcode,
  validateBarcodeStrict,
} from '@/utils/barcodeUtils';
import { assignSingleProductBarcode } from '@/lib/barcode-studio/apiClient';
import { BarcodeSvgLabel } from './BarcodeSvgLabel';
import { AlertTriangle, Check, Wand2, X } from 'lucide-react';

interface SingleBarcodeAssignModalProps {
  product: StudioProduct | null;
  allProducts: StudioProduct[];
  currency: string;
  onClose: () => void;
  onSaved: (updated: StudioProduct) => void;
}

export function SingleBarcodeAssignModal({
  product,
  allProducts,
  currency,
  onClose,
  onSaved,
}: SingleBarcodeAssignModalProps) {
  const initialFormat: StudioBarcodeFormat = useMemo(() => {
    if (!product?.barcode) return 'EAN13';
    return detectBarcodeFormat(product.barcode, product.barcodeType);
  }, [product]);

  const [format, setFormat] = useState<StudioBarcodeFormat>(initialFormat);
  const [value, setValue] = useState<string>(product?.barcode || '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!product) return null;

  const existingCodes = new Set(
    allProducts.filter((p) => p.id !== product.id && p.barcode).map((p) => p.barcode.trim())
  );

  const validation = validateBarcodeStrict(format, value);
  const duplicateOwner = allProducts.find(
    (p) => p.id !== product.id && p.barcode && p.barcode.trim() === value.trim()
  );

  const handleAutoGenerate = () => {
    setValue(generateCompliantBarcode(format, '890', existingCodes));
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      setError(validation.error || 'Please fix the barcode format error.');
      return;
    }
    if (duplicateOwner) {
      setError(`Barcode "${value.trim()}" is already assigned to "${duplicateOwner.title}".`);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const updated = await assignSingleProductBarcode({
        productId: product.id,
        barcodeValue: validation.normalized,
        barcodeType: format,
      });
      onSaved({ ...product, barcode: updated.barcode, barcodeType: updated.barcodeType || format });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to assign barcode.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#24212C]/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E9E0D3] rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E9E0D3] flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm text-[#24212C]">Assign or Validate Product Barcode</h3>
            <p className="text-[11px] text-[#77716C] truncate max-w-xs">{product.title} • SKU: {product.sku}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#77716C] hover:text-[#24212C] hover:bg-[#F5EFE4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-[#E9F8F0] border border-[#25A56A]/25 text-[#17593A] text-[11px]">
            Explicit update only: this never changes product stock quantities or selling price ({currency}{product.sellingPrice}).
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#5A544E] mb-1">Barcode Standard</label>
              <select
                value={format}
                onChange={(e) => {
                  setFormat(e.target.value as StudioBarcodeFormat);
                  setError(null);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#D6CCBD] bg-white font-semibold focus:outline-none focus:border-[#25A56A]"
              >
                <option value="EAN13">EAN-13 (13 digits)</option>
                <option value="EAN8">EAN-8 (8 digits)</option>
                <option value="UPCA">UPC-A (12 digits)</option>
                <option value="CODE128">Code 128 (ASCII)</option>
                <option value="CODE39">Code 39 (Uppercase)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#5A544E] mb-1">Generate Unique Code</label>
              <button
                type="button"
                onClick={handleAutoGenerate}
                className="w-full px-3 py-2 rounded-xl border border-[#25A56A]/30 bg-[#E9F8F0] hover:bg-[#D2F0E0] text-[#25A56A] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Auto-Generate Valid
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#5A544E] mb-1">Barcode Value</label>
            <input
              type="text"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              placeholder="Enter valid barcode value..."
              className="w-full px-3 py-2.5 rounded-xl border border-[#D6CCBD] font-mono font-bold text-sm focus:outline-none focus:border-[#25A56A]"
            />
            {!validation.valid && value.trim() && (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  {validation.error}
                </span>
                {validation.correctedValue && (
                  <button
                    type="button"
                    onClick={() => setValue(validation.correctedValue!)}
                    className="px-2 py-0.5 rounded bg-amber-600 text-white font-bold shrink-0 cursor-pointer"
                  >
                    Use {validation.correctedValue}
                  </button>
                )}
              </div>
            )}
          </div>

          {duplicateOwner && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Duplicate: already assigned to &ldquo;{duplicateOwner.title}&rdquo;.</span>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px]">
              {error}
            </div>
          )}

          <div className="flex justify-center p-4 bg-[#FFF8ED] rounded-xl border border-[#E9E0D3]">
            <BarcodeSvgLabel
              productName={product.title}
              sku={product.sku}
              sellingPrice={product.sellingPrice}
              barcodeValue={value}
              effectiveFormat={format}
              normalizedBarcode={validation.normalized}
              valid={validation.valid && !duplicateOwner}
              error={validation.error}
              widthMm={50}
              heightMm={30}
              config={{ ...DEFAULT_THERMAL_CONFIG, showBorder: true }}
              currency={currency}
              className="shadow-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E9E0D3]/60">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E9E0D3] text-[#5A544E] font-semibold hover:bg-[#FFF8ED] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || !validation.valid || Boolean(duplicateOwner)}
              className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {isSaving ? 'Saving...' : 'Save Barcode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
