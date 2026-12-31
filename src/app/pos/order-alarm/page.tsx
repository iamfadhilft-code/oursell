'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { usePlanAccess } from '@/hooks/usePlanAccess';
import { usePosStore } from '@/store/usePosStore';
import { LockedFeatureScreen } from '@/components/pricing/LockedFeatureScreen';
import { CustomerOrderRecord } from '@/types/storefront';
import {
  BellRing,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UtensilsCrossed,
  ShoppingBag,
  Radio,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  attachAlarmAudioUnlockListeners,
  playAlarmSound,
  showAlarmNotification,
  unlockAlarmAudio,
} from '@/lib/alarmAudio';

export default function PosOrderAlarmPage() {
  const { activeBrandId } = usePosStore();
  const { canUseOrderAlarm } = useRoleAccess();
  const { checkFeature, isLoading: planLoading } = usePlanAccess(activeBrandId);

  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [customMessages, setCustomMessages] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [ringingId, setRingingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    return attachAlarmAudioUnlockListeners();
  }, []);

  const featureCheck = checkFeature('order_alarm');

  const loadAlarmOrders = useCallback(async (isPoll = false) => {
    if (isPoll && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    try {
      const res = await fetch('/api/pos/orders?view=ALARM', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not load Enterprise alarm queue');
      } else {
        const list = data.orders || [];
        setOrders(list);
        setError(null);
        try {
          sessionStorage.setItem('oursell_pos_alarm_cache_v1', JSON.stringify(list));
        } catch {}
      }
    } catch (err: any) {
      setError(err?.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('oursell_pos_alarm_cache_v1');
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached)) {
          setOrders(cached);
          setLoading(false);
        }
      }
    } catch {}
    if (!planLoading && featureCheck.allowed) {
      loadAlarmOrders(false);
      const interval = setInterval(() => loadAlarmOrders(true), 8000);
      return () => clearInterval(interval);
    }
    setLoading(false);
  }, [planLoading, featureCheck.allowed, loadAlarmOrders]);

  const handleRingAlarm = async (order: CustomerOrderRecord) => {
    setRingingId(order.id);
    setError(null);
    if (soundEnabled) {
      await unlockAlarmAudio();
    }
    try {
      const msg = customMessages[order.id]?.trim() || 'Your order is ready!';
      const res = await fetch(`/api/pos/orders/${order.id}/alarm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to ring order alarm');
      } else {
        if (soundEnabled) {
          void playAlarmSound('ring');
        }
        if (typeof window !== 'undefined' && 'Notification' in window) {
          if (Notification.permission === 'default') {
            Notification.requestPermission().then((perm) => {
              if (perm === 'granted') {
                void showAlarmNotification(
                  `Order Alarm — #${order.orderNumber}`,
                  msg,
                  `pos-alarm-${order.id}`
                );
              }
            }).catch(() => {});
          } else if (Notification.permission === 'granted') {
            void showAlarmNotification(
              `Order Alarm — #${order.orderNumber}`,
              msg,
              `pos-alarm-${order.id}`
            );
          }
        }
        setToast(
          `Alarm sent for ${order.orderNumber} via ${data.alarm?.deliveryChannel || 'Realtime Alert'}! Order remains active until explicitly completed.`
        );
        setTimeout(() => setToast(null), 5000);
        await loadAlarmOrders();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to send alarm');
    } finally {
      setRingingId(null);
    }
  };

  if (!planLoading && !featureCheck.allowed) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 overflow-y-auto p-6">
            <LockedFeatureScreen
              featureName="Enterprise Order Alarm"
              featureDescription="Notify waiting customers instantaneously with sound, push, and live alert banners when their order is ready."
              requiredPlan="Enterprise"
              currentPlan="Starter / Professional"
              storeSlug={activeBrandId}
              featureBenefits={[
                'Instant Ring Alarm from POS Queue',
                'Live Web Push + Browser Audio Chime + Screen Banner',
                'Delivery & Customer Acknowledgment Tracking',
              ]}
            />
          </div>
        </div>
      </div>
    );
  }

  if (!canUseOrderAlarm) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white rounded-[18px] p-8 border border-[#E9E0D3] max-w-md text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
              <h2 className="text-lg font-black">Permission Required</h2>
              <p className="text-xs text-slate-600">
                You need the &quot;use_order_alarm&quot; staff permission to trigger customer alarms.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#f4f7f8] text-[#24212C] overflow-hidden">
      <PosSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <PosHeader />

        <main className="flex-1 overflow-y-auto p-3 sm:p-6 pb-24 md:pb-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-emerald-700 font-bold text-xs uppercase tracking-wider">
                <BellRing className="w-4 h-4" />
                <span>Multi-Chain Enterprise Exclusive (₹3,299/mo)</span>
              </div>
              <h1 className="text-2xl font-black tracking-tight mt-0.5">Enterprise Order Alarm</h1>
              <p className="text-xs text-[#77716C]">
                Notify waiting customers instantaneously when their order is ready without prematurely closing the order.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) {
                    await unlockAlarmAudio();
                    void playAlarmSound('ring');
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                  soundEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-white border-[#E9E0D3] text-[#77716C] hover:bg-[#FAF3E6]/70'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await unlockAlarmAudio();
                  void playAlarmSound('ring');
                  if (typeof window !== 'undefined' && 'Notification' in window) {
                    if (Notification.permission === 'default') {
                      const perm = await Notification.requestPermission().catch(() => 'denied');
                      if (perm === 'granted') {
                        void showAlarmNotification('Test Order Alarm', 'Alarm sound & notification active.', 'test-alarm');
                      }
                    } else if (Notification.permission === 'granted') {
                      void showAlarmNotification('Test Order Alarm', 'Alarm sound & notification active.', 'test-alarm');
                    }
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E9E0D3] text-xs font-bold hover:bg-[#FAF3E6]/70"
              >
                <BellRing className="w-3.5 h-3.5 text-emerald-600" />
                <span>Test Sound</span>
              </button>

              <button
                type="button"
                onClick={() => loadAlarmOrders(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9E0D3] text-xs font-bold hover:bg-[#FAF3E6]/70"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {toast && (
            <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-20 text-center text-[#77716C]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-600" />
              <span className="text-xs font-semibold">Loading active orders for alarm dispatch...</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-12 text-center space-y-2">
              <BellRing className="w-10 h-10 text-slate-300 mx-auto" />
              <h2 className="text-lg font-extrabold">No Active Orders to Alert</h2>
              <p className="text-xs text-[#77716C]">
                Pending and preparing orders will appear here with instant Ring Alarm controls.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {orders.map((ord) => {
                const lastAlarm = ord.alarms?.[0];
                return (
                  <div
                    key={ord.id}
                    className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col justify-between space-y-4 shadow-xs"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold text-[#77716C]">
                          {ord.orderNumber}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-sky-100 text-sky-700">
                          {ord.orderStatus}
                        </span>
                      </div>

                      <h3 className="text-lg font-black flex items-center gap-2">
                        {ord.tableNumber ? (
                          <>
                            <UtensilsCrossed className="w-4 h-4 text-orange-500" />
                            <span>Table {ord.tableNumber}</span>
                          </>
                        ) : (
                          <>
                            <ShoppingBag className="w-4 h-4 text-[#25A56A]" />
                            <span>{ord.customerName || ord.customerPhone || ord.fulfilmentMethod}</span>
                          </>
                        )}
                      </h3>

                      <input
                        type="text"
                        value={customMessages[ord.id] ?? 'Your order is ready!'}
                        onChange={(e) =>
                          setCustomMessages((prev) => ({ ...prev, [ord.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] text-xs font-semibold outline-none focus:border-emerald-600"
                      />

                      {lastAlarm && (
                        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] flex items-center justify-between text-emerald-900">
                          <span className="inline-flex items-center gap-1 font-bold">
                            <Radio className="w-3.5 h-3.5 text-emerald-600" />
                            {lastAlarm.deliveryStatus}
                          </span>
                          <span>{new Date(lastAlarm.createdAt).toLocaleTimeString()}</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={ringingId === ord.id}
                      onClick={() => handleRingAlarm(ord)}
                      className="w-full py-3 rounded-[14px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                    >
                      <BellRing className="w-4 h-4" />
                      <span>{ringingId === ord.id ? 'Ringing...' : 'RING ALARM'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
