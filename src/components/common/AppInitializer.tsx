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
    // Also skip redundant checkSession calls if already verified within the last 60 seconds
    const hasLocalAuth = useBrandAuthStore.getState().isAuthenticated;
    if (!isPublicRoute || hasLocalAuth) {
      let skipCheck = false;
      try {
        const lastVerified = Number(sessionStorage.getItem('oursell_session_checked_at') || 0);
        if (hasLocalAuth && lastVerified && Date.now() - lastVerified < 60_000) {
          skipCheck = true;
        }
      } catch {}
      if (!skipCheck) {
        checkSession().finally(() => {
          try {
            sessionStorage.setItem('oursell_session_checked_at', String(Date.now()));
          } catch {}
        });
      }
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
      <div className="min-h-screen bg-[#FAF3E6] flex items-center justify-center p-4">
        <img
          src="/logo.png"
          alt="OURSELL"
          className="w-14 h-14 rounded-full object-cover shadow-lg animate-pulse"
        />
      </div>
    );
  }

  if (error) {
    console.warn('Database note:', error);
  }

  return <GlobalConnectProvider>{children}</GlobalConnectProvider>;
}
