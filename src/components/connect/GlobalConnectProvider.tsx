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
  const showOllieAssistant = !pathname?.startsWith('/devcore') && !pathname?.startsWith('/pos/kiosk');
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

    const handleSendInvite = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (!detail) return;
      channel.send({
        type: 'broadcast',
        event: 'call:invite',
        payload: detail,
      });
    };
    window.addEventListener('oursell:broadcast-call-invite', handleSendInvite);

    return () => {
      window.removeEventListener('oursell:broadcast-call-invite', handleSendInvite);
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
        <div className="no-print fixed top-4 end-4 z-50 w-80 bg-white text-[#24212C] rounded-[18px] p-4 shadow-[0_14px_40px_rgba(20,35,60,0.16)] border border-[#E9E0D3] animate-oursell-fade-up">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-[12px] bg-[#25A56A] text-white flex items-center justify-center animate-pulse shrink-0">
              {incomingCall.callType === 'video' ? (
                <Video className="w-5 h-5" />
              ) : (
                <PhoneIncoming className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold text-[#25A56A] uppercase tracking-wider">
                Incoming {incomingCall.callType} call
              </p>
              <p className="text-sm font-bold text-[#24212C] truncate">{incomingCall.callerName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4">
            <button
              onClick={handleRejectCall}
              className="flex-1 py-2.5 rounded-[11px] bg-rose-50 hover:bg-rose-100 text-[#C9363B] border border-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Decline
            </button>
            <button
              onClick={handleAcceptCall}
              className="flex-1 py-2.5 rounded-[11px] bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(37,165,106,0.3)] cursor-pointer"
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
