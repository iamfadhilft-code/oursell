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

export interface ConnectStaffRow {
  id: string;
  business_id: string;
  employee_id: string;
  name: string;
  email: string | null;
  role: string;
  avatar_url: string | null;
  outlet_id: string | null;
  is_active: boolean;
}

/**
 * Fetches active staff directory for the authenticated business,
 * falling back to `rpc_pos_manage_staff` when RLS blocks anon reads.
 */
export async function fetchConnectStaffDirectory(
  ctx: ConnectContext,
  options?: { activeOnly?: boolean }
): Promise<ConnectStaffRow[]> {
  let query = ctx.supabase
    .from('staff_records')
    .select('id, business_id, employee_id, name, email, role, avatar_url, outlet_id, is_active')
    .eq('business_id', ctx.businessId)
    .order('name', { ascending: true });

  if (options?.activeOnly !== false) {
    query = query.eq('is_active', true);
  }

  const { data: rows, error } = await query;
  if (!error && rows && rows.length > 0) {
    return rows as ConnectStaffRow[];
  }

  if (ctx.session.sessionToken) {
    const { data: rpcData } = await (ctx.supabase as any).rpc('rpc_pos_manage_staff', {
      p_session_token: ctx.session.sessionToken,
      p_action: 'LIST',
    });
    if (rpcData?.success && Array.isArray(rpcData.staffList)) {
      const mapped = rpcData.staffList.map((s: any) => ({
        id: s.id,
        business_id: ctx.businessId,
        employee_id: s.employeeId || '',
        name: s.name || 'Staff',
        email: s.email || null,
        role: s.role || 'STORE_STAFF',
        avatar_url: s.avatarUrl || null,
        outlet_id: s.outletId || null,
        is_active: s.isActive !== false,
      })) as ConnectStaffRow[];

      return options?.activeOnly !== false
        ? mapped.filter((s) => s.is_active)
        : mapped;
    }
  }

  return (rows || []) as ConnectStaffRow[];
}
