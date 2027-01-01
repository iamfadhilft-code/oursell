'use client';
import React, { useState, useEffect } from 'react';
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
  ChevronDown,
  Store,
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

interface NavGroupConfig {
  id: string;
  title: string;
  icon: any;
  items: NavItemConfig[];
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
  const { isAdmin, hasPermission } = useRoleAccess();
  const { planId, planName, checkFeature, checkLanguage } = usePlanAccess(activeBrandId);
  const t = translations[language];
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Only keep the primary group open by default so the sidebar feels calm and friendly
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    billing: true,
    catalog: false,
    money: false,
    connect: false,
    setup: false,
  });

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

  // Friendly, logically grouped navigation (every existing route preserved 100%)
  const navGroups: NavGroupConfig[] = [
    {
      id: 'billing',
      title: 'Daily Billing',
      icon: ShoppingCart,
      items: [
        { label: t.register, href: '/pos/register', icon: ShoppingCart, adminOnly: false, requiredPermissions: ['pos_billing'] },
        { label: 'Orders', href: '/pos/orders', icon: ClipboardList, adminOnly: false, requiredPermissions: ['view_orders', 'manage_orders', 'pos_billing'] },
        { label: 'Pay Order', href: '/pos/pay-order', icon: CreditCard, adminOnly: false, requiredPermissions: ['view_pay_order', 'process_payments', 'pos_billing'] },
        { label: 'Order History', href: '/pos/order-history', icon: History, adminOnly: false, requiredPermissions: ['view_order_history', 'view_orders'] },
        { label: t.shifts, href: '/pos/shifts', icon: Clock, adminOnly: false, requiredPermissions: ['pos_billing'] },
        { label: 'Tables', href: '/pos/tables', icon: UtensilsCrossed, adminOnly: false, requiredPermissions: ['manage_tables', 'generate_table_qr'] },
        { label: t.kioskMode, href: '/pos/kiosk', icon: MonitorPlay, adminOnly: false, requiredPermissions: ['pos_billing'] },
      ],
    },
    {
      id: 'catalog',
      title: 'Products & Stock',
      icon: Package,
      items: [
        { label: t.inventory, href: '/backoffice/inventory', icon: Package, adminOnly: false, requiredPermissions: ['manage_inventory', 'inventory_view', 'inventory_edit', 'manage_categories'] },
        { label: 'Menu', href: '/backoffice/menu', icon: UtensilsCrossed, adminOnly: false, requiredPermissions: ['manage_inventory', 'inventory_edit', 'manage_barcode_products'] },
        { label: 'Design Studio', href: '/backoffice/design-studio', icon: Palette, adminOnly: false, requiredPermissions: ['manage_inventory', 'manage_store_customization', 'manage_barcode_products'] },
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
      ],
    },
    {
      id: 'money',
      title: 'Customers & Reports',
      icon: BarChart3,
      items: [
        { label: t.customers, href: '/backoffice/crm', icon: Users, adminOnly: false, requiredPermissions: ['customer_manage'] },
        { label: t.analytics, href: '/backoffice/analytics', icon: BarChart3, adminOnly: false, requiredPermissions: ['view_reports', 'view_dashboard'] },
        {
          label: t.expenses,
          href: '/backoffice/expenses',
          icon: Wallet,
          adminOnly: false,
          featureKey: 'expense_management',
          requiredPermissions: ['manage_expenses'],
        },
      ],
    },
    {
      id: 'connect',
      title: 'Team & Chat',
      icon: MessageSquare,
      items: [
        { label: 'Chats', href: '/communication', icon: MessageSquare, adminOnly: false },
        { label: 'Groups', href: '/communication?tab=groups', icon: Users, adminOnly: false },
        { label: 'Calls', href: '/communication?tab=calls', icon: Phone, adminOnly: false },
        { label: 'Shared Files', href: '/communication?tab=files', icon: FolderOpen, adminOnly: false },
      ],
    },
    {
      id: 'setup',
      title: 'Store Setup',
      icon: Store,
      items: [
        { label: 'Store Customization', href: '/pos/customization', icon: Palette, adminOnly: false, requiredPermissions: ['manage_store_customization'] },
        {
          label: 'Order Alarm',
          href: '/pos/order-alarm',
          icon: BellRing,
          adminOnly: false,
          featureKey: 'order_alarm',
          hideIfPlanLocked: true,
          requiredPermissions: ['use_order_alarm'],
        },
        { label: t.staff, href: '/backoffice/staff', icon: UserCheck, adminOnly: false, requiredPermissions: ['staff_manage'] },
        { label: t.settings, href: '/backoffice/settings', icon: Settings, adminOnly: false, requiredPermissions: ['settings_manage'] },
      ],
    },
  ];

  // Auto-expand whichever group contains the currently active page
  useEffect(() => {
    const matchedGroup = navGroups.find((g) =>
      g.items.some((item) => {
        const base = item.href.split('?')[0];
        return pathname === base;
      })
    );
    if (matchedGroup) {
      setOpenGroups((prev) =>
        prev[matchedGroup.id] ? prev : { ...prev, [matchedGroup.id]: true }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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

  const isItemActive = (href: string) => {
    if (href.includes('?')) {
      if (typeof window === 'undefined') return false;
      const [base, query] = href.split('?');
      return pathname === base && window.location.search.includes(query);
    }
    return pathname === href;
  };

  const renderGroupItem = (item: NavItemConfig, compact: boolean) => {
    const Icon = item.icon;
    const isActive = isItemActive(item.href);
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
          if (!e.defaultPrevented && compact) setMobileNavOpen(false);
        }}
        title={item.label}
        className={`relative group flex items-center gap-2.5 rounded-[10px] transition ${
          compact ? 'px-3 min-h-[40px] text-[13px]' : 'px-3 py-2 text-[12.5px]'
        } ${
          isActive
            ? 'bg-[#E9F8F0] text-[#156E44] font-bold'
            : isPlanLocked
            ? 'text-amber-700/85 hover:bg-[#FFF8ED]'
            : isItemRestrictedRole
            ? 'text-[#B5AEA4] hover:text-[#77716C] hover:bg-[#FAF3E6]/60'
            : 'text-[#5B5550] hover:text-[#24212C] hover:bg-[#FAF3E6] font-medium'
        }`}
      >
        <Icon className={`w-[15px] h-[15px] shrink-0 ${isActive ? 'text-[#25A56A] stroke-[2.3]' : 'stroke-[1.9]'}`} />
        <span className="truncate">{item.label}</span>
        {isPlanLocked && (
          <span className="ms-auto text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-[#FFF3BF] text-[#6E5200] shrink-0 flex items-center gap-0.5">
            <Lock className="w-2.5 h-2.5" />
            {compact && minPlan}
          </span>
        )}
        {isItemRestrictedRole && !isPlanLocked && (
          <Lock className="ms-auto w-3 h-3 text-[#C6BEB2] shrink-0" />
        )}
        {isActive && (
          <span className="absolute start-0 top-1/2 -translate-y-1/2 w-[3px] h-4 bg-[#25A56A] rounded-e-full" />
        )}
      </Link>
    );
  };

  return (
    <>
      {/* 1. DESKTOP & TABLET COLLAPSIBLE SIDEBAR */}
      <aside
        className={`no-print hidden md:flex bg-white border-e border-[#E9E0D3] flex-col justify-between py-4 z-20 shrink-0 h-screen overflow-y-auto overflow-x-hidden transition-all duration-200 ${
          isCollapsed ? 'w-[68px] items-center px-2' : 'w-[68px] xl:w-[248px] items-center xl:items-stretch px-2 xl:px-3.5'
        }`}
      >
        {/* Top: Brand + Friendly Grouped Nav */}
        <div className="flex flex-col gap-3">
          <div
            className={`flex items-center ${
              isCollapsed ? 'justify-center' : 'justify-center xl:justify-between'
            } gap-2`}
          >
            <Link
              href={`/shop/${activeBrandId || 'oursell'}`}
              className="flex items-center gap-2.5 min-w-0 group"
              title="Store Home"
            >
              <img
                src="/logo.png"
                alt="OURSELL"
                className="w-9 h-9 rounded-[11px] object-cover shadow-[0_2px_8px_rgba(20,35,60,0.06)] ring-1 ring-[#E9E0D3] group-hover:scale-105 transition shrink-0"
              />
              {!isCollapsed && (
                <div className="hidden xl:block min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-sm text-[#24212C] tracking-tight truncate">
                      OURSELL
                    </span>
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-[#E9F8F0] text-[#156E44] border border-[#25A56A]/20">
                      POS
                    </span>
                  </div>
                  <span className="text-[11px] text-[#77716C] font-medium block truncate">
                    {brandName || activeBrandId || 'Workspace'}
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setIsCollapsed((c) => !c)}
              title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              className="hidden xl:flex w-7 h-7 rounded-[8px] text-[#77716C] hover:text-[#24212C] hover:bg-[#FAF3E6] items-center justify-center transition shrink-0 cursor-pointer"
            >
              {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          {/* Admin Console Shortcut */}
          {isAdmin && (
            <Link
              href={`/shop/${activeBrandId || 'oursell'}/admin`}
              title="Store Admin Console"
              className={`relative group flex items-center ${
                isCollapsed ? 'justify-center w-10 h-10 mx-auto' : 'justify-center xl:justify-start w-10 h-10 xl:w-full xl:px-3 xl:py-2 mx-auto xl:mx-0'
              } gap-2.5 rounded-[11px] bg-[#24212C] text-white hover:bg-[#332E3D] transition shadow-xs`}
            >
              <ShieldCheck className="w-4 h-4 text-[#FFD84D] shrink-0" />
              {!isCollapsed && (
                <span className="hidden xl:inline text-xs font-bold truncate">Admin Console</span>
              )}
            </Link>
          )}

          {/* Friendly Accordion Groups (expanded on xl+) / Compact Group Icons (md/collapsed) */}
          <nav className="flex flex-col gap-1.5 mt-1" aria-label="Workspace Navigation">
            {navGroups.map((group) => {
              const GroupIcon = group.icon;
              const isOpen = openGroups[group.id];
              const groupHasActive = group.items.some((it) => isItemActive(it.href));

              // Icon-only view (tablet md or manually collapsed)
              if (isCollapsed) {
                const firstHref = group.items[0]?.href || '/pos/register';
                return (
                  <Link
                    key={group.id}
                    href={firstHref}
                    title={group.title}
                    className={`w-10 h-10 mx-auto rounded-[11px] flex items-center justify-center transition ${
                      groupHasActive
                        ? 'bg-[#E9F8F0] text-[#25A56A]'
                        : 'text-[#77716C] hover:bg-[#FAF3E6] hover:text-[#24212C]'
                    }`}
                  >
                    <GroupIcon className="w-[18px] h-[18px]" />
                  </Link>
                );
              }

              return (
                <div key={group.id} className="w-full">
                  {/* Compact icon for md–lg tablet */}
                  <Link
                    href={group.items[0]?.href || '/pos/register'}
                    title={group.title}
                    className={`xl:hidden w-10 h-10 mx-auto rounded-[11px] flex items-center justify-center transition ${
                      groupHasActive
                        ? 'bg-[#E9F8F0] text-[#25A56A]'
                        : 'text-[#77716C] hover:bg-[#FAF3E6] hover:text-[#24212C]'
                    }`}
                  >
                    <GroupIcon className="w-[18px] h-[18px]" />
                  </Link>

                  {/* Friendly Collapsible Section on xl+ */}
                  <div className="hidden xl:block">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[11px] text-[12.5px] font-bold transition cursor-pointer ${
                        groupHasActive && !isOpen
                          ? 'bg-[#E9F8F0] text-[#156E44]'
                          : 'text-[#24212C] hover:bg-[#FAF3E6]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-6 h-6 rounded-[8px] flex items-center justify-center shrink-0 ${
                            groupHasActive
                              ? 'bg-[#25A56A] text-white'
                              : 'bg-[#FAF3E6] text-[#25A56A]'
                          }`}
                        >
                          <GroupIcon className="w-3.5 h-3.5" />
                        </div>
                        <span className="truncate">{group.title}</span>
                      </div>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[#77716C] transition-transform duration-200 shrink-0 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="mt-1 ms-3 ps-2.5 border-s border-[#E9E0D3] flex flex-col gap-0.5 animate-oursell-fade-up">
                        {group.items.map((item) => renderGroupItem(item, false))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom: Language, Profile & Logout */}
        <div className="flex flex-col gap-2 pt-3 border-t border-[#E9E0D3]">
          <button
            onClick={cycleLanguage}
            title={`Language: ${language.toUpperCase()}`}
            className={`relative group flex items-center ${
              isCollapsed ? 'justify-center w-10 h-10 mx-auto' : 'justify-center xl:justify-start w-10 h-10 xl:w-full xl:px-3 xl:py-2 mx-auto xl:mx-0'
            } gap-2.5 rounded-[11px] text-[#5B5550] hover:text-[#25A56A] hover:bg-[#E9F8F0]/70 transition cursor-pointer`}
          >
            <Languages className="w-4 h-4 shrink-0" />
            {!isCollapsed && (
              <span className="hidden xl:inline text-xs font-semibold truncate">
                Language: {language.toUpperCase()}
              </span>
            )}
          </button>

          <div
            className={`flex items-center ${
              isCollapsed ? 'flex-col gap-2' : 'flex-col xl:flex-row xl:justify-between gap-2 xl:px-2'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-8 h-8 rounded-full border-2 text-white flex items-center justify-center font-bold text-[10px] shrink-0 ${
                  isAdmin ? 'bg-[#24212C] border-[#FFD84D]' : 'bg-[#25A56A] border-[#A8E5C6]'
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
                  <span className="text-xs font-bold text-[#24212C] block truncate">
                    {activeCashier.name}
                  </span>
                  <span className="text-[10px] font-semibold text-[#77716C] block">
                    {isAdmin ? 'Store Admin' : 'Team Member'}
                  </span>
                </div>
              )}
            </div>

            <Link
              href="/login"
              title="Logout"
              className="p-2 text-[#77716C] hover:text-rose-600 rounded-[10px] hover:bg-rose-50 transition shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </aside>

      {/* 2. MOBILE SLIDE-OUT DRAWER (Friendly Grouped Accordion) */}
      {isMobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#24212C]/45 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-[290px] max-w-[85vw] h-full bg-white border-e border-[#E9E0D3] shadow-[0_24px_60px_rgba(20,35,60,0.2)] flex flex-col justify-between overflow-y-auto">
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E9E0D3]">
                <Link
                  href={`/shop/${activeBrandId || 'oursell'}`}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex items-center gap-2.5 min-w-0"
                >
                  <img
                    src="/logo.png"
                    alt="OURSELL"
                    className="w-9 h-9 rounded-[11px] object-cover shrink-0 border border-[#E9E0D3]"
                  />
                  <div className="min-w-0">
                    <span className="font-extrabold text-sm text-[#24212C] block truncate">
                      {brandName || 'OURSELL POS'}
                    </span>
                    <span className="text-[11px] text-[#77716C] block truncate">
                      {activeBrandId || 'oursell'}
                    </span>
                  </div>
                </Link>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="w-10 h-10 rounded-[11px] text-[#77716C] hover:bg-[#FAF3E6] flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isAdmin && (
                <Link
                  href={`/shop/${activeBrandId || 'oursell'}/admin`}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex items-center gap-2.5 px-3.5 min-h-[42px] rounded-[12px] bg-[#24212C] text-white font-bold text-xs"
                >
                  <ShieldCheck className="w-4 h-4 text-[#FFD84D] shrink-0" />
                  <span>Admin Console</span>
                </Link>
              )}

              <div className="space-y-1.5">
                {navGroups.map((group) => {
                  const GroupIcon = group.icon;
                  const isOpen = openGroups[group.id];
                  return (
                    <div key={group.id} className="rounded-[12px] border border-[#E9E0D3]/80 bg-[#FFFCF6] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-[13px] font-bold text-[#24212C]"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-[9px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center">
                            <GroupIcon className="w-4 h-4" />
                          </div>
                          <span>{group.title}</span>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[#77716C] transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-2 pb-2 pt-0.5 flex flex-col gap-0.5 border-t border-[#E9E0D3]/60 bg-white">
                          {group.items.map((item) => renderGroupItem(item, true))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-[#E9E0D3] bg-[#FAF3E6]/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={cycleLanguage}
                  className="flex-1 flex items-center justify-center gap-2 min-h-[42px] px-3 rounded-[11px] bg-white border border-[#E9E0D3] text-xs font-bold text-[#24212C]"
                >
                  <Languages className="w-4 h-4 text-[#25A56A]" />
                  <span>{language.toUpperCase()}</span>
                </button>
                <Link
                  href="/login"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-[11px] bg-rose-50 border border-rose-200 text-xs font-bold text-[#C9363B]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </Link>
              </div>
              <div className="flex items-center gap-2.5 px-1 text-xs">
                <div
                  className={`w-8 h-8 rounded-full border-2 text-white flex items-center justify-center font-bold text-[11px] shrink-0 ${
                    isAdmin ? 'bg-[#24212C] border-[#FFD84D]' : 'bg-[#25A56A] border-[#A8E5C6]'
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
                  <span className="font-bold text-[#24212C] block truncate">{activeCashier.name}</span>
                  <span className="text-[10px] font-medium text-[#77716C]">
                    {isAdmin ? 'Store Admin' : 'Team Member'}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* 3. MOBILE BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E9E0D3] px-1.5 pt-1 pb-safe flex items-center justify-around shadow-[0_-4px_20px_rgba(20,35,60,0.06)]"
      >
        {[
          { label: t.register || 'POS', href: '/pos/register', icon: ShoppingCart },
          { label: 'Orders', href: '/pos/orders', icon: ClipboardList },
          { label: t.inventory || 'Stock', href: '/backoffice/inventory', icon: Package },
          { label: 'Chat', href: '/communication', icon: MessageSquare },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] px-2 py-1 rounded-[11px] text-[10px] font-bold transition ${
                isActive ? 'text-[#25A56A] bg-[#E9F8F0]' : 'text-[#77716C] hover:text-[#24212C]'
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
          className="flex flex-col items-center justify-center min-w-[56px] min-h-[44px] px-2 py-1 rounded-[11px] text-[10px] font-bold text-[#77716C] hover:text-[#24212C] transition cursor-pointer"
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>More</span>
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
