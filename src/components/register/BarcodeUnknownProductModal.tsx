'use client';

import React, { useEffect, useState } from 'react';
import { Product } from '@/types/pos';
import { X, Barcode, Zap, Save, Loader2, AlertCircle, Image as ImageIcon, Upload } from 'lucide-react';

export interface ExternalMetadata {
  source: string;
  canonicalBarcode?: string;
  rawCode?: string;
  codeType?: string;
  title?: string;
  brand?: string;
  category?: string;
  unit?: string;
  description?: string;
  image?: string;
  suggestedPrice?: number;
}

interface BarcodeUnknownProductModalProps {
  isOpen: boolean;
  barcode: string;
  externalMetadata?: ExternalMetadata | null;
  onClose: () => void;
  onRegistered: (product: Product) => void;
}

export function BarcodeUnknownProductModal({
  isOpen,
  barcode,
  externalMetadata,
  onClose,
  onRegistered,
}: BarcodeUnknownProductModalProps) {
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Grocery');
  const [unit, setUnit] = useState('Pcs');
  const [costPrice, setCostPrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [taxRate, setTaxRate] = useState('5');
  const [stock, setStock] = useState('10');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveBarcode = externalMetadata?.canonicalBarcode || barcode;

  useEffect(() => {
    if (!isOpen) return;
    setTitle(externalMetadata?.title || '');
    setBrand(externalMetadata?.brand || '');
    setCategory(externalMetadata?.category || 'Grocery');
    setUnit(externalMetadata?.unit || 'Pcs');
    setImage(externalMetadata?.image || '');
    setCostPrice('0');
    const sugPrice =
      externalMetadata?.suggestedPrice && externalMetadata.suggestedPrice > 0
        ? String(externalMetadata.suggestedPrice)
        : '';
    setSellingPrice(sugPrice);
    setMrp(sugPrice);
    setTaxRate('5');
    setStock('10');
    setLowStockThreshold('5');
    setDescription(externalMetadata?.description || '');
    setError(null);
  }, [isOpen, barcode, externalMetadata]);

  if (!isOpen) return null;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'products');
      const res = await fetch('/api/pos/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.url) {
        setError(data?.error || 'Could not upload image.');
        return;
      }
      setImage(data.url);
    } catch {
      setError('Image upload failed.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Product name is required.');
      return;
    }
    const sell = Number(sellingPrice);
    if (!Number.isFinite(sell) || sell <= 0) {
      setError('Please enter a valid selling price.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        brand: brand.trim() || undefined,
        category: category.trim() || 'General',
        unit: unit.trim() || 'Pcs',
        costPrice: Math.max(0, Number(costPrice) || 0),
        sellingPrice: sell,
        mrp: Number(mrp) > 0 ? Number(mrp) : sell,
        taxRate: Math.max(0, Number(taxRate) || 5),
        stock: Math.max(1, parseInt(stock, 10) || 1),
        lowStockThreshold: Math.max(1, parseInt(lowStockThreshold, 10) || 5),
        description: description.trim() || undefined,
        image: image.trim() || undefined,
        isActive: true,
      };

      const res = await fetch('/api/pos/barcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode: effectiveBarcode, product: payload }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.product) {
        setError(data?.error || 'Could not register product.');
        setSaving(false);
        return;
      }

      const p = data.product;
      const registered: Product = {
        id: p.id,
        brandId: p.brandId || '',
        barcode: p.barcode,
        sku: p.sku || `SKU-${effectiveBarcode.slice(-6)}`,
        title: p.title,
        brand: p.brand || externalMetadata?.brand || '',
        category: p.category || payload.category,
        unit: p.unit || payload.unit,
        costPrice: Number(p.costPrice ?? payload.costPrice),
        mrp: Number(p.mrp ?? payload.mrp),
        sellingPrice: Number(p.sellingPrice ?? payload.sellingPrice),
        taxRate: Number(p.taxRate ?? payload.taxRate),
        stock: Number(p.stock ?? payload.stock),
        lowStockThreshold: Number(p.lowStockThreshold ?? payload.lowStockThreshold),
        image: p.image || payload.image,
        isActive: true,
      };

      onRegistered(registered);
    } catch (err: any) {
      setError(err?.message || 'Network error registering barcode/QR product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-[18px] max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-[#E9E0D3]">
        <div className="px-6 py-4 bg-[#24212C] text-white flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2.5">
            <Barcode className="w-5 h-5 text-[#25A56A]" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide">
                Register New Barcode / QR Product
              </h3>
              <p className="text-[11px] font-mono text-emerald-300">Code: {effectiveBarcode}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 text-xs">
          {externalMetadata?.title ? (
            <div className="p-3 rounded-xl bg-[#E9F8F0] border border-[#25A56A]/30 text-[#156E44] flex items-center gap-2 font-semibold">
              <Zap className="w-4 h-4 shrink-0 text-[#25A56A]" />
              <span>
                Auto-recognized from <strong>{externalMetadata.source}</strong> with product details
                {externalMetadata.image ? ' & photo' : ''}. Saved once — future scans add straight to cart.
              </span>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
              New barcode/QR in this store. Register once and every future scan adds it directly to cart with zero duplicates.
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Product Image Preview & Upload */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FAF3E6]/70 border border-[#E9E0D3]">
            <div className="w-16 h-16 rounded-xl bg-white border border-[#E9E0D3] overflow-hidden flex items-center justify-center shrink-0">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt={title || 'Product'} className="w-full h-full object-cover" />
              ) : (
                <ImageIcon className="w-6 h-6 text-[#C6BEB2]" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <label className="font-bold text-[#24212C] block">Product Image</label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="Auto-fetched URL or paste image link"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-[#E9E0D3] text-[11px] outline-none focus:border-[#25A56A]"
                />
                <label className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E9E0D3] hover:bg-[#F5EFE4] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0">
                  {uploadingImage ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                  <span>Photo</span>
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleImageUpload} />
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="font-bold block mb-1">Product Name *</label>
              <input
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter exact product name"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E0D3] font-semibold outline-none focus:border-[#25A56A]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Brand</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Optional"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E0D3] outline-none focus:border-[#25A56A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-[#25A56A]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Pcs, Kg, Pack"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-[#25A56A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-bold block mb-1">Cost Price (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-mono"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Selling Price (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-xl border border-[#25A56A] font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">MRP (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-bold block mb-1">Initial Stock *</label>
              <input
                type="number"
                min="1"
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Low Stock Alert</label>
              <input
                type="number"
                min="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-mono"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Tax Rate (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#E9E0D3] font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="px-5 py-2.5 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white font-black inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save &amp; Add to Cart</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
