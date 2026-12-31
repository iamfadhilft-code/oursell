'use client';
import React, { useEffect, useState, useRef } from 'react';
import { usePosStore } from '@/store/usePosStore';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { usePlanAccess } from '@/hooks/usePlanAccess';
import { translations } from '@/lib/i18n';
import { PlanGateModal } from '@/components/pricing/PlanGateModal';
import { NotificationBellPopover } from '@/components/connect/NotificationBellPopover';
import { Wifi, WifiOff, Bell, User, ShieldCheck, Zap, Lock, RefreshCw, Cloud, ChevronDown, AlertCircle, CheckCircle2, X, Menu } from 'lucide-react';

export function PosHeader() {
  const {
    brandName,
    activeBrandId,
    activeCashier,
    isOnline,
    isNetworkConnected,
    isSyncing,
    pendingSyncCount,
    lastSyncAt,
    syncError,
    setOnlineStatus,
    syncNow,
    language,
    setLanguage,
    setMobileNavOpen,
  } = usePosStore();
  const { isAdmin, roleBadge } = useRoleAccess();
  const { planId, planName, checkLanguage } = usePlanAccess(activeBrandId);

  const t = translations[language];
  const [timeStr, setTimeStr] = useState<string>('');
  const [isLangGateOpen, setIsLangGateOpen] = useState(false);
  const [isSyncMenuOpen, setIsSyncMenuOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'warn' | 'info' } | null>(null);
  const syncMenuRef = useRef<HTMLDivElement>(null);

  // Close sync menu on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (syncMenuRef.current && !syncMenuRef.current.contains(e.target as Node)) {
        setIsSyncMenuOpen(false);
      }
    };
    if (isSyncMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isSyncMenuOpen]);

  const showToast = (text: string, type: 'success' | 'warn' | 'info' = 'info') => {
    setToastMsg({ text, type });
    setTimeout(() => {
      setToastMsg((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  const handleToggleOnlineOffline = async () => {
    if (isOnline) {
      const res = await setOnlineStatus(false);
      showToast(res.message || 'Switched to Offline Mode. All orders stored locally in IndexedDB.', 'warn');
    } else {
      const res = await setOnlineStatus(true);
      if (res.success) {
        showToast(res.message || 'Switched to Online Mode. Cloud sync active.', 'success');
      } else {
        showToast(res.message || 'Cannot switch to Online: No physical network detected.', 'warn');
      }
    }
  };

  const handleManualSync = async () => {
    if (isSyncing) return;
    const res = await syncNow();
    if (res.success) {
      showToast(res.message, 'success');
    } else {
      showToast(res.message, 'warn');
    }
  };

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleSelectLanguage = (targetLang: 'en' | 'ml' | 'ar') => {
    const langCheck = checkLanguage(targetLang);
    if (!langCheck.allowed) {
      setIsLangGateOpen(true);
      return;
    }
    setLanguage(targetLang);
  };

  const getPlanBadgeColor = () => {
    if (planId === 'enterprise') {
      return 'bg-purple-100 text-purple-800 border-purple-200';
    }
    if (planId === 'professional') {
      return 'bg-[#E9F8F0] text-[#25A56A] border-[#25A56A]/25';
    }
    return 'bg-[#F5EFE4] text-slate-700 border-[#E9E0D3]';
  };

  return (
    <>
      <header className="no-print h-14 bg-white/95 backdrop-blur-md border-b border-[#E9E0D3] px-3 sm:px-6 flex items-center justify-between gap-2 z-10 shrink-0 min-w-0">
        {/* Left: Mobile Menu Toggle, Brand, Outlet Info & Active Plan Badge */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open menu"
            className="md:hidden min-w-[44px] min-h-[44px] -ms-1 rounded-[11px] text-[#5B5550] hover:bg-[#FAF3E6] flex items-center justify-center shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="hidden sm:inline font-extrabold text-[#24212C] tracking-tight text-sm shrink-0">
            OURSELL
          </span>
          <span className="hidden sm:inline text-[#D6CCBD] font-light shrink-0">/</span>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-[#24212C] truncate max-w-[130px] sm:max-w-[200px]">
              {brandName || 'Workspace'}
            </span>
            <span className="hidden md:inline-block text-[10px] font-mono font-semibold bg-[#FAF3E6] text-[#77716C] px-2 py-0.5 rounded-md border border-[#E9E0D3] shrink-0">
              {activeBrandId}
            </span>
            {/* Active Subscription Plan Badge - Only visible to Store Admin */}
            {isAdmin && (
              <span
                className="hidden lg:flex text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-[#25A56A]/20 bg-[#E9F8F0] text-[#25A56A] items-center gap-1 shrink-0"
                title={`Active Plan: ${planName} (Admin)`}
              >
                <Zap className="w-2.5 h-2.5" />
                {planName}
              </span>
            )}
          </div>
        </div>

        {/* Right: Live Clock, Online Status, Language, Cashier */}
        <div className="flex items-center gap-1.5 sm:gap-3 lg:gap-4 text-xs shrink-0">
          {/* Live Clock */}
          <span className="hidden lg:inline font-mono text-[#77716C] font-medium tracking-wide">
            {timeStr}
          </span>

          {/* Online / Offline Status Badge & Quick Sync Menu */}
          <div className="relative" ref={syncMenuRef}>
            <div className="flex items-center">
              <button
                onClick={handleToggleOnlineOffline}
                title={
                  isOnline
                    ? 'Online mode active. Click to switch to Offline Mode'
                    : 'Offline mode active. Click to switch to Online Mode & Sync'
                }
                disabled={isSyncing}
                className={`px-2.5 py-1 rounded-l-full font-bold text-[11px] flex items-center gap-1.5 border transition ${
                  isSyncing
                    ? 'bg-[#E9F8F0] text-[#25A56A] border-[#25A56A]/25 hover:bg-[#D1F2E1]'
                    : isOnline
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                }`}
              >
                {isSyncing ? (
                  <>
                    <RefreshCw className="w-3 h-3 text-[#25A56A] animate-spin" />
                    <span>Syncing{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : '...'}</span>
                  </>
                ) : isOnline ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <Wifi className="w-3 h-3 text-emerald-600" />
                    <span>{t.online}</span>
                    {pendingSyncCount > 0 && (
                      <span className="ml-0.5 bg-emerald-200/80 text-emerald-800 text-[10px] font-mono px-1 rounded-full">
                        {pendingSyncCount}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    <WifiOff className="w-3 h-3 text-amber-600" />
                    <span>{t.offline}</span>
                    {pendingSyncCount > 0 && (
                      <span className="ml-0.5 bg-amber-200 text-amber-900 text-[10px] font-mono px-1.5 rounded-full font-extrabold">
                        {pendingSyncCount}
                      </span>
                    )}
                  </>
                )}
              </button>

              {/* Popover toggle chevron */}
              <button
                onClick={() => setIsSyncMenuOpen(!isSyncMenuOpen)}
                title="View Cloud Sync & Connection Details"
                className={`px-1.5 py-1 rounded-r-full font-bold text-[11px] flex items-center border-y border-r transition ${
                  isOnline
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <ChevronDown className={`w-3 h-3 transition-transform ${isSyncMenuOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {/* Dropdown Popover */}
            {isSyncMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-[14px] shadow-xl border border-[#E9E0D3] p-4 z-50 text-slate-800 space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-[#E9E0D3]/70">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-[#25A56A]" />
                    <span className="font-extrabold text-xs text-[#24212C]">Network & Cloud Sync</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      isOnline ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isOnline ? 'Online' : 'Offline'}
                  </span>
                </div>

                {/* Connection Status Items */}
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#77716C]">Wi-Fi / Internet:</span>
                    <span className="font-semibold flex items-center gap-1">
                      {isNetworkConnected ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                          <span className="text-emerald-700">Connected</span>
                        </>
                      ) : (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
                          <span className="text-amber-700">Disconnected</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#77716C]">Local Queue (IndexedDB):</span>
                    <span className="font-mono font-bold text-[#24212C]">
                      {pendingSyncCount} pending
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#77716C]">Last Synced:</span>
                    <span className="font-mono text-slate-600">
                      {lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString() : 'Never'}
                    </span>
                  </div>

                  {syncError && (
                    <div className="p-2 bg-amber-50 rounded-lg text-amber-800 text-[10px] flex items-center gap-1.5 border border-amber-200">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="truncate">{syncError}</span>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="pt-2 border-t border-[#E9E0D3]/70 flex flex-col gap-2">
                  <button
                    onClick={handleManualSync}
                    disabled={isSyncing || !isNetworkConnected}
                    className="w-full py-1.5 px-3 bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Synchronizing...' : 'Sync Pending to Cloud'}</span>
                  </button>

                  <button
                    onClick={handleToggleOnlineOffline}
                    className={`w-full py-1.5 px-3 rounded-xl text-xs font-bold transition border flex items-center justify-center gap-1.5 ${
                      isOnline
                        ? 'bg-[#F5EFE4] hover:bg-slate-200 text-slate-700 border-[#E9E0D3]'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {isOnline ? (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                        <span>Switch to Offline Mode</span>
                      </>
                    ) : (
                      <>
                        <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Switch to Online Mode</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Language selector chips */}
          <div className="hidden md:flex bg-[#FAF3E6] p-0.5 rounded-[10px] border border-[#E9E0D3] items-center">
            <button
              onClick={() => handleSelectLanguage('en')}
              className={`px-2 py-0.5 rounded-[7px] text-[10px] font-bold transition ${
                language === 'en' ? 'bg-white text-[#25A56A] shadow-[0_1px_4px_rgba(20,35,60,0.06)]' : 'text-[#77716C]'
              }`}
            >
              EN
            </button>
            <button
              onClick={() => handleSelectLanguage('ml')}
              className={`px-2 py-0.5 rounded-[7px] text-[10px] font-bold transition flex items-center gap-1 ${
                language === 'ml' ? 'bg-white text-[#25A56A] shadow-[0_1px_4px_rgba(20,35,60,0.06)]' : 'text-[#77716C]'
              }`}
            >
              മലയാളം
              {planId === 'starter' && <Lock className="w-2 h-2 text-[#98A2B3]" />}
            </button>
            <button
              onClick={() => handleSelectLanguage('ar')}
              className={`px-2 py-0.5 rounded-[7px] text-[10px] font-bold transition flex items-center gap-1 ${
                language === 'ar' ? 'bg-white text-[#25A56A] shadow-[0_1px_4px_rgba(20,35,60,0.06)]' : 'text-[#77716C]'
              }`}
            >
              العربية
              {planId === 'starter' && <Lock className="w-2 h-2 text-[#98A2B3]" />}
            </button>
          </div>

          {/* Notification Bell */}
          <NotificationBellPopover />

          <div className="hidden sm:block w-[1px] h-5 bg-slate-200" />

          {/* Cashier / Role Badge */}
          <div className="flex items-center gap-2">
            <div
              className={`w-7 h-7 sm:w-6 sm:h-6 rounded-full flex items-center justify-center font-bold text-[10px] ${
                isAdmin ? 'bg-[#24212C] text-white' : 'bg-[#E9F8F0] text-[#25A56A]'
              }`}
            >
              {isAdmin ? <ShieldCheck className="w-3.5 h-3.5 text-[#FFD84D]" /> : <User className="w-3.5 h-3.5" />}
            </div>
            <div className="hidden sm:block">
              <span className="font-bold text-[#24212C] block text-[11px] leading-tight">
                {activeCashier.name}
              </span>
              <span
                className={`text-[9px] block uppercase font-mono font-bold leading-none mt-0.5 ${
                  isAdmin ? 'text-[#6941E8]' : 'text-[#25A56A]'
                }`}
              >
                {roleBadge}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Connection & Sync Status Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed top-16 end-6 z-50 px-4 py-2.5 rounded-[14px] text-xs font-bold shadow-[0_12px_32px_rgba(20,35,60,0.14)] border flex items-center gap-2.5 transition-all animate-in fade-in slide-in-from-top-2 duration-200 ${
            toastMsg.type === 'success'
              ? 'bg-white text-[#167A4B] border-[#25A56A]/35'
              : toastMsg.type === 'warn'
              ? 'bg-[#FFF8ED] text-[#8F6800] border-[#FFD84D]'
              : 'bg-white text-[#24212C] border-[#E9E0D3]'
          }`}
        >
          {toastMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#25A56A] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-[#D99B00] shrink-0" />
          )}
          <span>{toastMsg.text}</span>
          <button
            onClick={() => setToastMsg(null)}
            className="ms-2 text-[#77716C] hover:text-[#24212C] p-0.5 rounded transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <PlanGateModal
        isOpen={isLangGateOpen}
        onClose={() => setIsLangGateOpen(false)}
        title="Malayalam & Arabic Language Access"
        description="Multi-lingual interface support (Malayalam and Arabic with RTL layout) is enabled on the Professional and Enterprise subscription plans."
        requiredPlan="Professional"
        currentPlan={planName}
      />
    </>
  );
}
