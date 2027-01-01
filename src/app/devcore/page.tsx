'use client';

import React, { useState, useEffect } from 'react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import { DevCoreSidebar } from '@/components/devcore/DevCoreSidebar';
import { DevCoreHeader } from '@/components/devcore/DevCoreHeader';
import { DevCoreLoginCard } from '@/components/devcore/DevCoreLoginCard';
import { DevCoreFirstLoginModal } from '@/components/devcore/DevCoreFirstLoginModal';
import { DevCoreCreateStoreModal } from '@/components/devcore/DevCoreCreateStoreModal';

import { DevCoreOverviewSection } from '@/components/devcore/DevCoreOverviewSection';
import { DevCoreInboxSection } from '@/components/devcore/DevCoreInboxSection';
import { DevCoreAccountsSection } from '@/components/devcore/DevCoreAccountsSection';
import { DevCorePermissionsSection } from '@/components/devcore/DevCorePermissionsSection';
import { DevCoreUsersSection } from '@/components/devcore/DevCoreUsersSection';
import { DevCoreSubscriptionsSection } from '@/components/devcore/DevCoreSubscriptionsSection';
import { DevCoreStorageSection } from '@/components/devcore/DevCoreStorageSection';
import { DevCoreSoftwareSection } from '@/components/devcore/DevCoreSoftwareSection';
import { DevCoreActivityLogsSection } from '@/components/devcore/DevCoreActivityLogsSection';
import { DevCoreAppDeveloperSection } from '@/components/devcore/DevCoreAppDeveloperSection';
import { DevCoreSettingsSection } from '@/components/devcore/DevCoreSettingsSection';

export default function DevCorePage() {
  const { isAuthenticated, activeTab, loadAllData, checkSession, theme } = useDevCoreStore();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    useDevCoreStore.setState({ isFirstLoginModalOpen: false, mustChangePassword: false });
    checkSession().then((authenticated) => {
      if (authenticated) {
        loadAllData();
      }
    });
  }, [checkSession, loadAllData]);

  if (!isAuthenticated) {
    return <DevCoreLoginCard />;
  }

  const isDark = theme === 'dark';

  return (
    <div
      className={`min-h-screen font-sans flex transition-colors duration-200 relative overflow-x-hidden ${
        isDark
          ? 'bg-[#080D17] text-[#F8FAFC]'
          : 'dot-grid-subtle text-[#24212C]'
      }`}
    >
      {/* Subtle Ambient Accent Glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-0 ${
          isDark
            ? 'bg-[radial-gradient(ellipse_at_top_left,rgba(37,165,106,0.12),transparent_48%),radial-gradient(ellipse_at_bottom_right,rgba(105,65,232,0.08),transparent_45%)]'
            : 'bg-[radial-gradient(ellipse_at_top_left,rgba(37,165,106,0.05),transparent_48%),radial-gradient(ellipse_at_bottom_right,rgba(105,65,232,0.04),transparent_45%)]'
        }`}
      />

      <DevCoreFirstLoginModal />
      <DevCoreCreateStoreModal />

      {/* Collapsible Sidebar (Desktop lg+) */}
      <div className="hidden lg:block shrink-0 ps-3 py-3 relative z-20">
        <DevCoreSidebar
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        />
      </div>

      {/* Mobile Drawer Navigation */}
      <div className="lg:hidden">
        <DevCoreSidebar
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />
      </div>

      {/* Main Control Centre Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto min-h-screen relative z-10">
        <DevCoreHeader onOpenMobileMenu={() => setIsMobileSidebarOpen(true)} />

        <main className="flex-1 p-3 sm:p-6 max-w-[1600px] w-full mx-auto space-y-6 animate-oursell-fade-up">
          {activeTab === 'overview' && <DevCoreOverviewSection />}
          {activeTab === 'inbox' && <DevCoreInboxSection />}
          {activeTab === 'active-accounts' && <DevCoreAccountsSection />}
          {activeTab === 'permissions' && <DevCorePermissionsSection />}
          {activeTab === 'user-management' && <DevCoreUsersSection />}
          {activeTab === 'subscription-management' && <DevCoreSubscriptionsSection />}
          {activeTab === 'storage-management' && <DevCoreStorageSection />}
          {activeTab === 'software-management' && <DevCoreSoftwareSection />}
          {activeTab === 'activity-logs' && <DevCoreActivityLogsSection />}
          {activeTab === 'app-developer' && <DevCoreAppDeveloperSection />}
          {activeTab === 'system-settings' && <DevCoreSettingsSection />}
        </main>

        <footer
          className={`px-6 py-4 border-t text-center text-[11px] font-medium tracking-wide transition-colors ${
            isDark
              ? 'border-slate-800/80 text-slate-500 bg-[#080D17]/80'
              : 'border-[#E9E0D3] text-[#77716C] bg-white/75 backdrop-blur-xs'
          }`}
        >
          Powered by <span className={isDark ? 'font-bold text-white' : 'font-bold text-[#24212C]'}>OURSELL</span> &bull; Dev Core Enterprise Control Centre
        </footer>
      </div>
    </div>
  );
}
