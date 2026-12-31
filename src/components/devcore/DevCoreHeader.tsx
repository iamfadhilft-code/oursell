'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import { DevCoreTab } from '@/types/devcore';
import {
  Menu,
  Search,
  Bell,
  Info,
  ChevronDown,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  LogOut,
  ExternalLink,
  Store,
  Inbox,
  X,
  Command,
  ArrowRight,
  Clock,
} from 'lucide-react';
import Link from 'next/link';

interface DevCoreHeaderProps {
  onOpenMobileMenu: () => void;
}

export function DevCoreHeader({ onOpenMobileMenu }: DevCoreHeaderProps) {
  const {
    activeTab,
    setActiveTab,
    telemetry,
    activeAccounts,
    applications,
    inboxMessages,
    loadAllData,
    isLoading,
    actionNotice,
    theme,
    logout,
  } = useDevCoreStore();

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showInfoModal, setShowInfoModal] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const isDark = theme === 'dark';

  const totalInboxNotifications =
    (telemetry.pendingApplicationsCount || 0) + (telemetry.unreadTicketsCount || 0);

  const navTabs: Array<{ id: DevCoreTab; label: string; badge?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'inbox', label: 'Inbox', badge: totalInboxNotifications },
    { id: 'active-accounts', label: 'Accounts' },
    { id: 'permissions', label: 'Permissions' },
    { id: 'user-management', label: 'Users' },
    { id: 'subscription-management', label: 'Subscriptions' },
    { id: 'storage-management', label: 'Storage' },
    { id: 'activity-logs', label: 'Logs' },
    { id: 'system-settings', label: 'Settings' },
  ];

  // Keyboard shortcut Ctrl+K / Cmd+K for Global Search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(true);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsProfileMenuOpen(false);
        setIsNotifOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (isSearchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setSearchQuery('');
    }
  }, [isSearchOpen]);

  // Close popovers on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Global search results across tabs, stores, applications & tickets
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedTabs = navTabs
      .filter((t) => !q || t.label.toLowerCase().includes(q))
      .slice(0, 4);

    const matchedStores = q
      ? activeAccounts
          .filter(
            (s) =>
              s.brandName?.toLowerCase().includes(q) ||
              s.brandId?.toLowerCase().includes(q) ||
              s.ownerName?.toLowerCase().includes(q) ||
              s.email?.toLowerCase().includes(q)
          )
          .slice(0, 5)
      : activeAccounts.slice(0, 3);

    const matchedApps = q
      ? applications
          .filter(
            (a) =>
              a.status === 'PENDING' &&
              (a.brandName?.toLowerCase().includes(q) ||
                a.ownerName?.toLowerCase().includes(q))
          )
          .slice(0, 3)
      : [];

    const matchedTickets = q
      ? inboxMessages
          .filter(
            (m) =>
              m.subject?.toLowerCase().includes(q) ||
              m.storeName?.toLowerCase().includes(q)
          )
          .slice(0, 3)
      : [];

    return { matchedTabs, matchedStores, matchedApps, matchedTickets };
  }, [searchQuery, activeAccounts, applications, inboxMessages]);

  const pendingApps = applications.filter((a) => a.status === 'PENDING').slice(0, 4);
  const unreadTickets = inboxMessages.filter((m) => m.status === 'UNREAD').slice(0, 4);

  return (
    <>
      <div className="sticky top-0 z-30 px-3 sm:px-6 pt-3">
        <header
          className={`max-w-[1600px] mx-auto rounded-[14px] border px-3 sm:px-4 py-2.5 transition-all duration-200 ${
            isDark
              ? 'bg-[#0F172A]/95 border-slate-800/90 shadow-saas-lg'
              : 'bg-white/95 border-[#E9E0D3] shadow-saas-md'
          } backdrop-blur-md`}
        >
          <div className="flex items-center justify-between gap-3">
            {/* LEFT: Mobile Menu & Brand Title */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onOpenMobileMenu}
                className={`lg:hidden min-w-[40px] min-h-[40px] rounded-xl border transition cursor-pointer flex items-center justify-center ${
                  isDark
                    ? 'bg-slate-800/70 border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'bg-[#FAF3E6] border-[#E9E0D3] text-slate-700 hover:bg-slate-100'
                }`}
                title="Open Navigation"
                aria-label="Open Navigation"
              >
                <Menu className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="flex lg:hidden items-center gap-2 cursor-pointer"
              >
                <img
                  src="/logo.png"
                  alt="OURSELL"
                  className="w-8 h-8 rounded-lg object-cover shadow-xs"
                />
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-sm font-black tracking-tight ${
                      isDark ? 'text-white' : 'text-[#24212C]'
                    }`}
                  >
                    Oursell
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-[#25A56A] text-white text-[9px] font-black uppercase tracking-wider">
                    CORE
                  </span>
                </div>
              </button>
            </div>

            {/* CENTER: Floating Pill Navigation */}
            <nav
              className={`hidden xl:flex items-center gap-0.5 p-1 rounded-xl border transition-colors ${
                isDark
                  ? 'bg-[#24212C]/80 border-slate-800'
                  : 'bg-[#F5EFE4] border-[#E9E0D3]'
              }`}
            >
              {navTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      isActive
                        ? 'bg-[#25A56A] text-white shadow-primary-glow'
                        : isDark
                        ? 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                        : 'text-slate-600 hover:text-[#24212C] hover:bg-white/80'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                          isActive
                            ? 'bg-white text-[#25A56A]'
                            : 'bg-[#25A56A] text-white'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* RIGHT: Global Search, Notifications, System Info, Refresh & Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Global Search Bar Trigger */}
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                title="Global Search (Ctrl+K)"
                className={`h-9 px-2.5 sm:px-3 rounded-xl border flex items-center gap-2 transition cursor-pointer ${
                  isDark
                    ? 'bg-[#24212C]/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    : 'bg-[#FAF3E6] border-[#E9E0D3] text-slate-500 hover:text-[#24212C] hover:border-slate-300'
                }`}
              >
                <Search className="w-3.5 h-3.5 stroke-[2.2]" />
                <span className="hidden md:inline text-xs font-medium">Search...</span>
                <kbd
                  className={`hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-slate-400'
                      : 'bg-white border-[#E9E0D3] text-slate-400'
                  }`}
                >
                  <Command className="w-2.5 h-2.5" />K
                </kbd>
              </button>

              {/* Notifications Dropdown */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setIsNotifOpen((p) => !p)}
                  title={`${totalInboxNotifications} notifications`}
                  className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    isDark
                      ? 'bg-[#24212C]/80 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                      : 'bg-[#FAF3E6] border-[#E9E0D3] text-slate-600 hover:text-[#24212C] hover:border-slate-300'
                  }`}
                >
                  <Bell className="w-4 h-4 stroke-[2.1]" />
                  {totalInboxNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#25A56A] text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-white dark:ring-[#0F172A]">
                      {totalInboxNotifications}
                    </span>
                  )}
                </button>

                {isNotifOpen && (
                  <div
                    className={`absolute right-0 mt-2.5 w-80 sm:w-96 rounded-[14px] border p-3 shadow-2xl z-50 animate-in fade-in-50 zoom-in-95 duration-150 ${
                      isDark
                        ? 'bg-[#0F172A] border-slate-800 text-slate-200'
                        : 'bg-white border-[#E9E0D3] text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between px-2 pb-2.5 border-b border-[#E9E0D3]/70 dark:border-slate-800">
                      <div>
                        <h4 className="text-xs font-extrabold">Notifications</h4>
                        <p className="text-[11px] text-slate-400">
                          {totalInboxNotifications} items requiring attention
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('inbox');
                          setIsNotifOpen(false);
                        }}
                        className="text-[11px] font-bold text-[#25A56A] hover:underline cursor-pointer"
                      >
                        Open Inbox
                      </button>
                    </div>

                    <div className="max-h-72 overflow-y-auto py-2 space-y-1.5">
                      {pendingApps.length === 0 && unreadTickets.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          All caught up. No pending alerts.
                        </div>
                      ) : (
                        <>
                          {pendingApps.map((app) => (
                            <button
                              key={app.id}
                              type="button"
                              onClick={() => {
                                setActiveTab('active-accounts');
                                setIsNotifOpen(false);
                              }}
                              className="w-full p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-start gap-2.5 text-left transition cursor-pointer"
                            >
                              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                                <Clock className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold truncate">
                                  New Store Request: {app.brandName}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {app.ownerName} • /{app.requestedUsername}
                                </p>
                              </div>
                            </button>
                          ))}

                          {unreadTickets.map((msg) => (
                            <button
                              key={msg.id}
                              type="button"
                              onClick={() => {
                                setActiveTab('inbox');
                                setIsNotifOpen(false);
                              }}
                              className="w-full p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-start gap-2.5 text-left transition cursor-pointer"
                            >
                              <div className="w-8 h-8 rounded-lg bg-[#25A56A]/15 text-[#25A56A] flex items-center justify-center shrink-0">
                                <Inbox className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold truncate">{msg.subject}</p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {msg.storeName} • {msg.priority}
                                </p>
                              </div>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* System Info Button */}
              <button
                type="button"
                onClick={() => setShowInfoModal(true)}
                title="Dev Core System Specifications"
                className={`hidden sm:flex w-9 h-9 rounded-xl border items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-[#24212C]/80 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                    : 'bg-[#FAF3E6] border-[#E9E0D3] text-slate-600 hover:text-[#24212C] hover:border-slate-300'
                }`}
              >
                <Info className="w-4 h-4 stroke-[2.1]" />
              </button>

              {/* Data Refresh Spinner */}
              <button
                type="button"
                onClick={() => loadAllData()}
                disabled={isLoading}
                title="Refresh Platform Datasets"
                className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-[#24212C]/80 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                    : 'bg-[#FAF3E6] border-[#E9E0D3] text-slate-600 hover:text-[#24212C] hover:border-slate-300'
                }`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#25A56A]' : ''}`}
                />
              </button>

              {/* Profile Pill (devcore Super Admin) */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                  className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl border transition cursor-pointer ${
                    isDark
                      ? 'bg-[#24212C]/80 border-slate-800 hover:border-slate-700'
                      : 'bg-[#FAF3E6] border-[#E9E0D3] hover:border-slate-300'
                  }`}
                >
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#25A56A] to-[#0B1220] text-white font-black text-[11px] flex items-center justify-center shadow-xs">
                    DC
                  </div>

                  <div className="hidden sm:block text-left leading-tight">
                    <div
                      className={`text-xs font-extrabold tracking-tight ${
                        isDark ? 'text-white' : 'text-[#24212C]'
                      }`}
                    >
                      Dev Core
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold">Super Admin</div>
                  </div>

                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 stroke-[2.3]" />
                </button>

                {/* Profile Dropdown Menu */}
                {isProfileMenuOpen && (
                  <div
                    className={`absolute right-0 mt-2.5 w-64 rounded-[14px] border p-2 shadow-2xl z-50 animate-in fade-in-50 zoom-in-95 duration-150 ${
                      isDark
                        ? 'bg-[#0F172A] border-slate-800 text-slate-200'
                        : 'bg-white border-[#E9E0D3] text-slate-800'
                    }`}
                  >
                    <div className="p-3 border-b border-[#E9E0D3]/70 dark:border-slate-800">
                      <p className="text-xs font-extrabold text-[#24212C] dark:text-white">
                        Dev Core Super Admin
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        devcore@oursell.internal
                      </p>
                      <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#E9F8F0] dark:bg-[#25A56A]/20 text-[#25A56A] dark:text-blue-300 text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Permanent System Account</span>
                      </div>
                    </div>

                    <div className="py-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('system-settings');
                          setIsProfileMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center justify-between cursor-pointer"
                      >
                        <span>System Settings</span>
                        <span className="text-[10px] text-slate-400 font-mono">v3.2</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('permissions');
                          setIsProfileMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center justify-between cursor-pointer"
                      >
                        <span>RBAC Matrix</span>
                        <span className="text-[10px] text-[#25A56A] font-bold">Root</span>
                      </button>

                      <Link
                        href="/"
                        target="_blank"
                        className="w-full px-3 py-2 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center justify-between"
                      >
                        <span>Open Customer POS</span>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      </Link>
                    </div>

                    <div className="pt-1 border-t border-[#E9E0D3]/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          logout();
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out Dev Core</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Action Notice Alert */}
        {actionNotice && (
          <div className="max-w-[1600px] mx-auto mt-2.5">
            <div
              className={`p-3 rounded-[14px] border flex items-center justify-between text-xs shadow-saas-sm animate-in slide-in-from-top-1 duration-200 ${
                actionNotice.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/80 dark:border-rose-500/40 dark:text-rose-200'
                  : actionNotice.type === 'info'
                  ? 'bg-[#E9F8F0] border-[#A8E5C6] text-[#156E44] dark:bg-blue-950/80 dark:border-blue-500/40 dark:text-blue-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/80 dark:border-emerald-500/40 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {actionNotice.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
                <span className="font-semibold">{actionNotice.message}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* GLOBAL SEARCH PALETTE MODAL */}
      {isSearchOpen && (
        <div
          className="fixed inset-0 bg-[#24212C]/60 backdrop-blur-xs z-50 flex items-start justify-center pt-20 p-4"
          onClick={() => setIsSearchOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl rounded-[14px] border shadow-2xl overflow-hidden animate-in fade-in-50 zoom-in-95 duration-150 ${
              isDark
                ? 'bg-[#0F172A] border-slate-800 text-white'
                : 'bg-white border-[#E9E0D3] text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E9E0D3]/70 dark:border-slate-800">
              <Search className="w-4 h-4 text-[#25A56A] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search stores, onboarding queue, inbox tickets, or sections..."
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setIsSearchOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-3 space-y-4">
              {searchResults.matchedTabs.length > 0 && (
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Navigation
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {searchResults.matchedTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setIsSearchOpen(false);
                        }}
                        className="px-3 py-2 rounded-xl text-left text-xs font-semibold hover:bg-[#E9F8F0] hover:text-[#25A56A] dark:hover:bg-[#25A56A]/20 flex items-center justify-between transition cursor-pointer"
                      >
                        <span>{tab.label}</span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-60" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedStores.length > 0 && (
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Registered Stores
                  </p>
                  <div className="space-y-1">
                    {searchResults.matchedStores.map((store) => (
                      <button
                        key={store.id}
                        type="button"
                        onClick={() => {
                          setActiveTab('active-accounts');
                          setIsSearchOpen(false);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between text-left transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-[#25A56A]/10 text-[#25A56A] flex items-center justify-center shrink-0">
                            <Store className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{store.brandName}</p>
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              /{store.brandId} • {store.ownerName}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            store.status === 'ACTIVE'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-rose-500/10 text-rose-500'
                          }`}
                        >
                          {store.status}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedApps.length > 0 && (
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Onboarding Queue
                  </p>
                  <div className="space-y-1">
                    {searchResults.matchedApps.map((app) => (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => {
                          setActiveTab('inbox');
                          setIsSearchOpen(false);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between text-left transition cursor-pointer"
                      >
                        <span className="text-xs font-bold">{app.brandName}</span>
                        <span className="text-[10px] font-bold text-amber-500">PENDING</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedTickets.length > 0 && (
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Inbox Tickets
                  </p>
                  <div className="space-y-1">
                    {searchResults.matchedTickets.map((msg) => (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => {
                          setActiveTab('inbox');
                          setIsSearchOpen(false);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between text-left transition cursor-pointer"
                      >
                        <span className="text-xs font-bold truncate">{msg.subject}</span>
                        <span className="text-[10px] text-slate-400">{msg.storeName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Info Modal */}
      {showInfoModal && (
        <div className="fixed inset-0 bg-[#24212C]/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-[18px] p-6 border shadow-2xl space-y-4 ${
              isDark
                ? 'bg-[#0F172A] border-slate-800 text-white'
                : 'bg-white border-[#E9E0D3] text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#25A56A] text-white flex items-center justify-center font-black text-sm shadow-primary-glow">
                  O
                </div>
                <div>
                  <h3 className="font-extrabold text-sm">OURSELL Control Centre</h3>
                  <p className="text-[11px] text-slate-400">System Architecture & Node Metadata</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-xs divide-y divide-[#E9E0D3]/70 dark:divide-slate-800 font-mono">
              <div className="pt-2 flex justify-between">
                <span className="text-slate-400">Environment</span>
                <span className="font-bold text-emerald-500">Production Enterprise</span>
              </div>
              <div className="pt-2 flex justify-between">
                <span className="text-slate-400">Database Engine</span>
                <span className="font-bold">Supabase + Dexie Sync</span>
              </div>
              <div className="pt-2 flex justify-between">
                <span className="text-slate-400">Super Admin User</span>
                <span className="font-bold">devcore (ID #1)</span>
              </div>
              <div className="pt-2 flex justify-between">
                <span className="text-slate-400">Cryptography</span>
                <span className="font-bold">SHA-256 + Salt (SubtleCrypto)</span>
              </div>
              <div className="pt-2 flex justify-between">
                <span className="text-slate-400">Active Stores</span>
                <span className="font-bold">{telemetry.totalStores} tenants</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowInfoModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#24212C] hover:bg-[#25A56A] text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
