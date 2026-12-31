'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, Store, ArrowLeft, ArrowUpRight, AlertCircle, Loader2 } from 'lucide-react';
import { discoverStoreNode, PublicStoreNode } from '@/lib/auth/authService';

export default function LoginPage() {
  const router = useRouter();

  const [slugInput, setSlugInput] = useState('');
  const [storeResult, setStoreResult] = useState<PublicStoreNode | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const searchStore = async (query: string) => {
    const clean = query.trim().toLowerCase();
    if (!clean) {
      setStoreResult(null);
      setSearchError(null);
      return;
    }

    setIsLoading(true);
    setSearchError(null);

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
    <div className="min-h-screen dot-grid-warm text-[#24212C] flex flex-col justify-between py-8 sm:py-12 px-4 font-sans relative overflow-hidden">
      {/* Subtle ambient accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -end-24 w-80 h-80 rounded-full bg-[#25A56A]/[0.06] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -start-24 w-80 h-80 rounded-full bg-[#6941E8]/[0.05] blur-3xl"
      />

      {/* Top Navigation */}
      <div className="max-w-md w-full mx-auto relative z-10">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#77716C] hover:text-[#24212C] transition min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to home</span>
          </Link>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6941E8] bg-[#F3EEFF] border border-[#6941E8]/20 px-2.5 py-1 rounded-full">
            OURSELL Workspace
          </span>
        </div>

        {/* Centered White Login Card */}
        <div className="bg-white border border-[#E9E0D3] rounded-[20px] p-6 sm:p-8 shadow-[0_8px_30px_rgba(20,35,60,0.07)] space-y-6 animate-oursell-fade-up">
          <div className="text-center space-y-2.5">
            <img
              src="/logo.png"
              alt="OURSELL"
              className="w-12 h-12 rounded-[14px] object-cover ring-1 ring-[#E9E0D3] shadow-[0_4px_12px_rgba(20,35,60,0.06)] mx-auto"
            />
            <div>
              <h1 className="text-[24px] font-bold text-[#24212C] tracking-tight">
                Sign in to your store
              </h1>
              <p className="text-[13px] text-[#77716C] mt-1">
                Enter your registered store name or handle to continue.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="store_search_query"
                className="block text-[12px] font-semibold text-[#24212C] mb-1.5"
              >
                Store Name or Slug
              </label>
              <div className="w-full bg-[#FAF3E6]/40 border border-[#E9E0D3] focus-within:bg-white focus-within:border-[#25A56A] focus-within:ring-2 focus-within:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-3 flex items-center gap-2.5 transition">
                <Search className="w-4 h-4 text-[#98A2B3] shrink-0" />
                <input
                  id="store_search_query"
                  type="text"
                  name="store_search_query"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  data-lpignore="true"
                  autoFocus
                  value={slugInput}
                  onChange={(e) => setSlugInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && storeResult) {
                      e.preventDefault();
                      handleConnect();
                    }
                  }}
                  placeholder="your.store"
                  className="w-full bg-transparent text-[#24212C] placeholder:text-[#98A2B3] text-[14px] outline-none"
                />
                {isLoading && <Loader2 className="w-4 h-4 text-[#25A56A] animate-spin shrink-0" />}
              </div>
            </div>

            {storeResult && (
              <div className="space-y-3 pt-1 animate-oursell-fade-up">
                <div className="bg-[#FFF8ED] border border-[#E9E0D3] rounded-[14px] p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[11px] bg-[#E9F8F0] border border-[#25A56A]/20 flex items-center justify-center text-[#25A56A] shrink-0">
                      <Store className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[14px] font-bold text-[#24212C] uppercase truncate">
                        {storeResult.name}
                      </h3>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="text-[12px] font-mono text-[#77716C]">
                          /{storeResult.slug}
                        </span>
                        <span className="w-1.5 h-1.5 rounded-full bg-[#25A56A]" />
                        <span className="text-[11px] text-[#167A4B] font-semibold">
                          Registered Store
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleConnect}
                  className="w-full min-h-[46px] py-3 rounded-[12px] bg-[#25A56A] hover:bg-[#1B8754] text-white font-bold text-[14px] flex items-center justify-center gap-2 shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)] transition active:scale-[0.99] cursor-pointer"
                >
                  <span>Continue to Sign In</span>
                  <ArrowUpRight className="w-4 h-4 stroke-[2.4]" />
                </button>
              </div>
            )}

            {!storeResult && searchError && !isLoading && (
              <div className="bg-rose-50 border border-rose-200 rounded-[12px] p-3.5 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#E5484D] shrink-0 mt-0.5" />
                <p className="text-[12px] font-medium text-[#C9363B]">{searchError}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <footer className="text-center text-[12px] text-[#77716C] pt-6 relative z-10">
        Powered by <span className="font-bold text-[#24212C]">OURSELL</span>
      </footer>
    </div>
  );
}
