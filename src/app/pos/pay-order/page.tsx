'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { CustomerOrderRecord } from '@/types/storefront';
import { Order, Product } from '@/types/pos';
import { ThermalReceipt } from '@/components/receipts/ThermalReceipt';
import {
  CreditCard,
  RefreshCw,
  Plus,
  Minus,
  Trash2,
  Search,
  Barcode,
  Banknote,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Printer,
  UtensilsCrossed,
  ShoppingBag,
} from 'lucide-react';

export default function PosPayOrderPage() {
  const { canViewPayOrder, canProcessPayments, canManageOrders } = useRoleAccess();
  const { currentBrand, currentAccount } = useBrandAuthStore();
  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [productQuery, setProductQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'UPI' | 'SPLIT'>('CASH');
  const [cashTendered, setCashTendered] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [referenceId, setReferenceId] = useState('');
  const [processing, setProcessing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    orderNumber: string;
    grandTotal: number;
    changeDue: number;
    paymentMethod: string;
    orderStatus: string;
    order: Order;
  } | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const loadData = useCallback(async (includeProducts = true, isBackgroundPoll = false) => {
    if (isBackgroundPoll && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    try {
      const ordPromise = fetch('/api/pos/orders?view=PAY_ORDER', { cache: 'no-store' });
      const prodPromise = includeProducts
        ? fetch('/api/pos/products', { cache: 'no-store' })
        : Promise.resolve(null);

      let [ordRes, prodRes] = await Promise.all([ordPromise, prodPromise]);

      if (ordRes.status === 401) {
        const authState = useBrandAuthStore.getState();
        if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
          await authState.checkSession();
          [ordRes, prodRes] = await Promise.all([
            fetch('/api/pos/orders?view=PAY_ORDER', { cache: 'no-store' }),
            includeProducts ? fetch('/api/pos/products', { cache: 'no-store' }) : Promise.resolve(null),
          ]);
        }
      }

      const ordData = await ordRes.json();

      if (ordRes.ok && ordData?.success) {
        const list: CustomerOrderRecord[] = ordData.orders || [];
        setOrders(list);
        setSelectedOrderId((prev) =>
          prev && list.some((o) => o.id === prev) ? prev : list[0]?.id || null
        );
        setError(null);
        try {
          sessionStorage.setItem('oursell_pos_pay_orders_cache_v1', JSON.stringify(list));
        } catch {}
      } else {
        setError(ordData?.error || 'Failed to load unpaid orders');
      }

      if (prodRes) {
        const prodData = await prodRes.json().catch(() => null);
        if (prodRes.ok && prodData?.success) {
          setProducts(prodData.products || []);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load Pay Order queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Instant 0ms paint from sessionStorage cache
    try {
      const raw = sessionStorage.getItem('oursell_pos_pay_orders_cache_v1');
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached)) {
          setOrders(cached);
          setSelectedOrderId((prev) => prev || cached[0]?.id || null);
          setLoading(false);
        }
      }
    } catch {}
    loadData(true, false);
    // Poll only unpaid orders every 10s when tab is visible (don't re-download full product catalog + base64 images)
    const interval = setInterval(() => loadData(false, true), 10_000);
    return () => clearInterval(interval);
  }, [loadData]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;

  const modifyOrderItem = async (
    action: 'ADD' | 'SET_QTY' | 'REMOVE',
    opts: { productId?: string; itemId?: string; quantity?: number }
  ) => {
    if (!selectedOrder) return;
    setError(null);
    try {
      const res = await fetch(`/api/pos/orders/${selectedOrder.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...opts }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not update order items');
      } else {
        await loadData();
      }
    } catch (err: any) {
      setError(err?.message || 'Error modifying items');
    }
  };

  const handleBarcodeAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim() || !selectedOrder) return;
    const match = products.find((p) => p.barcode === barcodeInput.trim());
    if (match) {
      await modifyOrderItem('ADD', { productId: match.id, quantity: 1 });
      setBarcodeInput('');
      return;
    }
    setError(`No product in this store matched barcode "${barcodeInput.trim()}".`);
  };

  const handleCheckout = async () => {
    if (!selectedOrder || processing) return;
    setError(null);
    setProcessing(true);
    const idempotencyKey = `pay-${selectedOrder.id}-${Date.now()}`;
    try {
      const discount = Math.max(0, Number(discountAmount) || 0);
      const tendered = cashTendered ? Number(cashTendered) : undefined;
      const res = await fetch(`/api/pos/orders/${selectedOrder.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod,
          cashTendered: tendered,
          discountAmount: discount,
          referenceId: referenceId.trim() || undefined,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Payment failed');
      } else {
        const orderForReceipt: Order = {
          id: selectedOrder.id,
          brandId: currentBrand?.brandId || '',
          orderNumber: data.orderNumber || selectedOrder.orderNumber,
          items: selectedOrder.items.map((item) => ({
            productId: item.productId || item.id,
            title: item.title,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
            discount: Number(item.discount || 0),
            taxRate: Number(item.taxRate || 0),
            lineTotal: Number(item.lineTotal),
            barcode: item.barcode,
          })),
          subtotal: Number(selectedOrder.subtotal),
          discountAmount: discount,
          taxAmount: Number(selectedOrder.taxAmount),
          grandTotal: Number(data.grandTotal),
          paymentMethod,
          cashTendered: paymentMethod === 'CASH' ? tendered : undefined,
          changeDue: Number(data.changeDue || 0),
          cardRefCode: paymentMethod === 'CARD' ? referenceId.trim() || undefined : undefined,
          upiRef: paymentMethod === 'UPI' ? referenceId.trim() || undefined : undefined,
          customerName:
            selectedOrder.customerName ||
            (selectedOrder.tableNumber ? `Table ${selectedOrder.tableNumber}` : undefined),
          customerPhone: selectedOrder.customerPhone || undefined,
          cashierId: currentAccount?.id || '',
          cashierName: currentAccount?.name || currentAccount?.username || 'Cashier',
          status: 'COMPLETED',
          notes: selectedOrder.notes || undefined,
          createdAt: selectedOrder.createdAt || new Date().toISOString(),
        };
        setReceipt({
          orderNumber: data.orderNumber,
          grandTotal: Number(data.grandTotal),
          changeDue: Number(data.changeDue || 0),
          paymentMethod,
          orderStatus: data.orderStatus,
          order: orderForReceipt,
        });
        setCashTendered('');
        setDiscountAmount('0');
        setReferenceId('');
        await loadData();
      }
    } catch (err: any) {
      setError(err?.message || 'Network error during payment');
    } finally {
      setProcessing(false);
    }
  };

  const filteredProducts = products
    .filter((p) => p.isActive !== false)
    .filter((p) => {
      const q = productQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.barcode || '').includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 12);

  const payableTotal = selectedOrder
    ? Math.max(
        0,
        Number(selectedOrder.subtotal) -
          Math.min(Number(selectedOrder.subtotal), Math.max(0, Number(discountAmount) || 0)) +
          Number(selectedOrder.taxAmount)
      )
    : 0;

  if (!canViewPayOrder) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white rounded-[18px] p-8 border border-[#E9E0D3] max-w-md text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
              <h2 className="text-lg font-black">Access Denied</h2>
              <p className="text-xs text-slate-600">You need &quot;view_pay_order&quot; permission to collect payments.</p>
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

        <div className="flex-1 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden pb-20 md:pb-0">
          {/* LEFT PANE: Unpaid Orders List */}
          <div className="w-full md:w-80 max-h-[42vh] md:max-h-none bg-white border-b md:border-b-0 md:border-r border-[#E9E0D3] flex flex-col shrink-0">
            <div className="p-4 border-b border-[#E9E0D3] flex items-center justify-between">
              <div>
                <h1 className="text-base font-black flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#25A56A]" />
                  <span>Pay Order Queue</span>
                </h1>
                <p className="text-[11px] text-[#77716C]">{orders.length} awaiting payment</p>
              </div>
              <button
                type="button"
                onClick={() => loadData(true, false)}
                className="p-2 rounded-xl hover:bg-[#F5EFE4]"
                title="Refresh"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {loading ? (
                <div className="py-12 text-center text-xs text-[#77716C]">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                  <img src="/logo.png" alt="OURSELL" className="w-8 h-8 rounded-full object-cover animate-pulse mx-auto" />
                </div>
              ) : orders.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-[#77716C]">
                  No unpaid orders awaiting settlement.
                </div>
              ) : (
                orders.map((ord) => {
                  const active = ord.id === selectedOrderId;
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(ord.id);
                        setDiscountAmount(String(ord.discountAmount || 0));
                      }}
                      className={`w-full text-left p-3.5 rounded-[14px] border transition space-y-1.5 ${
                        active
                          ? 'border-teal-600 bg-[#E9F8F0] shadow-xs'
                          : 'border-[#E9E0D3] bg-white hover:bg-[#FAF3E6]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold text-[#77716C]">
                          {ord.orderNumber}
                        </span>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          {ord.paymentMode === 'BEFORE_PAY' ? 'BEFORE PAY' : 'AFTER PAY'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black flex items-center gap-1">
                          {ord.tableNumber ? (
                            <>
                              <UtensilsCrossed className="w-3.5 h-3.5 text-orange-500" />
                              Table {ord.tableNumber}
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-3.5 h-3.5 text-[#25A56A]" />
                              {ord.customerName || ord.customerPhone || ord.fulfilmentMethod}
                            </>
                          )}
                        </span>
                        <span className="text-sm font-black text-[#25A56A]">
                          ₹{Number(ord.grandTotal).toFixed(2)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* CENTER + RIGHT: POS Billing-Style Order Adjustment & Settlement */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {receipt && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-[14px] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                  <div>
                    <p className="text-sm font-black text-emerald-900">
                      Payment Settled — {receipt.orderNumber}
                    </p>
                    <p className="text-xs text-emerald-700">
                      Paid ₹{receipt.grandTotal.toFixed(2)} via {receipt.paymentMethod} • Status: {receipt.orderStatus}
                      {receipt.changeDue > 0 ? ` • Change Due: ₹${receipt.changeDue.toFixed(2)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowReceiptModal(true);
                    setTimeout(() => window.print(), 100);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!selectedOrder ? (
              <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-16 text-center space-y-2">
                <CreditCard className="w-10 h-10 text-slate-300 mx-auto" />
                <h2 className="text-lg font-black text-slate-800">Select an Unpaid Order</h2>
                <p className="text-xs text-[#77716C]">
                  Choose an order on the left to add last-minute items, adjust quantities, or accept payment.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                {/* Add Extra Items Panel (Full POS Billing Capability) */}
                <div className="xl:col-span-5 bg-white rounded-[18px] border border-[#E9E0D3] p-5 space-y-4">
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-600">
                    Add Extra Items to {selectedOrder.orderNumber}
                  </h2>

                  <form onSubmit={handleBarcodeAdd} className="flex gap-2">
                    <div className="flex-1 flex items-center bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl px-3">
                      <Barcode className="w-4 h-4 text-[#77716C] mr-2" />
                      <input
                        type="text"
                        value={barcodeInput}
                        onChange={(e) => setBarcodeInput(e.target.value)}
                        placeholder="Scan barcode + Enter..."
                        className="w-full py-2 text-xs font-mono bg-transparent outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                    >
                      Add
                    </button>
                  </form>

                  <div className="flex items-center bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl px-3">
                    <Search className="w-4 h-4 text-[#77716C] mr-2" />
                    <input
                      type="text"
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                      placeholder="Search store catalog..."
                      className="w-full py-2 text-xs bg-transparent outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto">
                    {filteredProducts.map((prod) => (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => modifyOrderItem('ADD', { productId: prod.id, quantity: 1 })}
                        className="p-3 rounded-[14px] border border-[#E9E0D3] hover:border-teal-500 hover:bg-[#E9F8F0] text-left transition flex flex-col justify-between gap-1"
                      >
                        <span className="text-xs font-extrabold line-clamp-1">{prod.title}</span>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-black text-[#25A56A]">₹{Number(prod.sellingPrice).toFixed(2)}</span>
                          <span className="text-[#77716C]">+ Add</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Order Cart + Payment Settlement Panel */}
                <div className="xl:col-span-7 bg-white rounded-[18px] border border-[#E9E0D3] p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-[#E9E0D3]/70 pb-3">
                      <div>
                        <span className="text-[11px] font-mono text-[#77716C]">
                          {selectedOrder.orderNumber}
                        </span>
                        <h2 className="text-lg font-black">
                          {selectedOrder.tableNumber
                            ? `Table ${selectedOrder.tableNumber}`
                            : selectedOrder.customerName || selectedOrder.customerPhone || 'Customer Order'}
                        </h2>
                      </div>
                      <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800">
                        {selectedOrder.paymentMode === 'BEFORE_PAY' ? 'BEFORE PAY' : 'AFTER PAY'}
                      </span>
                    </div>

                    {/* Line Items */}
                    <div className="divide-y divide-[#E9E0D3]/70 max-h-64 overflow-y-auto">
                      {selectedOrder.items.map((item) => (
                        <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[#24212C] truncate">{item.title}</div>
                            <div className="text-[11px] text-[#77716C]">
                              ₹{Number(item.unitPrice).toFixed(2)} each {item.addedBy && item.addedBy !== 'CUSTOMER' ? `• Added by ${item.addedBy}` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                modifyOrderItem('SET_QTY', { itemId: item.id, quantity: item.quantity - 1 })
                              }
                              className="w-7 h-7 rounded-lg border border-[#E9E0D3] flex items-center justify-center hover:bg-[#FAF3E6]/70"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-black w-6 text-center">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() =>
                                modifyOrderItem('SET_QTY', { itemId: item.id, quantity: item.quantity + 1 })
                              }
                              className="w-7 h-7 rounded-lg border border-[#E9E0D3] flex items-center justify-center hover:bg-[#FAF3E6]/70"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            {canManageOrders && (
                              <button
                                type="button"
                                onClick={() => modifyOrderItem('REMOVE', { itemId: item.id })}
                                className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                                title="Remove item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="w-20 text-right font-mono text-xs font-black">
                            ₹{Number(item.lineTotal).toFixed(2)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Discount & Totals */}
                    <div className="bg-[#FAF3E6]/65 rounded-[14px] p-4 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#77716C]">Subtotal</span>
                        <span className="font-bold">₹{Number(selectedOrder.subtotal).toFixed(2)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-[#77716C]">Discount (₹)</span>
                        <input
                          type="number"
                          min={0}
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                          className="w-28 px-2.5 py-1 rounded-lg bg-white border border-[#E9E0D3] text-right font-mono font-bold"
                        />
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#77716C]">Tax</span>
                        <span className="font-bold">₹{Number(selectedOrder.taxAmount).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-lg font-black pt-2 border-t border-[#E9E0D3]">
                        <span>Net Payable</span>
                        <span className="text-[#25A56A]">₹{payableTotal.toFixed(2)}</span>
                      </div>
                    </div>

                    {/* Payment Methods */}
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-2">
                        {(['CASH', 'UPI', 'CARD', 'SPLIT'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPaymentMethod(m)}
                            className={`py-2.5 rounded-xl border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                              paymentMethod === m
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white border-[#E9E0D3] text-slate-700 hover:bg-[#FAF3E6]/70'
                            }`}
                          >
                            {m === 'CASH' && <Banknote className="w-3.5 h-3.5" />}
                            {m === 'UPI' && <Smartphone className="w-3.5 h-3.5" />}
                            {m === 'CARD' && <CreditCard className="w-3.5 h-3.5" />}
                            <span>{m}</span>
                          </button>
                        ))}
                      </div>

                      {paymentMethod === 'CASH' ? (
                        <div className="flex items-center gap-3">
                          <input
                            type="number"
                            min={0}
                            value={cashTendered}
                            onChange={(e) => setCashTendered(e.target.value)}
                            placeholder={`Cash tendered (min ₹${payableTotal.toFixed(2)})`}
                            className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#E9E0D3] text-xs font-semibold outline-none focus:border-teal-600"
                          />
                          {Number(cashTendered) > payableTotal && (
                            <span className="text-xs font-black text-emerald-700">
                              Change: ₹{(Number(cashTendered) - payableTotal).toFixed(2)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={referenceId}
                          onChange={(e) => setReferenceId(e.target.value)}
                          placeholder={`${paymentMethod} Transaction Reference ID (optional)`}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E0D3] text-xs font-semibold outline-none focus:border-teal-600"
                        />
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canProcessPayments || processing}
                    onClick={handleCheckout}
                    className="w-full py-3.5 rounded-[14px] bg-[#25A56A] text-white text-sm font-black uppercase tracking-wider hover:bg-[#1B8754] transition shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Processing Payment...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Accept Payment — ₹{payableTotal.toFixed(2)}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {showReceiptModal && receipt && (
        <ThermalReceipt
          order={receipt.order}
          currency={currentBrand?.currency || '₹'}
          onClose={() => setShowReceiptModal(false)}
        />
      )}
    </div>
  );
}
