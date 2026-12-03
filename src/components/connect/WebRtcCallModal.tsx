'use client';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type { CallType, StaffMemberSummary } from '@/types/connect';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  RefreshCw,
  Wifi,
  Users,
  Volume2,
} from 'lucide-react';

interface ActiveCallProps {
  callId: string;
  businessId: string;
  currentStaffId: string;
  currentStaffName: string;
  callType: CallType;
  isGroup: boolean;
  isCaller: boolean;
  participants: StaffMemberSummary[];
  onClose: () => void;
}

export function WebRtcCallModal({
  callId,
  businessId,
  currentStaffId,
  currentStaffName,
  callType,
  isGroup,
  isCaller,
  participants,
  onClose,
}: ActiveCallProps) {
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(callType === 'video');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [connState, setConnState] = useState<string>('connecting');
  const [durationSec, setDurationSec] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteMediaStates, setRemoteMediaStates] = useState<
    Record<string, { isMuted: boolean; isCameraOn: boolean }>
  >({});

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const channelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>['channel']> | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  const cleanupMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    const supabase = getSupabaseBrowserClient();
    if (supabase && channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, []);

  // Call duration timer
  useEffect(() => {
    if (connState !== 'connected') return;
    const timer = setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [connState]);

  const createPeerConnection = useCallback(
    (remoteStaffId: string) => {
      const existing = peersRef.current.get(remoteStaffId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && channelRef.current) {
          channelRef.current.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: {
              from: currentStaffId,
              to: remoteStaffId,
              type: 'ice-candidate',
              candidate: event.candidate,
            },
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [remoteStaffId]: stream }));
          setConnState('connected');
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setConnState('connected');
        else if (st === 'disconnected' || st === 'failed') setConnState(st);
      };

      peersRef.current.set(remoteStaffId, pc);
      return pc;
    },
    [currentStaffId]
  );

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        // 1. Fetch STUN/TURN config
        const iceRes = await fetch('/api/connect/calls/ice');
        if (iceRes.ok) {
          const iceData = await iceRes.json();
          if (Array.isArray(iceData.iceServers)) {
            iceServersRef.current = iceData.iceServers;
          }
          setTurnConfigured(Boolean(iceData.turnConfigured));
        }

        // 2. Request mic/camera ONLY now when user initiates or joins
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType === 'video' ? { facingMode } : false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        // 3. Join Supabase Realtime signalling channel
        const supabase = getSupabaseBrowserClient();
        if (!supabase) {
          setMediaError('Supabase Realtime is not configured.');
          return;
        }

        const channel = supabase.channel(`oursell:call:${businessId}:${callId}`, {
          config: { broadcast: { self: false } },
        });
        channelRef.current = channel;

        channel
          .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }) => {
            if (!payload || (payload.to && payload.to !== currentStaffId)) return;
            const fromId = payload.from as string;
            if (!fromId || fromId === currentStaffId) return;

            if (payload.type === 'peer-ready') {
              const pc = createPeerConnection(fromId);
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: { from: currentStaffId, to: fromId, type: 'offer', sdp: offer },
              });
            } else if (payload.type === 'offer') {
              const pc = createPeerConnection(fromId);
              await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: { from: currentStaffId, to: fromId, type: 'answer', sdp: answer },
              });
            } else if (payload.type === 'answer') {
              const pc = peersRef.current.get(fromId);
              if (pc) {
                await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
              }
            } else if (payload.type === 'ice-candidate' && payload.candidate) {
              const pc = peersRef.current.get(fromId);
              if (pc) {
                await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
              }
            } else if (payload.type === 'media-state') {
              setRemoteMediaStates((prev) => ({
                ...prev,
                [fromId]: {
                  isMuted: Boolean(payload.isMuted),
                  isCameraOn: Boolean(payload.isCameraOn),
                },
              }));
            } else if (payload.type === 'hangup') {
              const pc = peersRef.current.get(fromId);
              if (pc) {
                pc.close();
                peersRef.current.delete(fromId);
              }
              setRemoteStreams((prev) => {
                const copy = { ...prev };
                delete copy[fromId];
                return copy;
              });
              if (!isGroup) {
                cleanupMedia();
                onClose();
              }
            }
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              // Announce readiness to existing peers
              channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: { from: currentStaffId, type: 'peer-ready' },
              });
            }
          });
      } catch (err) {
        setMediaError(
          err instanceof Error
            ? err.message
            : 'Could not access microphone/camera. Please allow browser permissions.'
        );
      }
    }

    init();
    return () => {
      cancelled = true;
      cleanupMedia();
    };
  }, [callId, businessId, currentStaffId, callType, isGroup, createPeerConnection, cleanupMedia, onClose, facingMode]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    channelRef.current?.send({
      type: 'broadcast',
      event: 'webrtc-signal',
      payload: { from: currentStaffId, type: 'media-state', isMuted: next, isCameraOn },
    });
    fetch(`/api/connect/calls/${callId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_media', isMuted: next }),
    }).catch(() => {});
  };

  const toggleCamera = () => {
    if (callType !== 'video') return;
    const next = !isCameraOn;
    setIsCameraOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    channelRef.current?.send({
      type: 'broadcast',
      event: 'webrtc-signal',
      payload: { from: currentStaffId, type: 'media-state', isMuted, isCameraOn: next },
    });
    fetch(`/api/connect/calls/${callId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_media', isCameraOn: next }),
    }).catch(() => {});
  };

  const handleHangup = async () => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'webrtc-signal',
      payload: { from: currentStaffId, type: 'hangup' },
    });
    await fetch(`/api/connect/calls/${callId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: isGroup && !isCaller ? 'leave' : 'end' }),
    }).catch(() => {});
    cleanupMedia();
    onClose();
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const remoteEntries = Object.entries(remoteStreams);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-teal-600 flex items-center justify-center font-bold">
            {isGroup ? <Users className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="font-bold text-base">
              {isGroup
                ? `Group ${callType === 'video' ? 'Video' : 'Voice'} Call`
                : participants.find((p) => p.id !== currentStaffId)?.name || 'Staff Call'}
            </h3>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Wifi className={`w-3.5 h-3.5 ${connState === 'connected' ? 'text-emerald-400' : 'text-amber-400'}`} />
                {connState === 'connected' ? formatDuration(durationSec) : connState}
              </span>
              {!turnConfigured && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                  STUN P2P
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Center Media Grid */}
      <div className="flex-1 flex items-center justify-center my-4 overflow-hidden">
        {mediaError ? (
          <div className="max-w-md bg-red-950/60 border border-red-700/60 rounded-2xl p-5 text-center">
            <p className="text-sm font-semibold text-red-200">{mediaError}</p>
            <button
              onClick={handleHangup}
              className="mt-4 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-500"
            >
              Close Call
            </button>
          </div>
        ) : (
          <div
            className={`grid gap-4 w-full max-w-4xl ${
              remoteEntries.length <= 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-2 md:grid-cols-3'
            }`}
          >
            {/* Remote Streams */}
            {remoteEntries.length === 0 ? (
              <div className="bg-slate-900/80 border border-slate-800 rounded-3xl h-64 sm:h-80 flex flex-col items-center justify-center gap-3">
                <div className="w-16 h-16 rounded-full bg-teal-700/40 border border-teal-500/40 flex items-center justify-center text-2xl font-bold animate-pulse">
                  {(participants.find((p) => p.id !== currentStaffId)?.name || 'S')[0]}
                </div>
                <p className="text-sm text-slate-300">Waiting for participant to join...</p>
              </div>
            ) : (
              remoteEntries.map(([peerId, stream]) => {
                const peerInfo = participants.find((p) => p.id === peerId);
                const state = remoteMediaStates[peerId];
                return (
                  <div
                    key={peerId}
                    className="relative bg-slate-900 border border-slate-800 rounded-3xl h-64 sm:h-80 overflow-hidden flex items-center justify-center"
                  >
                    <RemoteMediaElement stream={stream} isVideo={callType === 'video'} />
                    <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-slate-950/75 text-xs font-semibold flex items-center gap-2">
                      <span>{peerInfo?.name || 'Staff'}</span>
                      {state?.isMuted && <MicOff className="w-3 h-3 text-red-400" />}
                    </div>
                  </div>
                );
              })
            )}

            {/* Local Stream */}
            <div className="relative bg-slate-900 border border-slate-800 rounded-3xl h-64 sm:h-80 overflow-hidden flex items-center justify-center">
              {callType === 'video' && isCameraOn ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center text-xl font-bold">
                    {currentStaffName[0]}
                  </div>
                  <span className="text-xs text-slate-400">
                    {callType === 'video' ? 'Camera Off' : 'Voice Active'}
                  </span>
                </div>
              )}
              <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-slate-950/75 text-xs font-semibold">
                You {isMuted ? '(Muted)' : ''}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-center gap-4">
        <button
          onClick={toggleMute}
          className={`p-4 rounded-2xl transition ${
            isMuted ? 'bg-red-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {callType === 'video' && (
          <>
            <button
              onClick={toggleCamera}
              className={`p-4 rounded-2xl transition ${
                !isCameraOn ? 'bg-red-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
              }`}
              title={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
            >
              {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
              className="p-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white transition"
              title="Switch Camera"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          onClick={handleHangup}
          className="px-6 py-4 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold flex items-center gap-2 transition shadow-lg shadow-red-600/30"
          title="End Call"
        >
          <PhoneOff className="w-5 h-5" />
          <span>End</span>
        </button>
      </div>
    </div>
  );
}

function RemoteMediaElement({ stream, isVideo }: { stream: MediaStream; isVideo: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      className={isVideo ? 'w-full h-full object-cover' : 'hidden'}
    />
  );
}
