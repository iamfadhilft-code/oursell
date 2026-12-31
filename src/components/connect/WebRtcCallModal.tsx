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
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const channelRef = useRef<ReturnType<
    NonNullable<ReturnType<typeof getSupabaseBrowserClient>>['channel']
  > | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const readyPingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const cleanupMedia = useCallback(() => {
    if (readyPingRef.current) {
      clearInterval(readyPingRef.current);
      readyPingRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    pendingIceRef.current.clear();
    const supabase = getSupabaseBrowserClient();
    if (supabase && channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, []);

  // Flush any ICE candidates received before remoteDescription was applied
  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current.get(peerId);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const cand of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale candidate
      }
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

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });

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
              candidate: event.candidate.toJSON(),
            },
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        setRemoteStreams((prev) => ({ ...prev, [remoteStaffId]: stream }));
        setConnState('connected');
        if (readyPingRef.current) {
          clearInterval(readyPingRef.current);
          readyPingRef.current = null;
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          setConnState('connected');
        } else if (st === 'failed') {
          setConnState('reconnecting');
          try {
            pc.restartIce();
          } catch {
            setConnState('failed');
          }
        } else if (st === 'disconnected') {
          setConnState('disconnected');
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          setConnState('connected');
        }
      };

      peersRef.current.set(remoteStaffId, pc);
      return pc;
    },
    [currentStaffId]
  );

  // Main WebRTC setup effect (intentionally does NOT depend on facingMode so camera flips never drop calls!)
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        // 1. Fetch STUN/TURN config
        const iceRes = await fetch('/api/connect/calls/ice');
        if (iceRes.ok) {
          const iceData = await iceRes.json();
          if (Array.isArray(iceData.iceServers) && iceData.iceServers.length > 0) {
            iceServersRef.current = iceData.iceServers;
          }
          setTurnConfigured(Boolean(iceData.turnConfigured));
        }

        // 2. Request mic/camera only when initiating/joining
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setMediaError(
            'Your browser blocked camera/microphone access. Please open OURSELL over HTTPS (or localhost) and grant permissions.'
          );
          return;
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: callType === 'video' ? { facingMode: facingModeRef.current } : false,
          });
        } catch (err) {
          // If video camera failed on a video call, try audio-only fallback automatically
          if (callType === 'video') {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setIsCameraOn(false);
          } else {
            throw err;
          }
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        // 3. Join Supabase Realtime P2P signalling channel (unique per business + callId)
        const supabase = getSupabaseBrowserClient();
        if (!supabase) {
          setMediaError('Supabase Realtime is not configured.');
          return;
        }

        const channelName = `oursell:call:${businessId}:${callId}`;
        const existingChannel = supabase.getChannels().find((c) => c.topic === `realtime:${channelName}`);
        if (existingChannel) {
          supabase.removeChannel(existingChannel);
        }

        const channel = supabase.channel(channelName, {
          config: { broadcast: { self: false } },
        });
        channelRef.current = channel;

        const sendReady = () => {
          channel.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: { from: currentStaffId, type: 'peer-ready' },
          });
        };

        const initiateOffer = async (targetId: string) => {
          const pc = createPeerConnection(targetId);
          if (pc.signalingState !== 'stable') return;
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          channel.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: { from: currentStaffId, to: targetId, type: 'offer', sdp: pc.localDescription },
          });
        };

        channel
          .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }) => {
            if (!payload || (payload.to && payload.to !== currentStaffId)) return;
            const fromId = payload.from as string;
            if (!fromId || fromId === currentStaffId) return;

            try {
              if (payload.type === 'peer-ready') {
                // Deterministic glare-free offerer selection
                const shouldOffer = isGroup
                  ? currentStaffId < fromId
                  : isCaller || currentStaffId < fromId;
                if (shouldOffer) {
                  await initiateOffer(fromId);
                } else {
                  // Remind the offerer we are ready
                  channel.send({
                    type: 'broadcast',
                    event: 'webrtc-signal',
                    payload: { from: currentStaffId, to: fromId, type: 'ready-ack' },
                  });
                }
              } else if (payload.type === 'ready-ack') {
                await initiateOffer(fromId);
              } else if (payload.type === 'offer' && payload.sdp) {
                const pc = createPeerConnection(fromId);
                // Polite peer rollback if offer glare occurs
                if (pc.signalingState !== 'stable') {
                  if (currentStaffId > fromId) {
                    await pc.setLocalDescription({ type: 'rollback' });
                  } else {
                    return;
                  }
                }
                await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
                await flushPendingIce(fromId, pc);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                channel.send({
                  type: 'broadcast',
                  event: 'webrtc-signal',
                  payload: { from: currentStaffId, to: fromId, type: 'answer', sdp: pc.localDescription },
                });
              } else if (payload.type === 'answer' && payload.sdp) {
                const pc = peersRef.current.get(fromId);
                if (pc && pc.signalingState === 'have-local-offer') {
                  await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
                  await flushPendingIce(fromId, pc);
                }
              } else if (payload.type === 'ice-candidate' && payload.candidate) {
                const pc = createPeerConnection(fromId);
                if (pc.remoteDescription && pc.remoteDescription.type) {
                  await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
                } else {
                  const buf = pendingIceRef.current.get(fromId) || [];
                  buf.push(payload.candidate);
                  pendingIceRef.current.set(fromId, buf);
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
                pendingIceRef.current.delete(fromId);
                setRemoteStreams((prev) => {
                  const copy = { ...prev };
                  delete copy[fromId];
                  return copy;
                });
                if (!isGroup) {
                  cleanupMedia();
                  onCloseRef.current();
                }
              }
            } catch (sigErr) {
              console.warn('[OURSELL WebRTC] Signal handling error:', sigErr);
            }
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              sendReady();
              // Retry ready announcement every 2.5s until media connects (handles slow receiver boot)
              readyPingRef.current = setInterval(() => {
                if (peersRef.current.size === 0 || connState === 'connecting') {
                  sendReady();
                }
              }, 2500);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, businessId, currentStaffId, callType, isGroup, isCaller, createPeerConnection, cleanupMedia, flushPendingIce]);

  // Smooth camera flip using replaceTrack (never drops call!)
  const handleSwitchCamera = async () => {
    if (callType !== 'video' || !localStreamRef.current) return;
    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    facingModeRef.current = nextFacing;
    setFacingMode(nextFacing);
    try {
      const newCamStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
        audio: false,
      });
      const newTrack = newCamStream.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTrack = localStreamRef.current.getVideoTracks()[0];
      if (oldTrack) {
        localStreamRef.current.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current.addTrack(newTrack);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      peersRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
        if (sender) sender.replaceTrack(newTrack).catch(() => {});
      });
    } catch {
      // ignore if single-camera device
    }
  };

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
    <div className="fixed inset-0 z-50 dot-grid-warm flex flex-col justify-between p-4 sm:p-6 text-[#24212C]">
      {/* Top Bar */}
      <div className="max-w-5xl w-full mx-auto bg-white border border-[#E9E0D3] rounded-[16px] px-4 py-3 shadow-[0_2px_8px_rgba(20,35,60,0.04)] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#25A56A] text-white flex items-center justify-center font-bold">
            {isGroup ? <Users className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base text-[#24212C]">
              {isGroup
                ? `Group ${callType === 'video' ? 'Video' : 'Voice'} Call`
                : participants.find((p) => p.id !== currentStaffId)?.name || 'Staff Call'}
            </h3>
            <div className="flex items-center gap-2 text-xs text-[#77716C]">
              <span className="inline-flex items-center gap-1 font-medium">
                <Wifi
                  className={`w-3.5 h-3.5 ${
                    connState === 'connected' ? 'text-[#25A56A]' : 'text-[#D99B00]'
                  }`}
                />
                {connState === 'connected' ? formatDuration(durationSec) : connState}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E9F8F0] border border-[#25A56A]/25 text-[#156E44] font-bold">
                {turnConfigured ? 'TURN + P2P' : 'STUN P2P'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Center Media Grid */}
      <div className="flex-1 flex items-center justify-center my-4 overflow-hidden">
        {mediaError ? (
          <div className="max-w-md bg-white border border-rose-200 rounded-[18px] p-6 text-center shadow-[0_8px_30px_rgba(20,35,60,0.07)]">
            <p className="text-sm font-semibold text-[#C9363B]">{mediaError}</p>
            <button
              onClick={handleHangup}
              className="mt-4 px-5 py-2.5 rounded-[12px] bg-[#E5484D] text-white text-xs font-bold hover:bg-rose-600 cursor-pointer"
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
              <div className="bg-white border border-[#E9E0D3] rounded-[18px] h-64 sm:h-80 shadow-[0_8px_30px_rgba(20,35,60,0.06)] flex flex-col items-center justify-center gap-3">
                <div className="w-16 h-16 rounded-full bg-[#E9F8F0] border-2 border-[#25A56A]/35 text-[#25A56A] flex items-center justify-center text-2xl font-extrabold animate-pulse">
                  {(participants.find((p) => p.id !== currentStaffId)?.name || 'S')[0]}
                </div>
                <p className="text-sm font-medium text-[#77716C]">
                  Waiting for teammate to join...
                </p>
              </div>
            ) : (
              remoteEntries.map(([peerId, stream]) => {
                const peerInfo = participants.find((p) => p.id === peerId);
                const state = remoteMediaStates[peerId];
                return (
                  <div
                    key={peerId}
                    className="relative bg-white border border-[#E9E0D3] rounded-[18px] h-64 sm:h-80 shadow-[0_8px_30px_rgba(20,35,60,0.06)] overflow-hidden flex items-center justify-center"
                  >
                    <RemoteMediaElement
                      stream={stream}
                      isVideo={callType === 'video'}
                      peerName={peerInfo?.name || 'Staff'}
                    />
                    <div className="absolute bottom-3 start-3 px-3 py-1 rounded-full bg-white/95 border border-[#E9E0D3] text-xs font-semibold text-[#24212C] flex items-center gap-2 shadow-xs">
                      <span>{peerInfo?.name || 'Staff'}</span>
                      {state?.isMuted && <MicOff className="w-3 h-3 text-[#E5484D]" />}
                    </div>
                  </div>
                );
              })
            )}

            {/* Local Stream */}
            <div className="relative bg-white border border-[#E9E0D3] rounded-[18px] h-64 sm:h-80 shadow-[0_8px_30px_rgba(20,35,60,0.06)] overflow-hidden flex items-center justify-center">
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
                  <div className="w-16 h-16 rounded-full bg-[#F3EEFF] border-2 border-[#6941E8]/25 text-[#6941E8] flex items-center justify-center text-xl font-extrabold">
                    {currentStaffName[0]}
                  </div>
                  <span className="text-xs font-medium text-[#77716C]">
                    {callType === 'video' ? 'Camera Off' : 'Voice Active'}
                  </span>
                </div>
              )}
              <div className="absolute bottom-3 start-3 px-3 py-1 rounded-full bg-white/95 border border-[#E9E0D3] text-xs font-semibold text-[#24212C] shadow-xs">
                You {isMuted ? '(Muted)' : ''}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-center gap-3 bg-white border border-[#E9E0D3] rounded-[18px] px-5 py-3 shadow-[0_8px_30px_rgba(20,35,60,0.06)] w-fit mx-auto">
        <button
          onClick={toggleMute}
          className={`p-3.5 rounded-[12px] transition cursor-pointer ${
            isMuted
              ? 'bg-[#E5484D] text-white'
              : 'bg-[#FAF3E6] hover:bg-[#F5EFE4] text-[#24212C] border border-[#E9E0D3]'
          }`}
          title={isMuted ? 'Unmute' : 'Mute'}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {callType === 'video' && (
          <>
            <button
              onClick={toggleCamera}
              className={`p-3.5 rounded-[12px] transition cursor-pointer ${
                !isCameraOn
                  ? 'bg-[#E5484D] text-white'
                  : 'bg-[#FAF3E6] hover:bg-[#F5EFE4] text-[#24212C] border border-[#E9E0D3]'
              }`}
              title={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
              aria-label={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
            >
              {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
            <button
              onClick={handleSwitchCamera}
              className="p-3.5 rounded-[12px] bg-[#FAF3E6] hover:bg-[#F5EFE4] text-[#24212C] border border-[#E9E0D3] transition cursor-pointer"
              title="Switch Camera"
              aria-label="Switch Camera"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          onClick={handleHangup}
          className="px-6 py-3.5 rounded-[12px] bg-[#E5484D] hover:bg-rose-600 text-white font-bold flex items-center gap-2 transition shadow-md cursor-pointer"
          title="End Call"
        >
          <PhoneOff className="w-5 h-5" />
          <span>End</span>
        </button>
      </div>
    </div>
  );
}

function RemoteMediaElement({
  stream,
  isVideo,
  peerName,
}: {
  stream: MediaStream;
  isVideo: boolean;
  peerName: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (isVideo && ref.current) {
      ref.current.srcObject = stream;
      ref.current.play().catch(() => {});
    }
    if (!isVideo && audioRef.current) {
      audioRef.current.srcObject = stream;
      audioRef.current.play().catch(() => {});
    }
  }, [stream, isVideo]);

  if (isVideo) {
    return <video ref={ref} autoPlay playsInline className="w-full h-full object-cover" />;
  }

  return (
    <div className="flex flex-col items-center gap-2.5">
      <audio ref={audioRef} autoPlay playsInline />
      <div className="w-16 h-16 rounded-full bg-[#E9F8F0] border-2 border-[#25A56A] text-[#25A56A] flex items-center justify-center text-2xl font-extrabold">
        {peerName[0] || 'S'}
      </div>
      <span className="text-xs font-semibold text-[#25A56A]">Connected (Voice)</span>
    </div>
  );
}
