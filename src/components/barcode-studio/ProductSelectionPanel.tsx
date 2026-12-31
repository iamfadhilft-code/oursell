'use client';
import React, { useMemo, useState } from 'react';
import { ComputedLayoutMetrics, LabelLayoutConfig, StudioProduct } from '@/lib/barcode-studio/types';
import { formatPriceLabel } from '@/lib/barcode-studio/layoutEngine';
import {
  findDuplicateBarcodes,
  resolveEffectiveBarcode,
} from '@/utils/barcodeUtils';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Layers,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';

interface ProductSelectionPanelProps {
  products: StudioProduct[];
  categories: string[];
  brands: string[];
  selectedIds: string[];
  quantities: Record<string, number>;
  config: LabelLayoutConfig;
  metrics: ComputedLayoutMetrics;
  currency: string;
  onToggleProduct: (id: string) => void;
  onSetSelectedIds: (ids: string[]) => void;
  onQuantityChange: (id: string, qty: number) => void;
  onApplyBulkQuantity: (qty: number) => void;
  onAssignBarcode: (product: StudioProduct) => void;
}

export function ProductSelectionPanel({
  products,
  categories,
  brands,
  selectedIds,
  quantities,
  config,
  metrics,
  currency,
  onToggleProduct,
  onSetSelectedIds,
  onQuantityChange,
  onApplyBulkQuantity,
  onAssignBarcode,
}: ProductSelectionPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [skuFilter, setSkuFilter] = useState('');
  const [barcodeFilter, setBarcodeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SELECTED' | 'VALID' | 'INVALID' | 'MISSING'>('ALL');
  const [bulkQtyInput, setBulkQtyInput] = useState('10');

  const duplicatesMap = useMemo(() => findDuplicateBarcodes(products), [products]);

  const validationMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveEffectiveBarcode>>();
    for (const p of products) {
      map.set(p.id, resolveEffectiveBarcode(p.barcode, config.barcodeFormat, p.barcodeType));
    }
    return map;
  }, [products, config.barcodeFormat]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const skuQ = skuFilter.trim().toLowerCase();
    const barQ = barcodeFilter.trim().toLowerCase();

    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (brandFilter !== 'ALL' && p.brand !== brandFilter) return false;
      if (skuQ && !p.sku.toLowerCase().includes(skuQ)) return false;
      if (barQ && !(p.barcode || '').toLowerCase().includes(barQ)) return false;

      if (q) {
        const hit =
          p.title.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      const val = validationMap.get(p.id);
      if (statusFilter === 'SELECTED' && !selectedSet.has(p.id)) return false;
      if (statusFilter === 'MISSING' && p.barcode.trim()) return false;
      if (statusFilter === 'INVALID' && (!p.barcode.trim() || val?.valid)) return false;
      if (statusFilter === 'VALID' && (!p.barcode.trim() || !val?.valid)) return false;

      return true;
    });
  }, [products, categoryFilter, brandFilter, skuFilter, barcodeFilter, searchQuery, statusFilter, validationMap, selectedSet]);

  const allFilteredSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedSet.has(p.id));

  const handleToggleAllFiltered = () => {
    if (allFilteredSelected) {
      const removeSet = new Set(filteredProducts.map((p) => p.id));
      onSetSelectedIds(selectedIds.filter((id) => !removeSet.has(id)));
    } else {
      const next = new Set(selectedIds);
      for (const p of filteredProducts) next.add(p.id);
      onSetSelectedIds(Array.from(next));
    }
  };

  const hasActiveFilters =
    searchQuery || categoryFilter !== 'ALL' || brandFilter !== 'ALL' || skuFilter || barcodeFilter || statusFilter !== 'ALL';

  const clearFilters = () => {
    setSearchQuery('');
    setCategoryFilter('ALL');
    setBrandFilter('ALL');
    setSkuFilter('');
    setBarcodeFilter('');
    setStatusFilter('ALL');
  };

  return (
    <section className="bg-white border border-[#E9E0D3] rounded-2xl shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-[#E9E0D3] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#24212C]">2. Select Products &amp; Label Quantities</h2>
          <p className="text-[11px] text-[#77716C]">
            Pulled live from OURSELL inventory. Never modifies stock or duplicates products.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAllFiltered}
            disabled={filteredProducts.length === 0}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:text-[#25A56A] text-[#5A544E] disabled:opacity-40 cursor-pointer"
          >
            {allFilteredSelected ? 'Deselect Filtered' : `Select All (${filteredProducts.length})`}
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onSetSelectedIds([])}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#77716C] hover:text-red-600 hover:bg-red-50 cursor-pointer"
            >
              Clear ({selectedIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="p-3.5 bg-[#FFF8ED]/80 border-b border-[#E9E0D3] space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#A19A90] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, SKU, barcode, brand..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E9E0D3] bg-white text-xs focus:outline-none focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-2.5 py-2 rounded-xl border border-[#E9E0D3] bg-white text-xs font-medium text-[#5A544E] focus:outline-none focus:border-[#25A56A]"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label="Filter by brand"
            className="px-2.5 py-2 rounded-xl border border-[#E9E0D3] bg-white text-xs font-medium text-[#5A544E] focus:outline-none focus:border-[#25A56A]"
          >
            <option value="ALL">All Brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Filter by barcode status"
            className="px-2.5 py-2 rounded-xl border border-[#E9E0D3] bg-white text-xs font-medium text-[#5A544E] focus:outline-none focus:border-[#25A56A]"
          >
            <option value="ALL">All Statuses</option>
            <option value="SELECTED">Selected ({selectedIds.length})</option>
            <option value="VALID">Valid Barcode</option>
            <option value="INVALID">Format Warning</option>
            <option value="MISSING">Missing Barcode</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <input
            type="text"
            value={skuFilter}
            onChange={(e) => setSkuFilter(e.target.value)}
            placeholder="Filter SKU..."
            className="w-32 px-2.5 py-1.5 rounded-lg border border-[#E9E0D3] bg-white font-mono focus:outline-none focus:border-[#25A56A]"
          />
          <input
            type="text"
            value={barcodeFilter}
            onChange={(e) => setBarcodeFilter(e.target.value)}
            placeholder="Filter barcode..."
            className="w-36 px-2.5 py-1.5 rounded-lg border border-[#E9E0D3] bg-white font-mono focus:outline-none focus:border-[#25A56A]"
          />

          {selectedIds.length > 0 && (
            <div className="flex items-center gap-1.5 sm:ml-auto bg-white border border-[#E9E0D3] rounded-lg px-2 py-1">
              <span className="text-[#77716C] font-medium">Set selected qty:</span>
              <input
                type="number"
                min={1}
                max={5000}
                value={bulkQtyInput}
                onChange={(e) => setBulkQtyInput(e.target.value)}
                className="w-14 px-1.5 py-0.5 border border-[#E9E0D3] rounded text-center font-mono font-bold text-[#24212C]"
              />
              <button
                type="button"
                onClick={() => onApplyBulkQuantity(Math.min(5000, Math.max(1, parseInt(bulkQtyInput, 10) || 1)))}
                className="px-2 py-0.5 rounded bg-[#25A56A] hover:bg-[#1B8754] text-white font-bold cursor-pointer"
              >
                Apply
              </button>
            </div>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-[#77716C] hover:text-[#24212C] font-semibold cursor-pointer"
            >
              <X className="w-3 h-3" /> Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Product List */}
      <div className="max-h-[380px] overflow-y-auto divide-y divide-[#E9E0D3]/60">
        {filteredProducts.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#77716C] space-y-1">
            <Layers className="w-7 h-7 text-[#D6CCBD] mx-auto" />
            <div className="font-semibold text-[#5A544E]">No matching products found</div>
            <p className="text-[11px]">
              {products.length === 0
                ? 'Add products in Inventory Management to start generating barcode labels.'
                : 'Try adjusting your search or clearing the active filters.'}
            </p>
          </div>
        ) : (
          filteredProducts.map((prod) => {
            const isSelected = selectedSet.has(prod.id);
            const qty = quantities[prod.id] || 1;
            const val = validationMap.get(prod.id);
            const hasCode = Boolean(prod.barcode && prod.barcode.trim());
            const isDuplicate = hasCode && Boolean(duplicatesMap[prod.barcode.trim()]);

            return (
              <div
                key={prod.id}
                className={`px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-3 transition ${
                  isSelected ? 'bg-[#E9F8F0]/70' : 'hover:bg-[#FFF8ED]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onToggleProduct(prod.id)}
                  aria-label={`Select ${prod.title}`}
                  className="w-4 h-4 rounded border-[#D6CCBD] accent-[#25A56A] shrink-0 cursor-pointer"
                />

                <div
                  className="flex-1 min-w-[160px] cursor-pointer"
                  onClick={() => onToggleProduct(prod.id)}
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-xs text-[#24212C]">{prod.title}</span>
                    {!prod.isActive && (
                      <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#E9E0D3] text-[#77716C]">
                        Inactive
                      </span>
                    )}
                    {isDuplicate && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                        <AlertTriangle className="w-2.5 h-2.5" /> Duplicate
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[10px] text-[#77716C]">
                    <span className="font-mono">SKU: {prod.sku}</span>
                    <span>• {prod.category}</span>
                    {prod.brand && <span>• {prod.brand}</span>}
                    <span className="font-semibold text-[#5A544E]">Stock: {prod.stock}</span>
                  </div>
                </div>

                {/* Barcode status */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {hasCode ? (
                    <div className="text-right">
                      <div className="font-mono text-[11px] font-bold text-[#24212C]">
                        {prod.barcode}
                      </div>
                      {val?.valid ? (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-emerald-700">
                          <CheckCircle2 className="w-2.5 h-2.5" /> {val.format}
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-amber-700"
                          title={val?.error}
                        >
                          <AlertTriangle className="w-2.5 h-2.5" /> Invalid {val?.format}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      <AlertTriangle className="w-3 h-3" /> Missing
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onAssignBarcode(prod)}
                    title={hasCode ? 'Edit / validate product barcode' : 'Assign valid barcode'}
                    className="p-1.5 rounded-lg text-[#A19A90] hover:text-[#25A56A] hover:bg-[#E9F8F0] transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Selling price */}
                <div className="font-mono font-bold text-xs text-[#24212C] w-16 text-right shrink-0">
                  {formatPriceLabel(prod.sellingPrice, currency)}
                </div>

                {/* Quantity stepper */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onQuantityChange(prod.id, Math.max(1, qty - 1))}
                    aria-label="Decrease label quantity"
                    className="w-6 h-6 rounded-md border border-[#E9E0D3] bg-white hover:bg-[#F5EFE4] flex items-center justify-center text-[#77716C] cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={qty}
                    aria-label={`Label quantity for ${prod.title}`}
                    onChange={(e) => {
                      const next = Math.min(5000, Math.max(1, parseInt(e.target.value, 10) || 1));
                      onQuantityChange(prod.id, next);
                    }}
                    className="w-12 h-6 text-center rounded-md border border-[#E9E0D3] bg-white font-mono text-xs font-bold text-[#24212C] focus:outline-none focus:border-[#25A56A]"
                  />
                  <button
                    type="button"
                    onClick={() => onQuantityChange(prod.id, Math.min(5000, qty + 1))}
                    aria-label="Increase label quantity"
                    className="w-6 h-6 rounded-md border border-[#E9E0D3] bg-white hover:bg-[#F5EFE4] flex items-center justify-center text-[#77716C] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Selection Summary Footer */}
      <div className="px-4 py-3 bg-[#FFF8ED] border-t border-[#E9E0D3] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#77716C] block">
            Selected Products
          </span>
          <span className="font-extrabold text-[#24212C] font-mono">{selectedIds.length}</span>
        </div>
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#77716C] block">
            Total Labels
          </span>
          <span className="font-extrabold text-[#25A56A] font-mono">{metrics.totalLabels}</span>
        </div>
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#77716C] block">
            {config.formatType === 'A4_SHEET' ? 'Estimated Pages' : 'Roll Length'}
          </span>
          <span className="font-extrabold text-[#24212C] font-mono">
            {config.formatType === 'A4_SHEET'
              ? `${metrics.estimatedPages} pg (${metrics.labelsPerPage}/pg)`
              : `${(metrics.totalRollLengthMm / 10).toFixed(1)} cm`}
          </span>
        </div>
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#77716C] block">
            Selected Format
          </span>
          <span className="font-bold text-[#24212C] truncate block">
            {config.formatType === 'A4_SHEET'
              ? `A4 ${config.a4Orientation === 'landscape' ? 'Land' : 'Port'}`
              : `${config.rollWidthMm}mm Roll`}
          </span>
        </div>
      </div>
    </section>
  );
}
