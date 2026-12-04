import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createSupabasePublicServerClient,
  getSupabaseAdminClient,
} from '@/lib/supabase/server';

export const OLLIE_SESSION_COOKIE = 'ollie_session';

export interface OllieCandidateProfile {
  staffId: string;
  businessId: string;
  fullName: string | null;
  registeredId: string;
  shopSlug: string;
  organizationName: string | null;
  outletName: string | null;
  role: string;
  avatarUrl: string | null;
  missingProfile: boolean;
}

export interface OllieVerifiedUser {
  staffId: string;
  businessId: string;
  fullName: string | null;
  registeredId: string;
  shopSlug: string;
  organizationName: string | null;
  outletName: string | null;
  role: string;
  permissions: string[];
  avatarUrl: string | null;
  storeType: 'FOOD' | 'RETAIL';
  currency: string;
}

interface OllieCookiePayload {
  sessionToken: string;
  expiresAt: number;
}

export function getOllieSupabaseClient(): SupabaseClient | null {
  return (getSupabaseAdminClient() || createSupabasePublicServerClient()) as unknown as SupabaseClient | null;
}

export function readOllieTokenFromRequest(request: NextRequest): string | null {
  const raw = request.cookies.get(OLLIE_SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OllieCookiePayload;
    if (!parsed?.sessionToken || typeof parsed.sessionToken !== 'string') return null;
    if (parsed.expiresAt && Number(parsed.expiresAt) < Date.now()) return null;
    return parsed.sessionToken.trim() || null;
  } catch {
    return null;
  }
}

export function setOllieSessionCookie(
  response: NextResponse,
  sessionToken: string,
  expiresAtMs: number
) {
  const maxAgeSec = Math.max(60, Math.floor((expiresAtMs - Date.now()) / 1000));
  const payload: OllieCookiePayload = { sessionToken, expiresAt: expiresAtMs };
  response.cookies.set(OLLIE_SESSION_COOKIE, JSON.stringify(payload), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSec,
  });
}

export function clearOllieSessionCookie(response: NextResponse) {
  response.cookies.set(OLLIE_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function resolveOllieSession(request: NextRequest): Promise<
  | { ok: true; sessionToken: string; user: OllieVerifiedUser; supabase: SupabaseClient }
  | { ok: false; hasCookie: boolean; expired: boolean; status: number; code: string; error: string }
> {
  const sessionToken = readOllieTokenFromRequest(request);
  const rawCookie = Boolean(request.cookies.get(OLLIE_SESSION_COOKIE)?.value);

  if (!sessionToken) {
    return {
      ok: false,
      hasCookie: rawCookie,
      expired: rawCookie,
      status: 401,
      code: rawCookie ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED',
      error: rawCookie
        ? 'Your session has expired. Please enter your registered Shop Number / User ID again.'
        : 'Please identify yourself with your registered Shop Number / User ID to continue.',
    };
  }

  const supabase = getOllieSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      hasCookie: true,
      expired: false,
      status: 503,
      code: 'DB_UNAVAILABLE',
      error: 'Database connection is currently unavailable. Please try again shortly.',
    };
  }

  const { data, error } = await (supabase as any).rpc('rpc_ollie_get_session_user', {
    p_session_token: sessionToken,
  });

  if (error) {
    return {
      ok: false,
      hasCookie: true,
      expired: false,
      status: 503,
      code: 'DB_ERROR',
      error: 'Unable to verify your session with the database. Please try again.',
    };
  }

  if (!data?.success || !data?.user) {
    return {
      ok: false,
      hasCookie: true,
      expired: data?.code === 'SESSION_EXPIRED',
      status: 401,
      code: data?.code || 'SESSION_EXPIRED',
      error: data?.error || 'Your session has expired. Please enter your registered ID again.',
    };
  }

  return {
    ok: true,
    sessionToken,
    user: data.user as OllieVerifiedUser,
    supabase,
  };
}
