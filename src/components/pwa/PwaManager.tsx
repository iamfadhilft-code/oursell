'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { usePosStore } from '@/store/usePosStore';
import {
  Download,
  RefreshCw,
  X,
  Zap,
  MonitorSmartphone,
  WifiOff,
  ShieldCheck,
  Share,
  PlusSquare,
  CheckCircle2,
  Loader2,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __oursellDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const DISMISS_KEY = 'oursell_pwa_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(available: boolean) => void>();

function getCapturedPrompt(): BeforeInstallPromptEvent | null {
  if (deferredPromptGlobal) return deferredPromptGlobal;
  if (typeof window !== 'undefined' && window.__oursellDeferredInstallPrompt) {
    deferredPromptGlobal = window.__oursellDeferredInstallPrompt;
    return deferredPromptGlobal;
  }
  return null;
}

export function triggerPwaInstallPrompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const promptEvent = getCapturedPrompt();
  if (!promptEvent) return Promise.resolve('unavailable');
  return promptEvent.prompt().then(async () => {
    const choice = await promptEvent.userChoice;
    deferredPromptGlobal = null;
    if (typeof window !== 'undefined') {
      window.__oursellDeferredInstallPrompt = null;
    }
    promptListeners.forEach((cb) => cb(false));
    return choice.outcome;
  });
}

export function usePwaInstallAvailable(): boolean {
  const [available, setAvailable] = useState(Boolean(getCapturedPrompt()));
  useEffect(() => {
    setAvailable(Boolean(getCapturedPrompt()));
    const listener = (val: boolean) => setAvailable(val);
    promptListeners.add(listener);
    return () => {
      promptListeners.delete(listener);
    };
  }, []);
  return available;
}

function detectPlatformSlug(): 'windows' | 'macos' | 'android' | 'ios' | 'pwa' {
  if (typeof navigator === 'undefined') return 'pwa';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/win/.test(ua)) return 'windows';
  if (/mac/.test(ua)) return 'macos';
  return 'pwa';
}

