'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Store,
  UtensilsCrossed,
  ShoppingBag,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Loader2,
  MapPin,
} from 'lucide-react';
import { PUBLIC_STORE_CATEGORIES } from '@/types/pos';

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
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (selectedCategory !== 'ALL') params.set('category', selectedCategory);

        const res = await fetch(`/api/stores/public?${params.toString()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to load stores');
        }
        setStores(data.stores || []);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setError(err?.message || 'Unable to load available stores');
        }
      } finally {
        setIsLoading(false);
      }
    }, 180);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery, selectedCategory]);

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#1F1F1F]">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#FFF0E5]/95 backdrop-blur-md border-b border-orange-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F1F1F]/70 hover:text-[#FF6B1A] transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Oursell Home</span>
            </Link>
            <div className="h-4 w-px bg-orange-200" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#FF6B1A] text-white flex items-center justify-center shadow-sm">
                <Store className="w-4 h-4" />
              </div>
              <span className="font-extrabold tracking-tight text-base">
                Oursell <span className="text-[#FF6B1A]">Stores</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="px-4 py-2 rounded-full text-xs font-bold border border-orange-200 bg-white text-[#1F1F1F] hover:border-[#FF6B1A] transition"
            >
              POS Login
            </Link>
            <Link
              href="/register-brand"
              className="px-4 py-2 rounded-full text-xs font-bold bg-[#FF6B1A] text-white hover:bg-[#e55b0f] transition shadow-sm"
            >
              Open Your Store
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Discovery Header */}
      <section className="bg-[#FFF0E5] border-b border-orange-100 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-orange-200 text-xs font-bold text-[#FF6B1A] shadow-xs">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Multi-Store Food &amp; Retail Marketplace</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-[#1F1F1F] max-w-3xl mx-auto leading-tight">
            Discover <span className="text-[#FF6B1A]">Available Stores</span> &amp; Order Instantly
          </h1>
          <p className="text-sm sm:text-base text-[#5C534E] max-w-2xl mx-auto">
            Browse verified Cafes, Restaurants, Supermarkets, and Hypermarkets on the Oursell ecosystem. Click any store to open its live Food Dash storefront.
          </p>

          {/* Search Input */}
          <div className="max-w-2xl mx-auto pt-2">
            <div className="relative flex items-center bg-white rounded-full border-2 border-orange-200 focus-within:border-[#FF6B1A] shadow-md px-5 py-3 transition">
              <Search className="w-5 h-5 text-[#FF6B1A] shrink-0 mr-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by store name, slug, or category (Cafe, Restaurant, Supermarket, Hypermarket)..."
                className="w-full bg-transparent text-sm font-medium text-[#1F1F1F] placeholder:text-neutral-400 outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-bold text-neutral-400 hover:text-[#FF6B1A] ml-2"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Strictly 4 Store Categories */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition ${
                selectedCategory === 'ALL'
                  ? 'bg-[#FF6B1A] text-white shadow-sm'
                  : 'bg-white text-[#1F1F1F] border border-orange-200 hover:border-[#FF6B1A]'
              }`}
            >
              All Stores
            </button>
            {PUBLIC_STORE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  selectedCategory === cat
                    ? 'bg-[#FF6B1A] text-white shadow-sm'
                    : 'bg-white text-[#1F1F1F] border border-orange-200 hover:border-[#FF6B1A]'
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
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-[#5C534E]">
            <Loader2 className="w-8 h-8 animate-spin text-[#FF6B1A]" />
            <span className="text-sm font-semibold">Loading available stores...</span>
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-6 text-center max-w-lg mx-auto">
            <p className="font-bold text-sm">{error}</p>
          </div>
        ) : stores.length === 0 ? (
          <div className="bg-[#FFF4EC] border border-dashed border-[#FF6B1A]/40 rounded-3xl p-12 text-center max-w-xl mx-auto space-y-3">
            <Store className="w-10 h-10 text-[#FF6B1A] mx-auto" />
            <h2 className="text-xl font-extrabold text-[#1F1F1F]">No matching stores found</h2>
            <p className="text-sm text-[#5C534E]">
              Try clearing your search filter or selecting another store category.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {stores.map((store) => (
              <Link
                key={store.id}
                href={`/store/${store.slug}`}
                className="group bg-white rounded-3xl border border-orange-100 hover:border-[#FF6B1A]/60 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col"
              >
                {/* Store Cover Image */}
                <div className="relative h-44 bg-gradient-to-br from-[#FFF0E5] to-[#FFE0CC] overflow-hidden">
                  {store.coverImageUrl ? (
                    <img
                      src={store.coverImageUrl}
                      alt={store.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      {store.storeType === 'FOOD' ? (
                        <UtensilsCrossed className="w-14 h-14 text-[#FF6B1A]/35" />
                      ) : (
                        <ShoppingBag className="w-14 h-14 text-[#FF6B1A]/35" />
                      )}
                    </div>
                  )}

                  {/* Category Pill */}
                  <div className="absolute top-3.5 left-3.5">
                    <span className="px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wide bg-white/95 text-[#FF6B1A] shadow-xs">
                      {store.category}
                    </span>
                  </div>

                  {/* Store Logo Floating */}
                  <div className="absolute -bottom-6 left-5 w-14 h-14 rounded-2xl bg-white border-2 border-dashed border-[#FF6B1A] shadow-md flex items-center justify-center overflow-hidden">
                    {store.logoUrl ? (
                      <img src={store.logoUrl} alt={`${store.name} logo`} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-lg font-black text-[#FF6B1A]">
                        {store.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="pt-9 px-5 pb-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-extrabold text-[#1F1F1F] group-hover:text-[#FF6B1A] transition line-clamp-1">
                        {store.name}
                      </h2>
                    </div>
                    <p className="text-xs text-[#5C534E] mt-1.5 line-clamp-2 leading-relaxed">
                      {store.shortDescription}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-orange-50 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500">
                      <MapPin className="w-3.5 h-3.5 text-[#FF6B1A]" />
                      /{store.slug}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#FF6B1A] text-white text-xs font-bold group-hover:bg-[#e55b0f] transition">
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
