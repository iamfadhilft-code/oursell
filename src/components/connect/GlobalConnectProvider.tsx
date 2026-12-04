'use client';
import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { usePosStore } from '@/store/usePosStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { OllieFloatingAssistant } from '@/components/ollie/OllieFloatingAssistant';
import { WebRtcCallModal } from '@/components/connect/WebRtcCallModal';
import type { CallType, StaffMemberSummary } from '@/types/connect';
import { PhoneIncoming, PhoneOff, Video, Phone } from 'lucide-react';

const PUBLIC_OR_EXCLUDED_PREFIXES = [
  '/login',
  '/login-brand',
  '/register-brand',
  '/store/',
  '/stores',
  '/devcore',
];

export function GlobalConnectProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthenticated = useBrandAuthStore((s) => s.isAuthenticated);
  const currentAccount = useBrandAuthStore((s) => s.currentAccount);
  const { activeBrandId, activeCashier } = usePosStore();

  const [incomingCall, setIncomingCall] = useState<{
    callId: string;
    callerId: string;
    callerName: string;
    callType: CallType;
    isGroup: boolean;
  } | null>(null);

  const [acceptedCall, setAcceptedCall] = useState<{
    callId: string;
    callType: CallType;
    isGroup: boolean;
    participants: StaffMemberSummary[];
  } | null>(null);

  const isExcludedRoute =
    pathname === '/' ||
    PUBLIC_OR_EXCLUDED_PREFIXES.some((prefix) => pathname?.startsWith(prefix));

  const showAuthorisedTools = Boolean(isAuthenticated && activeBrandId && !isExcludedRoute);
  const showOllieAssistant = !pathname?.startsWith('/devcore');
  const currentStaffId = currentAccount?.id || activeCashier.id || '';

  // Presence heartbeat
  useEffect(() => {
    if (!showAuthorisedTools || !currentStaffId) return;

    const sendPresence = (status: 'online' | 'offline') => {
      fetch('/api/connect/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        keepalive: status === 'offline',
      }).catch(() => {});
    };

    sendPresence('online');
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendPresence('online');
      }
    }, 45_000);

    const handleUnload = () => sendPresence('offline');
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [showAuthorisedTools, currentStaffId]);

  // Listen for incoming calls across the whole authorised app
  useEffect(() => {
    if (!showAuthorisedTools || !activeBrandId || !currentStaffId) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase.channel(`oursell:shop:${activeBrandId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'call:invite' }, ({ payload }) => {
        if (!payload) return;
        const targets: string[] = Array.isArray(payload.participantIds) ? payload.participantIds : [];
        if (payload.callerId !== currentStaffId && targets.includes(currentStaffId)) {
          setIncomingCall({
            callId: payload.callId,
            callerId: payload.callerId,
            callerName: payload.callerName || 'Teammate',
            callType: payload.callType === 'video' ? 'video' : 'voice',
            isGroup: Boolean(payload.isGroup),
          });
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [showAuthorisedTools, activeBrandId, currentStaffId]);

  const handleAcceptCall = async () => {
    if (!incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);

    await fetch(`/api/connect/calls/${call.callId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'accept' }),
    }).catch(() => {});

    setAcceptedCall({
      callId: call.callId,
      callType: call.callType,
      isGroup: call.isGroup,
      participants: [
        {
          id: call.callerId,
          business_id: activeBrandId,
          employee_id: '',
          name: call.callerName,
          email: null,
          role: 'STORE_STAFF',
          avatar_url: null,
          outlet_id: null,
          is_active: true,
        },
      ],
    });
  };

  const handleRejectCall = async () => {
    if (!incomingCall) return;
    const callId = incomingCall.callId;
    setIncomingCall(null);
    await fetch(`/api/connect/calls/${callId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject' }),
    }).catch(() => {});
  };

  return (
    <>
      {children}

      {showOllieAssistant && <OllieFloatingAssistant />}

      {/* Global Incoming Call Banner */}
      {incomingCall && (
        <div className="no-print fixed top-4 right-4 z-50 w-80 bg-slate-900 text-white rounded-3xl p-4 shadow-2xl border border-slate-700 animate-in fade-in slide-in-from-top-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-teal-600 flex items-center justify-center animate-pulse shrink-0">
              {incomingCall.callType === 'video' ? (
                <Video className="w-5 h-5" />
              ) : (
                <PhoneIncoming className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#C4F12A] uppercase tracking-wider">
                Incoming {incomingCall.callType} call
              </p>
              <p className="text-sm font-bold truncate">{incomingCall.callerName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4">
            <button
              onClick={handleRejectCall}
              className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Decline
            </button>
            <button
              onClick={handleAcceptCall}
              className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5" />
              Accept
            </button>
          </div>
        </div>
      )}

      {acceptedCall && activeBrandId && (
        <WebRtcCallModal
          callId={acceptedCall.callId}
          businessId={activeBrandId}
          currentStaffId={currentStaffId}
          currentStaffName={activeCashier.name}
          callType={acceptedCall.callType}
          isGroup={acceptedCall.isGroup}
          isCaller={false}
          participants={acceptedCall.participants}
          onClose={() => setAcceptedCall(null)}
        />
      )}
    </>
  );
}
