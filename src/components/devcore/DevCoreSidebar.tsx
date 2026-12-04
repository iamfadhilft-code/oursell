'use client';

import React from 'react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import { DevCoreTab } from '@/types/devcore';
import {
  LayoutGrid,
  Inbox,
  Store,
  ShieldCheck,
  Users,
  CreditCard,
  HardDrive,
  Download,
  Activity,
  Settings,
  HelpCircle,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';

interface DevCoreSidebarProps {
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function DevCoreSidebar({ isMobileOpen = false, onCloseMobile }: DevCoreSidebarProps) {
  const { activeTab, setActiveTab, logout, theme, toggleTheme, telemetry } = useDevCoreStore();

  const isDark = theme === 'dark';

  const dockItems: Array<{
    id: DevCoreTab;
    label: string;
    icon: React.ElementType;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    {
      id: 'inbox',
      label: 'Dev Inbox',
      icon: Inbox,
      badge: (telemetry.pendingApplicationsCount || 0) + (telemetry.unreadTicketsCount || 0),
    },
    { id: 'active-accounts', label: 'Active Stores', icon: Store },
    { id: 'permissions', label: 'Permissions (RBAC)', icon: ShieldCheck },
    { id: 'user-management', label: 'User Management', icon: Users },
    { id: 'subscription-management', label: 'Subscriptions', icon: CreditCard },
    { id: 'storage-management', label: 'Storage & Backups', icon: HardDrive },
    { id: 'software-management', label: 'Software Management', icon: Download },
    { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
    { id: 'system-settings', label: 'System Settings', icon: Settings },
  ];

  const handleSelect = (tab: DevCoreTab) => {
    setActiveTab(tab);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Floating Vertical Dock on Desktop (lg+) & Full Slide-out Drawer on Mobile/Tablet (< lg) */}
      <aside
        className={`fixed lg:sticky top-0 lg:top-4 start-0 lg:start-4 h-screen lg:h-[calc(100vh-2rem)] w-72 max-w-[85vw] lg:w-18 z-50 rounded-e-[28px] lg:rounded-[28px] border transition-all duration-300 flex flex-col justify-between items-stretch lg:items-center py-5 px-4 lg:px-0 shadow-xl lg:shadow-sm overflow-y-auto ${
          isDark
            ? 'bg-[#111717] border-[#232D2B] text-slate-300'
            : 'bg-white border-slate-200/80 text-slate-600'
        } ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Top: Light / Dark Mode Toggle Pill */}
        <div className="flex lg:flex-col items-center justify-between lg:justify-center gap-1.5 p-1.5 lg:p-1 rounded-full bg-slate-100 border border-slate-200/60">
          <span className="lg:hidden text-xs font-black text-slate-700 ps-2">DevCore Nav</span>
          <div className="flex lg:flex-col items-center gap-1">
            <button
              onClick={() => {
                if (isDark) toggleTheme();
              }}
              title="Light Theme"
              className={`w-8 h-8 lg:w-7 lg:h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                !isDark
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                if (!isDark) toggleTheme();
              }}
              title="Dark Theme"
              className={`w-8 h-8 lg:w-7 lg:h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center: Icon Stack (Desktop) / Labeled List (Mobile/Tablet) */}
        <nav className="flex flex-col items-stretch lg:items-center gap-1.5 lg:gap-2 my-4 lg:my-0">
          {dockItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                title={item.label}
                className={`relative group w-full lg:w-11 min-h-[44px] lg:h-11 px-3.5 lg:px-0 rounded-2xl flex items-center justify-start lg:justify-center gap-3 transition cursor-pointer ${
                  isActive
                    ? 'bg-[#1769E8] text-white shadow-primary-glow'
                    : 'text-slate-500 hover:text-[#0B1220] hover:bg-slate-100'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition ${
                    isActive ? 'stroke-[2.5] text-white' : 'stroke-2'
                  }`}
                />

                <span className="lg:hidden text-xs font-bold truncate">{item.label}</span>

                {/* Badge indicator */}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="lg:hidden ms-auto px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black">
                    {item.badge}
                  </span>
                )}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="hidden lg:block absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                )}

                {/* Tooltip on Hover (Desktop) */}
                <span className="hidden lg:block absolute left-16 px-3 py-1.5 rounded-xl bg-slate-950 text-white text-xs font-bold whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition shadow-xl z-50">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom: Help & Logout Actions */}
        <div className="flex lg:flex-col items-center justify-between lg:justify-center gap-2 pt-3 lg:pt-2 border-t border-slate-100">
          <button
            onClick={() => alert('OURSELL Dev Core Operating System v3.2.1 • Enterprise Build')}
            title="System Documentation & Help"
            className="min-h-[44px] lg:w-10 lg:h-10 px-3 lg:px-0 rounded-2xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="lg:hidden text-xs font-bold">Help</span>
          </button>

          <button
            onClick={() => logout()}
            title="Sign Out"
            className="min-h-[44px] lg:w-10 lg:h-10 px-3 lg:px-0 rounded-2xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="lg:hidden text-xs font-bold">Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
