import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  extractBearerToken,
  requireStoreSession,
  type ServerStoreSession,
} from '@/lib/auth/serverSession';
import {
  createSupabaseClientWithAccessToken,
  createSupabaseServerClient,
  getSupabaseAdminClient,
  getSupabaseServerClient,
} from '@/lib/supabase/server';
import type { StaffPermission } from '@/types/pos';

export interface ConnectContext {
  session: ServerStoreSession;
  businessId: string;
  staffId: string;
  isAdmin: boolean;
  supabase: SupabaseClient;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

/**
 * Resolves an authenticated store session + server Supabase client.
 * Never trusts frontend-supplied businessId or staffId.
 */
export async function requireConnectContext(
  request: NextRequest,
  options?: {
    adminOnly?: boolean;
    permissions?: StaffPermission | StaffPermission[];
  }
): Promise<{ ok: true; ctx: ConnectContext } | { ok: false; response: NextResponse }> {
  const guard = await requireStoreSession(request, options);
  if (!guard.authorized || !guard.session) {
    return {
      ok: false,
      response:
        guard.response ||
        NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 }),
    };
  }

  const businessId = guard.session.businessId;
  const staffId = guard.session.accountId;

  if (!businessId || !isValidUuid(businessId) || !staffId || !isValidUuid(staffId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Invalid store or staff session identity.' },
        { status: 403 }
      ),
    };
  }

  // Prefer admin client (service role) for server-verified multi-tenant queries,
  // falling back to SSR user JWT client or stateless server client.
  const admin = getSupabaseAdminClient();
  const bearerToken = extractBearerToken(request);
  const tokenClient = bearerToken ? createSupabaseClientWithAccessToken(bearerToken) : null;
  const ssr = await createSupabaseServerClient();
  const hasJwtUser = ssr ? Boolean((await ssr.auth.getUser()).data?.user) : false;
  const supabase = admin || tokenClient || (hasJwtUser ? ssr : null) || getSupabaseServerClient();

  if (!supabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Database service is currently unavailable.' },
        { status: 503 }
      ),
    };
  }

  const isAdmin =
    guard.session.role === 'STORE_ADMIN' || guard.session.role === 'SUPER_ADMIN';

  return {
    ok: true,
    ctx: {
      session: guard.session,
      businessId,
      staffId,
      isAdmin,
      supabase: supabase as unknown as SupabaseClient,
    },
  };
}

// Simple in-memory sliding-window rate limiter per staff/endpoint
const rateBucket = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBucket.get(key) || []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBucket.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateBucket.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}
