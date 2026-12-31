'use client';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { db, seedInitialData } from '@/db/posDb';
import { Brand } from '@/types/pos';
import { Search, X, Store, ArrowUpRight, AlertCircle, Loader2 } from 'lucide-react';

interface StoreDiscoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectStore?: (storeSlug: string) => void;
}

export function StoreDiscoveryModal({ isOpen, onClose, onSelectStore }: StoreDiscoveryModalProps) {
  const router = useRouter();
  const [slugInput, setSlugInput] = useState('');
  const [matchedStore, setMatchedStore] = useState<Brand | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (isOpen) {
      seedInitialData().catch(() => {});
      setSlugInput('');
      setMatchedStore(null);
      setIsSearching(false);
    }
  }, [isOpen]);

  const checkSlug = async (query: string) => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      setMatchedStore(null);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);

    try {
      const allBrands = await db.brands.toArray();
      const brand = allBrands.find((b) => {
        return (
          b.brandName?.toLowerCase().includes(trimmed) ||
          b.brandId?.toLowerCase().includes(trimmed) ||
          b.username?.toLowerCase().includes(trimmed)
        );
      });

      setMatchedStore(brand || null);
    } catch (err) {
      console.warn('Store discovery query error:', err);
      setMatchedStore(null);
    } finally {
      setIsSearching(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSlugInput(val);
    checkSlug(val);
  };

  const handleConnect = () => {
    if (!matchedStore) return;
    const targetSlug = matchedStore.brandId || matchedStore.username || 'oursell';
    onClose();
    if (targetSlug === 'devcore') {
      router.push('/devcore');
      return;
    }
    if (onSelectStore) {
      onSelectStore(targetSlug);
    } else {
      router.push(`/login/${targetSlug}`);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#24212C]/45 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-[#F5EFE4] border border-[#E9E0D3] rounded-[18px] max-w-md w-full p-6 shadow-[0_14px_40px_rgba(20,35,60,0.09)] relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 w-8 h-8 rounded-full bg-[#FAF3E6] border border-[#E9E0D3] text-[#77716C] hover:text-[#24212C] flex items-center justify-center transition cursor-pointer"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-2.5 mb-1.5">
          <Search className="w-5 h-5 text-[#25A56A]" />
          <h3 className="text-xl font-black text-[#24212C] tracking-tight">Connect to Your Store</h3>
        </div>
        <p className="text-xs text-[#77716C] mb-5 leading-relaxed">
          Enter your registered store name or handle to connect your terminal register.
        </p>

        {/* Search Input Field */}
        <div className="relative mb-4">
          <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#77716C]" />
          <input
            type="text"
            name="store_search_query"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck="false"
            data-lpignore="true"
            value={slugInput}
            onChange={handleInputChange}
            placeholder="Enter your store name"
            className="w-full pl-10 pr-10 py-3 bg-[#FAF3E6] border border-[#E9E0D3] focus:border-[#FFD84D] focus:ring-1 focus:ring-[#C4F12A] rounded-[14px] text-[#24212C] placeholder-[#637270] focus:outline-none font-sans text-sm transition"
            autoFocus
          />
          {isSearching && (
            <Loader2 className="w-4 h-4 absolute right-3.5 top-3.5 text-[#25A56A] animate-spin" />
          )}
        </div>

        {/* Dynamic Store Card */}
        {matchedStore ? (
          <div className="space-y-4">
            <div className="bg-white border border-[#E9E0D3] rounded-[14px] p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-[14px] bg-[#F5EFE4] text-[#25A56A] flex items-center justify-center font-bold">
                  <Store className="w-6 h-6 text-[#25A56A]" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-[#24212C]">
                    {matchedStore.brandName}
                  </h4>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] font-mono text-[#77716C]">
                      s/{matchedStore.brandId || matchedStore.username}
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-wider bg-[#E9F8F0] text-[#25A56A] border border-[#25A56A]/25 px-1.5 py-0.2 rounded-full flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      {matchedStore.status || 'Active'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Connect Terminal CTA Button */}
            <button
              type="button"
              onClick={handleConnect}
              className="w-full py-3.5 bg-[#FFD84D] hover:bg-[#b0dc1e] text-slate-950 font-black text-xs uppercase tracking-wider rounded-[14px] transition shadow-lg shadow-[#C4F12A]/20 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
            >
              <span>CONNECT TERMINAL</span>
              <ArrowUpRight className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        ) : slugInput.trim() !== '' && !isSearching ? (
          <div className="p-4 bg-red-950/40 border border-red-500/30 rounded-[14px] text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#E5484D]">
              <AlertCircle className="w-4 h-4" />
              <span>Store Node Not Found</span>
            </div>
            <p className="text-[11px] text-[#77716C]">
              No active store registered matching &quot;{slugInput}&quot;. Please verify spelling.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
