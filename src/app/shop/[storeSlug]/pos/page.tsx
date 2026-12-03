'use client';
import React, { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { usePosStore } from '@/store/usePosStore';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { db } from '@/db/posDb';
import PosRegisterPage from '@/app/pos/register/page';

export default function StorePosPage() {
  const params = useParams();
  const storeSlug = (params?.storeSlug as string) || 'oursell';
  const { setActiveBrand } = usePosStore();
  const currentBrand = useBrandAuthStore((s) => s.currentBrand);

  useEffect(() => {
    let active = true;
    const resolveBrand = async () => {
      if (currentBrand && (currentBrand.brandId === storeSlug || currentBrand.username === storeSlug)) {
        setActiveBrand(storeSlug, currentBrand.brandName);
        return;
      }
      const brand =
        (await db.brands.where('brandId').equals(storeSlug).first().catch(() => null)) ||
        (await db.brands.where('username').equals(storeSlug).first().catch(() => null));
      if (!active) return;
      const resolvedName =
        brand?.brandName || (storeSlug === 'oursell' ? 'Oursell Demo Store' : storeSlug);
      setActiveBrand(storeSlug, resolvedName);
    };
    resolveBrand();
    return () => {
      active = false;
    };
  }, [storeSlug, currentBrand, setActiveBrand]);

  return <PosRegisterPage />;
}
