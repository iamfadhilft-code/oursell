'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  attachAlarmAudioUnlockListeners,
  playAlarmSound,
  showAlarmNotification,
  stopAlarmSound,
  unlockAlarmAudio,
} from '@/lib/alarmAudio';
import { Search, ShoppingCart, Menu, X, Plus, Minus, Trash2, UtensilsCrossed, ShoppingBag, Phone, Mail, MapPin, Clock, CheckCircle2, Bell, Volume2, ArrowRight, ChevronRight, Zap, Tag, Loader2, AlertCircle } from 'lucide-react';
import {
  CustomerOrderRecord,
  StoreCustomizationConfig,
  StorefrontPayload,
  StorefrontProduct,
  StoreTableInfo,
  resolveCustomizationWithDefaults,
} from '@/types/storefront';

export interface FoodDashCartEntry {
  product: StorefrontProduct;
  quantity: number;
}

interface FoodDashStorefrontProps {
  payload: StorefrontPayload;
  initialView?: 'home' | 'menu';
  lockedTable?: StoreTableInfo | null;
  tableQrToken?: string | null;
  previewMode?: boolean;
  previewCustomization?: Partial<StoreCustomizationConfig>;
  forcedViewport?: 'desktop' | 'mobile';
}

function HighlightedText({
  text,
  highlights,
  accentColor,
}: {
  text: string;
  highlights: string;
  accentColor: string;
}) {
  const words = highlights
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);
  if (!words.length) return <>{text}</>;

  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) => {
        const isMatch = words.some((w) => w.toLowerCase() === part.toLowerCase());
        return isMatch ? (
          <span key={idx} style={{ color: accentColor }}>
            {part}
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        );
      })}
    </>
  );
}

