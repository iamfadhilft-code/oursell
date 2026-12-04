'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, ArrowRight, Store, ArrowLeft, ArrowUpRight, AlertCircle, Loader2 } from 'lucide-react';
import { discoverStoreNode, PublicStoreNode } from '@/lib/auth/authService';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';

export default function LoginPage() {
  const router = useRouter();

  const [slugInput, setSlugInput] = useState('');
  const [storeResult, setStoreResult] = useState<PublicStoreNode | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Search function
  const searchStore = async (query: string) => {
    const clean = query.trim().toLowerCase();
    if (!clean) {
      setStoreResult(null);
      setSearchError(null);
      return;
    }

    setIsLoading(true);
    setSearchError(null);

    // Immediate match for Dev Core Control Centre
    if (clean === 'devcore' || clean === 'dev core') {
      setStoreResult({
        id: 'acc-devcore-root',
        slug: 'devcore',
        name: 'Dev Core Admin Control Centre',
        statusText: 'Super Admin Console',
        isActive: true,
        businessCategory: 'Control Centre',
      });
      setSearchError(null);
      setIsLoading(false);
      return;
    }

    try {
      // Local DB check first
      const { db } = await import('@/db/posDb');
      const allBrands = await db.brands.toArray();
      const matched = allBrands.find((b) => {
        return (
          b.brandName?.toLowerCase().includes(clean) ||
          b.brandId?.toLowerCase().includes(clean) ||
          b.username?.toLowerCase().includes(clean)
        );
      });

      if (matched) {
        setStoreResult({
          id: matched.id,
          slug: matched.brandId || matched.username,
          name: matched.brandName,
          statusText: matched.status === 'ACTIVE' ? 'Active Store' : (matched.status || 'Registered'),
          isActive: matched.status === 'ACTIVE',
          businessCategory: matched.businessCategory || 'Retail Store',
        });
        setSearchError(null);
        setIsLoading(false);
        return;
      }

      const res = await fetch(`/api/store/discover?slug=${encodeURIComponent(clean)}`);
      const data = await res.json();

      if (res.ok && data.exists && data.store) {
        setStoreResult(data.store);
        setSearchError(null);
      } else {
        setStoreResult(null);
        setSearchError(data.error || `Store "${query.trim()}" is not registered.`);
      }
    } catch {
      // Local fallback
      const localRes = await discoverStoreNode(clean);
      if (localRes.exists && localRes.store) {
        setStoreResult(localRes.store);
        setSearchError(null);
      } else {
        setStoreResult(null);
        setSearchError(localRes.error || `Store "${query.trim()}" is not registered.`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!slugInput.trim()) {
      setStoreResult(null);
      setSearchError(null);
      return;
    }
    const timer = setTimeout(() => {
      searchStore(slugInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [slugInput]);

  const handleConnect = () => {
    if (!storeResult) return;
    if (storeResult.slug === 'devcore') {
      router.push('/devcore');
    } else {
      router.push(`/login/${storeResult.slug}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0B1220] flex flex-col justify-between py-8 sm:py-12 px-4 font-sans select-none">
      <div className="max-w-md w-full mx-auto">
        {/* Top Back Navigation */}
        <div className="flex items-center justify-between mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#0B1220] transition min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Homepage</span>
          </Link>
          <span className="text-[11px] font-mono font-bold text-[#1769E8] bg-[#EEF5FF] border border-[#1769E8]/20 px-2.5 py-0.5 rounded-full">
            OURSELL OS
          </span>
        </div>

        {/* Discovery Card */}
        <div className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-saas-lg text-start space-y-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="OURSELL"
              className="w-11 h-11 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
            />
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1220] tracking-tight">
                Connect to Your Store
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your registered store name or handle to launch your POS.
              </p>
            </div>
          </div>

          <div className="relative">
            <div className="w-full bg-[#F8FAFC] border border-slate-200 focus-within:bg-white focus-within:border-[#1769E8] focus-within:ring-2 focus-within:ring-[#1769E8]/15 rounded-2xl px-4 py-3.5 flex items-center gap-3 transition">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                name="store_search_query"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck="false"
                data-lpignore="true"
                autoFocus
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                placeholder="Enter your store name or slug..."
                className="w-full bg-transparent text-[#0B1220] placeholder-slate-400 font-sans text-sm outline-none"
              />
              {isLoading && <Loader2 className="w-4 h-4 text-[#1769E8] animate-spin shrink-0" />}
            </div>
          </div>

          {storeResult && (
            <div className="space-y-4 pt-1">
              <div className="bg-[#F8FAFC] border border-slate-200/90 rounded-2xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#EEF5FF] border border-[#1769E8]/15 flex items-center justify-center text-[#1769E8] shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-[#0B1220] uppercase truncate">{storeResult.name}</h3>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs font-mono text-slate-500">/{storeResult.slug}</span>
                      <span className="w-1 h-1 rounded-full bg-[#1769E8]" />
                      <span className="text-[11px] text-[#1769E8] font-semibold">Registered Store</span>
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleConnect}
                className="w-full min-h-[48px] py-3.5 rounded-2xl bg-[#1769E8] hover:bg-[#1358C7] text-white font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-primary-glow transition active:scale-[0.99]"
              >
                <span>Connect Terminal</span>
                <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          )}

          {!storeResult && searchError && !isLoading && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-700">
                <p className="font-bold">{searchError}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="text-center text-[10px] font-mono text-[#4A5755]">
        OURSELL OS © 2026 • MULTI-STORE TENANT DISCOVERY
      </div>
    </div>
  );
}
