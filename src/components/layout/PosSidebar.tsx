'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { usePosStore } from '@/store/usePosStore';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { usePlanAccess } from '@/hooks/usePlanAccess';
import { FeatureKey } from '@/lib/planAccess';
import { StaffPermission } from '@/types/pos';
import { translations } from '@/lib/i18n';
import { PlanGateModal } from '@/components/pricing/PlanGateModal';
import {
  ShoppingCart,
  Package,
  Truck,
  Receipt,
  Users,
  Clock,
  BarChart3,
  UserCheck,
  Wallet,
  Settings,
  ShieldCheck,
  Languages,
  LogOut,
  MonitorPlay,
  Barcode,
  Lock,
  Building,
  ClipboardList,
  CreditCard,
  History,
  UtensilsCrossed,
  Palette,
  BellRing,
  MessageSquare,
  Phone,
  FolderOpen,
  X,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface NavItemConfig {
  label: string;
  href: string;
  icon: any;
  adminOnly: boolean;
  featureKey?: FeatureKey;
  requiredPermissions?: StaffPermission[];
  hideIfPlanLocked?: boolean;
}

export function PosSidebar() {
  const pathname = usePathname();
  const {
    language,
    setLanguage,
    activeCashier,
    activeBrandId,
    brandName,
    isMobileNavOpen,
    setMobileNavOpen,
  } = usePosStore();
  const { isAdmin, isStaff, hasPermission } = useRoleAccess();
  const { planId, planName, checkFeature, checkLanguage } = usePlanAccess(activeBrandId);
  const t = translations[language];
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Plan Gate modal state for sidebar actions
  const [gateConfig, setGateConfig] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    requiredPlan: 'Professional' | 'Enterprise';
  }>({
    isOpen: false,
    title: '',
    description: '',
    requiredPlan: 'Professional',
  });

  const cycleLanguage = () => {
    let nextLang: 'en' | 'ml' | 'ar' = 'en';
    if (language === 'en') nextLang = 'ml';
    else if (language === 'ml') nextLang = 'ar';
    else nextLang = 'en';

    const langCheck = checkLanguage(nextLang);
    if (!langCheck.allowed) {
      setGateConfig({
        isOpen: true,
        title: 'Malayalam & Arabic Language Access',
        description:
          'Multi-lingual UI support (Malayalam and Arabic with RTL layout) is an advanced feature included in the Professional and Enterprise plans.',
        requiredPlan: 'Professional',
      });
      return;
    }

    setLanguage(nextLang);
  };

  const navItems: NavItemConfig[] = [
    { label: t.register, href: '/pos/register', icon: ShoppingCart, adminOnly: false, requiredPermissions: ['pos_billing'] },
    { label: 'Orders', href: '/pos/orders', icon: ClipboardList, adminOnly: false, requiredPermissions: ['view_orders', 'manage_orders', 'pos_billing'] },
    { label: 'Pay Order', href: '/pos/pay-order', icon: CreditCard, adminOnly: false, requiredPermissions: ['view_pay_order', 'process_payments', 'pos_billing'] },
    { label: 'Order History', href: '/pos/order-history', icon: History, adminOnly: false, requiredPermissions: ['view_order_history', 'view_orders'] },
    { label: 'Tables', href: '/pos/tables', icon: UtensilsCrossed, adminOnly: false, requiredPermissions: ['manage_tables', 'generate_table_qr'] },
    { label: 'Store Customization', href: '/pos/customization', icon: Palette, adminOnly: false, requiredPermissions: ['manage_store_customization'] },
    {
      label: 'Order Alarm (Enterprise)',
      href: '/pos/order-alarm',
      icon: BellRing,
      adminOnly: false,
      featureKey: 'order_alarm',
      hideIfPlanLocked: true,
      requiredPermissions: ['use_order_alarm'],
    },
    { label: t.inventory, href: '/backoffice/inventory', icon: Package, adminOnly: false, requiredPermissions: ['manage_inventory', 'inventory_view', 'inventory_edit', 'manage_categories'] },
    { label: t.barcodes, href: '/backoffice/barcodes', icon: Barcode, adminOnly: false, requiredPermissions: ['manage_barcode_products', 'manage_inventory'] },
    {
      label: t.purchasing,
      href: '/backoffice/purchasing',
      icon: Truck,
      adminOnly: false,
      featureKey: 'purchase_orders',
      requiredPermissions: ['manage_purchases', 'supplier_manage'],
    },
    { label: t.orders, href: '/backoffice/orders', icon: Receipt, adminOnly: false, requiredPermissions: ['view_orders', 'view_order_history', 'manage_orders'] },
    { label: t.customers, href: '/backoffice/crm', icon: Users, adminOnly: false, requiredPermissions: ['customer_manage'] },
    { label: t.shifts, href: '/pos/shifts', icon: Clock, adminOnly: false, requiredPermissions: ['pos_billing'] },
    { label: t.analytics, href: '/backoffice/analytics', icon: BarChart3, adminOnly: false, requiredPermissions: ['view_reports', 'view_dashboard'] },
    { label: `${t.staff} (Admin)`, href: '/backoffice/staff', icon: UserCheck, adminOnly: false, requiredPermissions: ['staff_manage'] },
    {
      label: t.expenses,
      href: '/backoffice/expenses',
      icon: Wallet,
      adminOnly: false,
      featureKey: 'expense_management',
      requiredPermissions: ['manage_expenses'],
    },
    { label: `${t.settings} (Admin)`, href: '/backoffice/settings', icon: Settings, adminOnly: false, requiredPermissions: ['settings_manage'] },
    { label: t.kioskMode, href: '/pos/kiosk', icon: MonitorPlay, adminOnly: false, requiredPermissions: ['pos_billing'] },
  ];

  const hasNavPermission = (item: NavItemConfig): boolean => {
    if (isAdmin) return true;
    if (item.adminOnly) return false;
    if (!item.requiredPermissions || item.requiredPermissions.length === 0) return true;
    return item.requiredPermissions.some((p) => hasPermission(p));
  };

  const handleNavClick = (e: React.MouseEvent, item: NavItemConfig) => {
    if (!hasNavPermission(item)) {
      e.preventDefault();
      alert(`Access Restricted: You do not have permission to open "${item.label}".`);
      return;
    }
    if (item.featureKey) {
      const featCheck = checkFeature(item.featureKey);
      if (!featCheck.allowed) {
        e.preventDefault();
        setGateConfig({
          isOpen: true,
          title: featCheck.feature?.name || item.label,
          description:
            featCheck.feature?.description ||
            `This module requires a ${featCheck.minPlan} subscription plan. Upgrade your plan to access this functionality.`,
          requiredPlan: featCheck.minPlan as 'Professional' | 'Enterprise',
        });
      }
    }
  };

  return (
    <>
      {/* 1. DESKTOP & TABLET COLLAPSIBLE SIDEBAR (hidden on mobile < md) */}
      <aside
        className={`no-print hidden md:flex bg-white border-e border-slate-200/90 flex-col justify-between py-4 z-20 shrink-0 h-screen overflow-y-auto overflow-x-hidden transition-all duration-200 ${
          isCollapsed ? 'w-[68px] items-center px-2' : 'w-[68px] xl:w-60 items-center xl:items-stretch px-2 xl:px-3.5'
        }`}
      >
        {/* Brand Header & Collapse Toggle */}
        <div className="flex flex-col gap-3">
          <div
            className={`flex items-center ${
              isCollapsed ? 'justify-center' : 'justify-center xl:justify-between'
            } gap-2`}
          >
            <Link
              href={`/shop/${activeBrandId || 'oursell'}`}
              className="flex items-center gap-2.5 min-w-0 group"
              title="Store Overview"
            >
              <img
                src="/logo.png"
                alt="OURSELL"
                className="w-9 h-9 rounded-full object-cover shadow-xs ring-1 ring-slate-200 group-hover:scale-105 transition shrink-0"
              />
              {!isCollapsed && (
                <div className="hidden xl:block min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-sm text-[#0B1220] tracking-tight truncate">
                      OURSELL
                    </span>
                    <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-[#EEF5FF] text-[#1769E8] border border-[#1769E8]/20">
                      POS
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium block truncate">
                    {brandName || activeBrandId || 'Workspace'}
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setIsCollapsed((c) => !c)}
              title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              className="hidden xl:flex w-7 h-7 rounded-lg text-slate-400 hover:text-[#0B1220] hover:bg-slate-100 items-center justify-center transition shrink-0"
            >
              {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          {/* Admin Console Shortcut if Admin */}
          {isAdmin && (
            <Link
              href={`/shop/${activeBrandId || 'oursell'}/admin`}
              title="Store Admin Console"
              className={`relative group flex items-center ${
                isCollapsed ? 'justify-center w-10 h-10 mx-auto' : 'justify-center xl:justify-start w-10 h-10 xl:w-full xl:px-3 xl:py-2.5 mx-auto xl:mx-0'
              } gap-2.5 rounded-xl bg-[#0B1220] text-white hover:bg-slate-800 transition shadow-xs`}
            >
              <ShieldCheck className="w-4 h-4 text-[#60A5FA] shrink-0" />
              {!isCollapsed && (
                <span className="hidden xl:inline text-xs font-bold truncate">Admin Console</span>
              )}
              <span
                className={`${
                  isCollapsed ? 'block' : 'block xl:hidden'
                } absolute start-16 px-2.5 py-1 bg-[#0B1220] text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50`}
              >
                Admin Console
              </span>
            </Link>
          )}

          {/* Navigation Icon / Labeled List */}
          <nav className="flex flex-col gap-1 mt-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              const isItemRestrictedRole = !hasNavPermission(item);

              let isPlanLocked = false;
              let minPlan = 'Starter';
              if (item.featureKey) {
                const check = checkFeature(item.featureKey);
                isPlanLocked = !check.allowed;
                minPlan = check.minPlan;
              }

              if (item.hideIfPlanLocked && isPlanLocked) {
                return null;
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item)}
                  title={item.label}
                  className={`relative group flex items-center ${
                    isCollapsed ? 'justify-center w-10 h-10 mx-auto' : 'justify-center xl:justify-start w-10 h-10 xl:w-full xl:px-3 xl:py-2 mx-auto xl:mx-0'
                  } gap-2.5 rounded-xl transition ${
                    isActive
                      ? 'bg-[#EEF5FF] text-[#1769E8] font-bold shadow-2xs'
                      : isPlanLocked
                      ? 'text-amber-500/80 hover:text-amber-600 hover:bg-amber-50/60'
                      : isItemRestrictedRole
                      ? 'text-slate-300 hover:text-slate-500 hover:bg-slate-50'
                      : 'text-slate-600 hover:text-[#0B1220] hover:bg-slate-100/80 font-medium'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'stroke-[2.5] text-[#1769E8]' : 'stroke-[1.9]'}`} />

                  {!isCollapsed && (
                    <span className="hidden xl:inline text-xs truncate">{item.label}</span>
                  )}

                  {isPlanLocked && (
                    <span
                      className={`${
                        isCollapsed ? 'flex' : 'flex xl:ms-auto'
                      } w-4 h-4 rounded-full bg-amber-100 text-amber-700 items-center justify-center shrink-0`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}

                  {isItemRestrictedRole && !isPlanLocked && (
                    <span className="hidden xl:inline-block ms-auto w-1.5 h-1.5 rounded-full bg-slate-300" />
                  )}

                  {isActive && (
                    <span className="absolute start-0 top-1/2 -translate-y-1/2 w-1 h-4 bg-[#1769E8] rounded-e-full" />
                  )}

                  <span
                    className={`${
                      isCollapsed ? 'block' : 'block xl:hidden'
                    } absolute start-16 px-2.5 py-1 bg-[#0B1220] text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50`}
                  >
                    {item.label}
                    {isPlanLocked && ` (Requires ${minPlan})`}
                    {isItemRestrictedRole && !isPlanLocked && ' — Admin Only'}
                  </span>
                </Link>
              );
            })}
          </nav>

          {/* Separate COMMUNICATION Section */}
          <div className="border-t border-slate-200/80 my-1.5" />
          <span
            className={`text-[9px] font-bold tracking-wider text-slate-400 uppercase ${
              isCollapsed ? 'text-center' : 'text-center xl:text-start xl:px-3'
            }`}
          >
            {isCollapsed ? 'COMM' : <span className="hidden xl:inline">Oursell Connect</span>}
            {!isCollapsed && <span className="xl:hidden">COMM</span>}
          </span>
          <nav className="flex flex-col gap-1" aria-label="Communication">
            {[
              { label: 'Chats', href: '/communication', icon: MessageSquare },
              { label: 'Groups', href: '/communication?tab=groups', icon: Users },
              { label: 'Calls', href: '/communication?tab=calls', icon: Phone },
              { label: 'Shared Files', href: '/communication?tab=files', icon: FolderOpen },
            ].map((comm) => {
              const Icon = comm.icon;
              const isCommActive =
                pathname === '/communication' &&
                (comm.href === '/communication' ||
                  (typeof window !== 'undefined' && window.location.search.includes(comm.href.split('?')[1] || '')));
              return (
                <Link
                  key={comm.href}
                  href={comm.href}
                  title={`COMMUNICATION — ${comm.label}`}
                  className={`relative group flex items-center ${
                    isCollapsed ? 'justify-center w-10 h-10 mx-auto' : 'justify-center xl:justify-start w-10 h-10 xl:w-full xl:px-3 xl:py-2 mx-auto xl:mx-0'
                  } gap-2.5 rounded-xl transition ${
                    isCommActive
                      ? 'bg-[#EEF5FF] text-[#1769E8] font-bold shadow-2xs'
                      : 'text-slate-500 hover:text-[#1769E8] hover:bg-[#EEF5FF]/60 font-medium'
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-[1.9] shrink-0" />
                  {!isCollapsed && (
                    <span className="hidden xl:inline text-xs truncate">{comm.label}</span>
                  )}
                  <span
                    className={`${
                      isCollapsed ? 'block' : 'block xl:hidden'
                    } absolute start-16 px-2.5 py-1 bg-[#0B1220] text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50`}
                  >
                    {comm.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Section: Language, Role Cashier & Logout */}
        <div className="flex flex-col gap-2 pt-3 border-t border-slate-200/80">
          <button
            onClick={cycleLanguage}
            title={`Language: ${language.toUpperCase()}`}
            className={`relative group flex items-center ${
              isCollapsed ? 'justify-center w-10 h-10 mx-auto' : 'justify-center xl:justify-start w-10 h-10 xl:w-full xl:px-3 xl:py-2 mx-auto xl:mx-0'
            } gap-2.5 rounded-xl text-slate-500 hover:text-[#1769E8] hover:bg-[#EEF5FF]/70 transition`}
          >
            <Languages className="w-4 h-4 shrink-0" />
            {!isCollapsed && (
              <span className="hidden xl:inline text-xs font-semibold truncate">
                Lang: {language.toUpperCase()}
              </span>
            )}
            <span
              className={`${
                isCollapsed ? 'block' : 'block xl:hidden'
              } absolute start-16 px-2.5 py-1 bg-[#0B1220] text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50`}
            >
              Language: {language.toUpperCase()}
              {isAdmin && planId === 'starter' ? ' (Pro for ML/AR)' : ''}
            </span>
          </button>

          <div
            className={`flex items-center ${
              isCollapsed ? 'flex-col gap-2' : 'flex-col xl:flex-row xl:justify-between gap-2 xl:px-2'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-8 h-8 rounded-full border-2 text-white flex items-center justify-center font-bold text-[10px] shrink-0 ${
                  isAdmin
                    ? 'bg-[#0B1220] border-[#1769E8]'
                    : 'bg-[#1769E8] border-[#BDD7FF]'
                }`}
                title={`${activeCashier.name} (${isAdmin ? 'STORE_ADMIN' : 'STORE_STAFF'})`}
              >
                {activeCashier.name
                  ? activeCashier.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()
                  : 'OU'}
              </div>
              {!isCollapsed && (
                <div className="hidden xl:block min-w-0">
                  <span className="text-xs font-bold text-[#0B1220] block truncate">
                    {activeCashier.name}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 block">
                    {isAdmin ? 'ADMIN' : 'STAFF'}
                  </span>
                </div>
              )}
            </div>

            <Link
              href="/login"
              title="Logout"
              className="p-2 text-slate-400 hover:text-rose-600 rounded-xl hover:bg-rose-50 transition shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </aside>

      {/* 2. MOBILE SLIDE-OUT NAVIGATION DRAWER (< md) */}
      {isMobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white border-e border-slate-200 shadow-2xl flex flex-col justify-between overflow-y-auto">
            <div className="p-4 space-y-4">
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <Link
                  href={`/shop/${activeBrandId || 'oursell'}`}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex items-center gap-2.5 min-w-0"
                >
                  <img
                    src="/logo.png"
                    alt="OURSELL"
                    className="w-9 h-9 rounded-full object-cover shrink-0 border border-slate-200"
                  />
                  <div className="min-w-0">
                    <span className="font-black text-sm text-slate-900 block truncate">
                      {brandName || 'OURSELL POS'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 block truncate">
                      {activeBrandId || 'oursell'}
                    </span>
                  </div>
                </Link>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Admin Console Shortcut */}
              {isAdmin && (
                <Link
                  href={`/shop/${activeBrandId || 'oursell'}/admin`}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl bg-slate-900 text-white font-bold text-xs shadow-xs"
                >
                  <ShieldCheck className="w-4 h-4 text-[#C4F12A] shrink-0" />
                  <span>Admin Console</span>
                </Link>
              )}

              {/* Primary Navigation */}
              <div className="space-y-1">
                <span className="px-2 text-[10px] font-black tracking-wider text-slate-400 uppercase block">
                  POS & Operations
                </span>
                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname === item.href;
                    const isItemRestrictedRole = !hasNavPermission(item);

                    let isPlanLocked = false;
                    let minPlan = 'Starter';
                    if (item.featureKey) {
                      const check = checkFeature(item.featureKey);
                      isPlanLocked = !check.allowed;
                      minPlan = check.minPlan;
                    }

                    if (item.hideIfPlanLocked && isPlanLocked) return null;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={(e) => {
                          handleNavClick(e, item);
                          if (!e.defaultPrevented) setMobileNavOpen(false);
                        }}
                        className={`flex items-center justify-between gap-3 px-3.5 min-h-[44px] rounded-2xl text-xs font-bold transition ${
                          isItemRestrictedRole
                            ? 'text-slate-300'
                            : isActive
                            ? 'bg-teal-50 text-teal-800'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </div>
                        {isPlanLocked && !isItemRestrictedRole && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 shrink-0">
                            {minPlan}
                          </span>
                        )}
                        {isItemRestrictedRole && <Lock className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
                      </Link>
                    );
                  })}
                </nav>
              </div>

              {/* Communication Section */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <span className="px-2 text-[10px] font-black tracking-wider text-slate-400 uppercase block">
                  Oursell Connect
                </span>
                <nav className="space-y-1">
                  {[
                    { label: 'Chats', href: '/communication', icon: MessageSquare },
                    { label: 'Groups', href: '/communication?tab=groups', icon: Users },
                    { label: 'Calls', href: '/communication?tab=calls', icon: Phone },
                    { label: 'Shared Files', href: '/communication?tab=files', icon: FolderOpen },
                  ].map((comm) => {
                    const Icon = comm.icon;
                    return (
                      <Link
                        key={comm.href}
                        href={comm.href}
                        onClick={() => setMobileNavOpen(false)}
                        className="flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl text-xs font-bold text-slate-700 hover:bg-teal-50/70 hover:text-teal-800 transition"
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{comm.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>
            </div>

            {/* Drawer Footer: Language, Cashier & Logout */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={cycleLanguage}
                  className="flex-1 flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
                >
                  <Languages className="w-4 h-4 text-teal-600" />
                  <span>Lang: {language.toUpperCase()}</span>
                </button>
                <Link
                  href="/login"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </Link>
              </div>
              <div className="flex items-center gap-2.5 px-1 text-xs">
                <div
                  className={`w-8 h-8 rounded-full border-2 text-white flex items-center justify-center font-bold text-[11px] shrink-0 ${
                    isAdmin ? 'bg-slate-900 border-[#C4F12A]' : 'bg-teal-700 border-teal-300'
                  }`}
                >
                  {activeCashier.name
                    ? activeCashier.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                    : 'OU'}
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 block truncate">{activeCashier.name}</span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {isAdmin ? 'STORE_ADMIN' : 'STORE_STAFF'}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* 3. MOBILE BOTTOM NAVIGATION BAR (< md) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 pt-1 pb-safe flex items-center justify-around shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        {[
          { label: t.register || 'POS', href: '/pos/register', icon: ShoppingCart },
          { label: 'Orders', href: '/pos/orders', icon: ClipboardList },
          { label: t.inventory || 'Stock', href: '/backoffice/inventory', icon: Package },
          { label: t.analytics || 'Reports', href: '/backoffice/analytics', icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] px-2 py-1 rounded-xl text-[10px] font-bold transition ${
                isActive ? 'text-[#1769E8] bg-[#EEF5FF]' : 'text-slate-500 hover:text-[#0B1220]'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-[60px]">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="flex flex-col items-center justify-center min-w-[56px] min-h-[44px] px-2 py-1 rounded-xl text-[10px] font-bold text-slate-500 hover:text-slate-800 transition"
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>Menu</span>
        </button>
      </nav>

      <PlanGateModal
        isOpen={gateConfig.isOpen}
        onClose={() => setGateConfig({ ...gateConfig, isOpen: false })}
        title={gateConfig.title}
        description={gateConfig.description}
        requiredPlan={gateConfig.requiredPlan}
        currentPlan={planName}
      />
    </>
  );
}
