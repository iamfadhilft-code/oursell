'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import type { NotificationItem, NotificationPreferences } from '@/types/connect';
import { Bell, CheckCheck, Settings2, X } from 'lucide-react';

export function NotificationBellPopover() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    new_private_message: true,
    new_group_message: true,
    incoming_call: true,
    missed_call: true,
    ollie_alerts: true,
    web_push_enabled: false,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = async () => {
    if (!useBrandAuthStore.getState().isAuthenticated) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    try {
      const res = await fetch('/api/connect/notifications');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setNotifications(data.notifications || []);
        setUnreadCount(Number(data.unreadCount || 0));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 45_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [isOpen]);

  const handleOpenPrefs = async () => {
    setShowPrefs((v) => !v);
    const res = await fetch('/api/connect/notifications/preferences').catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      if (data.success && data.preferences) setPrefs(data.preferences);
    }
  };

  const handleSavePref = async (key: keyof NotificationPreferences, value: boolean) => {
    if (key === 'web_push_enabled' && value && typeof window !== 'undefined' && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
    }
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    await fetch('/api/connect/notifications/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    }).catch(() => {});
  };

  const handleMarkAllRead = async () => {
    await fetch('/api/connect/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  };

  const handleClickNotif = async (n: NotificationItem) => {
    if (!n.is_read) {
      await fetch('/api/connect/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: n.id }),
      }).catch(() => {});
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    if (n.action_url) {
      setIsOpen(false);
      router.push(n.action_url);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => {
          setIsOpen((v) => !v);
          if (!isOpen) loadNotifications();
        }}
        className="relative p-1.5 text-[#77716C] hover:text-slate-600 rounded-lg hover:bg-[#F5EFE4] transition"
        title="Notifications"
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 bg-[#25A56A] text-white text-[9px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-white rounded-[14px] border border-[#E9E0D3] shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E9E0D3] flex items-center justify-between">
            <span className="text-xs font-bold text-[#24212C]">Notifications</span>
            <div className="flex items-center gap-1">
              <button
                onClick={handleMarkAllRead}
                className="p-1.5 rounded-lg text-[#77716C] hover:text-[#25A56A] hover:bg-[#E9F8F0]"
                title="Mark all as read"
              >
                <CheckCheck className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleOpenPrefs}
                className={`p-1.5 rounded-lg ${
                  showPrefs ? 'bg-[#E9F8F0] text-[#25A56A]' : 'text-[#77716C] hover:text-slate-700'
                }`}
                title="Notification Preferences"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-[#77716C] hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showPrefs ? (
            <div className="p-4 space-y-2.5 text-xs">
              <p className="font-bold text-slate-700">Notification Preferences</p>
              {[
                { key: 'new_private_message', label: 'Private Messages' },
                { key: 'new_group_message', label: 'Group Messages' },
                { key: 'incoming_call', label: 'Incoming Calls' },
                { key: 'missed_call', label: 'Missed Calls' },
                { key: 'ollie_alerts', label: 'Ollie AI Alerts' },
                { key: 'web_push_enabled', label: 'Browser Web Push' },
              ].map((item) => (
                <label key={item.key} className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-600">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[item.key as keyof NotificationPreferences])}
                    onChange={(e) =>
                      handleSavePref(item.key as keyof NotificationPreferences, e.target.checked)
                    }
                  />
                </label>
              ))}
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-[#E9E0D3]/70">
              {notifications.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#77716C]">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleClickNotif(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-[#FAF3E6]/70 transition ${
                      n.is_read ? 'opacity-70' : 'bg-[#E9F8F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#24212C] truncate">{n.title}</span>
                      {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#25A56A] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#77716C] mt-0.5 line-clamp-2">{n.message}</p>
                    <span className="text-[10px] text-[#77716C] mt-1 block">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
