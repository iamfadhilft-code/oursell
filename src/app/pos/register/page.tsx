'use client';
import React, { useState, useEffect, useRef } from 'react';
import { usePosStore } from '@/store/usePosStore';
import { db } from '@/db/posDb';
import { Product, Order, Customer } from '@/types/pos';
import { useBarcodeScanner, playBeepSound } from '@/hooks/useBarcodeScanner';
import { translations } from '@/lib/i18n';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { PaymentModal } from '@/components/register/PaymentModal';
import { ThermalReceipt } from '@/components/receipts/ThermalReceipt';
import { CustomerModal } from '@/components/register/CustomerModal';
import { BarcodeUnknownProductModal } from '@/components/register/BarcodeUnknownProductModal';
import { KioskCameraScannerModal } from '@/components/kiosk/KioskCameraScannerModal';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { getCached, setCached, isCacheFresh, invalidateCached } from '@/lib/clientCache';
import { Search, Plus, Minus, Trash2, Clock, Zap, AlertTriangle, RotateCcw, Check, ChevronRight, Pause, Receipt, Tag, User, Heart, Camera, ShoppingBag, X } from 'lucide-react';

export default function PosRegisterPage() {
  const {
    activeBrandId,
    currency,
    language,
    cart,
    heldCarts,
    selectedCustomer,
    appliedPromo,
    donationAmount,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    parkCart,
    recallCart,
    deleteHeldCart,
    applyPromoCode,
    removePromo,
    selectCustomer,
    getTotals,
  } = usePosStore();

  const t = translations[language];
  const { canManageBarcodeProducts } = useRoleAccess();
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Local state (hydrate synchronously from SWR cache for instant 0ms switch-back!)
  const regCacheKey = `products:${activeBrandId || 'default'}`;
  const regShiftKey = `register_shift:${activeBrandId || 'default'}`;
  const [products, setProducts] = useState<Product[]>(() => {
    const cached = getCached<Product[]>(regCacheKey);
    return cached?.data ? cached.data.filter((p) => p.isActive !== false) : [];
  });
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [promoInput, setPromoInput] = useState<string>('');
  const [promoFeedback, setPromoFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // Modals state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [unknownBarcodeState, setUnknownBarcodeState] = useState<{
    isOpen: boolean;
    barcode: string;
    externalMetadata?: any;
  }>({ isOpen: false, barcode: '' });
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [cartFlash, setCartFlash] = useState(false);
  const [activeShiftInfo, setActiveShiftInfo] = useState<{ id: string; openingFloat: number; shiftSales: number }>(() => {
    const cached = getCached<{ id: string; openingFloat: number; shiftSales: number }>(regShiftKey);
    return cached?.data || {
      id: 'Shift #01',
      openingFloat: 2000,
      shiftSales: 0,
    };
  });

  // Load products INSTANTLY from SWR cache / local IndexedDB (0ms paint), refresh silently only when stale
  const loadProducts = async (forceRefresh = false) => {
    const cacheKey = `products:${activeBrandId || 'default'}`;
    const shiftKey = `register_shift:${activeBrandId || 'default'}`;
    const cachedProds = getCached<Product[]>(cacheKey);
    const cachedShift = getCached<{ id: string; openingFloat: number; shiftSales: number }>(shiftKey);

    if (cachedProds?.data) {
      setProducts(cachedProds.data.filter((p) => p.isActive !== false));
    }
    if (cachedShift?.data) {
      setActiveShiftInfo(cachedShift.data);
    }

    // Read IndexedDB only when memory/session cache doesn't already have products
    if (!cachedProds?.data || forceRefresh) {
      const [localProds, shifts, orders] = await Promise.all([
        activeBrandId
          ? db.products.where('brandId').equals(activeBrandId).toArray()
          : db.products.toArray(),
        activeBrandId
          ? db.shifts.where('brandId').equals(activeBrandId).toArray()
          : db.shifts.toArray(),
        activeBrandId
          ? db.orders.where('brandId').equals(activeBrandId).toArray()
          : db.orders.toArray(),
      ]);

      const activeLocal = localProds.filter((p) => p.isActive !== false);
      if (activeLocal.length > 0 || !cachedProds?.data) {
        setProducts(activeLocal);
      }

      const openShift = shifts.find((s) => s.status === 'OPEN') || shifts[0];
      const totalSales = orders.reduce((sum, o) => sum + (o.grandTotal || 0), 0);
      if (openShift) {
        const shiftInfo = {
          id: openShift.shiftNumber || 'Shift #01',
          openingFloat: openShift.openingFloat || 2000,
          shiftSales: totalSales,
        };
        setActiveShiftInfo(shiftInfo);
        setCached(shiftKey, shiftInfo);
      }
    }

    // Skip redundant Supabase roundtrip if cache is still fresh (< 30s)
    if (!forceRefresh && isCacheFresh(cacheKey, 30_000)) {
      return;
    }

    // Background refresh from Supabase (updates UI silently & prunes deleted rows from Dexie)
    try {
      const apiRes = await fetch('/api/pos/products', { cache: 'no-store' });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (apiData?.success && Array.isArray(apiData.products) && !apiData.isLocalOnly) {
          const remoteProds: Product[] = apiData.products
            .filter((p: any) => p.isActive !== false)
            .map((p: any) => ({
              id: p.id,
              brandId: p.brandId || activeBrandId,
              barcode: p.barcode,
              sku: p.sku || '',
              title: p.title,
              brand: p.brand || '',
              category: p.category || 'General',
              unit: p.unit || 'Pcs',
              costPrice: Number(p.costPrice || 0),
              mrp: Number(p.mrp || p.sellingPrice || 0),
              sellingPrice: Number(p.sellingPrice || 0),
              taxRate: Number(p.taxRate || 5),
              stock: Number(p.stock || 0),
              lowStockThreshold: Number(p.lowStockThreshold || 10),
              image: p.image || undefined,
              isActive: true,
            }));
          setProducts(remoteProds);
          setCached(cacheKey, remoteProds);
          // Prune deleted products from local Dexie cache (preserve any pending offline items)
          const remoteIds = new Set(remoteProds.map((p) => p.id));
          const [allLocal, pendingQueue] = await Promise.all([
            db.products.toArray(),
            db.sync_queue ? db.sync_queue.where('status').equals('PENDING').toArray().catch(() => []) : Promise.resolve([]),
          ]);
          const pendingProdIds = new Set(
            pendingQueue
              .filter((q) => q.entity === 'products' && q.localRecordId)
              .map((q) => q.localRecordId!)
          );
          const staleIds = allLocal
            .filter(
              (p) =>
                !remoteIds.has(p.id) &&
                !pendingProdIds.has(p.id) &&
                (!activeBrandId || p.brandId === activeBrandId || p.brandId === '')
            )
            .map((p) => p.id);
          if (staleIds.length > 0) {
            await db.products.bulkDelete(staleIds).catch(() => {});
          }
          if (remoteProds.length > 0) {
            await db.products.bulkPut(remoteProds).catch(() => {});
          }
        }
      }
    } catch {
      // Offline Dexie fallback preserved
    }
  };

  useEffect(() => {
    loadProducts();
    // Refresh held carts from DB
    const heldPromise = activeBrandId
      ? db.held_carts.where('brandId').equals(activeBrandId).toArray()
      : db.held_carts.toArray();
    heldPromise.then((held) => {
      usePosStore.setState({ heldCarts: held });
    });
  }, [activeBrandId]);

  const handleResolvedBarcode = async (rawBarcode: string) => {
    const clean = rawBarcode.trim();
    if (!clean) return;

    // 1. Check current loaded store catalog
    const localMatch = products.find((p) => p.barcode === clean);
    if (localMatch) {
      const added = addItem(localMatch);
      if (added) triggerCartFlash();
      return;
    }

    // 2. Query backend + optional external metadata lookup
    try {
      const res = await fetch(`/api/pos/barcode?barcode=${encodeURIComponent(clean)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.found && data?.product) {
          const synced: Product = {
            id: data.product.id,
            brandId: activeBrandId,
            barcode: data.product.barcode,
            sku: data.product.sku || '',
            title: data.product.title,
            brand: '',
            category: data.product.category || 'General',
            unit: data.product.unit || 'Pcs',
            costPrice: Number(data.product.costPrice || 0),
            mrp: Number(data.product.mrp || data.product.sellingPrice || 0),
            sellingPrice: Number(data.product.sellingPrice || 0),
            taxRate: Number(data.product.taxRate || 5),
            stock: Number(data.product.stock || 0),
            lowStockThreshold: Number(data.product.lowStockThreshold || 10),
            image: data.product.image || undefined,
            isActive: true,
          };
          await db.products.put(synced).catch(() => {});
          setProducts((prev) => {
            if (prev.some((x) => x.id === synced.id || x.barcode === synced.barcode)) return prev;
            const next = [synced, ...prev];
            setCached(`products:${activeBrandId || 'default'}`, next);
            return next;
          });
          invalidateCached('barcode_studio:', true);
          const added = addItem(synced);
          if (added) triggerCartFlash();
          return;
        }

        if (canManageBarcodeProducts) {
          const ext = data?.externalMetadata || null;
          const resolvedCode = String(data?.canonicalBarcode || ext?.canonicalBarcode || clean);
          // Re-check local list by canonical barcode to guarantee ZERO duplicates
          const existingCanonical = products.find((p) => p.barcode === resolvedCode);
          if (existingCanonical) {
            const added = addItem(existingCanonical);
            if (added) triggerCartFlash();
            return;
          }

          // If public QR/barcode returned a verified name + image + price, auto-register ONCE silently
          // (Supermarket/Hypermarket zero-click scan flow). Otherwise open pre-filled modal to confirm price.
          if (ext?.title && ext?.image && Number(ext?.suggestedPrice) > 0) {
            try {
              const autoRes = await fetch('/api/pos/barcode', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  barcode: resolvedCode,
                  product: {
                    title: ext.title,
                    brand: ext.brand || '',
                    category: ext.category || 'Grocery',
                    unit: ext.unit || 'Pcs',
                    costPrice: 0,
                    sellingPrice: Number(ext.suggestedPrice),
                    mrp: Number(ext.suggestedPrice),
                    taxRate: 5,
                    stock: 25,
                    lowStockThreshold: 5,
                    description: ext.description || '',
                    image: ext.image,
                    isActive: true,
                  },
                }),
              });
              const autoData = await autoRes.json().catch(() => null);
              if (autoRes.ok && autoData?.success && autoData?.product) {
                const p = autoData.product;
                const registered: Product = {
                  id: p.id,
                  brandId: activeBrandId,
                  barcode: p.barcode,
                  sku: p.sku || `SKU-${resolvedCode.slice(-6)}`,
                  title: p.title,
                  brand: p.brand || ext.brand || '',
                  category: p.category || ext.category || 'Grocery',
                  unit: p.unit || ext.unit || 'Pcs',
                  costPrice: Number(p.costPrice || 0),
                  mrp: Number(p.mrp || p.sellingPrice || 0),
                  sellingPrice: Number(p.sellingPrice || 0),
                  taxRate: Number(p.taxRate || 5),
                  stock: Number(p.stock || 25),
                  lowStockThreshold: Number(p.lowStockThreshold || 5),
                  image: p.image || ext.image,
                  isActive: true,
                };
                await db.products.put(registered).catch(() => {});
                setProducts((prev) => {
                  if (prev.some((x) => x.id === registered.id || x.barcode === registered.barcode)) return prev;
                  const next = [registered, ...prev];
                  setCached(`products:${activeBrandId || 'default'}`, next);
                  return next;
                });
                invalidateCached('barcode_studio:', true);
                const added = addItem(registered);
                if (added) triggerCartFlash();
                return;
              }
            } catch {
              // Fall through to modal if auto-register network call fails
            }
          }

          setUnknownBarcodeState({
            isOpen: true,
            barcode: resolvedCode,
            externalMetadata: ext,
          });
          return;
        }
      }
    } catch {
      // Offline fallback to modal if allowed
    }

    if (canManageBarcodeProducts) {
      setUnknownBarcodeState({ isOpen: true, barcode: clean, externalMetadata: null });
    }
  };

  // Barcode Scanner Listener
  useBarcodeScanner({
    onScan: (barcode) => {
      handleResolvedBarcode(barcode);
    },
  });

  const triggerCartFlash = () => {
    setCartFlash(true);
    setTimeout(() => setCartFlash(false), 250);
  };

  // Keyboard Shortcuts: Space to Pay, F1 to Search, F2 to Park
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' && !isPaymentModalOpen && !isCustomerModalOpen && cart.length > 0) {
        const activeTag = (document.activeElement as HTMLElement)?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          e.preventDefault();
          setIsPaymentModalOpen(true);
        }
      } else if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F2' && cart.length > 0) {
        e.preventDefault();
        handleParkCart();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, isPaymentModalOpen, isCustomerModalOpen]);

  // Categories list dynamically generated from products
  const categories = Array.from(
    new Set(['All', ...products.map((p) => p.category || 'General')])
  );
  const categoryCounts = categories.reduce<Record<string, number>>((acc, cat) => {
    if (cat === 'All') acc[cat] = products.length;
    else acc[cat] = products.filter((p) => p.category === cat).length;
    return acc;
  }, {});

  // Filtered products
  const filteredProducts = products.filter((p) => {
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
    const matchesQuery =
      searchQuery.trim() === '' ||
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.barcode.includes(searchQuery) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesQuery;
  });

  // Totals
  const { subtotal, discountTotal, taxTotal, donation, grandTotal, itemCount } = getTotals();

  // Handlers
  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoInput.trim()) return;
    const res = await applyPromoCode(promoInput.trim());
    setPromoFeedback(res);
    if (res.success) {
      setPromoInput('');
    }
    setTimeout(() => setPromoFeedback(null), 3500);
  };

  const handleParkCart = async () => {
    const success = await parkCart();
    if (success) {
      playBeepSound();
    }
  };

  return (
    <div className="flex h-screen w-full bg-[#FAF3E6] text-[#24212C] font-sans overflow-hidden select-none">
      {/* 1. COLLAPSIBLE SIDEBAR (Desktop/Tablet) + Mobile Drawer/BottomNav */}
      <PosSidebar />

      {/* 2. MAIN APPLICATION VIEWPORT */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Header */}
        <PosHeader />

        {/* Workspace Body: Split between Product Grid (Left) and Billing Panel (Right) */}
        <div className="flex-1 flex min-w-0 overflow-hidden relative">
          
          {/* MIDDLE: CATALOG & ORDER LINE (FLEX-1) */}
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#FAF3E6] p-3 sm:p-4 pb-28 md:pb-16 lg:pb-4 gap-3">
            
            {/* Top Ribbon: Active Shift & Parked Carts Carousel */}
            <div className="flex items-center gap-3 overflow-x-auto pb-1 shrink-0">
              {/* Active Shift Card */}
              <div className="bg-white border border-[#E9E0D3] rounded-[14px] px-3.5 py-2 flex items-center gap-3 shadow-[0_2px_8px_rgba(20,35,60,0.04)] shrink-0">
                <div className="w-8 h-8 rounded-[10px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center font-bold text-xs">
                  <Clock className="w-4 h-4 text-[#25A56A]" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-[#24212C]">{activeShiftInfo.id}</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#25A56A] animate-pulse" />
                  </div>
                  <span className="text-[10.5px] text-[#77716C] font-tabular block">
                    Float: {currency}{activeShiftInfo.openingFloat.toLocaleString()} • Sales: {currency}{activeShiftInfo.shiftSales.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Parked Carts Cards (Scrollable) */}
              {heldCarts.map((held) => (
                <div
                  key={held.id}
                  className="bg-amber-50/70 border border-amber-200/90 rounded-[14px] px-3.5 py-2 flex items-center gap-3 shadow-xs shrink-0 hover:bg-amber-100/60 transition group"
                >
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs">
                    <Pause className="w-4 h-4 text-amber-700" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-amber-950">{held.heldNumber}</span>
                      <span className="text-[10px] text-amber-700 font-semibold bg-amber-200/60 px-1.5 py-0.5 rounded">
                        {held.items.length} items
                      </span>
                    </div>
                    <span className="text-[10.5px] text-slate-600 block">
                      {held.customerLabel} • <strong>{currency}{held.total.toFixed(2)}</strong>
                    </span>
                  </div>
                  <button
                    onClick={() => recallCart(held.id)}
                    className="ml-1 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition shadow-xs"
                    title="Recall Held Cart"
                  >
                    {t.recall}
                  </button>
                  <button
                    onClick={() => deleteHeldCart(held.id)}
                    className="p-1 text-[#77716C] hover:text-red-600 rounded transition"
                    title="Delete Held Cart"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Search Bar & Category Chips Row */}
            <div className="flex flex-col gap-2 shrink-0">
              <div className="flex items-center gap-3">
                {/* Global Search Bar */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-3 text-[#77716C]" />
                  <input
                    ref={searchInputRef}
                    data-barcode-target="true"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full pl-10 pr-4 py-2.5 text-xs font-medium bg-white border border-[#E9E0D3] rounded-[12px] shadow-[0_2px_8px_rgba(20,35,60,0.04)] focus:bg-white focus:outline-none focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 transition"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-2.5 text-xs text-[#77716C] hover:text-slate-600"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Quick Add Custom Item button / Camera Barcode Scanner / Hotkey hint */}
                <button
                  type="button"
                  onClick={() => setIsCameraScannerOpen(true)}
                  className="px-3.5 min-h-[40px] rounded-[12px] bg-[#24212C] hover:bg-[#353040] text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_2px_8px_rgba(20,35,60,0.08)] transition shrink-0"
                  title="Scan Barcode via Camera"
                >
                  <Camera className="w-3.5 h-3.5 text-[#FFD84D]" />
                  <span>Scan</span>
                </button>
                <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-mono text-[#77716C] bg-white px-3 py-2 rounded-xl border border-[#E9E0D3] shadow-2xs">
                  <span className="bg-[#F5EFE4] px-1.5 py-0.5 rounded font-bold text-slate-600">[Space]</span> Pay
                  <span className="bg-[#F5EFE4] px-1.5 py-0.5 rounded font-bold text-slate-600 ml-1">[F1]</span> Scan
                </div>
              </div>

              {/* Category Pills Bar */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {categories.map((cat) => {
                  const isSelected = selectedCategory === cat;
                  const count = categoryCounts[cat] || 0;
                  return (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3.5 py-1.5 min-h-[36px] rounded-[11px] text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-[#25A56A] text-white shadow-primary-glow'
                          : 'bg-white text-[#5B5550] border border-[#E9E0D3] hover:border-[#6941E8]/35 hover:text-[#6941E8]'
                      }`}
                    >
                      <span>{cat}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-[#F5EFE4] text-[#77716C]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Products Grid */}
            <div className="flex-1 overflow-y-auto pr-1">
              {filteredProducts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-[#77716C] space-y-2">
                  <div className="w-12 h-12 rounded-[14px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center">
                    <Search className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-semibold text-slate-600">No products match your search or category.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                  {filteredProducts.map((prod) => {
                    const cartItem = cart.find((i) => i.productId === prod.id);
                    const qtyInCart = cartItem ? cartItem.quantity : 0;
                    const isLowStock = prod.stock <= prod.lowStockThreshold && prod.stock > 0;
                    const isOutOfStock = prod.stock === 0;

                    return (
                      <div
                        key={prod.id}
                        className={`bg-white rounded-[14px] border p-3 flex flex-col justify-between shadow-[0_2px_8px_rgba(20,35,60,0.04)] transition-all duration-150 hover:shadow-[0_8px_24px_rgba(20,35,60,0.07)] relative overflow-hidden group ${
                          qtyInCart > 0
                            ? 'border-[#25A56A] ring-2 ring-[#25A56A]/15'
                            : 'border-[#E9E0D3]/90 hover:border-[#25A56A]/40'
                        } ${isOutOfStock ? 'opacity-60 grayscale' : ''}`}
                      >
                        {/* Top Badges */}
                        <div className="flex items-center justify-between text-[10px] mb-1.5">
                          <span className="font-mono text-[#77716C] bg-[#FAF3E6]/65 px-1.5 py-0.5 rounded border border-[#E9E0D3]/70">
                            {prod.barcode.slice(-6)}
                          </span>

                          {/* Stock status badge */}
                          {isOutOfStock ? (
                            <span className="bg-red-50 text-red-700 font-bold px-1.5 py-0.5 rounded">
                              Out of Stock
                            </span>
                          ) : isLowStock ? (
                            <span className="bg-amber-50 text-amber-700 font-extrabold px-1.5 py-0.5 rounded flex items-center gap-1 animate-pulse">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              Only {prod.stock} left!
                            </span>
                          ) : (
                            <span className="text-[#77716C] font-medium">
                              Stock: <strong className="text-slate-700">{prod.stock}</strong>
                            </span>
                          )}
                        </div>

                        {/* Product Image & Thumbnail */}
                        <div className="h-24 w-full rounded-xl overflow-hidden bg-[#FAF3E6]/65 relative my-1 flex items-center justify-center">
                          {prod.image ? (
                            <img
                              src={prod.image}
                              alt={prod.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                          ) : (
                            <Tag className="w-8 h-8 text-slate-300" />
                          )}
                          <span className="absolute bottom-1 left-1 text-[9px] font-bold uppercase tracking-wider bg-black/60 text-white px-1.5 py-0.5 rounded backdrop-blur-xs">
                            {prod.category}
                          </span>
                        </div>

                        {/* Product Title */}
                        <div className="mt-1">
                          <h4
                            className="font-bold text-slate-800 text-xs line-clamp-1 leading-snug group-hover:text-[#25A56A] transition"
                            title={prod.title}
                          >
                            {prod.title}
                          </h4>
                          <p className="text-[10px] text-[#77716C] font-mono mt-0.5">
                            SKU: {prod.sku} • GST {prod.taxRate}%
                          </p>
                        </div>

                        {/* Bottom Row: Price & Quantity Controls */}
                        <div className="mt-2 pt-2 border-t border-[#E9E0D3]/70 flex items-center justify-between">
                          <div>
                            <span className="text-[10px] text-[#77716C] block line-through">
                              {currency}{prod.mrp.toFixed(2)}
                            </span>
                            <span className="text-sm font-black text-[#24212C]">
                              {currency}{prod.sellingPrice.toFixed(2)}
                            </span>
                          </div>

                          {/* Action: Add to Cart button or Stepper */}
                          {qtyInCart === 0 ? (
                            <button
                              disabled={isOutOfStock}
                              onClick={() => {
                                const added = addItem(prod);
                                if (added) {
                                  triggerCartFlash();
                                  playBeepSound();
                                }
                              }}
                              className="px-3 py-1.5 min-h-[34px] bg-[#25A56A] hover:bg-[#1B8754] disabled:bg-slate-200 disabled:text-[#77716C] disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition flex items-center gap-1 shadow-xs active:scale-95"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add
                            </button>
                          ) : (
                            <div className="flex items-center bg-[#E9F8F0] border border-[#25A56A]/25 rounded-xl overflow-hidden shadow-2xs">
                              <button
                                onClick={() => updateQuantity(prod.id, qtyInCart - 1, prod.stock)}
                                className="p-1.5 text-[#25A56A] hover:bg-[#D1F2E1] transition active:scale-90"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2 text-xs font-black text-[#24212C]">
                                {qtyInCart}
                              </span>
                              <button
                                onClick={() => {
                                  if (qtyInCart < prod.stock) {
                                    updateQuantity(prod.id, qtyInCart + 1, prod.stock);
                                    triggerCartFlash();
                                    playBeepSound();
                                  }
                                }}
                                disabled={qtyInCart >= prod.stock}
                                className="p-1.5 text-[#25A56A] hover:bg-[#D1F2E1] disabled:opacity-40 transition active:scale-90"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </main>

          {/* MOBILE / TABLET FLOATING CART BAR (< lg) */}
          <div className="lg:hidden fixed bottom-[62px] md:bottom-4 inset-x-3 z-20">
            <button
              type="button"
              onClick={() => setIsCartDrawerOpen(true)}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-[14px] bg-[#24212C] text-white shadow-xl flex items-center justify-between gap-3 active:scale-[0.99] transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#25A56A] text-white flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="text-start min-w-0">
                  <span className="text-xs font-extrabold block truncate">
                    {itemCount} {itemCount === 1 ? 'item' : 'items'} in cart
                  </span>
                  <span className="text-[10px] text-white/75 block truncate">
                    {selectedCustomer ? selectedCustomer.name : 'Tap to view bill & checkout'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-black text-[#60A5FA] font-mono">
                  {currency}{grandTotal.toFixed(2)}
                </span>
                <ChevronRight className="w-4 h-4 text-[#77716C]" />
              </div>
            </button>
          </div>

          {/* MOBILE / TABLET CART DRAWER BACKDROP */}
          {isCartDrawerOpen && (
            <div
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-30 lg:hidden"
              onClick={() => setIsCartDrawerOpen(false)}
            />
          )}

          {/* 3. RIGHT BILLING & CART SIDEBAR (Drawer on < lg, 360-380px on lg+) */}
          <aside
            className={`${
              isCartDrawerOpen ? 'fixed inset-y-0 end-0 z-40 flex w-full max-w-[420px]' : 'hidden lg:flex'
            } lg:static lg:w-[360px] xl:w-[380px] bg-white border-s border-[#E9E0D3] flex-col justify-between shadow-xl shrink-0 transition duration-150 ${
              cartFlash ? 'ring-2 ring-emerald-500/80 bg-emerald-50/20' : ''
            }`}
          >
            {/* Top Customer Link Header */}
            <div className="p-3.5 border-b border-[#E9E0D3] bg-[#FAF3E6]">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] font-bold text-[#77716C] uppercase tracking-wider">
                  {t.cartSummary}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-extrabold text-[#25A56A] bg-[#E9F8F0] px-2 py-0.5 rounded border border-[#25A56A]/25">
                    BILL #INV-{new Date().toISOString().slice(2, 10).replace(/-/g, '')}-1092
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCartDrawerOpen(false)}
                    aria-label="Close cart"
                    className="lg:hidden min-w-[36px] min-h-[36px] rounded-xl text-[#77716C] hover:bg-slate-200/60 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Linked Customer Profile */}
              <div className="mt-2 flex items-center justify-between">
                {selectedCustomer ? (
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-extrabold text-slate-800 text-xs">{selectedCustomer.name}</span>
                      <span className="text-[10px] text-[#25A56A] bg-[#E9F8F0] px-1.5 rounded font-bold">
                        {selectedCustomer.loyaltyPoints} pts
                      </span>
                    </div>
                    <span className="text-[10px] text-[#77716C] block">{selectedCustomer.phone}</span>
                  </div>
                ) : (
                  <div className="text-[#77716C] text-xs font-medium">Walk-in Customer</div>
                )}

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setIsCustomerModalOpen(true)}
                    className="p-1.5 text-[#77716C] hover:text-[#25A56A] hover:bg-white rounded-lg border border-[#E9E0D3] text-xs font-bold transition flex items-center gap-1"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>{selectedCustomer ? 'Change' : '+ Customer'}</span>
                  </button>
                  {selectedCustomer && (
                    <button
                      onClick={() => selectCustomer(null)}
                      className="p-1 text-[#77716C] hover:text-red-600 rounded transition"
                      title="Unlink Customer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Middle: Cart Line Items List (Scrollable) */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-[#77716C] p-6 text-center space-y-2">
                  <Receipt className="w-10 h-10 text-slate-200 stroke-1" />
                  <p className="text-xs font-bold text-slate-600">Cart is Empty</p>
                  <p className="text-[11px] text-[#77716C]">
                    Scan a barcode or tap products from the catalog to start billing.
                  </p>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.productId}
                    className="p-2.5 bg-[#FAF3E6] border border-[#E9E0D3] rounded-[14px] flex items-center justify-between gap-2 text-xs hover:border-slate-300 transition"
                  >
                    <div className="flex-1 min-w-0">
                      <h5 className="font-bold text-slate-800 line-clamp-1 leading-tight">
                        {item.title}
                      </h5>
                      <span className="text-[10.5px] text-[#77716C] block mt-0.5">
                        {currency}{item.unitPrice.toFixed(2)} × {item.quantity} ={' '}
                        <strong className="text-slate-800">{currency}{item.lineTotal.toFixed(2)}</strong>
                      </span>
                    </div>

                    {/* Quantity Stepper */}
                    <div className="flex items-center bg-white border border-[#E9E0D3] rounded-xl overflow-hidden shrink-0 shadow-2xs">
                      <button
                        onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                        className="p-1 text-slate-600 hover:bg-[#F5EFE4] transition active:scale-90"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2 text-xs font-black text-slate-800">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                        className="p-1 text-slate-600 hover:bg-[#F5EFE4] transition active:scale-90"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Delete Item */}
                    <button
                      onClick={() => removeItem(item.productId)}
                      className="p-1 text-[#77716C] hover:text-red-600 rounded transition"
                      title="Remove Item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Bottom Billing Summary & Actions */}
            <div className="p-4 bg-white border-t border-[#E9E0D3] space-y-3">
              {/* Promo Code Input Accordion */}
              <div>
                {!appliedPromo ? (
                  <form onSubmit={handleApplyPromo} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Coupon Code (e.g. WELCOME10)"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      className="flex-1 px-3 py-1.5 text-xs bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl uppercase font-mono tracking-wider focus:outline-none focus:border-[#25A56A]"
                    />
                    <button
                      type="submit"
                      disabled={cart.length === 0}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition disabled:opacity-40"
                    >
                      Apply
                    </button>
                  </form>
                ) : (
                  <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs text-emerald-800 font-bold">
                    <span className="flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5 text-emerald-600" />
                      {appliedPromo.code} ({appliedPromo.title})
                    </span>
                    <button
                      onClick={removePromo}
                      className="text-red-600 hover:underline text-[11px]"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {promoFeedback && (
                  <p
                    className={`text-[10px] mt-1 font-semibold ${
                      promoFeedback.success ? 'text-emerald-600' : 'text-red-500'
                    }`}
                  >
                    {promoFeedback.message}
                  </p>
                )}
              </div>

              {/* Financial Calculation Breakdown */}
              <div className="space-y-1.5 text-xs text-slate-600 border-t border-[#E9E0D3]/70 pt-2">
                <div className="flex justify-between">
                  <span>{t.subtotal} ({itemCount} items)</span>
                  <span className="font-semibold text-slate-800">{currency}{subtotal.toFixed(2)}</span>
                </div>
                {discountTotal > 0 && (
                  <div className="flex justify-between text-red-500 font-semibold">
                    <span>{t.discount}</span>
                    <span>-{currency}{discountTotal.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[11px] text-[#77716C]">
                  <span>CGST (2.5%) + SGST (2.5%)</span>
                  <span>{currency}{taxTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-[#25A56A]">
                  <span>{t.donation}</span>
                  <span>{currency}{donation.toFixed(2)}</span>
                </div>
              </div>

              {/* Grand Total Row */}
              <div className="flex justify-between items-baseline pt-2 border-t border-[#E9E0D3]">
                <span className="text-sm font-extrabold text-[#24212C]">{t.totalPayable}</span>
                <span className="text-2xl font-black text-[#25A56A] tracking-tight font-mono">
                  {currency}{grandTotal.toFixed(2)}
                </span>
              </div>

              {/* Action Buttons Row */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={handleParkCart}
                  className="flex-1 min-h-[44px] py-2.5 bg-[#F5EFE4] hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1 shadow-2xs"
                  title="Hold / Park Cart [F2]"
                >
                  <Pause className="w-3.5 h-3.5" />
                  Hold [F2]
                </button>

                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={clearCart}
                  className="min-w-[44px] min-h-[44px] p-2.5 bg-[#F5EFE4] hover:bg-rose-50 hover:text-rose-600 text-[#77716C] rounded-xl transition disabled:opacity-40 flex items-center justify-center"
                  title="Clear Cart"
                >
                  <Trash2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => setIsPaymentModalOpen(true)}
                  className="flex-[2] min-h-[44px] py-2.5 bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black rounded-xl transition shadow-primary-glow flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <span>{t.chargePay}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* MODALS */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        onSuccess={(order) => {
          setCompletedOrder(order);
          loadProducts(); // Refresh stock
        }}
      />

      <CustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onSelectCustomer={(cust) => selectCustomer(cust)}
      />

      {completedOrder && (
        <ThermalReceipt
          order={completedOrder}
          currency={currency}
          onClose={() => setCompletedOrder(null)}
        />
      )}

      <KioskCameraScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onScan={(barcode) => {
          setIsCameraScannerOpen(false);
          handleResolvedBarcode(barcode);
        }}
      />

      <BarcodeUnknownProductModal
        isOpen={unknownBarcodeState.isOpen}
        barcode={unknownBarcodeState.barcode}
        externalMetadata={unknownBarcodeState.externalMetadata}
        onClose={() => setUnknownBarcodeState({ isOpen: false, barcode: '' })}
        onRegistered={async (registeredProd) => {
          await db.products.put(registeredProd).catch(() => {});
          setProducts((prev) => [registeredProd, ...prev]);
          const added = addItem(registeredProd);
          if (added) triggerCartFlash();
          setUnknownBarcodeState({ isOpen: false, barcode: '' });
        }}
      />
    </div>
  );
}
