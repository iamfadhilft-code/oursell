'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import { DevCoreLoginCard } from '@/components/devcore/DevCoreLoginCard';

function DevCoreLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, checkSession } = useDevCoreStore();

  const rawRedirect = searchParams.get('redirect');
  const redirectTarget =
    rawRedirect && rawRedirect.startsWith('/devcore') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/devcore';

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(redirectTarget);
    }
  }, [isAuthenticated, redirectTarget, router]);

  return <DevCoreLoginCard />;
}

export default function DevCoreLoginPage() {
  return (
    <Suspense fallback={<DevCoreLoginCard />}>
      <DevCoreLoginContent />
    </Suspense>
  );
}
