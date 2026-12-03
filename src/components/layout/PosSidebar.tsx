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
  const { language, setLanguage, activeCashier, activeBrandId } = usePosStore();
  const { isAdmin, isStaff, hasPermission } = useRoleAccess();
  const { planId, planName, checkFeature, checkLanguage } = usePlanAccess(activeBrandId);
  const t = translations[language];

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
      <aside className="no-print w-16 bg-white border-r border-slate-200 flex flex-col justify-between items-center py-4 z-20 shrink-0 h-screen overflow-y-auto overflow-x-hidden">
        {/* Brand Icon at Top */}
        <div className="flex flex-col items-center gap-2">
          <Link
            href={`/shop/${activeBrandId}`}
            className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-700 to-emerald-500 flex items-center justify-center text-white font-black text-xl shadow-md hover:scale-105 transition"
            title="Store Overview"
          >
            O
          </Link>

          {/* Admin Console Shortcut if Admin */}
          {isAdmin && (
            <Link
              href={`/shop/${activeBrandId}/admin`}
              title="Store Admin Console"
              className="p-2 rounded-xl bg-slate-900 text-[#C4F12A] hover:bg-slate-800 transition shadow-xs group relative"
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="absolute left-16 px-2.5 py-1 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50">
                Admin Console
              </span>
            </Link>
          )}

          {/* Navigation Icon List */}
          <nav className="flex flex-col items-center gap-1 mt-1">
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
                  className={`relative group p-2 rounded-2xl transition flex items-center justify-center ${
                    isActive
                      ? 'bg-teal-50 text-teal-700 shadow-sm'
                      : isPlanLocked
                      ? 'text-amber-500/80 hover:text-amber-600 hover:bg-amber-50/60'
                      : isItemRestrictedRole
                      ? 'text-slate-300 hover:text-slate-500 hover:bg-slate-50'
                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />

                  {/* Plan Lock Badge */}
                  {isPlanLocked && (
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
                      <Lock className="w-2 h-2" />
                    </span>
                  )}

                  {isItemRestrictedRole && !isPlanLocked && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-slate-300" />
                  )}

                  {isActive && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 bg-teal-600 rounded-r-full" />
                  )}

                  {/* Tooltip */}
                  <span className="absolute left-16 px-2.5 py-1 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50">
                    {item.label}
                    {isPlanLocked && ` (Requires ${minPlan})`}
                    {isItemRestrictedRole && !isPlanLocked && ' — Admin Only'}
                  </span>
                </Link>
              );
            })}
          </nav>

          {/* Separate COMMUNICATION Section */}
          <div className="w-8 border-t border-slate-200 my-1.5" />
          <span className="text-[8px] font-black tracking-wider text-slate-400 uppercase">
            COMM
          </span>
          <nav className="flex flex-col items-center gap-1" aria-label="Communication">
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
                  className={`relative group p-2 rounded-2xl transition flex items-center justify-center ${
                    isCommActive
                      ? 'bg-teal-50 text-teal-700 shadow-sm'
                      : 'text-slate-400 hover:text-teal-700 hover:bg-teal-50/60'
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-2" />
                  <span className="absolute left-16 px-2.5 py-1 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50">
                    {comm.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Section: Language, Role Cashier & Logout */}
        <div className="flex flex-col items-center gap-2">
          {/* Language Switcher */}
          <button
            onClick={cycleLanguage}
            title={`Language: ${language.toUpperCase()}`}
            className="relative group p-1.5 rounded-xl text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition"
          >
            <Languages className="w-4 h-4" />
            <span className="text-[9px] font-black uppercase block text-center leading-none mt-0.5">
              {language}
            </span>
            <span className="absolute left-16 px-2.5 py-1 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition whitespace-nowrap z-50">
              Language: {language.toUpperCase()}
              {isAdmin && planId === 'starter' ? ' (Pro for ML/AR)' : ''}
            </span>
          </button>

          {/* Cashier Avatar */}
          <div
            className={`w-7 h-7 rounded-full border-2 text-white flex items-center justify-center font-bold text-[10px] ${
              isAdmin
                ? 'bg-slate-900 border-[#C4F12A]'
                : 'bg-teal-700 border-teal-300'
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

          {/* Logout to Store Login */}
          <Link
            href="/login"
            title="Logout"
            className="p-1.5 text-slate-400 hover:text-red-600 rounded-xl hover:bg-red-50 transition"
          >
            <LogOut className="w-4 h-4" />
          </Link>
        </div>
      </aside>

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
