'use client';

import React, { useState } from 'react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import { Brand } from '@/types/pos';
import { StoreKpiGrid } from './DevCoreStatCards';
import {
  Store,
  Search,
  Eye,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ArrowUpRight,
  X,
  Trash2,
  Plus,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import Link from 'next/link';

export function DevCoreAccountsSection() {
  const {
    activeAccounts,
    applications,
    storageQuotas,
    toggleStoreStatus,
    deleteStore,
    acceptApplication,
    rejectApplication,
    setActiveTab,
    openCreateStoreModal,
    setActionNotice,
    theme,
  } = useDevCoreStore();

  const isDark = theme === 'dark';

  const [activeSubTab, setActiveSubTab] = useState<'STORES' | 'APPLICATIONS'>('STORES');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [planFilter, setPlanFilter] = useState<'ALL' | 'Starter' | 'Professional' | 'Enterprise'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null);
  const [suspendingBrand, setSuspendingBrand] = useState<Brand | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [deletingBrand, setDeletingBrand] = useState<Brand | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const pendingApps = applications.filter((a) => a.status === 'PENDING');
  const activeCount = activeAccounts.filter((b) => b.status === 'ACTIVE').length;
  const suspendedCount = activeAccounts.filter((b) => b.status === 'SUSPENDED').length;

  const filteredBrands = activeAccounts.filter((b) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      b.brandName?.toLowerCase().includes(q) ||
      b.brandId?.toLowerCase().includes(q) ||
      b.ownerName?.toLowerCase().includes(q) ||
      b.email?.toLowerCase().includes(q);

    if (!matchesSearch) return false;
    if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
    if (planFilter !== 'ALL' && b.planTier !== planFilter) return false;
    return true;
  });

  const totalPages = Math.ceil(filteredBrands.length / pageSize) || 1;
  const paginatedBrands = filteredBrands.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleConfirmSuspend = async () => {
    if (!suspendingBrand) return;
    await toggleStoreStatus(suspendingBrand.brandId, suspendReason);
    setSuspendingBrand(null);
    setSuspendReason('');
  };

  const handleConfirmDelete = async () => {
    if (!deletingBrand || isDeleting) return;
    setIsDeleting(true);
    try {
      const target = deletingBrand;
      const res = await deleteStore(target.brandId);
      if (res.success) {
        setDeletingBrand(null);
        setActionNotice({
          message: `Store "${target.brandName}" (${target.brandId}) deleted permanently.`,
          type: 'success',
        });
      } else {
        setActionNotice({
          message: res.error || `Failed to delete store "${target.brandName}".`,
          type: 'error',
        });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleApproveApp = async (appId: string) => {
    await acceptApplication(appId);
  };

  const handleRejectApp = async (appId: string) => {
    const reason = prompt('Please enter rejection reason:');
    if (reason !== null) {
      await rejectApplication(appId, reason || undefined);
    }
  };

  const currentKpiFilter =
    activeSubTab === 'APPLICATIONS'
      ? 'QUEUE'
      : statusFilter === 'ACTIVE'
      ? 'ACTIVE'
      : statusFilter === 'SUSPENDED'
      ? 'SUSPENDED'
      : 'ALL';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. ANIMATED ENTERPRISE KPI SUMMARY CARDS */}
      <StoreKpiGrid
        totalStores={activeAccounts.length}
        activeStores={activeCount}
        suspendedStores={suspendedCount}
        pendingQueue={pendingApps.length}
        isDark={isDark}
        activeFilter={currentKpiFilter}
        onCardClick={(card) => {
          setCurrentPage(1);
          if (card === 'queue') {
            setActiveSubTab('APPLICATIONS');
          } else {
            setActiveSubTab('STORES');
            setStatusFilter(
              card === 'active' ? 'ACTIVE' : card === 'suspended' ? 'SUSPENDED' : 'ALL'
            );
          }
        }}
      />

      {/* 2. ACCOUNTS & ONBOARDING DATA CONTAINER */}
      <div
        className={`border rounded-2xl overflow-hidden transition-colors ${
          isDark
            ? 'bg-[#0F172A] border-slate-800/90 shadow-saas-sm'
            : 'bg-white border-slate-200/80 shadow-saas-sm'
        }`}
      >
        {/* Top Toolbar */}
        <div
          className={`px-5 py-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            isDark ? 'border-slate-800' : 'border-slate-200/80'
          }`}
        >
          {/* Sub-tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveSubTab('STORES')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                activeSubTab === 'STORES'
                  ? 'bg-[#1769E8] text-white shadow-primary-glow'
                  : isDark
                  ? 'bg-slate-800/80 text-slate-400 hover:text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-[#0B1220]'
              }`}
            >
              <span>Registered Stores</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                  activeSubTab === 'STORES'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {activeAccounts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('APPLICATIONS')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                activeSubTab === 'APPLICATIONS'
                  ? 'bg-[#1769E8] text-white shadow-primary-glow'
                  : isDark
                  ? 'bg-slate-800/80 text-slate-400 hover:text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-[#0B1220]'
              }`}
            >
              <span>Onboarding Queue</span>
              {pendingApps.length > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    activeSubTab === 'APPLICATIONS'
                      ? 'bg-white text-[#1769E8]'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {pendingApps.length}
                </span>
              )}
            </button>
          </div>

          {/* Search, Filters & Create Store CTA */}
          {activeSubTab === 'STORES' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:flex-initial min-w-[210px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search store, slug, owner..."
                  className={`w-full pl-9 pr-8 py-2 rounded-xl text-xs font-medium outline-none transition border ${
                    isDark
                      ? 'bg-[#0B1220] border-slate-800 text-white focus:border-[#1769E8]'
                      : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#1769E8] focus:bg-white'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as any);
                  setCurrentPage(1);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold outline-none border cursor-pointer ${
                  isDark
                    ? 'bg-[#0B1220] border-slate-800 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>

              <select
                value={planFilter}
                onChange={(e) => {
                  setPlanFilter(e.target.value as any);
                  setCurrentPage(1);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold outline-none border cursor-pointer ${
                  isDark
                    ? 'bg-[#0B1220] border-slate-800 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="ALL">All Plans</option>
                <option value="Starter">Starter</option>
                <option value="Professional">Professional</option>
                <option value="Enterprise">Enterprise</option>
              </select>

              <button
                type="button"
                onClick={() => openCreateStoreModal()}
                className="px-4 py-2 rounded-xl bg-[#1769E8] hover:bg-[#1358C7] active:scale-[0.98] text-white font-bold text-xs transition shadow-primary-glow flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Create Store</span>
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: REGISTERED STORES TABLE */}
        {activeSubTab === 'STORES' && (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[920px]">
                <thead>
                  <tr
                    className={`border-b text-[11px] font-bold uppercase tracking-wider ${
                      isDark
                        ? 'border-slate-800 bg-[#0B1220]/70 text-slate-400'
                        : 'border-slate-200/80 bg-slate-50/90 text-slate-500'
                    }`}
                  >
                    <th className="py-3.5 px-6">Store Name & Vertical</th>
                    <th className="py-3.5 px-5">Owner / Contact</th>
                    <th className="py-3.5 px-5">Store ID / Slug</th>
                    <th className="py-3.5 px-5">Plan Tier</th>
                    <th className="py-3.5 px-5">Storage Quota</th>
                    <th className="py-3.5 px-5">Registered</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                  {paginatedBrands.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-14 text-center text-slate-400">
                        <div className="flex flex-col items-center gap-2">
                          <Store className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                          <p className="font-semibold text-sm">
                            No store accounts match the current search and filters.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedBrands.map((brand) => {
                      const quota = storageQuotas.find((s) => s.storeId === brand.brandId);
                      const isSuspended = brand.status === 'SUSPENDED';
                      const usedMb = quota ? quota.storageUsedMb : 0;
                      const limitMb = quota ? quota.storageLimitMb : 100;
                      const quotaPct = Math.min(100, Math.round((usedMb / (limitMb || 100)) * 100));

                      return (
                        <tr
                          key={brand.id}
                          className={`group transition-colors duration-150 ${
                            isDark
                              ? 'hover:bg-[#1769E8]/[0.08]'
                              : 'hover:bg-[#EEF5FF]/55'
                          }`}
                        >
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1769E8] to-[#0B1220] text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                                <Store className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <span
                                  className={`font-bold block text-sm truncate ${
                                    isDark ? 'text-white' : 'text-[#0B1220]'
                                  }`}
                                >
                                  {brand.brandName}
                                </span>
                                <span className="text-[11px] font-medium text-slate-400">
                                  {brand.businessCategory || 'General'}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="py-4 px-5">
                            <span
                              className={`font-semibold block ${
                                isDark ? 'text-slate-200' : 'text-slate-800'
                              }`}
                            >
                              {brand.ownerName}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {brand.email}
                            </span>
                          </td>

                          <td className="py-4 px-5">
                            <span className="font-mono text-xs font-bold text-[#1769E8] dark:text-blue-400 block">
                              /{brand.brandId}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">
                              Node #{brand.id}
                            </span>
                          </td>

                          <td className="py-4 px-5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border ${
                                brand.planTier === 'Enterprise'
                                  ? 'bg-indigo-50 border-indigo-200/80 text-indigo-700 dark:bg-indigo-950/50 dark:border-indigo-500/30 dark:text-indigo-300'
                                  : brand.planTier === 'Professional'
                                  ? 'bg-[#EEF5FF] border-[#BDD7FF] text-[#1769E8] dark:bg-[#1769E8]/20 dark:border-[#1769E8]/30 dark:text-blue-300'
                                  : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {brand.planTier === 'Enterprise' && (
                                <Sparkles className="w-3 h-3" />
                              )}
                              {brand.planTier}
                            </span>
                          </td>

                          <td className="py-4 px-5">
                            <div className="w-32 space-y-1">
                              <div className="flex items-center justify-between font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                <span>{usedMb.toFixed(1)} MB</span>
                                <span className="text-[10px] text-slate-400">/ {limitMb}</span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  style={{ width: `${quotaPct}%` }}
                                  className={`h-full rounded-full ${
                                    quotaPct > 85
                                      ? 'bg-rose-500'
                                      : quotaPct > 65
                                      ? 'bg-amber-500'
                                      : 'bg-[#1769E8]'
                                  }`}
                                />
                              </div>
                            </div>
                          </td>

                          <td className="py-4 px-5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                            {new Date(brand.createdAt).toLocaleDateString([], {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </td>

                          <td className="py-4 px-5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                isSuspended
                                  ? 'bg-rose-50 border-rose-200/80 text-rose-700 dark:bg-rose-950/40 dark:border-rose-500/30 dark:text-rose-300'
                                  : 'bg-emerald-50 border-emerald-200/80 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-500/30 dark:text-emerald-300'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isSuspended ? 'bg-rose-500' : 'bg-emerald-500 animate-pulse'
                                }`}
                              />
                              <span>{isSuspended ? 'Suspended' : 'Active'}</span>
                            </span>
                          </td>

                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedBrand(brand)}
                                title="View Store Dossier"
                                className="relative group/btn p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-[#1769E8] transition cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                                <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 px-2 py-1 rounded-lg bg-[#0B1220] text-white text-[10px] font-bold whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity shadow-lg">
                                  Dossier
                                </span>
                              </button>

                              <Link
                                href={`/login/${brand.brandId}`}
                                target="_blank"
                                title="Open Store Terminal Register"
                                className="relative group/btn p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-[#1769E8] transition"
                              >
                                <ArrowUpRight className="w-4 h-4" />
                                <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 px-2 py-1 rounded-lg bg-[#0B1220] text-white text-[10px] font-bold whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity shadow-lg">
                                  Open POS
                                </span>
                              </Link>

                              <button
                                type="button"
                                onClick={() => {
                                  if (isSuspended) {
                                    toggleStoreStatus(brand.brandId);
                                  } else {
                                    setSuspendingBrand(brand);
                                  }
                                }}
                                title={isSuspended ? 'Reactivate Store' : 'Suspend Store Account'}
                                className={`relative group/btn p-2 rounded-xl transition cursor-pointer ${
                                  isSuspended
                                    ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                    : 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                }`}
                              >
                                {isSuspended ? (
                                  <CheckCircle2 className="w-4 h-4" />
                                ) : (
                                  <ShieldAlert className="w-4 h-4" />
                                )}
                                <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 px-2 py-1 rounded-lg bg-[#0B1220] text-white text-[10px] font-bold whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity shadow-lg">
                                  {isSuspended ? 'Reactivate' : 'Suspend'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setDeletingBrand(brand)}
                                title="Delete Store Permanently"
                                className="relative group/btn p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 px-2 py-1 rounded-lg bg-[#0B1220] text-white text-[10px] font-bold whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity shadow-lg">
                                  Delete
                                </span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar */}
            <div
              className={`px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 ${
                isDark
                  ? 'border-slate-800 bg-[#0B1220]/50'
                  : 'border-slate-200/80 bg-slate-50/70'
              }`}
            >
              <span className="font-medium">
                Showing {filteredBrands.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–
                {Math.min(filteredBrands.length, currentPage * pageSize)} of{' '}
                {filteredBrands.length} stores
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => p - 1)}
                  className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 px-2">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => p + 1)}
                  className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ONBOARDING APPLICATIONS QUEUE */}
        {activeSubTab === 'APPLICATIONS' && (
          <div>
            <div
              className={`px-6 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                isDark
                  ? 'border-slate-800 bg-[#0B1220]/50'
                  : 'border-slate-200/80 bg-slate-50/70'
              }`}
            >
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-[#1769E8]" />
                <span className="font-bold text-[#0B1220] dark:text-white">
                  Shop Onboarding Applications Queue
                </span>
                <span className="text-slate-400">({pendingApps.length} pending review)</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('inbox')}
                className="px-3.5 py-2 rounded-xl bg-[#1769E8] hover:bg-[#1358C7] text-white font-bold text-xs transition shadow-primary-glow flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <span>Open in Dev Core Inbox</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead>
                  <tr
                    className={`border-b text-[11px] font-bold uppercase tracking-wider ${
                      isDark
                        ? 'border-slate-800 bg-[#0B1220]/70 text-slate-400'
                        : 'border-slate-200/80 bg-slate-50/90 text-slate-500'
                    }`}
                  >
                    <th className="py-3.5 px-6">Brand Name</th>
                    <th className="py-3.5 px-5">Applicant Contact</th>
                    <th className="py-3.5 px-5">Requested Slug</th>
                    <th className="py-3.5 px-5">Category</th>
                    <th className="py-3.5 px-5">Applied Date</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                  {pendingApps.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        No onboarding applications awaiting review.
                      </td>
                    </tr>
                  ) : (
                    pendingApps.map((app) => (
                      <tr
                        key={app.id}
                        className={`transition ${
                          isDark ? 'hover:bg-[#1769E8]/[0.08]' : 'hover:bg-[#EEF5FF]/55'
                        }`}
                      >
                        <td className="py-4 px-6 font-bold text-[#0B1220] dark:text-white">
                          {app.brandName}
                        </td>
                        <td className="py-4 px-5">
                          <span className="block font-semibold text-slate-800 dark:text-slate-200">
                            {app.ownerName}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">{app.email}</span>
                        </td>
                        <td className="py-4 px-5 font-mono text-xs font-bold text-[#1769E8]">
                          /{app.requestedUsername}
                        </td>
                        <td className="py-4 px-5">
                          <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                            {app.businessCategory || 'Standard'}
                          </span>
                        </td>
                        <td className="py-4 px-5 font-mono text-[11px] text-slate-400">
                          {new Date(app.appliedAt).toLocaleDateString()}
                        </td>
                        <td className="py-4 px-5">
                          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-700 dark:bg-amber-950/40 dark:border-amber-500/30 dark:text-amber-300 text-[10px] font-bold">
                            PENDING
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleApproveApp(app.id)}
                              className="px-3 py-1.5 bg-[#1769E8] hover:bg-[#1358C7] text-white font-bold text-[10px] uppercase rounded-lg transition cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectApp(app.id)}
                              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300 font-bold text-[10px] uppercase rounded-lg transition cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: STORE DETAILS DOSSIER */}
      {selectedBrand && (
        <div className="fixed inset-0 bg-[#0B1220]/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-lg rounded-3xl p-6 border shadow-2xl space-y-5 ${
              isDark
                ? 'bg-[#0F172A] border-slate-800 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1769E8] to-[#0B1220] text-white flex items-center justify-center font-bold">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">{selectedBrand.brandName}</h3>
                  <span className="text-xs font-mono text-[#1769E8]">/{selectedBrand.brandId}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBrand(null)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Store Owner
                </span>
                <span className="font-bold text-slate-800 dark:text-white mt-0.5 block">
                  {selectedBrand.ownerName}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Contact Email
                </span>
                <span className="font-mono text-slate-800 dark:text-white mt-0.5 block truncate">
                  {selectedBrand.email}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Plan Tier
                </span>
                <span className="font-bold text-slate-800 dark:text-white mt-0.5 block">
                  {selectedBrand.planTier}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Status
                </span>
                <span
                  className={`font-bold mt-0.5 block ${
                    selectedBrand.status === 'ACTIVE' ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {selectedBrand.status}
                </span>
              </div>
            </div>

            <div className="pt-2 flex gap-3">
              <Link
                href={`/login/${selectedBrand.brandId}`}
                target="_blank"
                className="flex-1 py-3 bg-[#1769E8] hover:bg-[#1358C7] text-white rounded-xl font-bold text-xs uppercase tracking-wider text-center flex items-center justify-center gap-2 transition shadow-primary-glow"
              >
                <span>Launch Terminal</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedBrand(null)}
                className="px-5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs uppercase cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SUSPEND CONFIRMATION */}
      {suspendingBrand && (
        <div className="fixed inset-0 bg-[#0B1220]/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl space-y-4 ${
              isDark
                ? 'bg-[#0F172A] border-slate-800 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3 text-rose-500">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="font-extrabold text-base">Suspend Store Account?</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Suspending{' '}
              <strong className="text-slate-900 dark:text-white">
                {suspendingBrand.brandName}
              </strong>{' '}
              will immediately disable customer checkouts and staff login sessions for this tenant.
            </p>

            <textarea
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Reason for suspension (optional audit trail note)..."
              className={`w-full p-3 rounded-2xl text-xs outline-none border ${
                isDark
                  ? 'bg-[#0B1220] border-slate-800 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            />

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setSuspendingBrand(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSuspend}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase cursor-pointer"
              >
                Confirm Suspension
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DELETE STORE CONFIRMATION */}
      {deletingBrand && (
        <div className="fixed inset-0 bg-[#0B1220]/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl space-y-4 ${
              isDark
                ? 'bg-[#0F172A] border-slate-800 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3 text-rose-500">
              <Trash2 className="w-6 h-6" />
              <h3 className="font-extrabold text-base">Delete Store Permanently?</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              This will permanently delete{' '}
              <strong className="text-slate-900 dark:text-white">{deletingBrand.brandName}</strong>{' '}
              (<span className="font-mono">/{deletingBrand.brandId}</span>) and all associated
              products, staff, orders, and records. This action cannot be undone.
            </p>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setDeletingBrand(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
