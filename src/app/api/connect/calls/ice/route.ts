import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext } from '@/lib/auth/connectSession';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;

  const stunUrls = (process.env.WEBRTC_STUN_URLS || 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const iceServers: RTCIceServer[] = [{ urls: stunUrls }];

  const turnUrl = process.env.WEBRTC_TURN_URL || '';
  const turnUsername = process.env.WEBRTC_TURN_USERNAME || '';
  const turnCredential = process.env.WEBRTC_TURN_CREDENTIAL || '';
  const turnConfigured = Boolean(turnUrl && turnUsername && turnCredential);

  if (turnConfigured) {
    iceServers.push({
      urls: turnUrl.split(',').map((s) => s.trim()).filter(Boolean),
      username: turnUsername,
      credential: turnCredential,
    });
  }

  return NextResponse.json({
    success: true,
    iceServers,
    turnConfigured,
    sfuConfigured: Boolean(process.env.NEXT_PUBLIC_LIVEKIT_URL && process.env.LIVEKIT_API_KEY),
    maxGroupParticipants: Math.min(24, Math.max(2, Number(process.env.MAX_GROUP_CALL_PARTICIPANTS || 8))),
  });
}