export default function FoodDashStorefront({
  payload,
  initialView = 'home',
  lockedTable = null,
  tableQrToken = null,
  previewMode = false,
  previewCustomization,
  forcedViewport,
}: FoodDashStorefrontProps) {
  const { store, settings, products, tables, promotions } = payload;
  const config = useMemo(
    () => resolveCustomizationWithDefaults(store, previewCustomization || payload.customization),
    [store, previewCustomization, payload.customization]
  );
  const theme = config.theme;
  const normalizedCategory = String(store.category || '').trim().toLowerCase();
  const isFood =
    store.storeType === 'FOOD' ||
    normalizedCategory === 'cafe' ||
    normalizedCategory === 'restaurant';
  const currency = store.currency || '₹';

  const [activeView, setActiveView] = useState<'home' | 'menu'>(lockedTable ? 'menu' : initialView);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Product card steppers before adding to cart
  const [cardQty, setCardQty] = useState<Record<string, number>>({});

  // Cart & Order state
  const [cart, setCart] = useState<FoodDashCartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [liveTables, setLiveTables] = useState<StoreTableInfo[]>(tables || []);
  const [loadingTables, setLoadingTables] = useState(false);
  const [selectedTable, setSelectedTable] = useState<StoreTableInfo | null>(lockedTable);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableSelectionError, setTableSelectionError] = useState<string | null>(null);
  const [pendingCartAdd, setPendingCartAdd] = useState<{
    product: StorefrontProduct;
    quantity: number;
  } | null>(null);

  // Retail fulfilment + customer fields
  const [fulfilmentMethod, setFulfilmentMethod] = useState<'LIVE_CART' | 'PICK'>('LIVE_CART');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Active Order Tracking & Enterprise Alarm Receiver
  const [activeOrder, setActiveOrder] = useState<CustomerOrderRecord | null>(null);
  const [bannerAlarm, setBannerAlarm] = useState<{ id: string; message: string } | null>(null);
  const [notifStatus, setNotifStatus] = useState<'idle' | 'granted' | 'denied'>('idle');
  const seenAlarmsRef = useRef<Set<string>>(new Set());

  const storageKey = `oursell_guest_order_${store.slug}`;
  const tableSessionKey = `oursell_selected_table_${store.slug}`;

  const availableTables = useMemo(
    () =>
      (liveTables || []).filter(
        (t) => String(t.status || '').toUpperCase() === 'AVAILABLE'
      ),
    [liveTables]
  );

  const refreshTables = async (): Promise<StoreTableInfo[]> => {
    if (previewMode || !isFood) return liveTables;
    setLoadingTables(true);
    try {
      const res = await fetch(`/api/storefront/${encodeURIComponent(store.slug)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.found && Array.isArray(data.tables)) {
        setLiveTables(data.tables);
        return data.tables as StoreTableInfo[];
      }
    } catch {
      // Keep existing tables if network transiently fails
    } finally {
      setLoadingTables(false);
    }
    return liveTables;
  };

  // Restore selected table session across browsing & enforce gate on /menu
  useEffect(() => {
    if (!isFood || lockedTable) return;
    let restored: StoreTableInfo | null = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(tableSessionKey);
        if (raw) {
          const parsed = JSON.parse(raw) as StoreTableInfo;
          const match = (liveTables || []).find(
            (t) =>
              t.id === parsed.id &&
              String(t.status || '').toUpperCase() === 'AVAILABLE'
          );
          if (match) {
            restored = match;
            setSelectedTable(match);
          } else {
            sessionStorage.removeItem(tableSessionKey);
          }
        }
      } catch {
        // Ignore storage error
      }
    }
    if (initialView === 'menu' && !restored) {
      setTableModalOpen(true);
      refreshTables();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFood, lockedTable, initialView, tableSessionKey]);

  // Persist selected table for the active session
  useEffect(() => {
    if (!isFood || lockedTable || typeof window === 'undefined') return;
    if (selectedTable) {
      sessionStorage.setItem(tableSessionKey, JSON.stringify(selectedTable));
    } else {
      sessionStorage.removeItem(tableSessionKey);
    }
  }, [isFood, lockedTable, selectedTable, tableSessionKey]);
  const cartStorageKey = `oursell_guest_cart_${store.slug}`;

  // Restore saved cart and active order on mount (non-preview only)
  useEffect(() => {
    if (previewMode || typeof window === 'undefined') return;
    try {
      const savedCart = localStorage.getItem(cartStorageKey);
      if (savedCart) {
        const parsed = JSON.parse(savedCart) as Array<{ productId: string; quantity: number }>;
        const hydrated: FoodDashCartEntry[] = [];
        for (const row of parsed) {
          const match = products.find((p) => p.id === row.productId);
          if (match && row.quantity > 0) hydrated.push({ product: match, quantity: row.quantity });
        }
        if (hydrated.length > 0) setCart(hydrated);
      }

      const savedOrder = localStorage.getItem(storageKey);
      if (savedOrder) {
        const { orderId, guestSessionToken } = JSON.parse(savedOrder);
        if (orderId && guestSessionToken) {
          fetch(
            `/api/storefront/${encodeURIComponent(store.slug)}/orders?orderId=${encodeURIComponent(
              orderId
            )}&token=${encodeURIComponent(guestSessionToken)}`
          )
            .then((r) => r.json())
            .then((data) => {
              if (data?.found && data?.order) {
                setActiveOrder({ ...data.order, guestSessionToken });
              }
            })
            .catch(() => {});
        }
      }
    } catch {
      // Ignore storage errors
    }

    if ('Notification' in window) {
      setNotifStatus(
        Notification.permission === 'granted'
          ? 'granted'
          : Notification.permission === 'denied'
          ? 'denied'
          : 'idle'
      );
    }
  }, [previewMode, cartStorageKey, storageKey, store.slug, products]);

  // Persist cart
  useEffect(() => {
    if (previewMode || typeof window === 'undefined') return;
    localStorage.setItem(
      cartStorageKey,
      JSON.stringify(cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })))
    );
  }, [cart, cartStorageKey, previewMode]);

  // Poll active order for status transitions & Enterprise Order Alarm
  useEffect(() => {
    if (previewMode || !activeOrder?.id || !activeOrder?.guestSessionToken) return;
    if (activeOrder.orderStatus === 'COMPLETED' || activeOrder.orderStatus === 'CANCELLED') {
      return;
    }

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/storefront/${encodeURIComponent(store.slug)}/orders?orderId=${encodeURIComponent(
            activeOrder.id
          )}&token=${encodeURIComponent(activeOrder.guestSessionToken!)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (data?.found && data?.order) {
          const updated: CustomerOrderRecord = {
            ...data.order,
            guestSessionToken: activeOrder.guestSessionToken,
          };
          setActiveOrder(updated);

          const latestAlarm = (updated.alarms || []).find(
            (a) => a.deliveryStatus !== 'ACKNOWLEDGED' && !seenAlarmsRef.current.has(a.id)
          );
          if (latestAlarm) {
            seenAlarmsRef.current.add(latestAlarm.id);
            setBannerAlarm({ id: latestAlarm.id, message: latestAlarm.message });
            void playAlarmSound('chime');
            void showAlarmNotification(
              `${config.storeName} — Order #${updated.orderNumber}`,
              latestAlarm.message,
              `order-alarm-${updated.id}`
            );
          }
        }
      } catch {
        // Ignore transient poll failure
      }
    };

    const interval = setInterval(poll, 5000);
    return () => clearInterval(interval);
  }, [activeOrder?.id, activeOrder?.guestSessionToken, activeOrder?.orderStatus, previewMode, store.slug, config.storeName]);

  // Unlock browser audio on first customer interaction so order alarm chimes can play
  useEffect(() => {
    if (previewMode) return;
    const cleanupUnlock = attachAlarmAudioUnlockListeners();
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'ORDER_ALARM_PUSH') {
        void playAlarmSound('chime');
      }
    };
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      cleanupUnlock();
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [previewMode]);

  // Repeat order-ready chime periodically while the alarm banner is active and unacknowledged
  useEffect(() => {
    if (previewMode || !bannerAlarm) return;
    const repeatInterval = setInterval(() => {
      void playAlarmSound('chime');
    }, 8000);
    return () => clearInterval(repeatInterval);
  }, [bannerAlarm, previewMode]);

  const enableBrowserNotifications = async () => {
    void unlockAlarmAudio();
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifStatus(perm === 'granted' ? 'granted' : 'denied');
      if (perm === 'granted' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.register('/sw.js').catch(() => null);
        if (reg && activeOrder?.id && activeOrder?.guestSessionToken) {
          await fetch(`/api/storefront/${encodeURIComponent(store.slug)}/orders`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: activeOrder.id,
              token: activeOrder.guestSessionToken,
              pushSubscription: { browserPermission: 'granted', userAgent: navigator.userAgent },
            }),
          }).catch(() => {});
        }
      }
    } catch {
      // Ignore permission rejection
    }
  };

  const acknowledgeAlarm = async (alarmId: string) => {
    stopAlarmSound();
    setBannerAlarm(null);
    if (!activeOrder?.id || !activeOrder?.guestSessionToken) return;
    await fetch(`/api/storefront/${encodeURIComponent(store.slug)}/orders`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: activeOrder.id,
        token: activeOrder.guestSessionToken,
        alarmId,
      }),
    }).catch(() => {});
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const featuredProducts = useMemo(() => {
    const selectedIds = config.bestDelivered.productIds || [];
    if (selectedIds.length > 0) {
      const mapped = selectedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((x): x is StorefrontProduct => Boolean(x));
      if (mapped.length > 0) return mapped.slice(0, 4);
    }
    const flagged = products.filter((p) => p.isFeatured);
    return (flagged.length > 0 ? flagged : products).slice(0, 3);
  }, [products, config.bestDelivered.productIds]);

  const regularProducts = useMemo(() => {
    const selectedIds = config.regularMenu.productIds || [];
    if (selectedIds.length > 0) {
      const mapped = selectedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((x): x is StorefrontProduct => Boolean(x));
      if (mapped.length > 0) return mapped.slice(0, 6);
    }
    return products.slice(0, 6);
  }, [products, config.regularMenu.productIds]);

  const filteredMenuProducts = useMemo(() => {
    return products.filter((p) => {
      const catOk = selectedCategory === 'ALL' || p.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const qOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, selectedCategory, searchQuery]);

  const groupedMenuProducts = useMemo(() => {
    const map = new Map<string, StorefrontProduct[]>();
    filteredMenuProducts.forEach((p) => {
      const cat = p.category || 'General';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(p);
    });
    return Array.from(map.entries());
  }, [filteredMenuProducts]);

  const getQtyForCard = (productId: string) => cardQty[productId] || 1;
  const setQtyForCard = (productId: string, next: number) =>
    setCardQty((prev) => ({ ...prev, [productId]: Math.max(1, next) }));

  const addToCart = (product: StorefrontProduct, qtyToAdd?: number) => {
    const qty = qtyToAdd ?? getQtyForCard(product.id);
    if (isFood && !selectedTable && !lockedTable) {
      setPendingCartAdd({ product, quantity: qty });
      setTableSelectionError(null);
      setTableModalOpen(true);
      refreshTables();
      return;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + qty }
            : item
        );
      }
      return [...prev, { product, quantity: qty }];
    });
    setCardQty((prev) => ({ ...prev, [product.id]: 1 }));
    setCartOpen(true);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const cartItemCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotal = cart.reduce(
    (acc, item) => acc + Number(item.product.sellingPrice) * item.quantity,
    0
  );
  const cartTax = cart.reduce(
    (acc, item) =>
      acc +
      Number(item.product.sellingPrice) *
        item.quantity *
        (Number(item.product.taxRate ?? store.taxRateDefault ?? 5) / 100),
    0
  );
  const appliedPromoObj = useMemo(() => {
    const code = promoCode.trim().toUpperCase();
    if (!code) return null;
    return promotions.find(
      (p) => p.code.toUpperCase() === code && cartSubtotal >= Number(p.minCartValue || 0)
    );
  }, [promoCode, promotions, cartSubtotal]);

  const promoDiscount = useMemo(() => {
    if (!appliedPromoObj) return 0;
    if (appliedPromoObj.promoType === 'PERCENTAGE') {
      return Number(((cartSubtotal * Number(appliedPromoObj.discountValue)) / 100).toFixed(2));
    }
    return Math.min(cartSubtotal, Number(appliedPromoObj.discountValue));
  }, [appliedPromoObj, cartSubtotal]);

  const cartTotal = Math.max(0, Number((cartSubtotal - promoDiscount + cartTax).toFixed(2)));

  const openTableSelectionGate = () => {
    setTableSelectionError(null);
    setTableModalOpen(true);
    refreshTables();
  };

  const handleOrderNowClick = () => {
    if (isFood && !selectedTable && !lockedTable) {
      openTableSelectionGate();
      return;
    }
    setActiveView('menu');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMenuClick = () => {
    if (isFood && !selectedTable && !lockedTable) {
      openTableSelectionGate();
      return;
    }
    setActiveView('menu');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTable = (table: StoreTableInfo) => {
    if (String(table.status || '').toUpperCase() !== 'AVAILABLE') {
      setTableSelectionError(`Table ${table.tableNumber} is not available.`);
      return;
    }
    setTableSelectionError(null);
    setSelectedTable(table);
    setTableModalOpen(false);
    setActiveView('menu');
    if (pendingCartAdd) {
      const { product, quantity } = pendingCartAdd;
      setPendingCartAdd(null);
      setCart((prev) => {
        const existing = prev.find((item) => item.product.id === product.id);
        if (existing) {
          return prev.map((item) =>
            item.product.id === product.id
              ? { ...item, quantity: item.quantity + quantity }
              : item
          );
        }
        return [...prev, { product, quantity }];
      });
      setCardQty((prev) => ({ ...prev, [product.id]: 1 }));
      setCartOpen(true);
    }
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) {
      setOrderError('Preview mode: Order placement is active on the published live store URL.');
      return;
    }
    setOrderError(null);

    if (cart.length === 0) {
      setOrderError('Your cart is empty.');
      return;
    }
    if (isFood && !selectedTable && !tableQrToken) {
      openTableSelectionGate();
      return;
    }
    if (isFood && selectedTable && !lockedTable) {
      const freshTables = await refreshTables();
      const stillAvailable = freshTables.find(
        (t) =>
          t.id === selectedTable.id &&
          String(t.status || '').toUpperCase() === 'AVAILABLE'
      );
      if (!stillAvailable) {
        setSelectedTable(null);
        setCartOpen(false);
        setTableSelectionError(
          `Table ${selectedTable.tableNumber} is no longer available. Please select an available table.`
        );
        setTableModalOpen(true);
        return;
      }
    }
    if (!isFood && customerPhone.replace(/\D/g, '').length < 7) {
      setOrderError('Please enter a valid mobile/phone number.');
      return;
    }

    setPlacingOrder(true);
    try {
      const res = await fetch(`/api/storefront/${encodeURIComponent(store.slug)}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
          tableId: selectedTable?.id || null,
          tableToken: tableQrToken || null,
          fulfilmentMethod: isFood ? 'DINE_IN' : fulfilmentMethod,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          promoCode: promoCode.trim() || null,
          notes: orderNotes.trim() || null,
          orderChannel: tableQrToken ? 'TABLE_QR' : 'STOREFRONT',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.order) {
        setOrderError(data?.error || 'Could not place order. Please try again.');
        setPlacingOrder(false);
        return;
      }

      const placedOrder: CustomerOrderRecord = data.order;
      setActiveOrder(placedOrder);
      setCart([]);
      setCartOpen(false);
      if (typeof window !== 'undefined') {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            orderId: placedOrder.id,
            guestSessionToken: placedOrder.guestSessionToken,
          })
        );
      }
    } catch (err: any) {
      setOrderError(err?.message || 'Network error while placing order');
    } finally {
      setPlacingOrder(false);
    }
  };

  const isCompactPreview = forcedViewport === 'mobile';

  return (
    <div
      className={`min-h-screen w-full transition-colors ${isCompactPreview ? 'max-w-[420px] mx-auto shadow-2xl border-x border-neutral-200 overflow-x-hidden' : ''}`}
      style={{
        backgroundColor: theme.backgroundColor,
        color: theme.textColor,
      }}
    >
      {/* FIXED FOOD DASH HEADER */}
      <header
        className="sticky top-0 z-40 border-b border-black/5 backdrop-blur-md"
        style={{ backgroundColor: `${theme.heroBackgroundColor}EE` }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-20 flex items-center justify-between gap-4">
          {/* Brand Logo + Name */}
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="flex items-center gap-3 text-left shrink-0"
          >
            <div
              className="w-11 h-11 rounded-[14px] flex items-center justify-center overflow-hidden shadow-xs border-2 border-dashed bg-white"
              style={{ borderColor: theme.primaryColor }}
            >
              {config.logoUrl ? (
                <img src={config.logoUrl} alt={config.storeName} className="w-full h-full object-cover" />
              ) : isFood ? (
                <UtensilsCrossed className="w-5 h-5" style={{ color: theme.primaryColor }} />
              ) : (
                <ShoppingBag className="w-5 h-5" style={{ color: theme.primaryColor }} />
              )}
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight leading-none" style={{ color: theme.navColor }}>
                {config.storeName}
              </div>
              <div className="text-[11px] font-semibold opacity-65 mt-0.5">
                {store.category}
              </div>
            </div>
          </button>

          {/* Desktop Center Nav */}
          {!isCompactPreview && (
            <nav className="hidden md:flex items-center gap-7 text-sm font-semibold">
              <button
                type="button"
                onClick={() => setActiveView('home')}
                className="relative py-1 transition hover:opacity-80"
                style={{ color: activeView === 'home' ? theme.primaryColor : theme.navColor }}
              >
                Home
                {activeView === 'home' && (
                  <span
                    className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full"
                    style={{ backgroundColor: theme.primaryColor }}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={handleMenuClick}
                className="relative py-1 transition hover:opacity-80"
                style={{ color: activeView === 'menu' ? theme.primaryColor : theme.navColor }}
              >
                Menu
                {activeView === 'menu' && (
                  <span
                    className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full"
                    style={{ backgroundColor: theme.primaryColor }}
                  />
                )}
              </button>
              <a
                href="#offers"
                onClick={() => setActiveView('home')}
                className="py-1 transition hover:opacity-80"
                style={{ color: theme.navColor }}
              >
                Offers
              </a>
              <a
                href="#about-us"
                onClick={() => setActiveView('home')}
                className="py-1 transition hover:opacity-80"
                style={{ color: theme.navColor }}
              >
                About Us
              </a>
            </nav>
          )}

          {/* Header Right Controls */}
          <div className="flex items-center gap-2.5">
            {isFood && selectedTable && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold border bg-white"
                style={{ borderColor: theme.primaryColor, color: theme.primaryColor }}
              >
                Table {selectedTable.tableNumber}
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                handleMenuClick();
              }}
              aria-label="Search products"
              className="w-10 h-10 rounded-full flex items-center justify-center bg-white border border-black/10 hover:scale-105 transition shadow-xs"
              style={{ color: theme.navColor }}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
              style={{ backgroundColor: theme.buttonColor }}
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Cart</span>
              {cartItemCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-black">
                  {cartItemCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`${isCompactPreview ? 'flex' : 'md:hidden flex'} w-10 h-10 rounded-full items-center justify-center bg-white border border-black/10`}
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="bg-white border-t border-black/10 px-5 py-4 space-y-2 shadow-md">
            <button
              type="button"
              onClick={() => {
                setActiveView('home');
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left py-2 font-bold text-sm"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleMenuClick();
              }}
              className="block w-full text-left py-2 font-bold text-sm"
            >
              Menu
            </button>
            <a
              href="#offers"
              onClick={() => {
                setActiveView('home');
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left py-2 font-bold text-sm"
            >
              Offers
            </a>
            <a
              href="#about-us"
              onClick={() => {
                setActiveView('home');
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left py-2 font-bold text-sm"
            >
              About Us
            </a>
            {!previewMode && (
              <Link href="/stores" className="block py-2 text-xs font-bold opacity-70">
                ← All Oursell Stores
              </Link>
            )}
          </div>
        )}
      </header>

      {/* ENTERPRISE ORDER ALARM FULL-WIDTH ALERT BANNER */}
      {bannerAlarm && (
        <div className="bg-emerald-600 text-white px-4 py-3.5 shadow-lg sticky top-20 z-30 animate-pulse">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-black uppercase tracking-wide">
                  {bannerAlarm.message}
                </p>
                <p className="text-xs text-emerald-100">
                  Order #{activeOrder?.orderNumber} — Please collect or expect service shortly.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => acknowledgeAlarm(bannerAlarm.id)}
              className="px-4 py-1.5 rounded-full bg-white text-emerald-700 text-xs font-black hover:bg-emerald-50 transition"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* LIVE ORDER TRACKER CARD (When customer placed an order) */}
      {activeOrder && !previewMode && (
        <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-6">
          <div
            className="rounded-[18px] p-5 sm:p-6 border-2 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            style={{
              backgroundColor: theme.surfaceColor,
              borderColor: theme.primaryColor,
            }}
          >
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider" style={{ color: theme.primaryColor }}>
                <CheckCircle2 className="w-4 h-4" />
                <span>Order #{activeOrder.orderNumber} Confirmed</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black">
                {isFood ? 'Thank You!' : 'Thank You for Your Order!'}
              </h3>
              <p className="text-sm opacity-80">
                {isFood
                  ? 'Please wait while we prepare your order.'
                  : activeOrder.fulfilmentMethod === 'PICK'
                  ? settings.pickMessage
                  : settings.liveCartMessage}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-bold">
                <span className="px-3 py-1 rounded-full bg-white border border-black/10">
                  Status: {activeOrder.orderStatus.replace(/_/g, ' ')}
                </span>
                <span className="px-3 py-1 rounded-full bg-white border border-black/10">
                  Payment: {activeOrder.paymentStatus}
                </span>
                {activeOrder.tableNumber && (
                  <span className="px-3 py-1 rounded-full bg-white border border-black/10">
                    Table {activeOrder.tableNumber}
                  </span>
                )}
                <span className="px-3 py-1 rounded-full bg-white border border-black/10">
                  Total: {currency}{Number(activeOrder.grandTotal).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2">
              {notifStatus !== 'granted' && (
                <button
                  type="button"
                  onClick={enableBrowserNotifications}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-black/10 text-xs font-bold hover:border-black/30 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" style={{ color: theme.primaryColor }} />
                  <span>Enable Ready Alerts</span>
                </button>
              )}
              {(activeOrder.orderStatus === 'COMPLETED' || activeOrder.orderStatus === 'CANCELLED') && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveOrder(null);
                    localStorage.removeItem(storageKey);
                  }}
                  className="text-xs font-bold underline opacity-75"
                >
                  Start New Order
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* VIEW 1: FIXED FOOD DASH HOMEPAGE */}
      {activeView === 'home' ? (
        <main>
          {/* HERO SECTION */}
          <section
            className="py-12 sm:py-20 overflow-hidden"
            style={{ backgroundColor: theme.heroBackgroundColor }}
          >
            <div
              className={`max-w-7xl mx-auto px-4 sm:px-8 grid ${
                isCompactPreview ? 'grid-cols-1 gap-8' : 'grid-cols-1 lg:grid-cols-12 gap-10'
              } items-center`}
            >
              {/* Hero Left */}
              <div className={isCompactPreview ? '' : 'lg:col-span-6 space-y-6'}>
                <span
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-xs font-extrabold shadow-xs"
                  style={{ color: theme.primaryColor }}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{store.category} • Online Ordering</span>
                </span>
                <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.15]">
                  <HighlightedText
                    text={config.hero.heading}
                    highlights={config.hero.highlightWords}
                    accentColor={theme.primaryColor}
                  />
                </h1>
                <p className="text-sm sm:text-base opacity-75 leading-relaxed max-w-lg">
                  {config.hero.description}
                </p>
                <div className="flex flex-wrap items-center gap-3.5 pt-2">
                  <button
                    type="button"
                    onClick={handleOrderNowClick}
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full text-sm font-extrabold text-white shadow-lg hover:scale-[1.02] transition"
                    style={{ backgroundColor: theme.buttonColor }}
                  >
                    <span>{config.hero.ctaText || 'Order Now'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleMenuClick}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full text-sm font-bold bg-white border border-black/10 hover:border-black/30 transition"
                  >
                    <span>Explore Menu</span>
                  </button>
                </div>
              </div>

              {/* Hero Right Circular/Showcase Platter */}
              <div className={isCompactPreview ? 'flex justify-center' : 'lg:col-span-6 flex justify-center'}>
                <div className="relative w-64 h-64 sm:w-[400px] sm:h-[400px] flex items-center justify-center">
                  <div
                    className="absolute inset-0 rounded-full border-4 border-dashed animate-[spin_45s_linear_infinite] opacity-60"
                    style={{ borderColor: theme.primaryColor }}
                  />
                  <div className="w-[88%] h-[88%] rounded-full overflow-hidden bg-white shadow-2xl border-8 border-white flex items-center justify-center">
                    {config.hero.heroImageUrl || config.coverImageUrl ? (
                      <img
                        src={config.hero.heroImageUrl || config.coverImageUrl}
                        alt={config.storeName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex flex-col items-center justify-center p-8 text-center"
                        style={{ backgroundColor: theme.surfaceColor }}
                      >
                        {isFood ? (
                          <UtensilsCrossed className="w-20 h-20 mb-3" style={{ color: theme.primaryColor }} />
                        ) : (
                          <ShoppingBag className="w-20 h-20 mb-3" style={{ color: theme.primaryColor }} />
                        )}
                        <span className="text-sm font-extrabold opacity-75">{config.storeName}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* BEST DELIVERED SECTION */}
          {config.bestDelivered.enabled && featuredProducts.length > 0 && (
            <section className="py-16 sm:py-20 px-4 sm:px-8 max-w-7xl mx-auto">
              <div className="text-center max-w-2xl mx-auto space-y-2.5 mb-12">
                <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                  <HighlightedText
                    text={config.bestDelivered.heading}
                    highlights={config.bestDelivered.highlightWord}
                    accentColor={theme.primaryColor}
                  />
                </h2>
                <p className="text-sm opacity-70">{config.bestDelivered.subtitle}</p>
              </div>

              <div
                className={`grid ${
                  isCompactPreview ? 'grid-cols-1 gap-8' : 'grid-cols-1 sm:grid-cols-3 gap-10'
                }`}
              >
                {featuredProducts.map((item) => (
                  <div key={item.id} className="text-center flex flex-col items-center space-y-4 group">
                    {/* Circular Product Image with Orange Dashed Decorative Border */}
                    <div
                      className="w-44 h-44 rounded-full p-2 border-[2.5px] border-dashed transition-transform duration-300 group-hover:scale-105 bg-white shadow-md"
                      style={{ borderColor: theme.cardAccentColor }}
                    >
                      <div className="w-full h-full rounded-full overflow-hidden bg-[#FFF8ED] flex items-center justify-center">
                        {item.image ? (
                          <img src={item.image} alt={item.title} className="w-full h-full object-cover" />
                        ) : (
                          <UtensilsCrossed className="w-12 h-12 opacity-40" style={{ color: theme.primaryColor }} />
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-lg font-extrabold">{item.title}</h3>
                      <div className="text-base font-black" style={{ color: theme.primaryColor }}>
                        {currency}{Number(item.sellingPrice).toFixed(2)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => addToCart(item, 1)}
                      className="inline-flex items-center gap-1 text-xs font-extrabold hover:underline"
                      style={{ color: theme.primaryColor }}
                    >
                      <span>Order Now</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* PROMOTIONAL BANNERS (Only Real Published Banners) */}
          {config.promotionalBanners.enabled && config.promotionalBanners.banners.length > 0 && (
            <section id="offers" className="py-10 px-4 sm:px-8 max-w-7xl mx-auto">
              <div
                className={`grid ${
                  isCompactPreview ? 'grid-cols-1 gap-4' : 'grid-cols-1 md:grid-cols-2 gap-6'
                }`}
              >
                {config.promotionalBanners.banners.map((banner) => (
                  <div
                    key={banner.id}
                    className="rounded-[18px] p-6 sm:p-8 flex items-center justify-between gap-4 border border-black/5 shadow-sm overflow-hidden"
                    style={{ backgroundColor: theme.heroBackgroundColor }}
                  >
                    <div className="space-y-2.5 flex-1">
                      {banner.badge && (
                        <span
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black text-white"
                          style={{ backgroundColor: theme.primaryColor }}
                        >
                          <Tag className="w-3 h-3" />
                          {banner.badge}
                        </span>
                      )}
                      <h3 className="text-2xl font-black leading-tight">{banner.title}</h3>
                      <p className="text-xs sm:text-sm opacity-75">{banner.subtitle}</p>
                      <button
                        type="button"
                        onClick={handleOrderNowClick}
                        className="mt-2 inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-bold text-white shadow-xs"
                        style={{ backgroundColor: theme.buttonColor }}
                      >
                        <span>{banner.ctaText || 'Claim Offer'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {banner.imageUrl && (
                      <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden border-2 border-dashed bg-white shrink-0" style={{ borderColor: theme.primaryColor }}>
                        <img src={banner.imageUrl} alt={banner.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* REGULAR MENU SECTION */}
          {config.regularMenu.enabled && (
            <section className="py-16 px-4 sm:px-8 max-w-7xl mx-auto">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
                <div className="space-y-2">
                  <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                    <HighlightedText
                      text={config.regularMenu.heading}
                      highlights={config.regularMenu.highlightWord}
                      accentColor={theme.primaryColor}
                    />
                  </h2>
                  <p className="text-sm opacity-70">{config.regularMenu.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={handleMenuClick}
                  className="px-6 py-2.5 rounded-full text-xs font-extrabold transition border"
                  style={{
                    backgroundColor: theme.surfaceColor,
                    borderColor: theme.primaryColor,
                    color: theme.primaryColor,
                  }}
                >
                  {config.regularMenu.seeAllText || 'See All'}
                </button>
              </div>

              {regularProducts.length === 0 ? (
                <div
                  className="rounded-[18px] p-12 text-center border border-dashed"
                  style={{ borderColor: theme.primaryColor, backgroundColor: theme.surfaceColor }}
                >
                  <p className="text-sm font-bold opacity-75">
                    Products added to this store&apos;s inventory will appear here automatically.
                  </p>
                </div>
              ) : (
                <div
                  className={`grid ${
                    isCompactPreview
                      ? 'grid-cols-1 gap-6'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7'
                  }`}
                >
                  {regularProducts.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-[18px] p-6 flex flex-col justify-between space-y-5 border border-black/5 hover:shadow-lg transition"
                      style={{ backgroundColor: theme.surfaceColor }}
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className="w-24 h-24 rounded-full p-1 border-2 border-dashed bg-white shrink-0"
                          style={{ borderColor: theme.cardAccentColor }}
                        >
                          <div className="w-full h-full rounded-full overflow-hidden bg-white flex items-center justify-center">
                            {item.image ? (
                              <img src={item.image} alt={item.title} className="w-full h-full object-cover" />
                            ) : (
                              <ShoppingBag className="w-8 h-8 opacity-35" style={{ color: theme.primaryColor }} />
                            )}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-60">
                            {item.category}
                          </span>
                          <h3 className="text-base font-extrabold line-clamp-1">{item.title}</h3>
                          <p className="text-xs opacity-70 line-clamp-2 mt-1">
                            {item.description || `Fresh ${item.category} selection`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-black/5">
                        <span className="text-lg font-black" style={{ color: theme.primaryColor }}>
                          {currency}{Number(item.sellingPrice).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          disabled={item.stock <= 0}
                          onClick={() => addToCart(item, 1)}
                          className="px-4 py-2 rounded-full text-xs font-extrabold text-white disabled:opacity-40 transition hover:opacity-90"
                          style={{ backgroundColor: theme.buttonColor }}
                        >
                          {item.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      ) : isFood && !selectedTable && !lockedTable ? (
        /* MANDATORY TABLE SELECTION GATE FOR CAFE & RESTAURANT BEFORE MENU */
        <main className="max-w-3xl mx-auto px-4 sm:px-8 py-16">
          <div className="bg-white rounded-[18px] p-8 sm:p-10 shadow-xl border border-[#E9E0D3] text-center space-y-6">
            <div
              className="w-16 h-16 rounded-[14px] mx-auto flex items-center justify-center"
              style={{ backgroundColor: theme.surfaceColor, color: theme.primaryColor }}
            >
              <UtensilsCrossed className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span
                className="text-xs font-extrabold uppercase tracking-wider"
                style={{ color: theme.primaryColor }}
              >
                Dine-In Table Required
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-[#1F1F1F]">
                Select Your Dining Table to View the Menu
              </h2>
              <p className="text-sm text-neutral-600 max-w-md mx-auto">
                Please choose an available table below before browsing the menu and placing your order.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={openTableSelectionGate}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-extrabold text-white shadow-lg hover:opacity-95 transition"
                style={{ backgroundColor: theme.buttonColor }}
              >
                <span>Choose Available Table</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveView('home')}
                className="px-6 py-3.5 rounded-full text-sm font-bold bg-neutral-100 hover:bg-neutral-200 transition"
              >
                Back to Home
              </button>
            </div>
          </div>
        </main>
      ) : (
        /* VIEW 2: FIXED FOOD DASH MENU PAGE (Desktop all-1.jpg Reference) */
        <main className="max-w-7xl mx-auto px-4 sm:px-8 py-10 space-y-10">
          {/* Menu Top Filter & Search Strip */}
          <div
            className="rounded-[18px] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-black/5"
            style={{ backgroundColor: theme.heroBackgroundColor }}
          >
            <div>
              <span
                className="text-xs font-extrabold uppercase tracking-wider"
                style={{ color: theme.primaryColor }}
              >
                {config.storeName} • {store.category}
              </span>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mt-1">
                Explore Our Full <span style={{ color: theme.primaryColor }}>Menu</span>
              </h1>
              {isFood && selectedTable && (
                <p className="text-xs font-bold mt-1.5" style={{ color: theme.primaryColor }}>
                  Ordering for Table {selectedTable.tableNumber} ({selectedTable.tableName})
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {(searchOpen || true) && (
                <div className="flex items-center bg-white rounded-full px-4 py-2 border border-black/10 shadow-xs w-full sm:w-72">
                  <Search className="w-4 h-4 opacity-50 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search items..."
                    className="w-full text-xs font-semibold bg-transparent outline-none"
                  />
                </div>
              )}
              {isFood && !lockedTable && (
                <button
                  type="button"
                  onClick={() => setTableModalOpen(true)}
                  className="px-4 py-2 rounded-full text-xs font-extrabold bg-white border border-black/10 hover:border-black/30"
                >
                  {selectedTable ? `Change Table (${selectedTable.tableNumber})` : 'Select Table'}
                </button>
              )}
            </div>
          </div>

          {/* Dynamic Category Pills */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className="px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition border"
                style={
                  selectedCategory === 'ALL'
                    ? { backgroundColor: theme.buttonColor, color: '#FFFFFF', borderColor: theme.buttonColor }
                    : { backgroundColor: '#FFFFFF', color: theme.textColor, borderColor: 'rgba(0,0,0,0.1)' }
                }
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className="px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition border"
                  style={
                    selectedCategory === cat
                      ? { backgroundColor: theme.buttonColor, color: '#FFFFFF', borderColor: theme.buttonColor }
                      : { backgroundColor: '#FFFFFF', color: theme.textColor, borderColor: 'rgba(0,0,0,0.1)' }
                  }
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Dynamic Category Sections with Food Dash Dashed-Border Product Cards */}
          {groupedMenuProducts.length === 0 ? (
            <div
              className="rounded-[18px] p-12 text-center border border-dashed"
              style={{ borderColor: theme.primaryColor, backgroundColor: theme.surfaceColor }}
            >
              <p className="text-sm font-bold opacity-75">
                No products matched your filter.
              </p>
            </div>
          ) : (
            groupedMenuProducts.map(([catName, items]) => (
              <section key={catName} className="space-y-6">
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                    Our <span style={{ color: theme.primaryColor }}>{catName}</span>
                  </h2>
                  <div className="flex-1 h-px bg-black/10" />
                  <span className="text-xs font-bold opacity-60">{items.length} items</span>
                </div>

                <div
                  className={`grid ${
                    isCompactPreview
                      ? 'grid-cols-1 gap-8 pt-6'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12 pt-8'
                  }`}
                >
                  {items.map((item) => {
                    const qty = getQtyForCard(item.id);
                    return (
                      <div
                        key={item.id}
                        className="relative rounded-[32px] pt-20 pb-6 px-6 text-center flex flex-col justify-between border-2 border-dashed shadow-xs hover:shadow-lg transition bg-white"
                        style={{
                          borderColor: theme.cardAccentColor,
                          backgroundColor: theme.surfaceColor,
                        }}
                      >
                        {/* Circular Product Image Overlapping Top */}
                        <div
                          className="w-32 h-32 rounded-full p-1.5 border-2 border-dashed bg-white shadow-md mx-auto -mt-28 mb-4"
                          style={{ borderColor: theme.cardAccentColor }}
                        >
                          <div className="w-full h-full rounded-full overflow-hidden bg-white flex items-center justify-center">
                            {item.image ? (
                              <img src={item.image} alt={item.title} className="w-full h-full object-cover" />
                            ) : (
                              <UtensilsCrossed className="w-10 h-10 opacity-35" style={{ color: theme.primaryColor }} />
                            )}
                          </div>
                        </div>

                        <div className="space-y-2 mb-5">
                          <h3 className="text-lg font-black leading-snug">{item.title}</h3>
                          <p className="text-xs opacity-70 line-clamp-2 min-h-[32px]">
                            {item.description || `Freshly sourced ${item.category} (${item.unit})`}
                          </p>
                          <div className="text-xl font-black pt-1" style={{ color: theme.primaryColor }}>
                            {currency}{Number(item.sellingPrice).toFixed(2)}
                          </div>
                        </div>

                        <div className="space-y-3">
                          {/* Quantity Selector (- qty +) */}
                          <div className="inline-flex items-center gap-3 bg-white px-3 py-1.5 rounded-full border border-black/10">
                            <button
                              type="button"
                              onClick={() => setQtyForCard(item.id, qty - 1)}
                              className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-black min-w-[20px]">{qty}</span>
                            <button
                              type="button"
                              onClick={() => setQtyForCard(item.id, qty + 1)}
                              className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={item.stock <= 0}
                            onClick={() => addToCart(item, qty)}
                            className="w-full py-3 rounded-full text-xs font-black uppercase tracking-wider text-white shadow-sm hover:opacity-95 disabled:opacity-40 transition"
                            style={{ backgroundColor: theme.buttonColor }}
                          >
                            {item.stock <= 0 ? 'Out of Stock' : 'ADD TO CART'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </main>
      )}

      {/* ABOUT US + STORE FOOTER */}
      <footer
        id="about-us"
        className="mt-16 border-t border-black/5 py-14 px-4 sm:px-8"
        style={{ backgroundColor: theme.heroBackgroundColor }}
      >
        <div
          className={`max-w-7xl mx-auto grid ${
            isCompactPreview ? 'grid-cols-1 gap-8' : 'grid-cols-1 md:grid-cols-3 gap-10'
          }`}
        >
          <div className="space-y-3">
            <h3 className="text-xl font-black">{config.aboutUs.heading || 'About Us'}</h3>
            <p className="text-xs sm:text-sm opacity-75 leading-relaxed">{config.aboutUs.content}</p>
            {config.aboutUs.imageUrl && (
              <div className="w-full h-36 rounded-[14px] overflow-hidden border border-black/10 mt-2">
                <img src={config.aboutUs.imageUrl} alt="About us" className="w-full h-full object-cover" />
              </div>
            )}
          </div>

          <div className="space-y-2.5 text-xs sm:text-sm">
            <h4 className="font-black uppercase tracking-wider text-xs" style={{ color: theme.primaryColor }}>
              Store Details
            </h4>
            {config.aboutUs.phone && (
              <div className="flex items-center gap-2 opacity-80">
                <Phone className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} />
                <span>{config.aboutUs.phone}</span>
              </div>
            )}
            {config.aboutUs.email && (
              <div className="flex items-center gap-2 opacity-80">
                <Mail className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} />
                <span>{config.aboutUs.email}</span>
              </div>
            )}
            {config.aboutUs.address && (
              <div className="flex items-center gap-2 opacity-80">
                <MapPin className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} />
                <span>{config.aboutUs.address}</span>
              </div>
            )}
          </div>

          <div className="space-y-2.5 text-xs sm:text-sm">
            <h4 className="font-black uppercase tracking-wider text-xs" style={{ color: theme.primaryColor }}>
              Opening Hours &amp; Payment
            </h4>
            <div className="flex items-center gap-2 opacity-80">
              <Clock className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} />
              <span>Mon–Fri: {settings.openingHours?.mon_fri || '09:00 AM - 10:00 PM'}</span>
            </div>
            <div className="flex items-center gap-2 opacity-80">
              <Clock className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} />
              <span>Sat–Sun: {settings.openingHours?.sat_sun || '09:00 AM - 11:00 PM'}</span>
            </div>
            <div className="pt-2">
              <span className="inline-block px-3 py-1 rounded-full bg-white text-[11px] font-bold border border-black/10">
                Mode: {settings.paymentMode === 'BEFORE_PAY' ? 'Pay Before Order Processing' : 'Pay After Order / At Counter'}
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* RESTAURANT / CAFE TABLE SELECTION MODAL */}
      {tableModalOpen && isFood && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-[#E9E0D3]">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider" style={{ color: theme.primaryColor }}>
                  Dine-In Service
                </span>
                <h3 className="text-xl font-black text-[#1F1F1F]">Select Your Dining Table</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => refreshTables()}
                  disabled={loadingTables}
                  className="px-3 py-1.5 rounded-full text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 disabled:opacity-50"
                >
                  {loadingTables ? 'Refreshing...' : 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTableModalOpen(false);
                    setPendingCartAdd(null);
                  }}
                  className="p-2 rounded-full hover:bg-neutral-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {tableSelectionError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{tableSelectionError}</span>
              </div>
            )}

            {loadingTables && availableTables.length === 0 ? (
              <div className="py-10 text-center text-neutral-500 text-xs font-semibold flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" style={{ color: theme.primaryColor }} />
                <span>Checking available dining tables...</span>
              </div>
            ) : availableTables.length === 0 ? (
              <div className="p-6 rounded-[14px] bg-[#FFF8ED] text-center space-y-2">
                <p className="text-sm font-bold text-[#1F1F1F]">
                  No available dining tables right now.
                </p>
                <p className="text-xs text-neutral-500">
                  All tables are currently occupied or reserved. Please refresh or scan a Table QR code.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-72 overflow-y-auto">
                {availableTables.map((t) => {
                  const isSelected = selectedTable?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTable(t)}
                      className="p-4 rounded-[14px] border-2 text-left transition flex flex-col justify-between gap-2"
                      style={{
                        borderColor: isSelected ? theme.primaryColor : '#E5E7EB',
                        backgroundColor: isSelected ? theme.surfaceColor : '#FFFFFF',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black">Table {t.tableNumber}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                          {t.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-neutral-500">{t.capacity} Seats</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FIXED FOOD DASH CART & CHECKOUT DRAWER */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="p-5 border-b border-black/10 flex items-center justify-between" style={{ backgroundColor: theme.heroBackgroundColor }}>
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="w-5 h-5" style={{ color: theme.primaryColor }} />
                <h3 className="text-lg font-black">Your Order Cart</h3>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="p-2 rounded-full bg-white/80 hover:bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {cart.length === 0 ? (
                  <div className="text-center py-14 space-y-3">
                    <ShoppingBag className="w-10 h-10 mx-auto opacity-30" />
                    <p className="text-sm font-bold opacity-60">Your cart is currently empty.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(false);
                        handleMenuClick();
                      }}
                      className="px-5 py-2 rounded-full text-xs font-extrabold text-white"
                      style={{ backgroundColor: theme.buttonColor }}
                    >
                      Browse Menu
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Cart Items */}
                    <div className="space-y-3">
                      {cart.map((entry) => (
                        <div
                          key={entry.product.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-[14px] border border-black/5"
                          style={{ backgroundColor: theme.surfaceColor }}
                        >
                          <div className="min-w-0 flex-1">
                            <h4 className="text-sm font-extrabold truncate">{entry.product.title}</h4>
                            <p className="text-xs font-bold" style={{ color: theme.primaryColor }}>
                              {currency}{Number(entry.product.sellingPrice).toFixed(2)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.product.id, -1)}
                              className="w-7 h-7 rounded-full bg-white border border-black/10 flex items-center justify-center"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-black w-5 text-center">{entry.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.product.id, 1)}
                              className="w-7 h-7 rounded-full bg-white border border-black/10 flex items-center justify-center"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.product.id, -entry.quantity)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-full"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Dine-In Table Badge OR Retail Phone & Fulfilment */}
                    {isFood ? (
                      <div className="p-4 rounded-[14px] border border-black/10 bg-neutral-50 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold uppercase opacity-70">Dining Table</span>
                          {!lockedTable && (
                            <button
                              type="button"
                              onClick={openTableSelectionGate}
                              className="text-xs font-bold underline"
                              style={{ color: theme.primaryColor }}
                            >
                              {selectedTable ? 'Change' : 'Choose Table'}
                            </button>
                          )}
                        </div>
                        {selectedTable ? (
                          <p className="text-sm font-black">
                            Table {selectedTable.tableNumber} ({selectedTable.tableName})
                          </p>
                        ) : (
                          <p className="text-xs text-amber-700 font-semibold">
                            Please select a dining table before placing your order.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3 p-4 rounded-[14px] border border-black/10 bg-neutral-50">
                        <div>
                          <label className="block text-xs font-extrabold mb-1">
                            Mobile / Phone Number *
                          </label>
                          <input
                            type="tel"
                            required
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            placeholder="e.g. 9876543210"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/15 text-xs font-semibold outline-none focus:border-black"
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="block text-xs font-extrabold">Fulfilment Option</label>
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setFulfilmentMethod('LIVE_CART')}
                              className="p-3 rounded-xl border-2 text-left transition"
                              style={{
                                borderColor: fulfilmentMethod === 'LIVE_CART' ? theme.primaryColor : '#E5E7EB',
                                backgroundColor: fulfilmentMethod === 'LIVE_CART' ? theme.surfaceColor : '#FFFFFF',
                              }}
                            >
                              <div className="text-xs font-black">{settings.liveCartLabel}</div>
                              <div className="text-[10px] opacity-70">~{settings.liveCartEtaMinutes} min</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setFulfilmentMethod('PICK')}
                              className="p-3 rounded-xl border-2 text-left transition"
                              style={{
                                borderColor: fulfilmentMethod === 'PICK' ? theme.primaryColor : '#E5E7EB',
                                backgroundColor: fulfilmentMethod === 'PICK' ? theme.surfaceColor : '#FFFFFF',
                              }}
                            >
                              <div className="text-xs font-black">{settings.pickLabel}</div>
                              <div className="text-[10px] opacity-70">~{settings.pickEtaMinutes} min</div>
                            </button>
                          </div>
                          <p className="text-[11px] opacity-75">
                            {fulfilmentMethod === 'LIVE_CART'
                              ? settings.liveCartMessage
                              : settings.pickMessage}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Optional Name, Promo Code, Notes */}
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Your Name (optional)"
                        className="w-full px-3.5 py-2 rounded-xl border border-black/10 text-xs font-semibold outline-none"
                      />
                      <input
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                        placeholder="Promo Code (optional)"
                        className="w-full px-3.5 py-2 rounded-xl border border-black/10 text-xs font-semibold outline-none"
                      />
                      <textarea
                        rows={2}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Special instructions or notes (optional)"
                        className="w-full px-3.5 py-2 rounded-xl border border-black/10 text-xs font-semibold outline-none resize-none"
                      />
                    </div>
                  </>
                )}

                {orderError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{orderError}</span>
                  </div>
                )}
              </div>

              {cart.length > 0 && (
                <div className="p-5 border-t border-black/10 bg-white space-y-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between opacity-75">
                      <span>Subtotal</span>
                      <span>{currency}{cartSubtotal.toFixed(2)}</span>
                    </div>
                    {promoDiscount > 0 && (
                      <div className="flex justify-between text-emerald-600 font-bold">
                        <span>Promo Discount</span>
                        <span>-{currency}{promoDiscount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between opacity-75">
                      <span>Estimated Tax</span>
                      <span>{currency}{cartTax.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-base font-black pt-1 border-t border-black/5">
                      <span>Total</span>
                      <span style={{ color: theme.primaryColor }}>{currency}{cartTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={placingOrder}
                    className="w-full py-3.5 rounded-full text-sm font-black uppercase tracking-wider text-white shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
                    style={{ backgroundColor: theme.buttonColor }}
                  >
                    {placingOrder ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Placing Order...</span>
                      </>
                    ) : (
                      <span>PLACE ORDER</span>
                    )}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
