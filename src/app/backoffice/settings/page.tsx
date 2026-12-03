'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePosStore } from '@/store/usePosStore';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { Language } from '@/types/pos';
import {
  Settings,
  Store,
  Printer,
  Globe,
  DollarSign,
  FileText,
  CheckCircle2,
  Lock,
  ArrowRight,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';

export default function SettingsPage() {
  const {
    brandName,
    activeBrandId,
    currency,
    language,
    setLanguage,
  } = usePosStore();
  const { isAdmin, canManageSettings } = useRoleAccess();

  const [storeName, setStoreName] = useState(brandName);
  const [storeCurrency, setStoreCurrency] = useState(currency);
  const [paperSize, setPaperSize] = useState<'80mm' | '58mm'>('80mm');
  const [gstin, setGstin] = useState('29ABCDE1234F1Z5');
  const [address, setAddress] = useState('102 Brigade Road, Commercial Hub, Bangalore');
  const [paymentMode, setPaymentMode] = useState<'BEFORE_PAY' | 'AFTER_PAY'>('AFTER_PAY');
  const [liveCartMessage, setLiveCartMessage] = useState('Please wait a few minutes while your order is prepared.');
  const [pickMessage, setPickMessage] = useState('Your order will be ready for collection. Please come after approximately 30 minutes.');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    fetch('/api/pos/customization', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (data?.success && data?.settings) {
          setPaymentMode(data.settings.paymentMode === 'BEFORE_PAY' ? 'BEFORE_PAY' : 'AFTER_PAY');
          if (data.settings.liveCartMessage) setLiveCartMessage(data.settings.liveCartMessage);
          if (data.settings.pickMessage) setPickMessage(data.settings.pickMessage);
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) {
      alert('Restricted: Only Store Administrators can save store settings.');
      return;
    }
    usePosStore.setState({
      brandName: storeName,
      currency: storeCurrency,
    });
    await fetch('/api/pos/customization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_SETTINGS',
        settings: {
          paymentMode,
          liveCartMessage,
          pickMessage,
        },
      }),
    }).catch(() => {});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  if (!canManageSettings) {
    return (
      <div className="flex h-screen w-full bg-[#F8FAFC] text-slate-800 font-sans overflow-hidden select-none">
        <PosSidebar />
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <PosHeader />
          <main className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 shadow-sm text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Access Restricted to Administrators</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                You are currently logged in with <strong className="text-slate-700">Store Staff permissions</strong>. Store hardware configuration, tax identifiers, and system parameters are restricted to Store Administrators.
              </p>
              <div className="pt-2">
                <Link
                  href="/pos/register"
                  className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition shadow-xs"
                >
                  <span>Return to POS Billing Register</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-[#F8FAFC] text-slate-800 font-sans overflow-hidden select-none">
      <PosSidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <PosHeader />

        <main className="flex-1 overflow-y-auto p-3 sm:p-6 pb-24 md:pb-6 space-y-6 max-w-4xl">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900">Staff Management &amp; Module Permissions</h2>
                <p className="text-xs text-slate-500">
                  Manage staff accounts and enable or disable individual POS &amp; backoffice module permissions.
                </p>
              </div>
            </div>
            <Link
              href="/backoffice/staff"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition shadow-xs"
            >
              <span>Manage Staff Permissions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <Settings className="w-6 h-6 text-teal-600" />
              <h1 className="text-xl font-black text-slate-900 tracking-tight">
                Store Settings & Hardware Configuration
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize receipt layout, currency symbols, multi-lingual interface and tax compliance details.
            </p>
          </div>

          {savedNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-2xl text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Settings updated successfully!</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-5 text-xs">
            {/* Store Information */}
            <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Store className="w-4 h-4 text-teal-600" />
                <h3 className="font-extrabold text-sm text-slate-900">Store Identity</h3>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Store Display Name</label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Brand ID (Sandboxed)</label>
                  <input
                    type="text"
                    disabled
                    value={activeBrandId}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-mono text-slate-500 font-bold"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">GSTIN / Tax ID</label>
                  <input
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Currency Symbol</label>
                  <select
                    value={storeCurrency}
                    onChange={(e) => setStoreCurrency(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono"
                  >
                    <option value="₹">₹ (INR - Indian Rupee)</option>
                    <option value="$">$ (USD / CAD - Dollar)</option>
                    <option value="AED">AED (UAE Dirham)</option>
                    <option value="SAR">SAR (Saudi Riyal)</option>
                    <option value="£">£ (GBP - Pound)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Outlet Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {/* Order Payment Mode (Before Pay / After Pay) */}
            <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <CreditCard className="w-4 h-4 text-teal-600" />
                <h3 className="font-extrabold text-sm text-slate-900">
                  Customer Order Payment Mode (Before Pay / After Pay)
                </h3>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMode('BEFORE_PAY')}
                  className={`p-4 rounded-2xl border text-left transition ${
                    paymentMode === 'BEFORE_PAY'
                      ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-500 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="font-extrabold text-xs text-slate-900 block">Before Pay</span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Order enters Pay Order first. Moves to Orders only after payment is settled.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('AFTER_PAY')}
                  className={`p-4 rounded-2xl border text-left transition ${
                    paymentMode === 'AFTER_PAY'
                      ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-500 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="font-extrabold text-xs text-slate-900 block">After Pay</span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Order enters Orders immediately for preparation, then moves to Pay Order for settlement.
                  </span>
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Live Cart Fulfilment Message</label>
                  <input
                    type="text"
                    value={liveCartMessage}
                    onChange={(e) => setLiveCartMessage(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Pick Fulfilment Message</label>
                  <input
                    type="text"
                    value={pickMessage}
                    onChange={(e) => setPickMessage(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
            </div>

            {/* Language & RTL Settings */}
            <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Globe className="w-4 h-4 text-teal-600" />
                <h3 className="font-extrabold text-sm text-slate-900">Interface Language</h3>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                {[
                  { id: 'en', label: 'English', sub: 'Default Left-to-Right' },
                  { id: 'ml', label: 'മലയാളം (Malayalam)', sub: 'South Indian Regional' },
                  { id: 'ar', label: 'العربية (Arabic)', sub: 'Full RTL Right-to-Left' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLanguage(item.id as Language)}
                    className={`p-4 rounded-2xl border text-left transition ${
                      language === item.id
                        ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-500 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="font-extrabold text-xs text-slate-900 block">{item.label}</span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">{item.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Receipt & Printer Hardware Settings */}
            <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Printer className="w-4 h-4 text-teal-600" />
                <h3 className="font-extrabold text-sm text-slate-900">Thermal Receipt Printing</h3>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaperSize('80mm')}
                  className={`p-4 rounded-2xl border text-left transition ${
                    paperSize === '80mm'
                      ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-500 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="font-extrabold text-xs text-slate-900 block">80mm Thermal Roll</span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Standard high-density retail receipt</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaperSize('58mm')}
                  className={`p-4 rounded-2xl border text-left transition ${
                    paperSize === '58mm'
                      ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-500 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="font-extrabold text-xs text-slate-900 block">58mm Handheld Roll</span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Compact mobile / Bluetooth printer format</span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white font-black text-xs rounded-2xl shadow-md shadow-teal-600/20 transition"
            >
              Save Configuration
            </button>
          </form>
        </main>
      </div>
    </div>
  );
}
