'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { usePosStore } from '@/store/usePosStore';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { db, purgeStoreFromIndexedDb } from '@/db/posDb';
import PosRegisterPage from '@/app/pos/register/page';

export default function StorePosPage() {
  const params = useParams();
  const storeSlug = (params?.storeSlug as string) || 'oursell';
  const { setActiveBrand } = usePosStore();
  const { currentBrand, logout } = useBrandAuthStore();
  const [storeMissing, setStoreMissing] = useState(false);

  useEffect(() => {
    let active = true;
    const resolveBrand = async () => {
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
          if (active) setStoreMissing(true);
          return;
        }
      } catch {
        // Offline: allow local IndexedDB fallback below
      }

      if (currentBrand && (currentBrand.brandId === storeSlug || currentBrand.username === storeSlug)) {
        setActiveBrand(storeSlug, currentBrand.brandName);
        return;
      }
      const brand =
        (await db.brands.where('brandId').equalsIgnoreCase(storeSlug).first().catch(() => null)) ||
        (await db.brands.where('username').equalsIgnoreCase(storeSlug).first().catch(() => null));
      if (!active) return;
      if (!brand && storeSlug !== 'oursell') {
        setStoreMissing(true);
        return;
      }
      const resolvedName =
        brand?.brandName || (storeSlug === 'oursell' ? 'Oursell Demo Store' : storeSlug);
      setActiveBrand(storeSlug, resolvedName);
    };
    resolveBrand();
    return () => {
      active = false;
    };
  }, [storeSlug, currentBrand, setActiveBrand, logout]);

  if (storeMissing) {
    return (
      <div className="min-h-screen bg-[#FAF3E6] flex items-center justify-center p-6 text-center">
        <div className="bg-white border border-[#E9E0D3] rounded-[14px] p-8 max-w-md w-full shadow-sm space-y-4">
          <h1 className="text-xl font-black text-[#24212C]">POS Terminal Unavailable</h1>
          <p className="text-sm text-[#77716C]">
            Store <span className="font-mono font-bold text-slate-700">{storeSlug}</span> has been deleted or does not exist.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition"
            >
              Go to Login
            </Link>
            <Link
              href="/stores"
              className="px-4 py-2 rounded-xl border border-[#E9E0D3] text-slate-700 text-xs font-bold hover:bg-[#FAF3E6]/70 transition"
            >
              Browse Stores
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <PosRegisterPage />;
}
