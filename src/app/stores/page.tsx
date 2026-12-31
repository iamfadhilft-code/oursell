'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Store, UtensilsCrossed, ShoppingBag, ArrowRight, ArrowLeft, Zap, MapPin } from 'lucide-react';
import { PUBLIC_STORE_CATEGORIES } from '@/types/pos';
import { AccentBadge, WarmEmptyState } from '@/components/ui/SaasPrimitives';

interface PublicStoreItem {
  id: string;
  slug: string;
  name: string;
  logoUrl: string;
  coverImageUrl: string;
  category: string;
  storeType: 'FOOD' | 'RETAIL';
  shortDescription: string;
  currency: string;
  publicQrToken: string;
}

export default function AvailableStoresPage() {
  const [stores, setStores] = useState<PublicStoreItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const isDefaultQuery = !searchQuery.trim() && selectedCategory === 'ALL';
    // Instant 0ms SWR hydration from localStorage for default store directory view
    let hydratedFromCache = false;
    if (isDefaultQuery && typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('oursell_public_stores_cache_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setStores(parsed);
            setIsLoading(false);
            hydratedFromCache = true;
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (!hydratedFromCache) setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (selectedCategory !== 'ALL') params.set('category', selectedCategory);

        const res = await fetch(`/api/stores/public?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to load stores');
        }
        const nextStores = data.stores || [];
        setStores(nextStores);
        if (isDefaultQuery && typeof window !== 'undefined') {
          try {
            localStorage.setItem('oursell_public_stores_cache_v1', JSON.stringify(nextStores));
          } catch {
            // ignore
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError' && !hydratedFromCache) {
          setError(err?.message || 'Unable to load available stores');
        }
      } finally {
        setIsLoading(false);
      }
    }, isDefaultQuery && hydratedFromCache ? 10 : 75);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery, selectedCategory]);

  return (
    <div className="min-h-screen bg-[#FAF3E6] text-[#24212C] font-sans">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E9E0D3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#77716C] hover:text-[#24212C] transition shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Oursell Home</span>
            </Link>
            <div className="h-4 w-px bg-[#E9E0D3]" />
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[10px] bg-[#25A56A] text-white flex items-center justify-center shadow-[0_4px_12px_rgba(37,165,106,0.28)] shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <span className="font-extrabold tracking-tight text-[15px] text-[#24212C] whitespace-nowrap">
                Oursell <span className="text-[#25A56A] hidden min-[440px]:inline">Stores</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/login"
              className="px-3.5 sm:px-4 py-2 rounded-[11px] text-[12px] font-bold border border-[#6941E8]/35 bg-white text-[#6941E8] hover:bg-[#F3EEFF] transition"
            >
              POS Login
            </Link>
            <Link
              href="/register-brand"
              className="px-3.5 sm:px-4 py-2 rounded-[11px] text-[12px] font-bold bg-[#25A56A] text-white hover:bg-[#1B8754] transition shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)]"
            >
              Open Your Store
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Discovery Header (Warm Cream Dot-Grid) */}
      <section className="dot-grid-warm border-b border-[#E9E0D3] py-12 sm:py-16 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 start-1/2 -translate-x-1/2 w-[560px] h-[260px] rounded-full bg-[#25A56A]/[0.06] blur-3xl"
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center space-y-5 relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF3BF] border border-[#FFD84D] text-[11px] font-bold text-[#6E5200] uppercase tracking-wider shadow-[0_2px_8px_rgba(20,35,60,0.04)]">
            <Zap className="w-3.5 h-3.5 text-[#D99B00]" />
            <span>Multi-Store Food &amp; Retail Marketplace</span>
          </div>
          <h1 className="font-editorial font-extrabold tracking-tight text-[#24212C] max-w-3xl mx-auto leading-[1.02] text-4xl sm:text-6xl">
            Discover <span className="text-[#25A56A]">Available Stores</span> &amp; Order Instantly
          </h1>
          <p className="text-[14px] sm:text-[16px] text-[#77716C] max-w-2xl mx-auto leading-relaxed">
            Browse verified Cafes, Restaurants, Supermarkets, and Hypermarkets on the Oursell ecosystem. Click any store to open its live storefront.
          </p>

          {/* Search Input */}
          <div className="max-w-2xl mx-auto pt-2">
            <div className="relative flex items-center bg-white rounded-[14px] border border-[#E9E0D3] focus-within:border-[#25A56A] focus-within:ring-2 focus-within:ring-[#25A56A]/15 shadow-[0_8px_30px_rgba(20,35,60,0.06)] px-4 py-3 transition">
              <Search className="w-4.5 h-4.5 text-[#25A56A] shrink-0 me-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by store name, slug, or category (Cafe, Restaurant, Supermarket, Hypermarket)..."
                className="w-full bg-transparent text-[14px] font-medium text-[#24212C] placeholder:text-[#98A2B3] outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-[12px] font-bold text-[#77716C] hover:text-[#25A56A] ms-2 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Store Categories */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`px-4 py-2 rounded-[11px] text-[12px] font-bold transition cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-[#25A56A] text-white shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)]'
                  : 'bg-white text-[#24212C] border border-[#E9E0D3] hover:border-[#6941E8]/40 hover:text-[#6941E8]'
              }`}
            >
              All Stores
            </button>
            {PUBLIC_STORE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-[11px] text-[12px] font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#25A56A] text-white shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)]'
                    : 'bg-white text-[#24212C] border border-[#E9E0D3] hover:border-[#6941E8]/40 hover:text-[#6941E8]'
                }`}
              >
                {cat === 'Cafe' || cat === 'Restaurant' ? (
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                ) : (
                  <ShoppingBag className="w-3.5 h-3.5" />
                )}
                <span>{cat}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Store Cards Grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="bg-white rounded-[18px] border border-[#E9E0D3] overflow-hidden shadow-[0_2px_8px_rgba(20,35,60,0.04)]"
              >
                <div className="h-44 warm-skeleton rounded-none" />
                <div className="p-5 space-y-3">
                  <div className="h-5 w-2/3 warm-skeleton" />
                  <div className="h-3.5 w-full warm-skeleton" />
                  <div className="h-3.5 w-4/5 warm-skeleton" />
                  <div className="pt-3 flex justify-between items-center border-t border-[#E9E0D3]">
                    <div className="h-4 w-20 warm-skeleton" />
                    <div className="h-8 w-24 warm-skeleton" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-rose-50 border border-rose-200 text-[#C9363B] rounded-[14px] p-6 text-center max-w-lg mx-auto">
            <p className="font-bold text-[13px]">{error}</p>
          </div>
        ) : stores.length === 0 ? (
          <WarmEmptyState
            icon={Store}
            title="No matching stores found"
            description="Try clearing your search filter or selecting another store category."
            className="max-w-xl mx-auto"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {stores.map((store) => (
              <Link
                key={store.id}
                href={`/store/${store.slug}`}
                className="group bg-white rounded-[18px] border border-[#E9E0D3] hover:border-[#25A56A]/40 shadow-[0_2px_8px_rgba(20,35,60,0.04)] hover:shadow-[0_12px_32px_rgba(20,35,60,0.09)] hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col"
              >
                {/* Store Cover Image */}
                <div className="relative h-44 bg-[#FFF8ED] dot-grid-cream overflow-hidden border-b border-[#E9E0D3]">
                  {store.coverImageUrl ? (
                    <img
                      src={store.coverImageUrl}
                      alt={store.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      {store.storeType === 'FOOD' ? (
                        <UtensilsCrossed className="w-14 h-14 text-[#25A56A]/25" />
                      ) : (
                        <ShoppingBag className="w-14 h-14 text-[#6941E8]/25" />
                      )}
                    </div>
                  )}

                  {/* Category Pill */}
                  <div className="absolute top-3.5 start-3.5">
                    <AccentBadge tone={store.storeType === 'FOOD' ? 'yellow' : 'purple'}>
                      {store.category}
                    </AccentBadge>
                  </div>

                  {/* Store Logo Floating */}
                  <div className="absolute -bottom-6 start-5 w-14 h-14 rounded-[14px] bg-white border-2 border-[#E9E0D3] shadow-[0_8px_20px_rgba(20,35,60,0.08)] flex items-center justify-center overflow-hidden">
                    {store.logoUrl ? (
                      <img src={store.logoUrl} alt={`${store.name} logo`} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-lg font-extrabold text-[#25A56A]">
                        {store.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="pt-9 px-5 pb-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <h2 className="text-[17px] font-bold text-[#24212C] group-hover:text-[#25A56A] transition line-clamp-1">
                      {store.name}
                    </h2>
                    <p className="text-[13px] text-[#77716C] mt-1 line-clamp-2 leading-relaxed">
                      {store.shortDescription}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E9E0D3] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[12px] font-mono text-[#77716C] truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#6941E8] shrink-0" />
                      /{store.slug}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] bg-[#25A56A] text-white text-[12px] font-bold group-hover:bg-[#1B8754] transition shrink-0">
                      <span>Visit Store</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
