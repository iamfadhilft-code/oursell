'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { CustomerOrderRecord } from '@/types/storefront';
import {
  History,
  RefreshCw,
  Search,
  Printer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
} from 'lucide-react';

export default function PosOrderHistoryPage() {
  const { canViewOrderHistory, currentBrand } = useRoleAccess();
  const isAuthReady = useBrandAuthStore((s) => s.isAuthenticated);
  const activeStoreSlug = currentBrand?.brandId || '';
  const currency = currentBrand?.currency || '₹';
  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<CustomerOrderRecord | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const buildAuthHeaders = async (): Promise<HeadersInit> => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return {};
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch {
      return {};
    }
  };

  const loadHistory = useCallback(async (isBackground = false) => {
    if (!isBackground) {
      try {
        if (!sessionStorage.getItem('oursell_pos_history_cache_v1')) setLoading(true);
      } catch {
        setLoading(true);
      }
    }
    try {
      let headers = await buildAuthHeaders();
      let res = await fetch('/api/pos/orders?view=HISTORY', {
        cache: 'no-store',
        headers,
      });

      if (res.status === 401) {
        const authState = useBrandAuthStore.getState();
        if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
          await authState.checkSession();
          headers = await buildAuthHeaders();
          res = await fetch('/api/pos/orders?view=HISTORY', {
            cache: 'no-store',
            headers,
          });
        }
      }

      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to load order history');
      } else {
        const list: CustomerOrderRecord[] = data.orders || [];
        setOrders(list);
        setSelectedOrder((prev) =>
          prev ? list.find((o) => o.id === prev.id) || null : null
        );
        setError(null);
        try {
          sessionStorage.setItem('oursell_pos_history_cache_v1', JSON.stringify(list));
        } catch {}
      }
    } catch (err: any) {
      setError(err?.message || 'Network error loading order history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let hadCache = false;
    try {
      const raw = sessionStorage.getItem('oursell_pos_history_cache_v1');
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached)) {
          setOrders(cached);
          setLoading(false);
          hadCache = true;
        }
      }
    } catch {}
    loadHistory(hadCache);
  }, [loadHistory, isAuthReady, activeStoreSlug]);

  const filtered = orders.filter((o) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      (o.customerName || '').toLowerCase().includes(q) ||
      (o.customerPhone || '').toLowerCase().includes(q) ||
      (o.tableNumber || '').toLowerCase().includes(q)
    );
  });

  if (!canViewOrderHistory) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white rounded-[18px] p-8 border border-[#E9E0D3] max-w-md text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
              <h2 className="text-lg font-black">Access Denied</h2>
              <p className="text-xs text-slate-600">You need &quot;view_order_history&quot; permission.</p>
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
                <History className="w-4 h-4" />
                <span>Completed Order Archive</span>
              </div>
              <h1 className="text-2xl font-black tracking-tight mt-0.5">Order History</h1>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center bg-white border border-[#E9E0D3] rounded-xl px-3 py-2 w-64">
                <Search className="w-4 h-4 text-[#77716C] mr-2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search order #, phone, table..."
                  className="w-full text-xs outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => loadHistory(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E9E0D3] text-xs font-bold hover:bg-[#FAF3E6]/70"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-20 text-center text-[#77716C]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#25A56A]" />
              <span className="text-xs font-semibold">Loading completed orders...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white rounded-[18px] border border-[#E9E0D3] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF3E6]/65 border-b border-[#E9E0D3] text-[#77716C] uppercase font-bold">
                    <tr>
                      <th className="px-4 py-3">Order #</th>
                      <th className="px-4 py-3">Customer / Table</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9E0D3]/70">
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-12 text-center text-[#77716C]">
                          No completed orders match your query.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((ord) => (
                        <tr
                          key={ord.id}
                          onClick={() => setSelectedOrder(ord)}
                          className={`cursor-pointer transition ${
                            selectedOrder?.id === ord.id ? 'bg-[#E9F8F0]' : 'hover:bg-[#FAF3E6]/70'
                          }`}
                        >
                          <td className="px-4 py-3 font-mono font-bold text-slate-800">
                            {ord.orderNumber}
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            {ord.tableNumber
                              ? `Table ${ord.tableNumber}`
                              : ord.customerName || ord.customerPhone || 'Guest'}
                          </td>
                          <td className="px-4 py-3 text-[#77716C]">
                            {ord.paymentMode === 'BEFORE_PAY' ? 'Before Pay' : 'After Pay'}
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700">
                              {ord.orderStatus}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-black">
                            ₹{Number(ord.grandTotal).toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="lg:col-span-5 bg-white rounded-[18px] border border-[#E9E0D3] p-5">
                {!selectedOrder ? (
                  <div className="py-16 text-center text-xs text-[#77716C]">
                    Click an order to view items, payment audit, and status timeline.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between border-b border-[#E9E0D3]/70 pb-3">
                      <div>
                        <span className="text-[11px] font-mono text-[#77716C]">{selectedOrder.orderNumber}</span>
                        <h2 className="text-lg font-black">Receipt &amp; Audit Trail</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </button>
                    </div>

                    <div className="divide-y divide-[#E9E0D3]/70">
                      {selectedOrder.items.map((item) => (
                        <div key={item.id} className="py-1.5 flex justify-between text-xs">
                          <span>
                            <strong>{item.quantity}x</strong> {item.title}
                          </span>
                          <span className="font-mono font-bold">₹{Number(item.lineTotal).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="bg-[#FAF3E6]/65 rounded-[14px] p-3.5 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span>₹{Number(selectedOrder.subtotal).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Discount</span>
                        <span>-₹{Number(selectedOrder.discountAmount).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Tax</span>
                        <span>₹{Number(selectedOrder.taxAmount).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-black text-sm pt-1 border-t border-[#E9E0D3]">
                        <span>Grand Total</span>
                        <span className="text-[#25A56A]">₹{Number(selectedOrder.grandTotal).toFixed(2)}</span>
                      </div>
                    </div>

                    {selectedOrder.payments && selectedOrder.payments.length > 0 && (
                      <div className="space-y-1.5">
                        <h3 className="text-[11px] font-black uppercase text-[#77716C]">Payment Record</h3>
                        {selectedOrder.payments.map((p) => (
                          <div key={p.id} className="p-2.5 rounded-xl bg-emerald-50 text-xs flex justify-between">
                            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {p.paymentMethod} ({p.processedBy || 'Cashier'})
                            </span>
                            <span className="font-mono font-black text-emerald-900">
                              ₹{Number(p.amount).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedOrder.statusHistory && selectedOrder.statusHistory.length > 0 && (
                      <div className="space-y-1.5">
                        <h3 className="text-[11px] font-black uppercase text-[#77716C]">Status History</h3>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {selectedOrder.statusHistory.map((h) => (
                            <div key={h.id} className="text-[11px] p-2 rounded-xl bg-[#FAF3E6]/65 flex items-start gap-2">
                              <Clock className="w-3.5 h-3.5 text-[#77716C] shrink-0 mt-0.5" />
                              <div>
                                <div className="font-bold">
                                  {h.fromStatus || 'NEW'} &rarr; {h.toStatus}
                                </div>
                                <div className="text-[#77716C]">
                                  {h.actor} ({h.actorRole}) • {new Date(h.createdAt).toLocaleString()}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
