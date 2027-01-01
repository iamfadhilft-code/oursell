'use client';
import React, { useEffect, useState } from 'react';
import type { CallRecord, CallType, StaffMemberSummary } from '@/types/connect';
import { getCached, setCached } from '@/lib/clientCache';
import { Phone, Video, PhoneIncoming, PhoneMissed, PhoneOutgoing, Users } from 'lucide-react';

const CALLS_CACHE_KEY = 'connect_calls_v1';

export function CallsPanel({
  currentStaffId,
  staffList,
  onStartCall,
}: {
  currentStaffId: string;
  staffList: StaffMemberSummary[];
  onStartCall: (params: {
    callType: CallType;
    participantIds: string[];
    isGroup: boolean;
  }) => void;
}) {
  const [calls, setCalls] = useState<CallRecord[]>(() => getCached<CallRecord[]>(CALLS_CACHE_KEY)?.data || []);
  const [loading, setLoading] = useState(() => !getCached<CallRecord[]>(CALLS_CACHE_KEY));
  const [selectedGroupStaff, setSelectedGroupStaff] = useState<string[]>([]);

  const loadCalls = async () => {
    const hasCache = Boolean(getCached<CallRecord[]>(CALLS_CACHE_KEY));
    if (!hasCache) setLoading(true);
    try {
      const res = await fetch('/api/connect/calls');
      const data = await res.json();
      if (data.success) {
        const nextCalls = data.calls || [];
        setCalls(nextCalls);
        setCached(CALLS_CACHE_KEY, nextCalls);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCalls();
  }, []);

  const otherStaff = staffList.filter((s) => s.id !== currentStaffId);

  const toggleGroupMember = (id: string) => {
    setSelectedGroupStaff((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-4 overflow-hidden">
      {/* Left: Start 1:1 or Group Call */}
      <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col overflow-hidden">
        <h3 className="font-bold text-sm text-[#24212C] mb-1">Start a Call</h3>
        <p className="text-xs text-[#77716C] mb-4">
          Select a teammate for a 1:1 call or pick multiple for a group call.
        </p>

        {selectedGroupStaff.length > 0 && (
          <div className="mb-4 p-3 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/25 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1B8754]">
              {selectedGroupStaff.length} selected
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  onStartCall({
                    callType: 'voice',
                    participantIds: selectedGroupStaff,
                    isGroup: selectedGroupStaff.length > 1,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-[#25A56A] text-white text-xs font-bold flex items-center gap-1 hover:bg-[#1B8754]"
              >
                <Phone className="w-3.5 h-3.5" />
                Voice
              </button>
              <button
                onClick={() =>
                  onStartCall({
                    callType: 'video',
                    participantIds: selectedGroupStaff,
                    isGroup: selectedGroupStaff.length > 1,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1 hover:bg-slate-800"
              >
                <Video className="w-3.5 h-3.5" />
                Video
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-2">
          {otherStaff.map((s) => {
            const isSelected = selectedGroupStaff.includes(s.id);
            const isOnline = s.presence?.status === 'online';
            return (
              <div
                key={s.id}
                className={`p-3 rounded-[14px] border transition flex items-center justify-between ${
                  isSelected ? 'border-teal-500 bg-[#E9F8F0]' : 'border-[#E9E0D3] hover:bg-[#FAF3E6]/70'
                }`}
              >
                <button
                  onClick={() => toggleGroupMember(s.id)}
                  className="flex items-center gap-3 text-left flex-1 min-w-0"
                >
                  <div className="relative w-9 h-9 rounded-full bg-[#D1F2E1] text-[#1B8754] font-bold text-xs flex items-center justify-center shrink-0">
                    {s.name.slice(0, 2).toUpperCase()}
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white ${
                        isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#24212C] truncate">{s.name}</p>
                    <p className="text-[11px] text-[#77716C]">
                      {s.role === 'STORE_ADMIN' ? 'Admin' : 'Staff'} • {isOnline ? 'Online' : 'Offline'}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() =>
                      onStartCall({ callType: 'voice', participantIds: [s.id], isGroup: false })
                    }
                    className="p-2 rounded-xl text-[#25A56A] hover:bg-[#E9F8F0]"
                    title="Voice Call"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() =>
                      onStartCall({ callType: 'video', participantIds: [s.id], isGroup: false })
                    }
                    className="p-2 rounded-xl text-slate-700 hover:bg-[#F5EFE4]"
                    title="Video Call"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Call History */}
      <div className="lg:col-span-2 bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col overflow-hidden">
        <h3 className="font-bold text-sm text-[#24212C] mb-4">Recent Call History</h3>
        <div className="flex-1 overflow-y-auto space-y-2">
          {loading ? (
            <p className="text-xs text-[#77716C]">Loading call history...</p>
          ) : calls.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#77716C] text-sm">
              <Phone className="w-9 h-9 mb-2 text-slate-300" />
              <p>No calls recorded yet.</p>
            </div>
          ) : (
            calls.map((c) => {
              const isOutgoing = c.caller_id === currentStaffId;
              const isMissed = c.status === 'missed' || c.status === 'rejected';
              const others = (c.participants || []).filter((p) => p.staff_id !== currentStaffId);
              const title = c.is_group
                ? `Group Call (${(c.participants || []).length} participants)`
                : isOutgoing
                ? others[0]?.staff?.name || 'Teammate'
                : c.caller?.name || 'Teammate';

              return (
                <div
                  key={c.id}
                  className="p-3.5 rounded-[14px] border border-[#E9E0D3] flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        isMissed
                          ? 'bg-red-50 text-red-600'
                          : isOutgoing
                          ? 'bg-[#E9F8F0] text-[#25A56A]'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {c.is_group ? (
                        <Users className="w-4 h-4" />
                      ) : isMissed ? (
                        <PhoneMissed className="w-4 h-4" />
                      ) : isOutgoing ? (
                        <PhoneOutgoing className="w-4 h-4" />
                      ) : (
                        <PhoneIncoming className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#24212C]">{title}</p>
                      <p className="text-[11px] text-[#77716C]">
                        {c.call_type === 'video' ? 'Video' : 'Voice'} • {c.status}
                        {c.duration_seconds > 0 ? ` • ${c.duration_seconds}s` : ''} •{' '}
                        {new Date(c.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
