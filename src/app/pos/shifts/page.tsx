'use client';
import React, { useState, useEffect } from 'react';
import { db } from '@/db/posDb';
import { getCached, setCached, isCacheFresh, storeDataGet, storeDataMutate, isUuid } from '@/lib/clientCache';
import { ShiftSession } from '@/types/pos';
import { usePosStore } from '@/store/usePosStore';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { translations } from '@/lib/i18n';
import {
  Clock,
  DollarSign,
  ArrowDownLeft,
  ArrowUpRight,
  Printer,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Receipt,
  Layers,
  X,
} from 'lucide-react';

export default function ShiftsPage() {
  const { activeBrandId, currency, language, activeCashier } = usePosStore();
  const t = translations[language];

  const [shifts, setShifts] = useState<ShiftSession[]>([]);
  const [activeShift, setActiveShift] = useState<ShiftSession | null>(null);

  // Mid-Shift Move modal
  const [isCashMoveOpen, setIsCashMoveOpen] = useState(false);
  const [moveType, setMoveType] = useState<'PAY_IN' | 'PAY_OUT'>('PAY_OUT');
  const [moveAmount, setMoveAmount] = useState<number>(100);
  const [moveReason, setMoveReason] = useState<string>('Tea / Snacks');

  // Close Shift & Blind Count Modal
  const [isCloseShiftOpen, setIsCloseShiftOpen] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({
    '2000': 0,
    '500': 0,
    '200': 0,
    '100': 0,
    '50': 0,
    '20': 0,
    '10': 0,
    'coins': 0,
  });
  const [manualCountedCash, setManualCountedCash] = useState<number>(0);
  const [closedZReport, setClosedZReport] = useState<ShiftSession | null>(null);

  const loadShifts = async (forceRefresh = false) => {
    const cacheKey = `shifts:${activeBrandId || 'default'}`;
    const cached = getCached<ShiftSession[]>(cacheKey);
    if (cached?.data && !forceRefresh) {
      setShifts(cached.data);
      setActiveShift(cached.data.find((s) => s.status === 'OPEN') || null);
      if (isCacheFresh(cacheKey, 20_000)) return;
    }

    let list: ShiftSession[] = [];
    let fetchedRemote = false;
    try {
      const apiData = await storeDataGet<{ data: any[] }>('shifts');
      if (apiData && Array.isArray(apiData.data)) {
        fetchedRemote = true;
        list = apiData.data.map((s: any) => ({
          id: s.id,
          brandId: activeBrandId,
          shiftNumber: s.shift_number || `SH-${String(s.id).slice(0, 6)}`,
          cashierId: s.cashier_id || 'admin',
          cashierName: s.cashier_name || 'Admin',
          openingFloat: Number(s.opening_cash ?? s.opening_float ?? 0),
          closingCashCounted: s.closing_cash !== null && s.closing_cash !== undefined ? Number(s.closing_cash) : undefined,
          expectedCash: Number(s.expected_cash || 0),
          cashSales: Number(s.cash_sales ?? s.cash_sales_total ?? 0),
          cardSales: Number(s.card_sales ?? s.card_sales_total ?? 0),
          upiSales: Number(s.upi_sales ?? s.upi_sales_total ?? 0),
          khataSales: Number(s.khata_sales ?? s.khata_sales_total ?? 0),
          totalSales: Number(s.total_sales || 0),
          payIns: Number(s.pay_ins ?? s.pay_in_total ?? 0),
          payOuts: Number(s.pay_outs ?? s.pay_out_total ?? 0),
          variance: s.cash_difference !== null && s.cash_difference !== undefined ? Number(s.cash_difference) : undefined,
          varianceType: s.variance_type || undefined,
          status: s.status || 'OPEN',
          openedAt: s.opened_at || new Date().toISOString(),
          closedAt: s.closed_at || undefined,
        }));
        setCached(cacheKey, list);
        if (list.length > 0) {
          await db.shifts.bulkPut(list).catch(() => {});
        }
      }
    } catch {}
    if (!fetchedRemote && !cached?.data) {
      list = await db.shifts.toArray();
    } else if (!fetchedRemote && cached?.data) {
      list = cached.data;
    }
    setShifts(list);
    const open = list.find((s) => s.status === 'OPEN');
    setActiveShift(open || null);
  };

  useEffect(() => {
    loadShifts();
  }, [activeBrandId]);

  // Compute total counted from denominations
  const totalCountedFromDenoms =
    (denomCounts['2000'] || 0) * 2000 +
    (denomCounts['500'] || 0) * 500 +
    (denomCounts['200'] || 0) * 200 +
    (denomCounts['100'] || 0) * 100 +
    (denomCounts['50'] || 0) * 50 +
    (denomCounts['20'] || 0) * 20 +
    (denomCounts['10'] || 0) * 10 +
    (denomCounts['coins'] || 0);

  const effectiveCounted = totalCountedFromDenoms > 0 ? totalCountedFromDenoms : manualCountedCash;

  const expectedCash = activeShift
    ? activeShift.openingFloat + activeShift.cashSales + activeShift.payIns - activeShift.payOuts
    : 0;

  const variance = effectiveCounted - expectedCash;
  const varianceType = Math.abs(variance) < 0.01 ? 'BALANCED' : variance > 0 ? 'OVER' : 'SHORT';

  const handleCashMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift || moveAmount <= 0) return;

    const newPayIns = moveType === 'PAY_IN' ? activeShift.payIns + moveAmount : activeShift.payIns;
    const newPayOuts = moveType === 'PAY_OUT' ? activeShift.payOuts + moveAmount : activeShift.payOuts;

    if (isUuid(activeShift.id)) {
      await storeDataMutate('shifts', 'cash_movement', {
        shiftId: activeShift.id,
        type: moveType,
        amount: moveAmount,
      }).catch(() => {});
    }

    await db.shifts.update(activeShift.id, {
      payIns: newPayIns,
      payOuts: newPayOuts,
    });

    // Record in store expenses
    if (moveType === 'PAY_OUT') {
      const expRes = await storeDataMutate<any>('expenses', 'create', {
        shiftId: isUuid(activeShift.id) ? activeShift.id : undefined,
        title: moveReason,
        category: 'TEA_SNACKS',
        amount: moveAmount,
        notes: moveReason,
        paymentMethod: 'CASH',
        recordedBy: activeCashier.name,
      }).catch(() => ({ ok: false, data: null as any }));
      await db.store_expenses.add({
        id: expRes.data?.id || `exp-${Date.now()}`,
        brandId: activeBrandId,
        shiftId: activeShift.id,
        category: 'TEA_SNACKS',
        amount: moveAmount,
        notes: moveReason,
        paidByCashier: activeCashier.name,
        createdAt: new Date().toISOString(),
      });
    }

    setIsCashMoveOpen(false);
    await loadShifts(true);
  };

  const handleCloseShift = async () => {
    if (!activeShift) return;

    const updatedShift: ShiftSession = {
      ...activeShift,
      closingCashCounted: effectiveCounted,
      expectedCash,
      variance,
      varianceType,
      closedAt: new Date().toISOString(),
      status: 'CLOSED',
    };

    if (isUuid(activeShift.id)) {
      const closeRes = await storeDataMutate('shifts', 'close', {
        shiftId: activeShift.id,
        closingCash: effectiveCounted,
        expectedCash,
      });
      if (!closeRes.ok) {
        alert(closeRes.error || 'Failed to close shift.');
        return;
      }
    }
    await db.shifts.update(activeShift.id, updatedShift);
    setIsCloseShiftOpen(false);
    setClosedZReport(updatedShift);
    await loadShifts(true);
  };

  const handleOpenNewShift = async () => {
    const float = prompt('Enter Opening Cash Float amount:', '2000');
    if (!float) return;

    const openingAmount = parseFloat(float) || 0;
    const newShiftNum = `Shift #${shifts.length + 1}`;
    const openRes = await storeDataMutate<any>('shifts', 'open', {
      shiftNumber: newShiftNum,
      openingCash: openingAmount,
    }).catch(() => ({ ok: false, data: null as any }));

    const newShift: ShiftSession = {
      id: openRes.data?.id || `shift-${Date.now()}`,
      brandId: activeBrandId,
      shiftNumber: openRes.data?.shift_number || newShiftNum,
      cashierId: activeCashier.id,
      cashierName: activeCashier.name,
      openingFloat: openingAmount,
      expectedCash: openingAmount,
      payIns: 0,
      payOuts: 0,
      cashSales: 0,
      cardSales: 0,
      upiSales: 0,
      khataSales: 0,
      totalSales: 0,
      openedAt: openRes.data?.opened_at || new Date().toISOString(),
      status: 'OPEN',
    };

    await db.shifts.put(newShift);
    await loadShifts(true);
  };

  return (
    <div className="flex h-screen w-full bg-[#FAF3E6] text-slate-800 font-sans overflow-hidden select-none">
      <PosSidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <PosHeader />

        <main className="flex-1 overflow-y-auto p-3 sm:p-6 pb-24 md:pb-6 space-y-6">
          {/* Top Title & Quick Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Clock className="w-6 h-6 text-[#25A56A]" />
                <h1 className="text-xl font-black text-[#24212C] tracking-tight">
                  Shift Float Management & Z-Report
                </h1>
              </div>
              <p className="text-xs text-[#77716C] mt-0.5">
                Manage cash drawer floats, mid-shift payouts, and blind reconciliation closeout slips.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {activeShift ? (
                <>
                  <button
                    onClick={() => setIsCashMoveOpen(true)}
                    className="px-3.5 py-2 bg-[#F5EFE4] hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                  >
                    <ArrowDownLeft className="w-4 h-4 text-amber-600" />
                    Cash In / Out
                  </button>
                  <button
                    onClick={() => setIsCloseShiftOpen(true)}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow"
                  >
                    Close Shift (Z-Report)
                  </button>
                </>
              ) : (
                <button
                  onClick={handleOpenNewShift}
                  className="px-4 py-2.5 bg-[#25A56A] hover:bg-[#1B8754] text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Open New Shift
                </button>
              )}
            </div>
          </div>

          {/* Active Shift Live Overview Card */}
          {activeShift ? (
            <div className="bg-white border border-[#25A56A]/35 rounded-[18px] p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-[#E9E0D3]/70 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-[14px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center font-black">
                    {activeShift.shiftNumber.slice(-2)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-base text-[#24212C]">{activeShift.shiftNumber}</h3>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.2 rounded-full">
                        ACTIVE LIVE
                      </span>
                    </div>
                    <span className="text-xs text-[#77716C]">
                      Opened by: <strong>{activeShift.cashierName}</strong> at{' '}
                      {new Date(activeShift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-[#77716C] block">Total Shift Sales</span>
                  <span className="text-2xl font-black font-mono text-[#25A56A]">
                    {currency}{activeShift.totalSales.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* 4 Shift Breakdown Metric Blocks */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-[#FAF3E6]/65 p-3.5 rounded-[14px] border border-[#E9E0D3]">
                  <span className="text-[10.5px] uppercase font-bold text-[#77716C] block">Opening Float</span>
                  <span className="text-lg font-black font-mono text-slate-800">
                    {currency}{activeShift.openingFloat.toFixed(2)}
                  </span>
                </div>
                <div className="bg-[#FAF3E6]/65 p-3.5 rounded-[14px] border border-[#E9E0D3]">
                  <span className="text-[10.5px] uppercase font-bold text-[#77716C] block">Cash Sales</span>
                  <span className="text-lg font-black font-mono text-slate-800">
                    {currency}{activeShift.cashSales.toFixed(2)}
                  </span>
                </div>
                <div className="bg-[#FAF3E6]/65 p-3.5 rounded-[14px] border border-[#E9E0D3]">
                  <span className="text-[10.5px] uppercase font-bold text-[#77716C] block">Card + UPI Sales</span>
                  <span className="text-lg font-black font-mono text-slate-800">
                    {currency}{(activeShift.cardSales + activeShift.upiSales).toFixed(2)}
                  </span>
                </div>
                <div className="bg-amber-50 p-3.5 rounded-[14px] border border-amber-200">
                  <span className="text-[10.5px] uppercase font-bold text-amber-800 block">Expected Drawer Cash</span>
                  <span className="text-lg font-black font-mono text-amber-950">
                    {currency}{expectedCash.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#E9E0D3] rounded-[18px] p-8 text-center space-y-2">
              <Clock className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="font-bold text-slate-800 text-sm">No Active Shift Currently Open</h3>
              <p className="text-xs text-[#77716C]">Click &quot;Open New Shift&quot; above to declare opening cash float.</p>
            </div>
          )}

          {/* Historical Shifts Table */}
          <div className="space-y-3">
            <h2 className="text-xs font-bold text-[#77716C] uppercase tracking-wider">
              Previous Shift Reconciliation History
            </h2>

            <div className="bg-white border border-[#E9E0D3] rounded-[18px] overflow-x-auto shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF3E6]/65 text-[#77716C] uppercase font-mono text-[10px] border-b border-[#E9E0D3]">
                  <tr>
                    <th className="p-3.5 pl-5">Shift ID</th>
                    <th className="p-3.5">Cashier</th>
                    <th className="p-3.5">Opened At</th>
                    <th className="p-3.5">Float</th>
                    <th className="p-3.5">Total Sales</th>
                    <th className="p-3.5">Counted Cash</th>
                    <th className="p-3.5">Variance</th>
                    <th className="p-3.5 pr-5 text-right">Z-Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9E0D3]/70">
                  {shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF3E6]/70 transition">
                      <td className="p-3.5 pl-5 font-bold font-mono text-[#24212C]">{s.shiftNumber}</td>
                      <td className="p-3.5 font-medium text-slate-700">{s.cashierName}</td>
                      <td className="p-3.5 text-[#77716C] font-mono text-[11px]">
                        {new Date(s.openedAt).toLocaleDateString()} {new Date(s.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="p-3.5 font-mono text-slate-600">{currency}{s.openingFloat.toFixed(2)}</td>
                      <td className="p-3.5 font-mono font-bold text-[#24212C]">{currency}{s.totalSales.toFixed(2)}</td>
                      <td className="p-3.5 font-mono text-slate-600">
                        {s.closingCashCounted !== undefined ? `${currency}${s.closingCashCounted.toFixed(2)}` : 'In Progress'}
                      </td>
                      <td className="p-3.5 font-mono">
                        {s.variance !== undefined ? (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              s.varianceType === 'BALANCED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : s.varianceType === 'OVER'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {s.variance >= 0 ? '+' : ''}{currency}{s.variance.toFixed(2)} ({s.varianceType})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3.5 pr-5 text-right">
                        <button
                          onClick={() => setClosedZReport(s)}
                          className="px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-[#25A56A] bg-[#F5EFE4] hover:bg-slate-200 rounded-lg transition"
                        >
                          View Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      {/* MID-SHIFT CASH MOVE MODAL */}
      {isCashMoveOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] shadow-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-extrabold text-sm text-[#24212C]">Record Mid-Shift Cash Move</h3>

            <form onSubmit={handleCashMove} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMoveType('PAY_OUT')}
                  className={`py-2 rounded-xl font-bold border transition ${
                    moveType === 'PAY_OUT'
                      ? 'bg-amber-600 text-white border-amber-600 shadow'
                      : 'bg-[#FAF3E6]/65 text-slate-600'
                  }`}
                >
                  Cash Out (Expense)
                </button>
                <button
                  type="button"
                  onClick={() => setMoveType('PAY_IN')}
                  className={`py-2 rounded-xl font-bold border transition ${
                    moveType === 'PAY_IN'
                      ? 'bg-[#25A56A] text-white border-teal-600 shadow'
                      : 'bg-[#FAF3E6]/65 text-slate-600'
                  }`}
                >
                  Cash In (Float Add)
                </button>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Amount ({currency})</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={moveAmount}
                  onChange={(e) => setMoveAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-mono font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Reason / Description</label>
                <input
                  type="text"
                  required
                  value={moveReason}
                  onChange={(e) => setMoveReason(e.target.value)}
                  placeholder="e.g. Tea / Snacks, Courier, Emergency"
                  className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsCashMoveOpen(false)}
                  className="flex-1 py-2 text-xs font-bold text-slate-600 bg-[#F5EFE4] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-[2] py-2 text-xs font-black text-white bg-[#25A56A] hover:bg-[#1B8754] rounded-xl shadow"
                >
                  Confirm Cash Move
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLOSE SHIFT BLIND COUNT MODAL */}
      {isCloseShiftOpen && activeShift && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] shadow-2xl max-w-md w-full p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div>
              <h3 className="font-extrabold text-sm text-[#24212C]">Close Shift & Blind Cash Count</h3>
              <p className="text-xs text-[#77716C] mt-0.5">
                Count the physical bills and coins in your drawer before system comparison.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
              <span className="font-bold text-[#77716C] uppercase tracking-wider text-[10px] block">
                Currency Denomination Counter
              </span>

              {['2000', '500', '200', '100', '50', '20', '10'].map((denom) => (
                <div key={denom} className="flex items-center justify-between gap-3">
                  <span className="font-bold font-mono text-slate-700 w-16">{currency}{denom} ×</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={denomCounts[denom] || ''}
                    onChange={(e) =>
                      setDenomCounts({ ...denomCounts, [denom]: parseInt(e.target.value) || 0 })
                    }
                    className="w-24 px-2.5 py-1 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-lg text-center font-mono font-bold"
                  />
                  <span className="font-mono text-[#77716C] w-20 text-right">
                    = {currency}{((denomCounts[denom] || 0) * parseInt(denom)).toFixed(2)}
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="font-bold text-slate-700 w-16">Coins:</span>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={denomCounts['coins'] || ''}
                  onChange={(e) =>
                    setDenomCounts({ ...denomCounts, coins: parseFloat(e.target.value) || 0 })
                  }
                  className="w-24 px-2.5 py-1 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-lg text-center font-mono font-bold"
                />
                <span className="font-mono text-[#77716C] w-20 text-right">
                  = {currency}{(denomCounts['coins'] || 0).toFixed(2)}
                </span>
              </div>

              {/* Summary Calculation */}
              <div className="p-3 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-[14px] space-y-1.5 text-xs mt-3">
                <div className="flex justify-between font-bold">
                  <span>Counted Cash:</span>
                  <span className="font-mono text-[#24212C]">{currency}{effectiveCounted.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#77716C]">
                  <span>Expected System Cash:</span>
                  <span className="font-mono">{currency}{expectedCash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-black pt-1 border-t border-[#E9E0D3]">
                  <span>Variance:</span>
                  <span
                    className={`font-mono ${
                      varianceType === 'BALANCED'
                        ? 'text-emerald-700'
                        : varianceType === 'OVER'
                        ? 'text-blue-700'
                        : 'text-red-700'
                    }`}
                  >
                    {variance >= 0 ? '+' : ''}{currency}{variance.toFixed(2)} ({varianceType})
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setIsCloseShiftOpen(false)}
                className="flex-1 py-2.5 text-xs font-bold text-slate-600 bg-[#F5EFE4] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCloseShift}
                className="flex-[2] py-2.5 text-xs font-black text-white bg-red-600 hover:bg-red-700 rounded-xl shadow"
              >
                Reconcile & Close Shift
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE Z-REPORT SUMMARY SLIP */}
      {closedZReport && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] shadow-2xl max-w-sm w-full p-6 space-y-4 font-mono text-[11px] leading-tight text-black">
            <div className="text-center border-b border-dashed border-black/40 pb-3">
              <h3 className="font-black text-base uppercase">OURSELL POS</h3>
              <p className="font-bold">SHIFT RECONCILIATION Z-REPORT</p>
              <p className="text-[10px] text-gray-600 mt-1">{closedZReport.shiftNumber}</p>
            </div>

            <div className="space-y-1 py-2 border-b border-dashed border-black/40 text-[10.5px]">
              <div className="flex justify-between">
                <span>CASHIER:</span>
                <strong>{closedZReport.cashierName}</strong>
              </div>
              <div className="flex justify-between">
                <span>OPENED:</span>
                <span>{new Date(closedZReport.openedAt).toLocaleTimeString()}</span>
              </div>
              {closedZReport.closedAt && (
                <div className="flex justify-between">
                  <span>CLOSED:</span>
                  <span>{new Date(closedZReport.closedAt).toLocaleTimeString()}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5 py-2 border-b border-dashed border-black/40">
              <div className="flex justify-between">
                <span>Opening Float:</span>
                <span>{currency}{closedZReport.openingFloat.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Cash Sales:</span>
                <span>+{currency}{closedZReport.cashSales.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pay-Ins:</span>
                <span>+{currency}{closedZReport.payIns.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pay-Outs:</span>
                <span>-{currency}{closedZReport.payOuts.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold border-t border-black/20 pt-1">
                <span>Expected Drawer:</span>
                <span>{currency}{(closedZReport.expectedCash || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Actual Counted:</span>
                <span>{currency}{(closedZReport.closingCashCounted || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-black text-xs border-t border-black pt-1">
                <span>VARIANCE:</span>
                <span>
                  {(closedZReport.variance || 0) >= 0 ? '+' : ''}
                  {currency}{(closedZReport.variance || 0).toFixed(2)} ({closedZReport.varianceType})
                </span>
              </div>
            </div>

            <div className="text-center pt-2">
              <p className="text-[9px] text-gray-500">End of Shift Audit Slip</p>
            </div>

            <div className="pt-2 flex gap-2 no-print">
              <button
                type="button"
                onClick={() => setClosedZReport(null)}
                className="flex-1 py-2 text-xs font-bold text-slate-600 bg-[#F5EFE4] rounded-xl"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 text-xs font-black text-white bg-[#25A56A] hover:bg-[#1B8754] rounded-xl shadow flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Print Slip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