export function PwaManager() {
  const pathname = usePathname();
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  const [isStandalone, setIsStandalone] = useState(true);
  const [isIos, setIsIos] = useState(false);
  const [canNativePrompt, setCanNativePrompt] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isPillDismissed, setIsPillDismissed] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<'installed' | 'guide' | 'downloading' | null>(null);
  const [fallbackInstallerUrl, setFallbackInstallerUrl] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [showBackOnline, setShowBackOnline] = useState(false);
  const pendingSyncCount = usePosStore((s) => s.pendingSyncCount);
  const userRequestedUpdateRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => {
      setIsOffline(false);
      setShowBackOnline(true);
      setTimeout(() => setShowBackOnline(false), 3000);
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua) && !('MSStream' in window);
    setIsIos(iosDevice);

    // Sync any prompt event captured in <head> BEFORE React hydrated
    if (getCapturedPrompt()) {
      setCanNativePrompt(true);
      promptListeners.forEach((cb) => cb(true));
    }

    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || '0');
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS) {
        setIsPillDismissed(true);
      }
    } catch {
      // ignore storage errors
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPromptGlobal = e as BeforeInstallPromptEvent;
      window.__oursellDeferredInstallPrompt = deferredPromptGlobal;
      setCanNativePrompt(true);
      promptListeners.forEach((cb) => cb(true));
    };

    const onEarlyPromptReady = () => {
      if (getCapturedPrompt()) {
        setCanNativePrompt(true);
        promptListeners.forEach((cb) => cb(true));
      }
    };

    const onAppInstalled = () => {
      deferredPromptGlobal = null;
      window.__oursellDeferredInstallPrompt = null;
      setCanNativePrompt(false);
      setIsStandalone(true);
      setIsInstallModalOpen(false);
      setIsInstalling(false);
      setInstallFeedback('installed');
      promptListeners.forEach((cb) => cb(false));
      fetch('/api/downloads/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'pwa',
          version: process.env.NEXT_PUBLIC_APP_VERSION || '1.0.0',
          architecture: 'web',
          downloadSource: 'PWA_INSTALL',
          eventStatus: 'COMPLETED',
        }),
      }).catch(() => undefined);
    };

    const openModalListener = () => {
      handleDirectInstall();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('oursell:install-prompt-ready', onEarlyPromptReady);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('oursell:open-install-modal', openModalListener);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          if (reg.waiting) {
            setWaitingWorker(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(newWorker);
              }
            });
          });
        })
        .catch(() => undefined);

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!userRequestedUpdateRef.current || refreshing) return;
        refreshing = true;
        window.location.reload();
      });

      // Silently warm core POS/Backoffice/Connect routes once per session when online
      // so F5 refreshes & tab switches work seamlessly even when internet drops.
      if (navigator.onLine) {
        const warmKey = 'oursell_sw_routes_warmed_v5';
        let alreadyWarmed = false;
        try {
          alreadyWarmed = sessionStorage.getItem(warmKey) === '1';
        } catch {}
        if (!alreadyWarmed) {
          const timer = setTimeout(() => {
            navigator.serviceWorker.ready
              .then((reg) => {
                if (!reg.active || !navigator.onLine) return;
                reg.active.postMessage({
                  type: 'WARM_ROUTES',
                  urls: [
                    '/pos/register',
                    '/pos/orders',
                    '/pos/pay-order',
                    '/pos/order-history',
                    '/pos/shifts',
                    '/pos/tables',
                    '/pos/kiosk',
                    '/backoffice/inventory',
                    '/backoffice/menu',
                    '/backoffice/design-studio',
                    '/backoffice/orders',
                    '/backoffice/crm',
                    '/backoffice/barcodes',
                    '/backoffice/expenses',
                    '/backoffice/purchasing',
                    '/backoffice/staff',
                    '/backoffice/analytics',
                    '/backoffice/settings',
                    '/communication',
                  ],
                });
                try {
                  sessionStorage.setItem(warmKey, '1');
                } catch {}
              })
              .catch(() => undefined);
          }, 3000);
          return () => {
            clearTimeout(timer);
            window.removeEventListener('beforeinstallprompt', onBeforeInstall);
            window.removeEventListener('oursell:install-prompt-ready', onEarlyPromptReady);
            window.removeEventListener('appinstalled', onAppInstalled);
            window.removeEventListener('oursell:open-install-modal', openModalListener);
          };
        }
      }
    }

    // Remove extra /downloads network call on every page load for zero startup lag
    // (Native PWA install prompt handles desktop & mobile installation directly)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('oursell:install-prompt-ready', onEarlyPromptReady);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('oursell:open-install-modal', openModalListener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDismiss = () => {
    setIsInstallModalOpen(false);
    setIsPillDismissed(true);
    setInstallFeedback(null);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  };

  // Download a lightweight desktop launcher (.url) when browser prohibits silent JS install on desktop
  const triggerDesktopShortcutDownload = () => {
    try {
      const origin = window.location.origin;
      const content = `[InternetShortcut]\r\nURL=${origin}/\r\nIconFile=${origin}/favicon-32x32.png\r\nIconIndex=0\r\n`;
      const blob = new Blob([content], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'OURSELL.url';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  };

  // 1. Trigger native PWA install prompt immediately (Chrome / Edge / Android / Samsung Internet)
  // 2. Otherwise trigger published native installer download (.exe / .apk / .dmg) if available
  // 3. Otherwise show clear Add to Home Screen guide + shortcut download on desktop
  const handleDirectInstall = async () => {
    if (getCapturedPrompt()) {
      setIsInstalling(true);
      try {
        const outcome = await triggerPwaInstallPrompt();
        if (outcome === 'accepted') {
          setIsStandalone(true);
          setIsInstallModalOpen(false);
          setInstallFeedback('installed');
          return;
        }
      } finally {
        setIsInstalling(false);
      }
      return;
    }

    if (fallbackInstallerUrl) {
      setInstallFeedback('downloading');
      setIsInstallModalOpen(true);
      const a = document.createElement('a');
      a.href = fallbackInstallerUrl;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    setInstallFeedback('guide');
    setIsInstallModalOpen(true);
  };

  const handleModalPrimaryClick = async () => {
    if (getCapturedPrompt()) {
      await handleDirectInstall();
      return;
    }
    if (fallbackInstallerUrl) {
      window.location.href = fallbackInstallerUrl;
      return;
    }
    const plat = detectPlatformSlug();
    if (plat === 'windows' || plat === 'macos') {
      triggerDesktopShortcutDownload();
      setInstallFeedback('downloading');
      return;
    }
    setInstallFeedback('guide');
  };

  const handleUpdate = () => {
    userRequestedUpdateRef.current = true;
    waitingWorker?.postMessage({ type: 'SKIP_WAITING' });
  };

  const isPosFocusedRoute =
    pathname?.startsWith('/pos/register') ||
    pathname?.startsWith('/pos/kiosk') ||
    pathname?.startsWith('/devcore');

  const showFloatingButton =
    !isStandalone && !isPillDismissed && !isPosFocusedRoute && !isInstallModalOpen;

  const isDesktop = typeof navigator !== 'undefined' && /win|mac|linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);

  return (
    <>
      {/* 0. Global Offline / Reconnected Pill */}
      {(isOffline || showBackOnline) && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed top-3 start-1/2 -translate-x-1/2 z-[110] px-4 py-2 rounded-full border shadow-[0_10px_28px_rgba(20,35,60,0.12)] flex items-center gap-2 text-[12px] font-bold animate-oursell-fade-up ${
            isOffline
              ? 'bg-[#FFF8ED] border-[#FFD84D] text-[#6E5200]'
              : 'bg-[#E9F8F0] border-[#25A56A]/35 text-[#156E44]'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isOffline ? 'bg-[#D99B00] animate-pulse' : 'bg-[#25A56A]'
            }`}
          />
          <span>
            {isOffline
              ? `Offline Mode — Saved locally${pendingSyncCount > 0 ? ` (${pendingSyncCount} pending sync)` : ''}`
              : `Back Online — ${pendingSyncCount > 0 ? `Syncing ${pendingSyncCount} pending change(s)` : 'Live sync active'}`}
          </span>
        </div>
      )}

      {/* 1. Floating Get OURSELL App Button */}
      {showFloatingButton && (
        <div className="no-print fixed bottom-20 md:bottom-5 start-3 sm:start-5 z-[60] animate-oursell-fade-up">
          <button
            type="button"
            disabled={isInstalling}
            onClick={handleDirectInstall}
            className="group flex items-center gap-2 sm:gap-2.5 ps-2 pe-3 sm:ps-2.5 sm:pe-3.5 py-2 bg-white hover:bg-[#FFF8ED] border border-[#E9E0D3] rounded-[14px] shadow-[0_8px_30px_rgba(20,35,60,0.10)] hover:shadow-[0_12px_34px_rgba(20,35,60,0.14)] transition-all duration-200 cursor-pointer disabled:opacity-70"
            aria-label="Get OURSELL App"
          >
            <img
              src="/icons/icon-192.png"
              alt="OURSELL"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-[9px] object-cover ring-1 ring-[#E9E0D3] shrink-0"
            />
            <div className="text-start leading-tight">
              <span className="text-[11px] sm:text-[12px] font-bold text-[#24212C] block">
                {isInstalling ? 'Installing...' : 'Get OURSELL App'}
              </span>
              <span className="hidden sm:block text-[10px] font-medium text-[#77716C]">
                {canNativePrompt ? 'Install directly to home screen' : 'Download & install app'}
              </span>
            </div>
            <div className="w-7 h-7 rounded-[9px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center group-hover:bg-[#25A56A] group-hover:text-white transition-colors shrink-0">
              {isInstalling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
            </div>
          </button>
        </div>
      )}

      {/* 2. Install OURSELL Modal */}
      {isInstallModalOpen && (
        <div
          className="no-print fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#24212C]/45 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="oursell-install-title"
          onClick={() => setIsInstallModalOpen(false)}
        >
          <div
            className="relative w-full max-w-md bg-white border border-[#E9E0D3] rounded-[20px] shadow-[0_24px_60px_rgba(20,35,60,0.20)] overflow-hidden animate-oursell-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dot-grid-warm px-6 pt-7 pb-6 text-center border-b border-[#E9E0D3] relative">
              <button
                type="button"
                onClick={() => setIsInstallModalOpen(false)}
                aria-label="Close installation dialog"
                className="absolute top-3.5 end-3.5 w-8 h-8 rounded-[10px] bg-white/90 hover:bg-white border border-[#E9E0D3] text-[#77716C] hover:text-[#24212C] flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mx-auto w-16 h-16 rounded-[18px] bg-white p-1 border border-[#E9E0D3] shadow-[0_10px_28px_rgba(20,35,60,0.10)] animate-oursell-float mb-3.5">
                <img
                  src="/icons/icon-192.png"
                  alt="OURSELL App Icon"
                  className="w-full h-full rounded-[14px] object-cover"
                />
              </div>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF3BF] border border-[#FFD84D] text-[#6E5200] text-[10px] font-bold uppercase tracking-wider mb-2">
                YOUR STORE, ONE APP
              </span>

              <h2
                id="oursell-install-title"
                className="font-bold text-2xl text-[#24212C] tracking-tight"
              >
                Install OURSELL
              </h2>
              <p className="text-[13px] text-[#77716C] mt-1 max-w-xs mx-auto leading-relaxed">
                Install OURSELL directly on your desktop or phone home screen for instant access.
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  {
                    icon: Zap,
                    title: 'Faster Access',
                    desc: 'Launch straight from home screen.',
                    tone: 'bg-[#FFF3BF] text-[#8F6800] border-[#FFD84D]/80',
                  },
                  {
                    icon: MonitorSmartphone,
                    title: 'Native Experience',
                    desc: 'Dedicated full-screen window.',
                    tone: 'bg-[#E9F8F0] text-[#25A56A] border-[#25A56A]/25',
                  },
                  {
                    icon: WifiOff,
                    title: 'Offline Ready',
                    desc: 'Cached shell & local billing.',
                    tone: 'bg-[#F3EEFF] text-[#6941E8] border-[#6941E8]/20',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Secure Access',
                    desc: 'Uses your existing account.',
                    tone: 'bg-[#E9F8F0] text-[#156E44] border-[#25A56A]/25',
                  },
                ].map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="p-3 rounded-[14px] bg-[#FAF3E6]/65 border border-[#E9E0D3] text-start space-y-1.5"
                    >
                      <div
                        className={`w-7 h-7 rounded-[9px] border flex items-center justify-center ${feat.tone}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <h3 className="text-[12px] font-bold text-[#24212C] leading-tight">
                        {feat.title}
                      </h3>
                      <p className="text-[11px] text-[#77716C] leading-snug">{feat.desc}</p>
                    </div>
                  );
                })}
              </div>

              {installFeedback === 'downloading' && (
                <div className="p-3 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/30 text-[#156E44] text-[12px] font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {fallbackInstallerUrl
                      ? 'OURSELL installer download started.'
                      : 'Desktop shortcut (OURSELL.url) downloaded — move it to your Desktop!'}
                  </span>
                </div>
              )}

              {(installFeedback === 'guide' || !canNativePrompt) && installFeedback !== 'downloading' && (
                <div className="p-3.5 rounded-[14px] bg-[#FFF8ED] border border-[#E9E0D3] text-start space-y-1.5">
                  {isIos ? (
                    <>
                      <p className="text-[12px] font-bold text-[#24212C] flex items-center gap-1.5">
                        <Share className="w-3.5 h-3.5 text-[#25A56A]" />
                        Add to Home Screen (iPhone / iPad)
                      </p>
                      <p className="text-[11px] text-[#77716C] leading-relaxed">
                        In Safari, tap <strong>Share</strong> →{' '}
                        <strong className="inline-flex items-center gap-1">
                          <PlusSquare className="w-3 h-3 inline" /> Add to Home Screen
                        </strong>{' '}
                        → <strong>Add</strong>.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-[12px] font-bold text-[#24212C]">
                        One-click install requires Chrome / Edge (HTTPS)
                      </p>
                      <p className="text-[11px] text-[#77716C] leading-relaxed">
                        In Chrome, Edge, or Android Chrome, click the <strong>Install icon</strong> in the address bar or menu (⋮) → <strong>Install OURSELL</strong>. On desktop, the button below downloads an instant shortcut.
                      </p>
                    </>
                  )}
                </div>
              )}

              {installFeedback === 'installed' && (
                <div className="p-3 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/30 text-[#156E44] text-[12px] font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>OURSELL is installed on your home screen.</span>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleModalPrimaryClick}
                  className="w-full py-3 min-h-[46px] rounded-[12px] bg-[#25A56A] hover:bg-[#1B8754] active:scale-[0.99] text-white text-[14px] font-bold shadow-[0_6px_18px_-4px_rgba(37,165,106,0.34)] flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {canNativePrompt
                      ? 'Install App Now'
                      : fallbackInstallerUrl
                      ? 'Download App Installer'
                      : isDesktop
                      ? 'Download Desktop Shortcut'
                      : 'Install App Now'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="w-full py-2.5 min-h-[40px] rounded-[12px] text-[13px] font-semibold text-[#77716C] hover:text-[#24212C] hover:bg-[#F5EFE4] transition cursor-pointer"
                >
                  Maybe Later
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Service Worker Update Toast */}
      {waitingWorker && !updateDismissed && (
        <div className="no-print fixed bottom-4 end-4 z-[95] max-w-sm bg-white border border-[#E9E0D3] text-[#24212C] rounded-[16px] p-4 shadow-[0_14px_40px_rgba(20,35,60,0.14)] flex items-start gap-3 animate-oursell-fade-up">
          <div className="w-9 h-9 rounded-[11px] bg-[#E9F8F0] border border-[#25A56A]/25 text-[#25A56A] flex items-center justify-center shrink-0">
            <RefreshCw className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-bold text-[#24212C]">OURSELL Update Ready</p>
            <p className="text-[12px] text-[#77716C] mt-0.5 leading-snug">
              A new version is available. Your offline data will be preserved.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                onClick={handleUpdate}
                className="px-3 py-1.5 rounded-[10px] bg-[#25A56A] hover:bg-[#1B8754] text-white text-[12px] font-bold transition cursor-pointer"
              >
                Update &amp; Reload
              </button>
              <button
                onClick={() => setUpdateDismissed(true)}
                className="px-2.5 py-1.5 rounded-[10px] text-[12px] font-medium text-[#77716C] hover:text-[#24212C] hover:bg-[#F5EFE4] transition cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
          <button
            onClick={() => setUpdateDismissed(true)}
            aria-label="Dismiss update notification"
            className="text-[#98A2B3] hover:text-[#24212C] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}
