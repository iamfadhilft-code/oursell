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
  Code2,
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
        { id: 'app-developer', label: 'App Developer', icon: Code2 },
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
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-[#24212C]/45 backdrop-blur-xs z-40 lg:hidden transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      {/* White Warm-Bordered Enterprise Sidebar (Dark toggle supported) */}
      <aside
        className={`fixed lg:sticky top-0 lg:top-3 start-0 h-screen lg:h-[calc(100vh-1.5rem)] z-50 flex flex-col justify-between border-e lg:border lg:rounded-[18px] transition-all duration-300 ease-out ${
          isDark
            ? 'bg-gradient-to-b from-[#0B1220] via-[#0E1729] to-[#080E1A] text-slate-300 border-slate-800/80 shadow-2xl'
            : 'bg-white text-[#24212C] border-[#E9E0D3] shadow-[0_8px_30px_rgba(20,35,60,0.06)]'
        } ${isCollapsed ? 'w-72 lg:w-[78px]' : 'w-72 lg:w-[256px]'} ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* TOP: Logo + CORE Branding + Collapse Toggle */}
        <div className={`px-4 pt-5 pb-4 border-b ${isDark ? 'border-white/[0.07]' : 'border-[#E9E0D3]'}`}>
          <div
            className={`flex items-center ${
              isCollapsed ? 'lg:justify-center justify-between' : 'justify-between'
            } gap-2`}
          >
            <button
              type="button"
              onClick={() => handleSelect('overview')}
              className="flex items-center gap-3 text-start group cursor-pointer min-w-0"
            >
              <div className="relative shrink-0">
                <img
                  src="/logo.png"
                  alt="OURSELL"
                  className="w-9 h-9 rounded-[11px] object-cover ring-1 ring-[#E9E0D3] shadow-xs group-hover:scale-105 transition-transform duration-200"
                />
                <span className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[#25A56A] ring-2 ${isDark ? 'ring-[#0B1220]' : 'ring-white'}`} />
              </div>

              <div className={`${isCollapsed ? 'lg:hidden' : 'block'} min-w-0`}>
                <div className="flex items-center gap-1.5">
                  <span className={`text-sm font-extrabold tracking-tight truncate ${isDark ? 'text-white' : 'text-[#24212C]'}`}>
                    Oursell
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[#F3EEFF] border border-[#6941E8]/25 text-[#6941E8] text-[9px] font-bold uppercase tracking-widest">
                    CORE
                  </span>
                </div>
                <p className={`text-[10px] font-medium truncate ${isDark ? 'text-slate-400' : 'text-[#77716C]'}`}>
                  Super Admin Console
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onCloseMobile}
              className={`lg:hidden w-8 h-8 rounded-[10px] flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white'
                  : 'bg-[#FAF3E6] hover:bg-[#F5EFE4] text-[#77716C] hover:text-[#24212C]'
              }`}
              aria-label="Close Sidebar"
            >
              <X className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleCollapse}
              title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              className={`hidden lg:flex w-7 h-7 rounded-[9px] items-center justify-center transition-all duration-150 cursor-pointer shrink-0 ${
                isDark
                  ? 'bg-white/[0.06] hover:bg-[#25A56A] text-slate-400 hover:text-white'
                  : 'bg-[#FAF3E6] hover:bg-[#E9F8F0] text-[#77716C] hover:text-[#25A56A]'
              } ${isCollapsed ? 'lg:hidden' : ''}`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {isCollapsed && (
            <button
              type="button"
              onClick={handleToggleCollapse}
              title="Expand Sidebar"
              className={`hidden lg:flex w-full mt-3 py-1.5 rounded-[10px] items-center justify-center transition-all duration-150 cursor-pointer ${
                isDark
                  ? 'bg-white/[0.05] hover:bg-[#25A56A] text-slate-400 hover:text-white'
                  : 'bg-[#FAF3E6] hover:bg-[#E9F8F0] text-[#77716C] hover:text-[#25A56A]'
              }`}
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
                <div className={`px-3 pb-1 text-[10px] font-bold uppercase tracking-widest ${isDark ? 'text-slate-500' : 'text-[#A19A90]'}`}>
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
                    className={`relative group w-full min-h-[42px] px-3 rounded-[12px] flex items-center ${
                      isCollapsed ? 'lg:justify-center lg:px-0' : 'justify-start'
                    } gap-3 transition-all duration-150 cursor-pointer ${
                      isActive
                        ? isDark
                          ? 'bg-[#25A56A] text-white shadow-primary-glow'
                          : 'bg-[#E9F8F0] text-[#25A56A] font-bold'
                        : isDark
                        ? 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
                        : 'text-[#5B5550] hover:text-[#24212C] hover:bg-[#FAF3E6]'
                    }`}
                  >
                    {isActive && !isCollapsed && (
                      <span
                        className={`absolute start-0 top-2 bottom-2 w-1 rounded-e-full ${
                          isDark ? 'bg-white/90' : 'bg-[#25A56A]'
                        }`}
                      />
                    )}

                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 transition-transform duration-150 ${
                        isActive
                          ? isDark
                            ? 'text-white stroke-[2.3]'
                            : 'text-[#25A56A] stroke-[2.3]'
                          : isDark
                          ? 'text-slate-400 group-hover:text-white stroke-[1.9]'
                          : 'text-[#77716C] group-hover:text-[#24212C] stroke-[1.9]'
                      }`}
                    />

                    <span
                      className={`${isCollapsed ? 'lg:hidden' : 'block'} text-[13px] font-semibold tracking-tight truncate`}
                    >
                      {item.label}
                    </span>

                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`${
                          isCollapsed ? 'lg:hidden' : 'inline-flex'
                        } ms-auto px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isActive
                            ? isDark
                              ? 'bg-white text-[#25A56A]'
                              : 'bg-[#25A56A] text-white'
                            : 'bg-[#FFF3BF] text-[#6E5200] border border-[#FFD84D]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}

                    {item.badge !== undefined && item.badge > 0 && isCollapsed && (
                      <span className={`hidden lg:block absolute top-2 end-2.5 w-2 h-2 rounded-full bg-[#25A56A] ring-2 ${isDark ? 'ring-[#0B1220]' : 'ring-white'}`} />
                    )}

                    {isCollapsed && (
                      <span className="hidden lg:block absolute start-[72px] px-3 py-1.5 rounded-[10px] bg-[#24212C] text-white text-xs font-bold whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50">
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
        <div className={`p-3 border-t space-y-2 ${isDark ? 'border-white/[0.07]' : 'border-[#E9E0D3]'}`}>
          <div
            className={`flex items-center ${
              isCollapsed ? 'lg:flex-col lg:p-1' : 'justify-between px-2.5 py-1.5'
            } gap-1 rounded-[11px] border ${
              isDark ? 'bg-white/[0.04] border-white/[0.06]' : 'bg-[#FAF3E6] border-[#E9E0D3]'
            }`}
          >
            <span className={`${isCollapsed ? 'lg:hidden' : 'block'} text-[11px] font-semibold ${isDark ? 'text-slate-400' : 'text-[#77716C]'}`}>
              Appearance
            </span>
            <div className={`flex ${isCollapsed ? 'lg:flex-col' : ''} items-center gap-1`}>
              <button
                type="button"
                onClick={() => {
                  if (isDark) toggleTheme();
                }}
                title="Warm Editorial Light Theme"
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center transition cursor-pointer ${
                  !isDark
                    ? 'bg-[#25A56A] text-white shadow-xs'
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
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-[#25A56A] text-white shadow-xs'
                    : 'text-[#77716C] hover:text-[#24212C]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className={`flex ${isCollapsed ? 'lg:flex-col' : ''} items-center gap-1.5`}>
            <button
              type="button"
              onClick={() => alert('OURSELL Dev Core Operating System v3.2.1 • Enterprise Build')}
              title="System Documentation & Help"
              className={`flex-1 min-h-[38px] px-3 rounded-[11px] flex items-center justify-center gap-2 transition cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  : 'text-[#77716C] hover:text-[#24212C] hover:bg-[#FAF3E6]'
              } ${isCollapsed ? 'lg:px-0 lg:w-full' : ''}`}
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
              className={`flex-1 min-h-[38px] px-3 rounded-[11px] flex items-center justify-center gap-2 transition cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                  : 'text-[#77716C] hover:text-[#C9363B] hover:bg-rose-50'
              } ${isCollapsed ? 'lg:px-0 lg:w-full' : ''}`}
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
