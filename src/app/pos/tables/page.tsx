'use client';

import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { usePosStore } from '@/store/usePosStore';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { StoreTableInfo } from '@/types/storefront';
import {
  UtensilsCrossed,
  Plus,
  QrCode,
  Download,
  RefreshCw,
  Trash2,
  Printer,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  Users,
} from 'lucide-react';

export default function PosTablesPage() {
  const { canManageTables, canGenerateTableQr } = useRoleAccess();
  const { activeBrandId, brandName } = usePosStore();
  const { currentBrand } = useBrandAuthStore();
  const storeSlug = currentBrand?.brandId || activeBrandId || 'oursell';

  const [tables, setTables] = useState<StoreTableInfo[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [newNumber, setNewNumber] = useState('');
  const [newName, setNewName] = useState('');
  const [newCapacity, setNewCapacity] = useState(4);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const getTableUrl = useCallback(
    (table: StoreTableInfo) =>
      `${origin}/store/${encodeURIComponent(storeSlug)}/table/${encodeURIComponent(
        table.publicToken || ''
      )}`,
    [origin, storeSlug]
  );

  const buildAuthHeaders = async (includeJson = false): Promise<HeadersInit> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session?.access_token) {
          headers.Authorization = `Bearer ${data.session.access_token}`;
        }
      } catch {
        // Ignore browser token read failure
      }
    }
    return headers;
  };

  const fetchTablesApi = async (init?: RequestInit): Promise<Response> => {
    const includeJson = Boolean(init?.body);
    let res = await fetch('/api/pos/tables', {
      cache: 'no-store',
      ...init,
      headers: {
        ...(await buildAuthHeaders(includeJson)),
        ...(init?.headers || {}),
      },
    });
    if (res.status === 401) {
      const authState = useBrandAuthStore.getState();
      if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
        await authState.checkSession();
        res = await fetch('/api/pos/tables', {
          cache: 'no-store',
          ...init,
          headers: {
            ...(await buildAuthHeaders(includeJson)),
            ...(init?.headers || {}),
          },
        });
      }
    }
    return res;
  };

  const loadTables = useCallback(async () => {
    try {
      const res = await fetchTablesApi();
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to load dining tables');
      } else {
        const list: StoreTableInfo[] = data.tables || [];
        setTables(list);
        setError(null);
        try {
          sessionStorage.setItem(`oursell_pos_tables_cache_${storeSlug}`, JSON.stringify(list));
        } catch {}

        // Render QR images locally from table tokens
        if (typeof window !== 'undefined') {
          const nextMap: Record<string, string> = {};
          await Promise.all(
            list.map(async (t) => {
              if (t.publicToken) {
                nextMap[t.id] = await QRCode.toDataURL(
                  `${window.location.origin}/store/${encodeURIComponent(
                    storeSlug
                  )}/table/${encodeURIComponent(t.publicToken)}`,
                  { width: 320, margin: 2, color: { dark: '#1F1F1F', light: '#FFFFFF' } }
                );
              }
            })
          );
          setQrMap(nextMap);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Network error loading tables');
    } finally {
      setLoading(false);
    }
  }, [storeSlug]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`oursell_pos_tables_cache_${storeSlug}`);
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached)) {
          setTables(cached);
          setLoading(false);
        }
      }
    } catch {}
    loadTables();
  }, [loadTables, storeSlug]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNumber.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetchTablesApi({
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE',
          tableNumber: newNumber.trim(),
          tableName: newName.trim() || `Table ${newNumber.trim()}`,
          capacity: newCapacity,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not add table');
      } else {
        setNewNumber('');
        setNewName('');
        setNewCapacity(4);
        await loadTables();
      }
    } catch (err: any) {
      setError(err?.message || 'Error creating table');
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (
    action: 'UPDATE' | 'DELETE' | 'REGENERATE_QR',
    tableId: string,
    extra?: Record<string, any>
  ) => {
    setError(null);
    try {
      const res = await fetchTablesApi({
        method: 'POST',
        body: JSON.stringify({ action, tableId, ...extra }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || `Table ${action} failed`);
      } else {
        await loadTables();
      }
    } catch (err: any) {
      setError(err?.message || 'Table update failed');
    }
  };

  const downloadQr = (table: StoreTableInfo) => {
    const dataUrl = qrMap[table.id];
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${storeSlug}-table-${table.tableNumber}-qr.png`;
    link.click();
  };

  const downloadAllQrs = () => {
    tables.forEach((t, idx) => {
      setTimeout(() => downloadQr(t), idx * 180);
    });
  };

  if (!canManageTables && !canGenerateTableQr) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white rounded-[18px] p-8 border border-[#E9E0D3] max-w-md text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
              <h2 className="text-lg font-black">Access Denied</h2>
              <p className="text-xs text-slate-600">
                You need &quot;manage_tables&quot; or &quot;generate_table_qr&quot; permission.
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
          <div className="flex flex-wrap items-center justify-between gap-4 no-print">
            <div>
              <div className="flex items-center gap-2 text-[#25A56A] font-bold text-xs uppercase tracking-wider">
                <UtensilsCrossed className="w-4 h-4" />
                <span>Restaurant &amp; Cafe Dine-In Management</span>
              </div>
              <h1 className="text-2xl font-black tracking-tight mt-0.5">
                Tables &amp; Table QR Codes
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              {tables.length > 0 && canGenerateTableQr && (
                <>
                  <button
                    type="button"
                    onClick={downloadAllQrs}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#25A56A] text-white text-xs font-bold hover:bg-[#1B8754]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Bulk Download QRs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Table Cards</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={loadTables}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E9E0D3] text-xs font-bold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 text-red-700 text-xs font-bold no-print">
              {error}
            </div>
          )}

          {/* Create New Table Form */}
          {canManageTables && (
            <form
              onSubmit={handleCreate}
              className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-wrap items-end gap-4 no-print"
            >
              <div>
                <label className="block text-[11px] font-bold text-[#77716C] mb-1">
                  Table Number *
                </label>
                <input
                  type="text"
                  required
                  value={newNumber}
                  onChange={(e) => setNewNumber(e.target.value)}
                  placeholder="e.g. 5 or T-01"
                  className="px-3.5 py-2 rounded-xl border border-[#E9E0D3] text-xs font-bold w-36 outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#77716C] mb-1">
                  Display Label
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Window Booth"
                  className="px-3.5 py-2 rounded-xl border border-[#E9E0D3] text-xs font-semibold w-48 outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#77716C] mb-1">
                  Seat Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={newCapacity}
                  onChange={(e) => setNewCapacity(Math.max(1, Number(e.target.value) || 4))}
                  className="px-3.5 py-2 rounded-xl border border-[#E9E0D3] text-xs font-bold w-24 outline-none focus:border-teal-600"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-extrabold hover:bg-orange-700 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? 'Adding...' : 'Add Dining Table'}</span>
              </button>
            </form>
          )}

          {loading ? (
            <div className="py-20 text-center text-[#77716C]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#25A56A]" />
              <img src="/logo.png" alt="OURSELL" className="w-8 h-8 rounded-full object-cover animate-pulse mx-auto" />
            </div>
          ) : tables.length === 0 ? (
            <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-12 text-center space-y-2">
              <QrCode className="w-10 h-10 text-slate-300 mx-auto" />
              <h2 className="text-lg font-extrabold">No Dining Tables Configured</h2>
              <p className="text-xs text-[#77716C]">
                Add dining tables above to automatically generate dedicated Table QR ordering links.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {tables.map((table) => {
                const url = getTableUrl(table);
                return (
                  <div
                    key={table.id}
                    className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col justify-between space-y-4 shadow-xs break-inside-avoid"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[11px] font-bold uppercase text-[#25A56A]">
                          {brandName || storeSlug}
                        </span>
                        <h3 className="text-xl font-black">
                          Table {table.tableNumber}
                        </h3>
                        <p className="text-xs text-[#77716C] flex items-center gap-2 mt-0.5">
                          <span>{table.tableName}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3" /> {table.capacity} seats
                          </span>
                        </p>
                      </div>

                      <select
                        value={table.status}
                        disabled={!canManageTables}
                        onChange={(e) => handleAction('UPDATE', table.id, { status: e.target.value })}
                        className={`text-[10px] font-black px-2.5 py-1 rounded-full border outline-none ${
                          table.status === 'OCCUPIED'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : table.status === 'RESERVED'
                            ? 'bg-purple-100 text-purple-800 border-purple-200'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        <option value="AVAILABLE">AVAILABLE</option>
                        <option value="OCCUPIED">OCCUPIED</option>
                        <option value="RESERVED">RESERVED</option>
                      </select>
                    </div>

                    {/* Printable Table QR Card */}
                    <div className="bg-[#FFF8ED] border-2 border-dashed border-[#25A56A]/40 rounded-[14px] p-4 text-center space-y-2">
                      {qrMap[table.id] ? (
                        <img
                          src={qrMap[table.id]}
                          alt={`Table ${table.tableNumber} QR`}
                          className="w-40 h-40 mx-auto rounded-xl bg-white p-1.5 shadow-xs"
                        />
                      ) : (
                        <div className="w-40 h-40 mx-auto bg-white rounded-xl flex items-center justify-center">
                          <QrCode className="w-10 h-10 text-slate-300" />
                        </div>
                      )}
                      <div className="text-xs font-black text-[#1F1F1F]">
                        SCAN TO ORDER • TABLE {table.tableNumber}
                      </div>
                      <div className="text-[10px] font-mono text-[#77716C] truncate px-2">
                        {url}
                      </div>
                    </div>

                    {/* Active Orders on Table */}
                    {table.activeOrders && table.activeOrders.length > 0 && (
                      <div className="bg-amber-50 rounded-xl p-2.5 text-[11px] font-bold text-amber-900">
                        {table.activeOrders.length} active order(s):{' '}
                        {table.activeOrders.map((o) => o.orderNumber).join(', ')}
                      </div>
                    )}

                    {/* QR & CRUD Actions */}
                    <div className="flex flex-wrap items-center gap-2 no-print">
                      {canGenerateTableQr && (
                        <>
                          <button
                            type="button"
                            onClick={() => downloadQr(table)}
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>QR PNG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(url);
                              setCopiedId(table.id);
                              setTimeout(() => setCopiedId(null), 2000);
                            }}
                            className="py-2 px-3 rounded-xl border border-[#E9E0D3] text-xs font-bold hover:bg-[#FAF3E6]/70 inline-flex items-center gap-1"
                            title="Copy Table URL"
                          >
                            {copiedId === table.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>Link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction('REGENERATE_QR', table.id)}
                            className="p-2 rounded-xl border border-[#E9E0D3] hover:bg-[#FAF3E6]/70"
                            title="Regenerate QR Token"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      {canManageTables && (
                        <button
                          type="button"
                          onClick={() => handleAction('DELETE', table.id)}
                          className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                          title="Delete Table"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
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
