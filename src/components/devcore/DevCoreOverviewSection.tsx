'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import { StoreKpiGrid, AnimatedNumber } from './DevCoreStatCards';
import {
  Plus,
  Search,
  ArrowUpRight,
  TrendingUp,
  CreditCard,
  HardDrive,
  Inbox,
  Activity,
  ShieldCheck,
  Store,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Info,
  Sparkles,
  Layers,
} from 'lucide-react';

export function DevCoreOverviewSection() {
  const {
    telemetry,
    activeAccounts,
    applications,
    subscriptions,
    storageQuotas,
    auditLogs,
    inboxMessages,
    setActiveTab,
    openCreateStoreModal,
    theme,
  } = useDevCoreStore();

  const [greeting, setGreeting] = useState('Good morning');
  const [searchActivity, setSearchActivity] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'INFO' | 'WARNING' | 'CRITICAL'>('ALL');

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting('Good morning');
    else if (hour < 17) setGreeting('Good afternoon');
    else setGreeting('Good evening');
  }, []);

  const isDark = theme === 'dark';

  const activeCount = useMemo(
    () => activeAccounts.filter((b) => b.status === 'ACTIVE').length,
    [activeAccounts]
  );
  const suspendedCount = useMemo(
    () => activeAccounts.filter((b) => b.status === 'SUSPENDED').length,
    [activeAccounts]
  );
  const pendingApps = useMemo(
    () => applications.filter((a) => a.status === 'PENDING'),
    [applications]
  );

  // Real MRR calculation from active/trial subscriptions
  const monthlyRecurringRevenue = useMemo(() => {
    return subscriptions
      .filter((s) => s.status === 'ACTIVE' || s.status === 'TRIAL')
      .reduce((sum, s) => {
        const amt = Number(s.amount) || 0;
        return sum + (s.billingCycle === 'ANNUAL' ? amt / 12 : amt);
      }, 0);
  }, [subscriptions]);

  const totalStorageUsedMb = useMemo(
    () => storageQuotas.reduce((sum, s) => sum + (s.storageUsedMb || 0), 0),
    [storageQuotas]
  );
  const totalStorageLimitMb = useMemo(
    () => storageQuotas.reduce((sum, s) => sum + (s.storageLimitMb || 0), 0),
    [storageQuotas]
  );

  // Plan tier distribution from real activeAccounts
  const planBreakdown = useMemo(() => {
    const total = activeAccounts.length || 1;
    const enterprise = activeAccounts.filter((b) => b.planTier === 'Enterprise').length;
    const professional = activeAccounts.filter((b) => b.planTier === 'Professional').length;
    const starter = activeAccounts.filter(
      (b) => b.planTier !== 'Enterprise' && b.planTier !== 'Professional'
    ).length;

    return [
      {
        name: 'Enterprise',
        count: enterprise,
        pct: Math.round((enterprise / total) * 100),
        barColor: 'bg-indigo-500',
        badgeColor: isDark
          ? 'bg-indigo-500/15 text-indigo-300'
          : 'bg-indigo-50 text-indigo-700',
      },
      {
        name: 'Professional',
        count: professional,
        pct: Math.round((professional / total) * 100),
        barColor: 'bg-[#1769E8]',
        badgeColor: isDark
          ? 'bg-[#1769E8]/20 text-blue-300'
          : 'bg-[#EEF5FF] text-[#1769E8]',
      },
      {
        name: 'Starter',
        count: starter,
        pct: Math.round((starter / total) * 100),
        barColor: 'bg-slate-400',
        badgeColor: isDark
          ? 'bg-slate-800 text-slate-300'
          : 'bg-slate-100 text-slate-700',
      },
    ];
  }, [activeAccounts, isDark]);

  // Real audit logs filtered
  const filteredLogs = useMemo(() => {
    const q = searchActivity.trim().toLowerCase();
    return auditLogs
      .filter((log) => {
        if (severityFilter !== 'ALL' && log.severity !== severityFilter) return false;
        if (!q) return true;
        return (
          log.action?.toLowerCase().includes(q) ||
          log.actor?.toLowerCase().includes(q) ||
          log.details?.toLowerCase().includes(q) ||
          log.targetEntity?.toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [auditLogs, searchActivity, severityFilter]);

  const unreadTickets = useMemo(
    () => inboxMessages.filter((m) => m.status === 'UNREAD'),
    [inboxMessages]
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. HERO GREETING & COMMAND HEADER */}
      <div
        className={`relative overflow-hidden rounded-3xl border p-6 sm:p-7 transition-colors ${
          isDark
            ? 'bg-gradient-to-br from-[#0F172A] via-[#0F172A] to-[#13203A] border-slate-800/90 shadow-saas-md'
            : 'bg-gradient-to-br from-white via-white to-[#EEF5FF]/70 border-slate-200/90 shadow-saas-sm'
        }`}
      >
        {/* Subtle decorative blue accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#1769E8]/10 blur-2xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 text-left">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#1769E8]/10 text-[#1769E8] dark:text-blue-300 text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1769E8] animate-pulse" />
              <span>Oursell DevCore Control Centre</span>
            </div>

            <h1
              className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                isDark ? 'text-white' : 'text-[#0B1220]'
              }`}
            >
              {greeting}, Dev Core
            </h1>

            <p
              className={`text-xs sm:text-sm font-medium max-w-2xl ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Monitor multi-tenant store health, review onboarding requests, and govern platform subscriptions in real time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {pendingApps.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('inbox')}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                  isDark
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                    : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                <span>{pendingApps.length} Pending Onboarding</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('active-accounts')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                isDark
                  ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 shadow-2xs'
              }`}
            >
              Manage Stores
            </button>

            <button
              type="button"
              onClick={() => openCreateStoreModal()}
              className="px-4 py-2.5 rounded-xl bg-[#1769E8] hover:bg-[#1358C7] active:scale-[0.98] text-white font-bold text-xs shadow-primary-glow flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Create Store</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. PRIMARY KPI STATISTICS CARDS */}
      <StoreKpiGrid
        totalStores={activeAccounts.length}
        activeStores={activeCount}
        suspendedStores={suspendedCount}
        pendingQueue={pendingApps.length}
        isDark={isDark}
        onCardClick={(card) => {
          if (card === 'queue') {
            setActiveTab('inbox');
          } else {
            setActiveTab('active-accounts');
          }
        }}
      />

      {/* 3. PLATFORM TELEMETRY STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition ${
            isDark
              ? 'bg-[#0F172A] border-slate-800/90'
              : 'bg-white border-slate-200/80 shadow-saas-xs'
          }`}
        >
          <div className="text-left">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Platform GMV
            </p>
            <p
              className={`text-xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-[#0B1220]'
              }`}
            >
              <AnimatedNumber value={telemetry.totalGmv || 0} prefix="$" decimals={0} />
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {telemetry.totalOrders || 0} total orders
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#1769E8]/10 text-[#1769E8] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div
          onClick={() => setActiveTab('subscription-management')}
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition cursor-pointer ${
            isDark
              ? 'bg-[#0F172A] border-slate-800/90 hover:border-slate-700'
              : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-saas-xs'
          }`}
        >
          <div className="text-left">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Estimated MRR
            </p>
            <p
              className={`text-xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-[#0B1220]'
              }`}
            >
              <AnimatedNumber value={monthlyRecurringRevenue} prefix="$" decimals={0} />
            </p>
            <p className="text-[11px] text-emerald-500 font-semibold mt-0.5">
              {telemetry.activeSubscriptionsCount || 0} active plans
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>

        <div
          onClick={() => setActiveTab('storage-management')}
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition cursor-pointer ${
            isDark
              ? 'bg-[#0F172A] border-slate-800/90 hover:border-slate-700'
              : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-saas-xs'
          }`}
        >
          <div className="text-left">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Storage Footprint
            </p>
            <p
              className={`text-xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-[#0B1220]'
              }`}
            >
              <AnimatedNumber value={totalStorageUsedMb} suffix=" MB" decimals={1} />
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              of {totalStorageLimitMb.toLocaleString()} MB allocated
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
        </div>

        <div
          onClick={() => setActiveTab('inbox')}
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition cursor-pointer ${
            isDark
              ? 'bg-[#0F172A] border-slate-800/90 hover:border-slate-700'
              : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-saas-xs'
          }`}
        >
          <div className="text-left">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Support Inbox
            </p>
            <p
              className={`text-xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-[#0B1220]'
              }`}
            >
              <AnimatedNumber value={unreadTickets.length} />
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {inboxMessages.length} total threads
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
            <Inbox className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 4. MAIN OPERATIONS & ANALYTICS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT (7 COLS): Real Audit & Activity Stream */}
        <div
          className={`lg:col-span-7 rounded-2xl border overflow-hidden transition ${
            isDark
              ? 'bg-[#0F172A] border-slate-800/90 shadow-saas-sm'
              : 'bg-white border-slate-200/80 shadow-saas-sm'
          }`}
        >
          <div
            className={`px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDark ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <div className="flex items-center gap-2.5 text-left">
              <div className="w-8 h-8 rounded-lg bg-[#1769E8]/10 text-[#1769E8] flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h2
                  className={`text-sm font-extrabold ${
                    isDark ? 'text-white' : 'text-[#0B1220]'
                  }`}
                >
                  Recent Platform Activity
                </h2>
                <p className="text-[11px] text-slate-400">
                  Live Super Admin audit & tenant events
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={searchActivity}
                  onChange={(e) => setSearchActivity(e.target.value)}
                  placeholder="Filter logs..."
                  className={`pl-8 pr-3 py-1.5 rounded-xl text-xs outline-none border w-36 sm:w-44 transition ${
                    isDark
                      ? 'bg-[#0B1220] border-slate-800 text-white focus:border-[#1769E8]'
                      : 'bg-slate-50 border-slate-200 text-slate-800 focus:border-[#1769E8]'
                  }`}
                />
              </div>

              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as any)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold outline-none border cursor-pointer ${
                  isDark
                    ? 'bg-[#0B1220] border-slate-800 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="ALL">All</option>
                <option value="INFO">Info</option>
                <option value="WARNING">Warning</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredLogs.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-slate-400">
                No audit events match your current filter.
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className={`px-5 py-3.5 flex items-start justify-between gap-3 text-left transition ${
                    isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        log.severity === 'CRITICAL'
                          ? 'bg-rose-500/15 text-rose-500'
                          : log.severity === 'WARNING'
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-[#1769E8]/10 text-[#1769E8]'
                      }`}
                    >
                      {log.severity === 'CRITICAL' || log.severity === 'WARNING' ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : (
                        <Info className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs font-bold ${
                            isDark ? 'text-white' : 'text-[#0B1220]'
                          }`}
                        >
                          {log.action}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                          {log.actor}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                        {log.details}
                      </p>
                    </div>
                  </div>

                  <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                    {new Date(log.timestamp).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>

          <div
            className={`px-5 py-3 border-t flex items-center justify-between text-xs ${
              isDark ? 'border-slate-800 bg-[#0B1220]/40' : 'border-slate-100 bg-slate-50/60'
            }`}
          >
            <span className="text-slate-400 font-medium">
              Showing latest {filteredLogs.length} of {auditLogs.length} events
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('activity-logs')}
              className="text-xs font-bold text-[#1769E8] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>View Full Audit Logs</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* RIGHT (5 COLS): Plan Distribution & Onboarding Queue */}
        <div className="lg:col-span-5 space-y-6">
          {/* Plan Tier Distribution */}
          <div
            className={`p-5 rounded-2xl border text-left transition ${
              isDark
                ? 'bg-[#0F172A] border-slate-800/90 shadow-saas-sm'
                : 'bg-white border-slate-200/80 shadow-saas-sm'
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#1769E8]/10 text-[#1769E8] flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    className={`text-sm font-extrabold ${
                      isDark ? 'text-white' : 'text-[#0B1220]'
                    }`}
                  >
                    Plan Tier Distribution
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Across {activeAccounts.length} registered stores
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('subscription-management')}
                className="text-xs font-bold text-[#1769E8] hover:underline cursor-pointer"
              >
                Plans
              </button>
            </div>

            <div className="space-y-3.5">
              {planBreakdown.map((tier) => (
                <div key={tier.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${tier.badgeColor}`}
                    >
                      {tier.name}
                    </span>
                    <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
                      {tier.count} stores ({tier.pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${tier.pct}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${tier.barColor}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Onboarding Queue Preview */}
          <div
            className={`p-5 rounded-2xl border text-left transition ${
              isDark
                ? 'bg-[#0F172A] border-slate-800/90 shadow-saas-sm'
                : 'bg-white border-slate-200/80 shadow-saas-sm'
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    className={`text-sm font-extrabold ${
                      isDark ? 'text-white' : 'text-[#0B1220]'
                    }`}
                  >
                    Onboarding Queue
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {pendingApps.length} pending store applications
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('active-accounts')}
                className="text-xs font-bold text-[#1769E8] hover:underline cursor-pointer"
              >
                Open Accounts
              </button>
            </div>

            {pendingApps.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>All store onboarding applications have been reviewed.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingApps.slice(0, 3).map((app) => (
                  <div
                    key={app.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      isDark
                        ? 'bg-[#0B1220]/70 border-slate-800'
                        : 'bg-slate-50/80 border-slate-200/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#1769E8]/10 text-[#1769E8] flex items-center justify-center shrink-0">
                        <Store className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            isDark ? 'text-white' : 'text-[#0B1220]'
                          }`}
                        >
                          {app.brandName}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {app.ownerName} • /{app.requestedUsername}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('inbox')}
                      className="px-3 py-1.5 rounded-lg bg-[#1769E8] hover:bg-[#1358C7] text-white text-[11px] font-bold transition shrink-0 cursor-pointer"
                    >
                      Review
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
