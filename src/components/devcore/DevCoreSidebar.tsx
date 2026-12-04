'use client';

import React, { useState } from 'react';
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
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';

interface DevCoreSidebarProps {
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function DevCoreSidebar({
  isMobileOpen = false,
  onCloseMobile,
  isCollapsed: controlledCollapsed,
  onToggleCollapse,
}: DevCoreSidebarProps) {
  const { activeTab, setActiveTab, logout, theme, toggleTheme, telemetry } = useDevCoreStore();
  const [internalCollapsed, setInternalCollapsed] = useState(false);

  const isCollapsed = controlledCollapsed ?? internalCollapsed;
  const handleToggleCollapse = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  };

  const isDark = theme === 'dark';
  const inboxBadge =
    (telemetry.pendingApplicationsCount || 0) + (telemetry.unreadTicketsCount || 0);

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: DevCoreTab;
      label: string;
      icon: React.ElementType;
      badge?: number;
    }>;
  }> = [
    {
      groupLabel: 'Command',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutGrid },
        { id: 'inbox', label: 'Dev Inbox', icon: Inbox, badge: inboxBadge },
        { id: 'active-accounts', label: 'Active Stores', icon: Store },
      ],
    },
    {
      groupLabel: 'Governance',
      items: [
        { id: 'permissions', label: 'Permissions', icon: ShieldCheck },
        { id: 'user-management', label: 'Users', icon: Users },
        { id: 'subscription-management', label: 'Subscriptions', icon: CreditCard },
      ],
    },
    {
      groupLabel: 'Infrastructure',
      items: [
        { id: 'storage-management', label: 'Storage', icon: HardDrive },
        { id: 'software-management', label: 'Software', icon: Download },
        { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
        { id: 'system-settings', label: 'Settings', icon: Settings },
      ],
    },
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
          className="fixed inset-0 bg-[#0B1220]/70 backdrop-blur-xs z-40 lg:hidden transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      {/* Dark Navy Enterprise Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 lg:top-3 start-0 h-screen lg:h-[calc(100vh-1.5rem)] z-50 flex flex-col justify-between bg-gradient-to-b from-[#0B1220] via-[#0E1729] to-[#080E1A] text-slate-300 border-r lg:border border-slate-800/80 lg:rounded-3xl shadow-2xl transition-all duration-300 ease-out ${
          isCollapsed ? 'w-72 lg:w-[78px]' : 'w-72 lg:w-[256px]'
        } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* TOP: Oursell Logo + CORE Branding + Collapse Toggle */}
        <div className="px-4 pt-5 pb-4 border-b border-white/[0.07]">
          <div
            className={`flex items-center ${
              isCollapsed ? 'lg:justify-center justify-between' : 'justify-between'
            } gap-2`}
          >
            <button
              type="button"
              onClick={() => handleSelect('overview')}
              className="flex items-center gap-3 text-left group cursor-pointer min-w-0"
            >
              <div className="relative shrink-0">
                <img
                  src="/logo.png"
                  alt="OURSELL"
                  className="w-9 h-9 rounded-xl object-cover ring-2 ring-[#1769E8]/40 shadow-md group-hover:scale-105 transition-transform duration-200"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B1220]" />
              </div>

              <div className={`${isCollapsed ? 'lg:hidden' : 'block'} min-w-0`}>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black tracking-tight text-white truncate">
                    Oursell
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-[#1769E8] text-white text-[9px] font-black uppercase tracking-widest shadow-primary-glow">
                    CORE
                  </span>
                </div>
                <p className="text-[10px] font-medium text-slate-400 truncate">
                  Super Admin Console
                </p>
              </div>
            </button>

            {/* Mobile Close */}
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Close Sidebar"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Desktop Collapse Toggle */}
            <button
              type="button"
              onClick={handleToggleCollapse}
              title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              className={`hidden lg:flex w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-[#1769E8] text-slate-400 hover:text-white items-center justify-center transition-all duration-150 cursor-pointer shrink-0 ${
                isCollapsed ? 'lg:hidden' : ''
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Expand button when collapsed on desktop */}
          {isCollapsed && (
            <button
              type="button"
              onClick={handleToggleCollapse}
              title="Expand Sidebar"
              className="hidden lg:flex w-full mt-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-[#1769E8] text-slate-400 hover:text-white items-center justify-center transition-all duration-150 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* CENTER: Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              {!isCollapsed && (
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  {group.groupLabel}
                </div>
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    title={isCollapsed ? item.label : undefined}
                    className={`relative group w-full min-h-[42px] px-3 rounded-xl flex items-center ${
                      isCollapsed ? 'lg:justify-center lg:px-0' : 'justify-start'
                    } gap-3 transition-all duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-[#1769E8] text-white shadow-primary-glow'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
                    }`}
                  >
                    {/* Active left accent indicator when expanded */}
                    {isActive && !isCollapsed && (
                      <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-white/90" />
                    )}

                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 transition-transform duration-150 ${
                        isActive
                          ? 'text-white stroke-[2.3]'
                          : 'text-slate-400 group-hover:text-white group-hover:scale-105 stroke-[1.9]'
                      }`}
                    />

                    <span
                      className={`${
                        isCollapsed ? 'lg:hidden' : 'block'
                      } text-[13px] font-semibold tracking-tight truncate`}
                    >
                      {item.label}
                    </span>

                    {/* Expanded Badge */}
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`${
                          isCollapsed ? 'lg:hidden' : 'inline-flex'
                        } ms-auto px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isActive
                            ? 'bg-white text-[#1769E8]'
                            : 'bg-[#1769E8] text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}

                    {/* Collapsed Badge Dot */}
                    {item.badge !== undefined && item.badge > 0 && isCollapsed && (
                      <span className="hidden lg:block absolute top-2 right-2.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#0B1220]" />
                    )}

                    {/* Collapsed Desktop Tooltip */}
                    {isCollapsed && (
                      <span className="hidden lg:block absolute left-[72px] px-3 py-1.5 rounded-xl bg-[#0B1220] border border-slate-700/80 text-white text-xs font-bold whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                        {item.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* BOTTOM: Theme Switcher, Help & Sign Out */}
        <div className="p-3 border-t border-white/[0.07] space-y-2">
          {/* Theme Switcher */}
          <div
            className={`flex items-center ${
              isCollapsed ? 'lg:flex-col lg:p-1' : 'justify-between px-2.5 py-1.5'
            } gap-1 rounded-xl bg-white/[0.04] border border-white/[0.06]`}
          >
            <span className={`${isCollapsed ? 'lg:hidden' : 'block'} text-[11px] font-semibold text-slate-400`}>
              Appearance
            </span>
            <div className={`flex ${isCollapsed ? 'lg:flex-col' : ''} items-center gap-1`}>
              <button
                type="button"
                onClick={() => {
                  if (isDark) toggleTheme();
                }}
                title="Light Theme"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  !isDark
                    ? 'bg-[#1769E8] text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isDark) toggleTheme();
                }}
                title="Dark Theme"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-[#1769E8] text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Help & Logout */}
          <div className={`flex ${isCollapsed ? 'lg:flex-col' : ''} items-center gap-1.5`}>
            <button
              type="button"
              onClick={() => alert('OURSELL Dev Core Operating System v3.2.1 • Enterprise Build')}
              title="System Documentation & Help"
              className={`flex-1 min-h-[38px] px-3 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center gap-2 transition cursor-pointer ${
                isCollapsed ? 'lg:px-0 lg:w-full' : ''
              }`}
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span className={`${isCollapsed ? 'lg:hidden' : 'block'} text-xs font-semibold`}>
                Help
              </span>
            </button>

            <button
              type="button"
              onClick={() => logout()}
              title="Sign Out"
              className={`flex-1 min-h-[38px] px-3 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center gap-2 transition cursor-pointer ${
                isCollapsed ? 'lg:px-0 lg:w-full' : ''
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className={`${isCollapsed ? 'lg:hidden' : 'block'} text-xs font-semibold`}>
                Sign Out
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
