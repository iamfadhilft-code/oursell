'use client';

import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(available: boolean) => void>();

export function triggerPwaInstallPrompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPromptGlobal) return Promise.resolve('unavailable');
  const promptEvent = deferredPromptGlobal;
  return promptEvent.prompt().then(async () => {
    const choice = await promptEvent.userChoice;
    deferredPromptGlobal = null;
    promptListeners.forEach((cb) => cb(false));
    return choice.outcome;
  });
}

export function usePwaInstallAvailable(): boolean {
  const [available, setAvailable] = useState(Boolean(deferredPromptGlobal));
  useEffect(() => {
    const listener = (val: boolean) => setAvailable(val);
    promptListeners.add(listener);
    return () => {
      promptListeners.delete(listener);
    };
  }, []);
  return available;
}

export function PwaManager() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPromptGlobal = e as BeforeInstallPromptEvent;
      promptListeners.forEach((cb) => cb(true));
    };

    const onAppInstalled = () => {
      deferredPromptGlobal = null;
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

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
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
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!waitingWorker || dismissed) return null;

  const handleUpdate = () => {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  return (
    <div className="fixed bottom-4 right-4 z-[90] max-w-sm bg-[#0E1413] border border-emerald-500/40 text-white rounded-2xl p-4 shadow-2xl flex items-start gap-3">
      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
        <RefreshCw className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-white">OURSELL Update Ready</p>
        <p className="text-[11px] text-slate-300 mt-0.5">
          A new version of the web app is available. Your offline data will be preserved.
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <button
            onClick={handleUpdate}
            className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
          >
            Update &amp; Reload
          </button>
          <button
            onClick={() => setDismissed(true)}
            className="px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white transition cursor-pointer"
          >
            Later
          </button>
        </div>
      </div>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss update notification"
        className="text-slate-500 hover:text-slate-300 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
