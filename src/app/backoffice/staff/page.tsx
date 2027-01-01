'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { db } from '@/db/posDb';
import { StaffUser, PricingPlan, StaffPermission } from '@/types/pos';
import { usePosStore } from '@/store/usePosStore';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { PlanContactModal } from '@/components/pricing/PlanContactModal';
import { PlanGateModal } from '@/components/pricing/PlanGateModal';
import { usePlanAccess } from '@/hooks/usePlanAccess';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { getCached, setCached, invalidateCached, isUuid } from '@/lib/clientCache';
import {
  syncStaffBetweenTables,
  saveUnifiedStaff,
  updateUnifiedStaff,
  deleteUnifiedStaff,
  toggleActiveUnifiedStaff,
} from '@/utils/staffSync';
import { UserCheck, Plus, Key, Shield, Award, DollarSign, TrendingUp, X, CheckCircle2, Lock, Edit2, Trash2, AlertTriangle, ArrowRight, Zap, Users } from 'lucide-react';

interface StaffDirectoryItem extends StaffUser {
  permissions?: StaffPermission[];
  employeeId?: string;
  email?: string;
  createdAt?: string;
  isSupabaseRecord?: boolean;
}

export default function StaffPage() {
  const { activeBrandId, currency } = usePosStore();
  const currentBrand = useBrandAuthStore((s) => s.currentBrand);
  const currentAccount = useBrandAuthStore((s) => s.currentAccount);
  const effectiveStoreId = activeBrandId || currentBrand?.brandId || currentAccount?.storeId || 'oursell';

  const { isAdmin, isStaff, canManageStaff, roleBadge } = useRoleAccess();
  const {
    planId,
    planName,
    limits: planLimits,
    usage: planUsage,
    refetchPlan,
  } = usePlanAccess(effectiveStoreId);

  const [staff, setStaff] = useState<StaffDirectoryItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Subscription & Staff Limit State
  const [planTier, setPlanTier] = useState<string>('Professional');
  const [staffLimit, setStaffLimit] = useState<number>(3);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradePlanObj, setUpgradePlanObj] = useState<PricingPlan | null>(null);
  const [isGateModalOpen, setIsGateModalOpen] = useState(false);

  // Modals
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);
  const [isEditStaffOpen, setIsEditStaffOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffDirectoryItem | null>(null);
  const [staffToDelete, setStaffToDelete] = useState<StaffDirectoryItem | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [pin, setPin] = useState('1111');
  const [role, setRole] = useState<'ADMIN' | 'MANAGER' | 'CASHIER'>('CASHIER');
  const [commissionRate, setCommissionRate] = useState(0.02);
  const [canGiveDiscount, setCanGiveDiscount] = useState(true);
  const [selectedPermissions, setSelectedPermissions] = useState<StaffPermission[]>([
    'pos_billing',
    'view_orders',
    'view_pay_order',
    'process_payments',
  ]);

  const GRANULAR_PERMISSIONS: Array<{ key: StaffPermission; label: string }> = [
    { key: 'pos_billing', label: 'POS / Billing' },
    { key: 'view_dashboard', label: 'Dashboard' },
    { key: 'manage_barcode_products', label: 'Products' },
    { key: 'manage_inventory', label: 'Inventory' },
    { key: 'manage_categories', label: 'Categories' },
    { key: 'manage_tables', label: 'Tables' },
    { key: 'generate_table_qr', label: 'Table QR Codes' },
    { key: 'view_orders', label: 'Orders (View)' },
    { key: 'manage_orders', label: 'Orders (Manage)' },
    { key: 'view_pay_order', label: 'Pay Order' },
    { key: 'process_payments', label: 'Process Payments' },
    { key: 'complete_orders', label: 'Complete Orders' },
    { key: 'view_order_history', label: 'Order History' },
    { key: 'customer_manage', label: 'Customers' },
    { key: 'supplier_manage', label: 'Suppliers' },
    { key: 'manage_purchases', label: 'Purchases' },
    { key: 'manage_expenses', label: 'Expenses' },
    { key: 'view_reports', label: 'Reports' },
    { key: 'staff_manage', label: 'Staff Management' },
    { key: 'view_notifications', label: 'Notifications' },
    { key: 'settings_manage', label: 'Settings' },
    { key: 'manage_store_customization', label: 'Store Customization' },
    { key: 'use_order_alarm', label: 'Order Alarm (Enterprise)' },
  ];

  const getAuthHeaders = async (includeJson = false): Promise<HeadersInit> => {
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

  const fetchStaffApi = async (init?: RequestInit): Promise<Response> => {
    const includeJson = Boolean(init?.body);
    let res = await fetch('/api/pos/staff', {
      cache: 'no-store',
      ...init,
      headers: {
        ...(await getAuthHeaders(includeJson)),
        ...(init?.headers || {}),
      },
    });
    if (res.status === 401) {
      const authState = useBrandAuthStore.getState();
      if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
        await authState.checkSession();
        res = await fetch('/api/pos/staff', {
          cache: 'no-store',
          ...init,
          headers: {
            ...(await getAuthHeaders(includeJson)),
            ...(init?.headers || {}),
          },
        });
      }
    }
    return res;
  };

  const togglePermission = (perm: StaffPermission) => {
    setSelectedPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const showNotification = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const loadStaffAndLimits = async (silent = false) => {
    const cacheKey = `staff:${effectiveStoreId}`;
    if (!silent) {
      const cached = getCached<{ staff: StaffDirectoryItem[]; planTier: string; staffLimit: number }>(cacheKey);
      if (cached?.data) {
        setStaff(cached.data.staff);
        setPlanTier(cached.data.planTier);
        setStaffLimit(cached.data.staffLimit);
      }
    }
    try {
      let loadedFromSupabase = false;
      let latestStaff: StaffDirectoryItem[] = [];
      let latestTier = planName;
      let latestLimit = planLimits.staff;
      try {
        const staffRes = await fetchStaffApi();
        const staffData = await staffRes.json().catch(() => null);
        if (staffRes.ok && staffData?.success && Array.isArray(staffData.staffList)) {
          latestStaff = staffData.staffList.map((row: any) => ({
            id: row.id,
            brandId: effectiveStoreId,
            name: row.name || 'Staff Member',
            pin: '••••',
            role: row.role === 'STORE_ADMIN' || row.role === 'SUPER_ADMIN' ? 'ADMIN' : 'CASHIER',
            commissionRate: 0.02,
            totalSalesGenerated: 0,
            canGiveDiscount: Boolean(row.canGiveDiscount),
            isActive: row.isActive !== false,
            createdAt: row.createdAt || new Date().toISOString(),
            permissions: Array.isArray(row.permissions) ? (row.permissions as StaffPermission[]) : [],
            employeeId: row.employeeId,
            email: row.email,
            isSupabaseRecord: true,
          }));
          setStaff(latestStaff);
          loadedFromSupabase = true;
        }
      } catch (rpcErr) {
        console.warn('Supabase staff list lookup fallback:', rpcErr);
      }

      if (!loadedFromSupabase) {
        // Offline Dexie fallback
        const { staffUsers } = await syncStaffBetweenTables(effectiveStoreId);
        latestStaff = staffUsers.length > 0 ? staffUsers : await db.staff_users.toArray();
        setStaff(latestStaff);
      }

      // Query backend API for live verified limits & tier
      try {
        const res = await fetch(`/api/store/staff?storeId=${encodeURIComponent(effectiveStoreId)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (data.success && !data.isLocalOnly) {
          latestTier = data.planTier || planName;
          latestLimit = data.staffLimit || planLimits.staff;
        }
      } catch (apiErr) {
        console.warn('API staff limit lookup fallback:', apiErr);
      }
      setPlanTier(latestTier);
      setStaffLimit(latestLimit);
      setCached(cacheKey, { staff: latestStaff, planTier: latestTier, staffLimit: latestLimit });
    } catch (err) {
      console.error('Error loading staff and limits:', err);
    }
  };

  useEffect(() => {
    loadStaffAndLimits();
  }, [effectiveStoreId, planLimits.staff, planName]);

  const effectiveLimit = staffLimit || planLimits.staff || (planId === 'enterprise' ? 5 : planId === 'professional' ? 3 : 1);
  const activeStaffCount = staff.filter((s) => s.isActive).length;
  const isLimitReached = activeStaffCount >= effectiveLimit;
  const usagePercentage = Math.min(100, Math.round((activeStaffCount / effectiveLimit) * 100));

  const handleOpenAdd = () => {
    if (!canManageStaff) {
      alert('Restricted: Only Store Administrators can add staff associates.');
      return;
    }
    if (isLimitReached) {
      setIsGateModalOpen(true);
      return;
    }
    setEditingStaff(null);
    setName('');
    setPin('1111');
    setRole('CASHIER');
    setCommissionRate(0.02);
    setCanGiveDiscount(false);
    setIsAddStaffOpen(true);
  };

  const handleOpenEdit = (s: StaffDirectoryItem) => {
    if (!canManageStaff) {
      alert('Restricted: Only Store Administrators can edit staff associates.');
      return;
    }
    setEditingStaff(s);
    setName(s.name);
    setPin(s.isSupabaseRecord ? '' : s.pin);
    setRole(s.role);
    setCommissionRate(s.commissionRate);
    setCanGiveDiscount(s.canGiveDiscount);
    setSelectedPermissions(
      Array.isArray(s.permissions) && s.permissions.length > 0
        ? s.permissions
        : s.role === 'ADMIN'
        ? ['all']
        : ['pos_billing']
    );
    setIsEditStaffOpen(true);
  };

  const handleOpenUpgradeModal = () => {
    const nextPlan = planTier.toLowerCase().includes('starter')
      ? {
          id: 'professional',
          name: 'Professional',
          badge: 'MOST POPULAR',
          description: 'Ideal for supermarkets, restaurants and multi-counter outlets.',
          monthlyPrice: 799,
          annualPrice: 7990,
          staffLimit: 3,
          outletLimit: 3,
          terminalLimit: 6,
          productLimit: null,
          features: ['Up to 3 Staff Accounts', 'Up to 3 Store Outlets', '6 POS Terminals'],
          isActive: true,
          sortOrder: 2,
        }
      : {
          id: 'enterprise',
          name: 'Multi-Chain Enterprise',
          description: 'For retail chains, franchises and regional networks.',
          monthlyPrice: 3299,
          annualPrice: 32990,
          staffLimit: 5,
          outletLimit: null,
          terminalLimit: null,
          productLimit: null,
          features: ['Up to 5 Staff Accounts', 'Unlimited Store Outlets', 'Unlimited POS Terminals'],
          isActive: true,
          sortOrder: 3,
        };

    setUpgradePlanObj(nextPlan);
    setIsUpgradeModalOpen(true);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageStaff) return;
    if (!name.trim() || pin.length !== 4) {
      alert('Please provide a valid name and 4-digit numeric PIN.');
      return;
    }

    // 1. Strict frontend guardrail
    if (activeStaffCount >= effectiveLimit) {
      alert(`Your staff limit has been reached (${activeStaffCount}/${effectiveLimit}). Upgrade your plan to add more staff.`);
      return;
    }

    const cleanName = name.trim();
    const cleanPin = pin.trim();
    const perms: StaffPermission[] = role === 'ADMIN' ? ['all'] : selectedPermissions;
    const allowDiscount = role !== 'CASHIER' || canGiveDiscount;

    // 2. Single authoritative create via Supabase RPC (prevents duplicate rows!)
    try {
      const apiRes = await fetchStaffApi({
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE',
          payload: {
            employeeId: `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
            name: cleanName,
            role: role === 'ADMIN' ? 'STORE_ADMIN' : 'STORE_STAFF',
            pin: cleanPin,
            permissions: perms,
            canGiveDiscount: allowDiscount,
            isActive: true,
          },
        }),
      });
      const apiData = await apiRes.json().catch(() => null);

      if (!apiRes.ok || !apiData?.success || !apiData?.staff) {
        alert(apiData?.error || 'Failed to create staff member in database.');
        return;
      }

      const row = apiData.staff;
      const createdItem: StaffDirectoryItem = {
        id: row.id,
        brandId: effectiveStoreId,
        name: row.name || cleanName,
        pin: '••••',
        role: row.role === 'STORE_ADMIN' || row.role === 'SUPER_ADMIN' ? 'ADMIN' : 'CASHIER',
        commissionRate: Number(commissionRate),
        totalSalesGenerated: 0,
        canGiveDiscount: Boolean(row.canGiveDiscount),
        isActive: row.isActive !== false,
        createdAt: row.createdAt || new Date().toISOString(),
        permissions: Array.isArray(row.permissions) ? (row.permissions as StaffPermission[]) : perms,
        employeeId: row.employeeId,
        email: row.email,
        isSupabaseRecord: true,
      };

      setStaff((prev) => {
        const next = [...prev, createdItem];
        setCached(`staff:${effectiveStoreId}`, { staff: next, planTier, staffLimit: effectiveLimit });
        return next;
      });
      setIsAddStaffOpen(false);
      showNotification(`Staff associate "${createdItem.name}" added successfully.`);
      refetchPlan(true).catch(() => {});
      return;
    } catch {
      // Offline-only fallback when network is unreachable
      const { staffUser } = await saveUnifiedStaff({
        storeId: effectiveStoreId,
        name: cleanName,
        pin: cleanPin,
        role,
        commissionRate: Number(commissionRate),
        canGiveDiscount: allowDiscount,
        isActive: true,
      });
      setStaff((prev) => [staffUser, ...prev]);
      setIsAddStaffOpen(false);
      showNotification(`Offline: Staff "${staffUser.name}" saved locally.`);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageStaff || !editingStaff) return;
    if (!name.trim()) return;
    if (!editingStaff.isSupabaseRecord && pin.length !== 4) return;
    if (pin.trim() && pin.trim().length !== 4) {
      alert('PIN must be exactly 4 digits if provided.');
      return;
    }

    const nextPermissions: StaffPermission[] =
      role === 'ADMIN' ? ['all'] : selectedPermissions;

    // 1. Persist to Supabase staff_records via rpc_pos_manage_staff
    if (editingStaff.isSupabaseRecord) {
      const res = await fetchStaffApi({
        method: 'POST',
        body: JSON.stringify({
          action: 'UPDATE',
          staffId: editingStaff.id,
          payload: {
            name: name.trim(),
            role: role === 'ADMIN' ? 'STORE_ADMIN' : 'STORE_STAFF',
            permissions: nextPermissions,
            canGiveDiscount,
            ...(pin.trim().length === 4 ? { pin: pin.trim() } : {}),
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        alert(data?.error || 'Failed to update staff permissions in Supabase.');
        return;
      }
    } else {
      await updateUnifiedStaff(editingStaff.id, {
        name: name.trim(),
        pin: pin.trim(),
        role,
        commissionRate: Number(commissionRate),
        canGiveDiscount,
      });
    }

    // 2. Refresh current session permissions if editing self
    await useBrandAuthStore.getState().checkSession();

    setStaff((prev) =>
      prev.map((s) =>
        s.id === editingStaff.id
          ? {
              ...s,
              name: name.trim(),
              pin: pin.trim() || s.pin,
              role,
              commissionRate: Number(commissionRate),
              canGiveDiscount,
              permissions: nextPermissions,
            }
          : s
      )
    );
    setIsEditStaffOpen(false);
    setEditingStaff(null);
    showNotification(`Staff associate "${name.trim()}" & permissions updated.`);
    loadStaffAndLimits();
  };

  const handleToggleStaffActive = async (s: StaffDirectoryItem) => {
    const newStatus = !s.isActive;
    if (s.isSupabaseRecord) {
      const res = await fetchStaffApi({
        method: 'POST',
        body: JSON.stringify({
          action: 'UPDATE',
          staffId: s.id,
          payload: { isActive: newStatus },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        alert(data?.error || 'Failed to update staff status.');
        return;
      }
    } else {
      await toggleActiveUnifiedStaff(s.id, newStatus);
    }
    setStaff((prev) => {
      const next = prev.map((item) => (item.id === s.id ? { ...item, isActive: newStatus } : item));
      setCached(`staff:${effectiveStoreId}`, { staff: next, planTier, staffLimit: effectiveLimit });
      return next;
    });
    invalidateCached(`staff:${effectiveStoreId}`);
    refetchPlan(true).catch(() => {});
    showNotification(`Staff associate "${s.name}" is now ${newStatus ? 'ACTIVE' : 'DISABLED'}.`);
  };

  const handleConfirmDeleteStaff = async () => {
    if (!staffToDelete) return;
    const id = staffToDelete.id;
    const staffName = staffToDelete.name;

    if (staffToDelete.isSupabaseRecord || isUuid(id)) {
      const res = await fetchStaffApi({
        method: 'POST',
        body: JSON.stringify({
          action: 'DELETE',
          staffId: id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        alert(data?.error || 'Failed to delete staff member from database.');
        return;
      }
    }
    await deleteUnifiedStaff(id);
    setStaff((prev) => {
      const next = prev.filter((s) => s.id !== id);
      setCached(`staff:${effectiveStoreId}`, { staff: next, planTier, staffLimit: effectiveLimit });
      return next;
    });
    setStaffToDelete(null);
    refetchPlan(true).catch(() => {});
    showNotification(`Staff associate "${staffName}" permanently deleted.`);
  };

  // If user lacks staff_manage permission, show access restriction view
  if (!canManageStaff) {
    return (
      <div className="flex h-screen w-full bg-[#FAF3E6] text-[#24212C] font-sans overflow-hidden select-none">
        <PosSidebar />
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <PosHeader />
          <main className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white border border-[#E9E0D3] rounded-[18px] p-8 shadow-sm text-center space-y-4">
              <div className="w-12 h-12 rounded-[14px] bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-[#24212C]">Access Restricted to Administrators</h2>
              <p className="text-xs text-[#77716C] leading-relaxed">
                You are currently working in <strong className="text-slate-700">Store Staff mode</strong>. Managing staff associates, configuring PIN credentials, and adjusting discount authorizations are restricted to Store Administrators.
              </p>
              <div className="pt-2">
                <Link
                  href="/pos/register"
                  className="w-full py-2.5 bg-[#25A56A] hover:bg-[#1B8754] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition shadow-xs"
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
    <div className="flex h-screen w-full bg-[#FAF3E6] text-[#24212C] font-sans overflow-hidden select-none">
      <PosSidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <PosHeader />

        {/* Status Toast */}
        {notice && (
          <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs px-6 py-2.5 flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-3 sm:p-6 pb-24 md:pb-6 space-y-6">
          {/* Header Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <UserCheck className="w-6 h-6 text-[#25A56A]" />
                <h1 className="text-xl font-black text-[#24212C] tracking-tight">
                  Staff Permissions & PIN Management
                </h1>
                <span className="text-[10px] font-mono font-bold bg-slate-900 text-white px-2 py-0.5 rounded uppercase">
                  STORE_ADMIN
                </span>
                <span className="text-[10px] font-mono font-bold bg-[#D1F2E1] text-[#1B8754] px-2 py-0.5 rounded uppercase">
                  {planTier} Plan
                </span>
              </div>
              <p className="text-xs text-[#77716C] mt-0.5">
                Administer 4-digit cashier/manager PIN codes, discount authorization privileges, and sales commissions.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={handleOpenAdd}
                disabled={isLimitReached}
                title={isLimitReached ? 'Your staff limit has been reached. Upgrade to add more staff.' : 'Add Staff Associate'}
                className={`px-4 py-2 rounded-[14px] text-xs font-bold transition flex items-center gap-1.5 shadow ${
                  isLimitReached
                    ? 'bg-slate-200 text-[#77716C] cursor-not-allowed'
                    : 'bg-[#25A56A] hover:bg-[#1B8754] text-white cursor-pointer'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Add Staff Associate</span>
              </button>
            </div>
          </div>

          {/* STAFF USAGE & CAPACITY PROGRESS INDICATOR */}
          <div className="bg-white border border-[#E9E0D3] rounded-[18px] p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  isLimitReached ? 'bg-rose-50 text-rose-600' : 'bg-[#E9F8F0] text-[#25A56A]'
                }`}>
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#24212C]">
                      Staff Usage: <strong className={isLimitReached ? 'text-rose-600' : 'text-[#25A56A]'}>{activeStaffCount}/{effectiveLimit} Staff Accounts Used</strong>
                    </span>
                    <span className="text-[11px] font-mono text-[#77716C]">
                      ({planTier || planName} Plan Limit)
                    </span>
                  </div>
                  <span className="text-[11px] text-[#77716C]">
                    {isLimitReached
                      ? planId === 'enterprise'
                        ? 'Maximum enterprise staff limit reached (5 accounts).'
                        : 'Your staff limit has been reached. Upgrade your plan to add additional staff accounts.'
                      : `${effectiveLimit - activeStaffCount} additional staff account(s) available on your active plan.`}
                  </span>
                </div>
              </div>

              {isLimitReached && planId !== 'enterprise' && (
                <button
                  onClick={() => setIsGateModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer self-start sm:self-auto"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Upgrade Staff Limit</span>
                </button>
              )}
            </div>

            {/* Visual Progress Bar */}
            <div className="w-full bg-[#F5EFE4] rounded-full h-2 overflow-hidden">
              <div
                className={`h-2 rounded-full transition-all duration-500 ${
                  isLimitReached
                    ? 'bg-rose-500'
                    : usagePercentage >= 80
                    ? 'bg-amber-500'
                    : 'bg-[#25A56A]'
                }`}
                style={{ width: `${usagePercentage}%` }}
              />
            </div>
          </div>

          {/* Limit Reached Warning Alert */}
          {isLimitReached && (
            <div className="bg-rose-50 border border-rose-200 rounded-[14px] p-4 flex items-start gap-3 text-xs text-rose-900">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-1">
                <h4 className="font-bold text-rose-950">Your staff limit has been reached.</h4>
                <p className="text-[11px] text-rose-800 leading-relaxed">
                  Your store is currently on the <strong>{planTier || planName} Plan</strong>, which allows a maximum of <strong>{effectiveLimit} staff account(s)</strong>.
                  {planId !== 'enterprise' && ' To add more cashiers or managers, please contact our support team to upgrade your subscription.'}
                </p>
                {planId !== 'enterprise' && (
                  <div className="pt-1.5">
                    <button
                      onClick={() => setIsGateModalOpen(true)}
                      className="text-xs font-bold text-[#1B8754] underline hover:text-teal-950 cursor-pointer"
                    >
                      Contact Us to Request an Upgrade →
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Staff Directory Cards Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {staff.map((s) => (
              <div
                key={s.id}
                className="bg-white border border-[#E9E0D3] rounded-[18px] p-5 shadow-xs space-y-4 hover:border-slate-300 transition"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-[14px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center font-black text-sm">
                      {s.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-[#24212C]">{s.name}</h4>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase font-mono ${
                            s.role === 'ADMIN'
                              ? 'bg-purple-100 text-purple-800'
                              : s.role === 'MANAGER'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {s.role}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase font-mono ${
                            s.isActive !== false
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-[#F5EFE4] text-[#77716C] border border-[#E9E0D3]'
                          }`}
                        >
                          {s.isActive !== false ? 'ACTIVE' : 'DISABLED'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleToggleStaffActive(s)}
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg transition cursor-pointer ${
                        s.isActive !== false
                          ? 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                          : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                      }`}
                      title={s.isActive !== false ? 'Disable Staff User' : 'Enable Staff User'}
                    >
                      {s.isActive !== false ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      onClick={() => handleOpenEdit(s)}
                      className="p-1.5 text-[#77716C] hover:text-[#25A56A] hover:bg-[#E9F8F0] rounded-lg transition cursor-pointer"
                      title="Edit Staff User"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setStaffToDelete(s)}
                      className="p-1.5 text-[#77716C] hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                      title="Delete Staff User"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-[#FAF3E6]/65 p-3 rounded-[14px] border border-[#E9E0D3]/70 font-mono">
                  <div>
                    <span className="text-[10px] text-[#77716C] block uppercase">Terminal PIN</span>
                    <span className="font-bold text-slate-800">{s.pin}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#77716C] block uppercase">Commission</span>
                    <span className="font-bold text-[#25A56A]">{(s.commissionRate * 100).toFixed(0)}% per sale</span>
                  </div>
                  <div className="pt-1 border-t border-[#E9E0D3]">
                    <span className="text-[10px] text-[#77716C] block uppercase">Discounts</span>
                    <span className="font-bold text-slate-700">
                      {s.canGiveDiscount ? 'Authorized' : 'Restricted'}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-[#E9E0D3]">
                    <span className="text-[10px] text-[#77716C] uppercase block">Sales Handled</span>
                    <span className="font-bold text-[#24212C]">{currency}{s.totalSalesGenerated.toFixed(2)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="text-[#77716C] font-medium truncate">
                    {s.role === 'ADMIN' || s.permissions?.includes('all')
                      ? 'Full Store Access (All Modules)'
                      : `${s.permissions?.length || 0} Module Permission(s)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(s)}
                    className="px-2.5 py-1 rounded-lg bg-[#E9F8F0] text-[#1B8754] hover:bg-[#D1F2E1] font-bold shrink-0 transition cursor-pointer"
                  >
                    Staff Permissions
                  </button>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>

      {/* ADD STAFF MODAL (Admin) */}
      {isAddStaffOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] shadow-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E9E0D3]/70">
              <h3 className="font-extrabold text-sm text-[#24212C]">Add Staff User (Admin)</h3>
              <button
                onClick={() => setIsAddStaffOpen(false)}
                className="p-1 text-[#77716C] hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} autoComplete="off" className="space-y-3 text-xs">
              {/* Anti-autofill decoy inputs */}
              <input type="text" name="anti_fill_user" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />
              <input type="password" name="anti_fill_pwd" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />

              <div>
                <label className="block font-bold text-slate-600 mb-1">Full Name *</label>
                <input
                  type="text"
                  name="staff_name_new"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  required
                  placeholder="e.g. John Doe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">4-Digit PIN *</label>
                  <input
                    type="password"
                    name="staff_pin_new"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    maxLength={4}
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-mono text-center text-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'ADMIN' | 'MANAGER' | 'CASHIER')}
                    className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-bold"
                  >
                    <option value="CASHIER">Cashier</option>
                    <option value="MANAGER">Store Manager</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Commission Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  value={commissionRate}
                  onChange={(e) => setCommissionRate(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-mono"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={canGiveDiscount}
                  onChange={(e) => setCanGiveDiscount(e.target.checked)}
                  className="w-4 h-4 rounded text-[#25A56A] focus:ring-[#25A56A]/20"
                />
                <span className="font-semibold text-slate-700">Authorize Register Line Discounts</span>
              </label>

              {role !== 'ADMIN' && (
                <div className="pt-2 space-y-1.5">
                  <span className="block font-bold text-slate-600">Granular POS Permissions</span>
                  <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto bg-[#FAF3E6]/65 p-2.5 rounded-xl border border-[#E9E0D3]">
                    {GRANULAR_PERMISSIONS.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                        <input
                          type="checkbox"
                          checked={selectedPermissions.includes(perm.key)}
                          onChange={() => togglePermission(perm.key)}
                          className="rounded text-[#25A56A]"
                        />
                        <span className="truncate font-medium text-slate-700">{perm.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddStaffOpen(false)}
                  className="flex-1 py-2 text-xs font-bold text-slate-600 bg-[#F5EFE4] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-[2] py-2 text-xs font-black text-white bg-slate-900 hover:bg-slate-800 rounded-xl shadow"
                >
                  Save Associate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT STAFF MODAL (Admin) */}
      {isEditStaffOpen && editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] shadow-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E9E0D3]/70">
              <h3 className="font-extrabold text-sm text-[#24212C]">Edit Staff Associate (Admin)</h3>
              <button
                onClick={() => setIsEditStaffOpen(false)}
                className="p-1 text-[#77716C] hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} autoComplete="off" className="space-y-3 text-xs">
              {/* Anti-autofill decoy inputs */}
              <input type="text" name="anti_fill_user_edit" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />
              <input type="password" name="anti_fill_pwd_edit" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />

              <div>
                <label className="block font-bold text-slate-600 mb-1">Full Name *</label>
                <input
                  type="text"
                  name="staff_name_edit"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {editingStaff.isSupabaseRecord ? '4-Digit PIN (Optional)' : '4-Digit PIN *'}
                  </label>
                  <input
                    type="password"
                    name="staff_pin_edit"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    maxLength={4}
                    required={!editingStaff.isSupabaseRecord}
                    placeholder={editingStaff.isSupabaseRecord ? '••••' : ''}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-mono text-center text-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'ADMIN' | 'MANAGER' | 'CASHIER')}
                    className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-bold"
                  >
                    <option value="CASHIER">Cashier</option>
                    <option value="MANAGER">Store Manager</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Commission Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  value={commissionRate}
                  onChange={(e) => setCommissionRate(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl font-mono"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={canGiveDiscount}
                  onChange={(e) => setCanGiveDiscount(e.target.checked)}
                  className="w-4 h-4 rounded text-[#25A56A] focus:ring-[#25A56A]/20"
                />
                <span className="font-semibold text-slate-700">Authorize Register Line Discounts</span>
              </label>

              {role !== 'ADMIN' && (
                <div className="pt-2 space-y-1.5">
                  <span className="block font-bold text-slate-600">Granular POS Permissions</span>
                  <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto bg-[#FAF3E6]/65 p-2.5 rounded-xl border border-[#E9E0D3]">
                    {GRANULAR_PERMISSIONS.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                        <input
                          type="checkbox"
                          checked={selectedPermissions.includes(perm.key)}
                          onChange={() => togglePermission(perm.key)}
                          className="rounded text-[#25A56A]"
                        />
                        <span className="truncate font-medium text-slate-700">{perm.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditStaffOpen(false)}
                  className="flex-1 py-2 text-xs font-bold text-slate-600 bg-[#F5EFE4] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-[2] py-2 text-xs font-black text-white bg-[#25A56A] hover:bg-[#1B8754] rounded-xl shadow"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* DELETE STAFF CONFIRMATION MODAL */}
      {staffToDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] shadow-2xl max-w-sm w-full p-6 space-y-4">
            <div className="w-12 h-12 rounded-[14px] bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="font-extrabold text-base text-[#24212C]">Remove Staff Associate?</h3>
              <p className="text-xs text-[#77716C]">
                Are you sure you want to permanently remove associate <strong className="text-slate-800">&quot;{staffToDelete.name}&quot;</strong>?
              </p>
            </div>
            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setStaffToDelete(null)}
                className="flex-1 py-2.5 text-xs font-bold text-slate-600 bg-[#F5EFE4] hover:bg-slate-200 rounded-xl transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStaff}
                className="flex-1 py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow transition"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAN UPGRADE CONTACT MODAL */}
      <PlanContactModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        plan={upgradePlanObj}
        billingCycle="MONTHLY"
        displayPrice={upgradePlanObj ? upgradePlanObj.monthlyPrice : 799}
      />

      {/* DYNAMIC PLAN GATE UPGRADE MODAL */}
      <PlanGateModal
        isOpen={isGateModalOpen}
        onClose={() => setIsGateModalOpen(false)}
        title={planId === 'starter' ? 'Upgrade to Professional for 3 Staff Accounts' : 'Upgrade to Enterprise for 5 Staff Accounts'}
        description={
          planId === 'starter'
            ? `Your store is currently on the Starter Plan (1 staff account limit). Upgrade to the Professional plan to expand to 3 staff accounts, and unlock Customer Khata, Purchase Orders, and multi-language support.`
            : `Your store is currently on the Professional Plan (3 staff account limit). Upgrade to Multi-Chain Enterprise to expand to 5 staff accounts, Centralized Fleet Management, and custom API integrations.`
        }
        requiredPlan={planId === 'starter' ? 'Professional' : 'Enterprise'}
        currentPlan={planName}
        featureBenefits={
          planId === 'starter'
            ? [
                'Up to 3 Staff Accounts with role permissions',
                'Customer Khata & Store Credit Ledger',
                'Purchase Orders & Supplier Stock Replenishment',
                'Store Expense Tracking directly at Cashier Counters',
                'Advanced Profit Margin Analytics',
                'English, Malayalam & Arabic Language Support',
              ]
            : [
                'Up to 5 Staff Accounts with granular role permissions',
                'Centralized Enterprise Fleet Management & Telemetry',
                'Franchise Operations & Royalty Automation',
                'Unlimited Outlets & POS Billing Terminals',
                'Dedicated Database Isolation & Custom Domain Mapping',
                '24/7 Dedicated Priority SLA & On-Premise Support',
              ]
        }
        storeId={activeBrandId}
        onSuccessUpgrade={() => {
          loadStaffAndLimits();
          refetchPlan();
        }}
      />
    </div>
  );
}
