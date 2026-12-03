'use client';

import React, { useEffect, useState } from 'react';
import { Product } from '@/types/pos';
import { X, Barcode, Sparkles, Save, Loader2, AlertCircle } from 'lucide-react';

interface ExternalMetadata {
  source: string;
  title?: string;
  brand?: string;
  category?: string;
  unit?: string;
  image?: string;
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
  const [category, setCategory] = useState('General');
  const [unit, setUnit] = useState('Pcs');
  const [costPrice, setCostPrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [taxRate, setTaxRate] = useState('5');
  const [stock, setStock] = useState('10');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(externalMetadata?.title || '');
    setCategory(externalMetadata?.category || 'Grocery');
    setUnit(externalMetadata?.unit || 'Pcs');
    setImage(externalMetadata?.image || '');
    setCostPrice('0');
    setSellingPrice('');
    setMrp('');
    setTaxRate('5');
    setStock('10');
    setLowStockThreshold('5');
    setDescription('');
    setError(null);
  }, [isOpen, barcode, externalMetadata]);

  if (!isOpen) return null;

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
        body: JSON.stringify({ barcode, product: payload }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.product) {
        setError(data?.error || 'Could not register barcode product.');
        setSaving(false);
        return;
      }

      const p = data.product;
      const registered: Product = {
        id: p.id,
        brandId: p.brandId || '',
        barcode: p.barcode,
        sku: p.sku || `SKU-${barcode.slice(-6)}`,
        title: p.title,
        brand: externalMetadata?.brand || '',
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
      setError(err?.message || 'Network error registering barcode product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Barcode className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide">
                Register New Barcode Product
              </h3>
              <p className="text-[11px] font-mono text-emerald-300">Barcode: {barcode}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {externalMetadata?.title ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 font-semibold">
              <Sparkles className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>Pre-filled verified product details from {externalMetadata.source}. Confirm price &amp; stock to save.</span>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
              Unknown barcode in this store. Register this product once and it will automatically add to cart on all future scans.
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="font-bold block mb-1">Product Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter exact product name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Pcs, Kg, Pack"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 outline-none focus:border-teal-600"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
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
                className="w-full px-3 py-2 rounded-xl border border-teal-400 font-mono font-bold"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Low Stock Alert</label>
              <input
                type="number"
                min="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black inline-flex items-center gap-1.5 disabled:opacity-50"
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
