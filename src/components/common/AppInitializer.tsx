'use client';
import { useEffect } from 'react';
import { useInitializeDb } from '@/hooks/useInitializeDb';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { usePosStore } from '@/store/usePosStore';
import { GlobalConnectProvider } from '@/components/connect/GlobalConnectProvider';

export function AppInitializer({ children }: { children: React.ReactNode }) {
  const { isReady, error } = useInitializeDb();
  const checkSession = useBrandAuthStore((s) => s.checkSession);
  const language = usePosStore((s) => s.language);

  // Sync document direction & lang for English, Malayalam, and Arabic (RTL)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  // Global physical network connectivity listener
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      console.log('[OURSELL POS] Browser detected network: ONLINE');
      usePosStore.getState().setNetworkConnected(true);
    };

    const handleOffline = () => {
      console.log('[OURSELL POS] Browser detected network: OFFLINE');
      usePosStore.getState().setNetworkConnected(false);
    };

    // Initialize physical status
    usePosStore.getState().setNetworkConnected(navigator.onLine);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isReady) return;
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    const isPublicRoute =
      path === '/' ||
      path === '/stores' ||
      path === '/downloads' ||
      path.startsWith('/store/') ||
      path.startsWith('/login') ||
      path === '/register-brand';

    // Avoid unnecessary unauthenticated Supabase session roundtrips (and 401 noise) on public pages
    const hasLocalAuth = useBrandAuthStore.getState().isAuthenticated;
    if (!isPublicRoute || hasLocalAuth) {
      checkSession();
    }

    const posState = usePosStore.getState();
    posState.refreshPendingSyncCount().then((count) => {
      if (count > 0 && posState.isOnline && typeof navigator !== 'undefined' && navigator.onLine) {
        posState.syncNow().catch((e) => console.warn('Initial sync deferred:', e));
      }
    });
  }, [isReady, checkSession]);

  // Refresh session & staff permissions on window focus/visibility without requiring logout
  useEffect(() => {
    if (!isReady || typeof window === 'undefined') return;
    let lastSync = 0;
    const handleSync = () => {
      const now = Date.now();
      if (now - lastSync < 10_000) return;
      lastSync = now;
      const auth = useBrandAuthStore.getState();
      if (auth.isAuthenticated) {
        auth.checkSession();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') handleSync();
    };
    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isReady]);

  if (!isReady) {
    return (
      <div className="min-h-screen bg-[#FAF3E6] text-[#24212C] flex flex-col items-center justify-center p-4">
        <img
          src="/logo.png"
          alt="OURSELL"
          className="w-12 h-12 rounded-full object-cover shadow-xl animate-pulse mb-4"
        />
        <h2 className="text-base font-bold text-[#24212C]">Initializing OURSELL POS...</h2>
        <p className="text-xs text-[#77716C] mt-1">Starting offline database & tenant runtime</p>
      </div>
    );
  }

  if (error) {
    console.warn('Database note:', error);
  }

  return <GlobalConnectProvider>{children}</GlobalConnectProvider>;
}
