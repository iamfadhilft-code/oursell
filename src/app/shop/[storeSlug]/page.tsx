'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { db, purgeStoreFromIndexedDb } from '@/db/posDb';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { usePosStore } from '@/store/usePosStore';
import { translations } from '@/lib/i18n';
import {
  FloatingStatCard,
  AccentBadge,
} from '@/components/ui/SaasPrimitives';
import {
  Store,
  ShoppingCart,
  Package,
  Barcode,
  Users,
  BarChart3,
  Settings,
  UserCheck,
  TrendingUp,
  Receipt,
  AlertTriangle,
  Clock,
  Languages,
  LogOut,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  ChevronRight,
  Plus,
  RefreshCw,
  Lock,
  Truck,
} from 'lucide-react';

export default function StoreHomePage() {
  const params = useParams();
  const router = useRouter();
  const storeSlug = (params?.storeSlug as string) || 'oursell';

  const { isAuthenticated, currentRole, currentAccount, currentBrand, logout } = useBrandAuthStore();
  const { language, setLanguage, setActiveBrand, currency } = usePosStore();
  const t = translations[language];

  const [storeData, setStoreData] = useState<any>(null);
  const [metrics, setMetrics] = useState({
    todaySales: 0,
    totalOrders: 0,
    totalProducts: 0,
    lowStockCount: 0,
  });
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [lowStockItems, setLowStockItems] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadStoreData = async () => {
    setIsLoading(true);
    try {
      // Verify with server that this store still exists (when online)
      try {
        const res = await fetch(`/api/store/discover?slug=${encodeURIComponent(storeSlug)}`, {
          cache: 'no-store',
        });
        if (res.status === 404) {
          await purgeStoreFromIndexedDb([storeSlug]);
          if (
            currentBrand &&
            (currentBrand.brandId?.toLowerCase() === storeSlug.toLowerCase() ||
              currentBrand.username?.toLowerCase() === storeSlug.toLowerCase())
          ) {
            logout();
          }
          setStoreData(null);
          return;
        }
      } catch {
        // Offline: fall back to local IndexedDB
      }

      // Find matching store brand
      let brand = await db.brands.where('brandId').equalsIgnoreCase(storeSlug).first();
      if (!brand) {
        brand = await db.brands.where('username').equalsIgnoreCase(storeSlug).first();
      }
      if (!brand && currentBrand && (currentBrand.brandId === storeSlug || currentBrand.username === storeSlug)) {
        brand = currentBrand;
      }
      if (!brand && storeSlug === 'oursell') {
        brand = await db.brands.where('brandId').equals('oursell').first();
      }
      setStoreData(brand);

      const targetId = brand?.brandId || storeSlug;
      setActiveBrand(
        targetId,
        brand?.brandName || (storeSlug === 'oursell' ? 'Oursell Demo Store' : storeSlug)
      );

      // Real DB metrics for this store
      const [allOrders, allProds] = await Promise.all([
        db.orders.where('brandId').equals(targetId).toArray(),
        db.products.where('brandId').equals(targetId).toArray(),
      ]);

      const sales = allOrders.reduce((sum, o) => sum + (o.grandTotal || 0), 0);
      const lowStock = allProds.filter((p) => p.stock <= p.lowStockThreshold);

      setMetrics({
        todaySales: sales,
        totalOrders: allOrders.length,
        totalProducts: allProds.length,
        lowStockCount: lowStock.length,
      });

      setRecentOrders(allOrders.slice(-5).reverse());
      setLowStockItems(lowStock.slice(0, 4));
    } catch (e) {
      console.warn('Error loading store data:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadStoreData();
  }, [storeSlug]);

  const cycleLanguage = () => {
    if (language === 'en') setLanguage('ml');
    else if (language === 'ml') setLanguage('ar');
    else setLanguage('en');
  };

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#FAF3E6] text-slate-800 flex items-center justify-center p-4 font-sans select-none">
        <div className="max-w-md w-full bg-white border border-[#E9E0D3] rounded-[14px] p-8 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#F5EFE4] text-slate-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-[#24212C]">Authentication Required</h2>
          <p className="text-xs text-[#77716C] leading-relaxed">
            Please log in with your authorized store credentials to access this store workspace.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl block transition shadow-xs"
            >
              Log In to Your Store &rarr;
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = currentRole === 'STORE_ADMIN' || currentRole === 'SUPER_ADMIN';

  return (
    <div className="min-h-screen bg-[#FAF3E6] text-[#24212C] font-sans flex flex-col">
      {/* 1. STORE HEADER */}
      <header className="h-16 bg-white/95 backdrop-blur-md border-b border-[#E9E0D3] px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30">
        {/* Left: Store Logo & Name */}
        <div className="flex items-center gap-3.5 min-w-0">
          <Link
            href="/"
            className="w-9 h-9 rounded-[11px] overflow-hidden ring-1 ring-[#E9E0D3] shadow-[0_2px_8px_rgba(20,35,60,0.06)] shrink-0"
            title="Oursell Home"
          >
            <img src="/logo.png" alt="OURSELL" className="w-full h-full object-cover" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-sm text-[#24212C] tracking-tight truncate">
                {storeData?.brandName || currentBrand?.brandName || (storeSlug === 'oursell' ? 'Oursell Demo Store' : storeSlug)}
              </h1>
              <AccentBadge tone="green" dot>
                Active Store
              </AccentBadge>
            </div>
            <span className="text-[11px] text-[#77716C] font-mono">
              Store ID: <strong className="text-[#24212C]">{storeData?.brandId || storeSlug}</strong>
            </span>
          </div>
        </div>

        {/* Right: Actions, Language, Role Badge & Logout */}
        <div className="flex items-center gap-3">
          {/* Refresh State */}
          <button
            onClick={loadStoreData}
            className="p-2 text-[#77716C] hover:text-slate-800 rounded-xl hover:bg-[#F5EFE4] transition border border-[#E9E0D3]"
            title="Refresh Store Data"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          {/* Language Switcher */}
          <button
            onClick={cycleLanguage}
            className="px-2.5 py-1.5 bg-[#FAF3E6]/65 hover:bg-[#F5EFE4] text-slate-700 font-bold text-xs rounded-xl border border-[#E9E0D3] flex items-center gap-1.5 transition"
            title="Switch Language"
          >
            <Languages className="w-3.5 h-3.5 text-[#25A56A]" />
            <span className="uppercase text-[11px]">{language}</span>
          </button>

          {/* User Profile Badge */}
          <div className="flex items-center gap-2 pl-2 border-l border-[#E9E0D3]">
            <div className="text-right hidden sm:block">
              <span className="text-xs font-bold text-[#24212C] block leading-tight">
                {currentAccount?.name || 'Authorized User'}
              </span>
              <span className="text-[10px] font-mono text-[#25A56A] font-bold uppercase">
                {currentRole || 'STORE_ADMIN'}
              </span>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs shadow-xs">
              {currentAccount?.name?.slice(0, 2).toUpperCase() || 'OU'}
            </div>
          </div>

          {/* Logout */}
          <button
            onClick={handleLogout}
            className="p-2 text-[#77716C] hover:text-red-600 rounded-xl hover:bg-red-50 transition border border-[#E9E0D3]"
            title="Log Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* 2. MAIN STORE WORKSPACE BODY */}
      <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6 animate-oursell-fade-up">
        {/* Welcome Editorial Panel with Subtle Dot Grid */}
        <div className="dot-grid-cream border border-[#E9E0D3] rounded-[20px] p-6 sm:p-8 shadow-[0_8px_30px_rgba(20,35,60,0.05)] flex flex-col md:flex-row md:items-center justify-between gap-5 relative overflow-hidden">
          <div className="space-y-1.5 relative z-10">
            <div className="flex items-center gap-2 flex-wrap">
              <AccentBadge tone="purple" dot>Store Workspace</AccentBadge>
              <span className="text-[11px] font-semibold text-[#77716C]">
                {new Date().toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>
            <h2 className="font-editorial font-bold text-3xl sm:text-4xl text-[#24212C] tracking-tight leading-tight">
              Welcome to {storeData?.brandName || currentBrand?.brandName || (storeSlug === 'oursell' ? 'Oursell Demo Store' : storeSlug)}
            </h2>
            <p className="text-[14px] text-[#77716C] max-w-xl">
              Your billing, inventory, orders, and team — organized in one calm workspace.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap relative z-10">
            <Link
              href={`/shop/${storeSlug}/pos`}
              className="saas-btn-primary"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Open POS Register</span>
            </Link>
            {isAdmin && (
              <Link
                href={`/shop/${storeSlug}/admin`}
                className="saas-btn-purple"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin Console</span>
              </Link>
            )}
          </div>
        </div>

        {/* 3. REAL DATABASE DASHBOARD METRICS (Floating Colourful Cards) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <FloatingStatCard
            label="Today's Sales"
            value={`${currency}${metrics.todaySales.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`}
            hint="Real-time DB aggregate"
            icon={Receipt}
            tone="green"
          />
          <FloatingStatCard
            label="Total Orders Settled"
            value={metrics.totalOrders}
            hint="Invoices generated"
            icon={ShoppingCart}
            tone="blue"
          />
          <FloatingStatCard
            label="Products in Stock"
            value={`${metrics.totalProducts} Items`}
            hint="Catalog SKUs tracked"
            icon={Package}
            tone="purple"
          />
          <FloatingStatCard
            label="Low Stock Alerts"
            value={`${metrics.lowStockCount} Items`}
            hint="Below threshold level"
            icon={AlertTriangle}
            tone="yellow"
          />
        </div>

        {/* 4. QUICK ACCESS MODULES GRID */}
        <div>
          <h3 className="font-bold text-[15px] text-[#24212C] mb-3">Quick Access Modules</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* New Sale POS */}
            <Link
              href="/pos/register"
              className="bg-white border border-[#E9E0D3] hover:border-[#25A56A]/40 rounded-[14px] p-5 transition-all duration-200 shadow-[0_2px_8px_rgba(20,35,60,0.04)] hover:shadow-[0_8px_30px_rgba(20,35,60,0.07)] hover:-translate-y-0.5 group flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-[11px] bg-[#E9F8F0] text-[#25A56A] border border-[#25A56A]/15 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#24212C]">New Sale / Billing</h4>
                  <ChevronRight className="w-4 h-4 text-[#98A2B3] group-hover:text-[#25A56A] transition" />
                </div>
                <p className="text-xs text-[#77716C] mt-1">
                  Optical barcode scanner, fast cart, receipt printing, and split payments.
                </p>
              </div>
            </Link>

            {/* Products & Inventory */}
            <Link
              href="/backoffice/inventory"
              className="bg-white border border-[#E9E0D3] hover:border-[#6941E8]/40 rounded-[14px] p-5 transition-all duration-200 shadow-[0_2px_8px_rgba(20,35,60,0.04)] hover:shadow-[0_8px_30px_rgba(20,35,60,0.07)] hover:-translate-y-0.5 group flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-[11px] bg-[#F3EEFF] text-[#6941E8] border border-[#6941E8]/15 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <Package className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#24212C]">Products & Inventory</h4>
                  <ChevronRight className="w-4 h-4 text-[#77716C] group-hover:text-blue-700 transition" />
                </div>
                <p className="text-xs text-[#77716C] mt-1">
                  {isAdmin
                    ? 'Full catalog control: Add, edit, delete SKUs, price tiers & stock adjustments.'
                    : 'Search products, verify real-time stock levels and customer pricing.'}
                </p>
              </div>
            </Link>

            {/* Suppliers & Purchasing */}
            <Link
              href="/backoffice/purchasing"
              className="bg-white border border-[#E9E0D3] hover:border-teal-500/50 rounded-[14px] p-5 transition shadow-xs group flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <Truck className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#24212C]">Suppliers & Purchasing</h4>
                  <ChevronRight className="w-4 h-4 text-[#77716C] group-hover:text-[#25A56A] transition" />
                </div>
                <p className="text-xs text-[#77716C] mt-1">
                  {isAdmin
                    ? 'Vendor management: Add, edit, delete suppliers, payment terms & purchase orders.'
                    : 'Inspect vendor list and receive inward deliveries (GRN) to restock inventory.'}
                </p>
              </div>
            </Link>

            {/* Barcode Studio */}
            <Link
              href={`/shop/${storeSlug}/barcodes`}
              className="bg-white border border-[#E9E0D3] hover:border-purple-500/50 rounded-[14px] p-5 transition shadow-xs group flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <Barcode className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#24212C]">Barcode Studio</h4>
                  <ChevronRight className="w-4 h-4 text-[#77716C] group-hover:text-purple-700 transition" />
                </div>
                <p className="text-xs text-[#77716C] mt-1">
                  Generate EAN-13 and Code 128 barcodes with thermal sticker label printing.
                </p>
              </div>
            </Link>

            {/* Customers & Credit Ledger */}
            <Link
              href="/backoffice/crm"
              className="bg-white border border-[#E9E0D3] hover:border-emerald-500/50 rounded-[14px] p-5 transition shadow-xs group flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <Users className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#24212C]">Customers & Khata</h4>
                  <ChevronRight className="w-4 h-4 text-[#77716C] group-hover:text-emerald-700 transition" />
                </div>
                <p className="text-xs text-[#77716C] mt-1">
                  Store credit ledger, loyalty points, and purchase history.
                </p>
              </div>
            </Link>

            {/* Reports & Analytics */}
            <Link
              href="/backoffice/analytics"
              className="bg-white border border-[#E9E0D3] hover:border-amber-500/50 rounded-[14px] p-5 transition shadow-xs group flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#24212C]">Reports & Analytics</h4>
                  <ChevronRight className="w-4 h-4 text-[#77716C] group-hover:text-amber-700 transition" />
                </div>
                <p className="text-xs text-[#77716C] mt-1">
                  Financial GMV, gross margin, hourly sales heatmaps, and basket affinity.
                </p>
              </div>
            </Link>

            {/* Staff Management (Admin Only) */}
            {isAdmin ? (
              <Link
                href={`/shop/${storeSlug}/admin`}
                className="bg-white border border-[#E9E0D3] hover:border-slate-800 rounded-[14px] p-5 transition shadow-xs group flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[#F5EFE4] text-slate-800 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-[#24212C]">Staff & Settings</h4>
                    <span className="text-[10px] font-mono font-bold bg-slate-900 text-white px-2 py-0.5 rounded">
                      ADMIN
                    </span>
                  </div>
                  <p className="text-xs text-[#77716C] mt-1">
                    Create staff accounts, assign permissions, and configure store settings.
                  </p>
                </div>
              </Link>
            ) : (
              <div className="bg-[#FAF3E6]/65 border border-dashed border-[#E9E0D3] rounded-[14px] p-5 flex items-start gap-4 opacity-60">
                <div className="w-10 h-10 rounded-xl bg-slate-200 text-[#77716C] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-sm text-slate-600">Admin Section</h4>
                  <p className="text-xs text-[#77716C] mt-1">
                    Restricted to Store Administrators.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 5. RECENT INVOICES & LOW STOCK TABLES */}
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Recent Invoices */}
          <div className="bg-white border border-[#E9E0D3] rounded-[14px] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E9E0D3]/70">
              <h4 className="font-bold text-sm text-[#24212C]">Recent Settled Invoices</h4>
              <Link
                href="/backoffice/orders"
                className="text-xs text-[#25A56A] font-bold hover:underline"
              >
                View All &rarr;
              </Link>
            </div>

            {recentOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#77716C]">
                No invoices recorded yet. Start billing in the POS register.
              </div>
            ) : (
              <div className="divide-y divide-[#E9E0D3]/70 text-xs">
                {recentOrders.map((ord) => (
                  <div key={ord.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#24212C] block font-mono">
                        {ord.orderNumber}
                      </span>
                      <span className="text-[11px] text-[#77716C]">
                        {ord.customerName || 'Walk-in Customer'} • {ord.paymentMethod}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-[#24212C] block">
                        {currency}
                        {ord.grandTotal?.toFixed(2)}
                      </span>
                      <span className="text-[10px] text-emerald-600 font-bold uppercase">
                        {ord.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Low Stock Alerts */}
          <div className="bg-white border border-[#E9E0D3] rounded-[14px] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E9E0D3]/70">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <h4 className="font-bold text-sm text-[#24212C]">Low Stock Warnings</h4>
              </div>
              <Link
                href="/backoffice/inventory"
                className="text-xs text-[#25A56A] font-bold hover:underline"
              >
                Reorder Stock &rarr;
              </Link>
            </div>

            {lowStockItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#77716C]">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                All product stock quantities are healthy and above minimum thresholds.
              </div>
            ) : (
              <div className="divide-y divide-[#E9E0D3]/70 text-xs">
                {lowStockItems.map((prod) => (
                  <div key={prod.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#24212C] block">{prod.title}</span>
                      <span className="text-[11px] text-[#77716C] font-mono">
                        SKU: {prod.sku} • Min: {prod.lowStockThreshold}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-amber-600 block">
                        {prod.stock} {prod.unit} left
                      </span>
                      <span className="text-[10px] text-[#77716C]">Restock recommended</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
