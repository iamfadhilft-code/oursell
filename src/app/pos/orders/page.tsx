'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { CustomerOrderRecord } from '@/types/storefront';
import {
  ClipboardList,
  RefreshCw,
  Clock,
  CheckCircle2,
  ChefHat,
  UtensilsCrossed,
  ShoppingBag,
  Phone,
  AlertCircle,
  Loader2,
  CreditCard,
} from 'lucide-react';

export default function PosOrdersPage() {
  const { canViewOrders, canManageOrders, canCompleteOrders } = useRoleAccess();
  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadOrders = useCallback(async (isInitial = false) => {
    if (!isInitial && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    try {
      const res = await fetch('/api/pos/orders?view=ORDERS');
      if (res.status === 401) {
        if (typeof window !== 'undefined') {
          window.location.replace('/login?redirect=%2Fpos%2Forders');
        }
        return;
      }
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to load orders');
      } else {
        const list = data.orders || [];
        setOrders(list);
        setError(null);
        try {
          sessionStorage.setItem('oursell_pos_orders_cache_v1', JSON.stringify(list));
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Network error loading orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Instant 0ms paint from sessionStorage cache
    try {
      const raw = sessionStorage.getItem('oursell_pos_orders_cache_v1');
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached)) {
          setOrders(cached);
          setLoading(false);
        }
      }
    } catch {
      // ignore
    }
    loadOrders(true);
    const interval = setInterval(() => loadOrders(false), 15_000);
    return () => clearInterval(interval);
  }, [loadOrders]);

  const updateStatus = async (orderId: string, targetStatus: string) => {
    setUpdatingId(orderId);
    setError(null);
    try {
      const res = await fetch('/api/pos/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, targetStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Status update failed');
      } else {
        setToast(
          data.newStatus === 'READY_FOR_PAYMENT'
            ? 'After Pay order moved to PAY ORDER queue for payment collection.'
            : `Order updated to ${data.newStatus}.`
        );
        setTimeout(() => setToast(null), 4000);
        await loadOrders();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update status');
    } finally {
      setUpdatingId(null);
    }
  };

  if (!canViewOrders) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white rounded-[18px] p-8 border border-[#E9E0D3] max-w-md text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
              <h2 className="text-lg font-black text-[#24212C]">Access Denied</h2>
              <p className="text-xs text-slate-600">You need &quot;view_orders&quot; permission to view customer orders.</p>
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
              <div className="flex items-center gap-2 text-[#25A56A] font-bold text-xs uppercase tracking-wider">
                <ClipboardList className="w-4 h-4" />
                <span>Live Kitchen &amp; Fulfilment Queue</span>
              </div>
              <h1 className="text-2xl font-black tracking-tight mt-0.5">Active Customer Orders</h1>
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                href="/pos/pay-order"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600 transition shadow-xs"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Open Pay Order</span>
              </Link>
              <button
                type="button"
                onClick={() => loadOrders()}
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
            <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20 gap-2 text-[#77716C]">
              <Loader2 className="w-6 h-6 animate-spin text-[#25A56A]" />
              <span className="text-sm font-semibold">Loading active orders...</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-12 text-center space-y-2">
              <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
              <h2 className="text-lg font-extrabold text-slate-800">No Active Orders in Queue</h2>
              <p className="text-xs text-[#77716C]">
                New storefront &amp; table QR orders appear here (or in Pay Order first if Before Pay mode is active).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col justify-between space-y-4 shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono font-bold text-[#77716C]">
                          {order.orderNumber}
                        </span>
                        <h3 className="text-lg font-black flex items-center gap-2">
                          {order.tableNumber ? (
                            <>
                              <UtensilsCrossed className="w-4 h-4 text-orange-500" />
                              <span>Table {order.tableNumber}</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-4 h-4 text-[#25A56A]" />
                              <span>{order.fulfilmentMethod.replace(/_/g, ' ')}</span>
                            </>
                          )}
                        </h3>
                      </div>

                      <div className="text-right space-y-1">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            order.orderStatus === 'READY'
                              ? 'bg-emerald-100 text-emerald-700'
                              : order.orderStatus === 'PREPARING'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {order.orderStatus}
                        </span>
                        <div className="text-[10px] font-bold text-[#77716C]">
                          {order.paymentMode === 'BEFORE_PAY' ? 'Before Pay' : 'After Pay'} •{' '}
                          <span className={order.paymentStatus === 'PAID' ? 'text-emerald-600' : 'text-amber-600'}>
                            {order.paymentStatus}
                          </span>
                        </div>
                      </div>
                    </div>

                    {(order.customerName || order.customerPhone) && (
                      <div className="text-xs text-slate-600 bg-[#FAF3E6]/65 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="font-bold">{order.customerName || 'Walk-in Guest'}</span>
                        {order.customerPhone && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                            <Phone className="w-3 h-3" />
                            {order.customerPhone}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="divide-y divide-[#E9E0D3]/70 border-y border-[#E9E0D3]/70 py-1 max-h-44 overflow-y-auto">
                      {order.items.map((item) => (
                        <div key={item.id} className="py-1.5 flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">
                            <span className="font-black text-[#25A56A] mr-1.5">{item.quantity}x</span>
                            {item.title}
                          </span>
                          <span className="font-mono font-bold text-slate-600">
                            ₹{Number(item.lineTotal).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <p className="text-[11px] bg-amber-50 text-amber-900 rounded-xl px-3 py-2 font-medium">
                        Note: {order.notes}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-xs text-[#77716C]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(order.createdAt).toLocaleTimeString()}
                      </span>
                      <span className="text-base font-black text-[#24212C]">
                        Total: ₹{Number(order.grandTotal).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Status Workflow Buttons */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canManageOrders && order.orderStatus !== 'PREPARING' && order.orderStatus !== 'READY' && (
                      <button
                        type="button"
                        disabled={updatingId === order.id}
                        onClick={() => updateStatus(order.id, 'PREPARING')}
                        className="flex-1 py-2 px-3 rounded-xl bg-amber-500 text-white text-xs font-extrabold hover:bg-amber-600 transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <ChefHat className="w-3.5 h-3.5" />
                        <span>Preparing</span>
                      </button>
                    )}

                    {canManageOrders && order.orderStatus !== 'READY' && (
                      <button
                        type="button"
                        disabled={updatingId === order.id}
                        onClick={() => updateStatus(order.id, 'READY')}
                        className="flex-1 py-2 px-3 rounded-xl bg-sky-600 text-white text-xs font-extrabold hover:bg-sky-700 transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Ready</span>
                      </button>
                    )}

                    {canCompleteOrders && (
                      <button
                        type="button"
                        disabled={updatingId === order.id}
                        onClick={() => updateStatus(order.id, 'COMPLETED')}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {order.paymentMode === 'AFTER_PAY' && order.paymentStatus === 'UNPAID'
                            ? 'Send to Pay Order'
                            : 'Complete'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
