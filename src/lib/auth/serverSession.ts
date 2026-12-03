import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { AuthSessionData } from './authService';
import { StaffPermission } from '@/types/pos';
import {
  createSupabaseClientWithAccessToken,
  createSupabaseServerClient,
  getSupabaseAdminClient,
  getSupabaseServerClient,
} from '@/lib/supabase/server';

export function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

export const STORE_SESSION_COOKIE = 'oursell_session';
export const DEVCORE_SESSION_COOKIE = 'devcore_session';

export interface ServerStoreSession extends AuthSessionData {
  sessionToken?: string;
  businessId?: string;
  outletId?: string | null;
  userId?: string | null;
  storeType?: 'FOOD' | 'RETAIL';
  currency?: string;
  planId?: string;
}

export interface DevCoreCookieSession {
  id: string;
  username: string;
  role: string;
  timestamp: number;
}

export function readStoreSessionFromRequest(request: NextRequest): ServerStoreSession | null {
  const cookie = request.cookies.get(STORE_SESSION_COOKIE);
  if (!cookie?.value) return null;

  try {
    const parsed = JSON.parse(cookie.value) as ServerStoreSession;
    if (!parsed || !parsed.expiresAt || parsed.expiresAt < Date.now()) {
      return null;
    }
    if (!parsed.storeSlug || !parsed.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readDevCoreSessionFromRequest(request: NextRequest): DevCoreCookieSession | null {
  const raw = request.cookies.get(DEVCORE_SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DevCoreCookieSession;
    if (!parsed || !parsed.username || !parsed.role) return null;
    const maxAgeMs = 12 * 3600 * 1000;
    if (parsed.timestamp && Date.now() - Number(parsed.timestamp) > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hasSessionPermission(
  session: ServerStoreSession | null,
  requiredPermission?: StaffPermission | StaffPermission[]
): boolean {
  if (!session) return false;
  if (session.role === 'STORE_ADMIN' || session.role === 'SUPER_ADMIN') return true;
  const perms = Array.isArray(session.permissions) ? session.permissions : [];
  if (perms.includes('all')) return true;
  if (!requiredPermission) return true;
  if (Array.isArray(requiredPermission)) {
    return requiredPermission.some((p) => perms.includes(p));
  }
  return perms.includes(requiredPermission);
}

export function setStoreSessionCookie(
  response: NextResponse,
  session: ServerStoreSession,
  rememberMe: boolean = true
) {
  const maxAge = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  response.cookies.set(STORE_SESSION_COOKIE, JSON.stringify(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge,
  });
}

export interface SessionGuardResult {
  authorized: boolean;
  session?: ServerStoreSession & { sessionToken: string };
  response?: NextResponse;
}

/**
 * Validates the signed-in store session via either:
 * 1) HTTP-only `oursell_session` verified against `staff_sessions` RPC, or
 * 2) Authenticated Supabase Auth user JWT resolved from `store_memberships` / `staff_records`.
 */
export async function requireStoreSession(
  request: NextRequest,
  options?: {
    permissions?: StaffPermission | StaffPermission[];
    requireEnterprisePlan?: boolean;
    adminOnly?: boolean;
  }
): Promise<SessionGuardResult> {
  let session = readStoreSessionFromRequest(request);
  const serverClient = getSupabaseServerClient();

  // Verify token against DB if sessionToken is present
  if (session?.sessionToken && serverClient) {
    try {
      const { data: verified, error: rpcErr } = await (serverClient as any).rpc('rpc_verify_staff_session', {
        p_session_token: session.sessionToken,
      });
      if (!rpcErr) {
        const row = Array.isArray(verified) ? verified[0] : null;
        if (row) {
          session = {
            ...session,
            businessId: row.business_id,
            accountId: row.staff_id,
            name: row.staff_name || session.name,
            role: (row.staff_role === 'STORE_ADMIN' || row.staff_role === 'SUPER_ADMIN'
              ? row.staff_role
              : 'STORE_STAFF') as ServerStoreSession['role'],
            permissions: (Array.isArray(row.permissions) ? row.permissions : session.permissions) as StaffPermission[],
            planId: row.plan_id || 'starter',
          };
        } else {
          session = null;
        }
      }
    } catch {
      // Keep parsed cookie only if RPC transiently fails; Supabase Auth fallback checked below
    }
  }

  // Fallback: resolve from active Supabase Auth session cookies or Bearer access token
  const bearerToken = extractBearerToken(request);
  const adminClient = getSupabaseAdminClient();
  let scopedAuthClient: ReturnType<typeof createSupabaseClientWithAccessToken> = null;

  if (!session || (!session.sessionToken && !session.userId)) {
    const authClient = await createSupabaseServerClient();
    const tokenClient = bearerToken ? createSupabaseClientWithAccessToken(bearerToken) : null;
    const supabaseAuthReader = authClient || tokenClient;

    if (supabaseAuthReader) {
      let user = null;
      if (authClient) {
        const { data: cookieUserData } = await authClient.auth.getUser();
        user = cookieUserData?.user ?? null;
      }
      if (!user && bearerToken) {
        const { data: bearerUserData } = await supabaseAuthReader.auth.getUser(bearerToken);
        user = bearerUserData?.user ?? null;
        if (user) {
          scopedAuthClient = tokenClient;
        }
      } else if (user) {
        scopedAuthClient = authClient;
      }

      const dbClient = adminClient || scopedAuthClient || serverClient;
      if (user && dbClient) {
        const { data: member } = await dbClient
          .from('store_memberships')
          .select('business_id, outlet_id, role')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .maybeSingle();

        const { data: staff } = await dbClient
          .from('staff_records')
          .select('id, business_id, outlet_id, employee_id, name, email, role, permissions')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .maybeSingle();

        const businessId = staff?.business_id || member?.business_id;
        if (businessId) {
          const { data: biz } = await dbClient
            .from('businesses')
            .select('id, slug, name, store_type, currency')
            .eq('id', businessId)
            .maybeSingle();

          if (biz) {
            const resolvedRole = (staff?.role || member?.role || 'STORE_STAFF') as ServerStoreSession['role'];
            let mintedToken: string | undefined;
            if (staff?.id && adminClient) {
              try {
                const rawToken = crypto.randomBytes(32).toString('hex');
                const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
                const expiresIso = new Date(Date.now() + 1000 * 3600 * 12).toISOString();
                const { error: sessErr } = await adminClient.from('staff_sessions').insert({
                  business_id: biz.id,
                  staff_id: staff.id,
                  token_hash: tokenHash,
                  role: resolvedRole,
                  expires_at: expiresIso,
                });
                if (!sessErr) {
                  mintedToken = rawToken;
                }
              } catch {
                // Non-fatal if staff_sessions insert is blocked
              }
            }

            session = {
              sessionToken: mintedToken || session?.sessionToken,
              businessId: biz.id,
              outletId: staff?.outlet_id || member?.outlet_id || null,
              userId: user.id,
              storeSlug: biz.slug,
              storeName: biz.name,
              accountId: staff?.id || user.id,
              employeeId: staff?.employee_id,
              name: staff?.name || user.user_metadata?.full_name || user.email || 'Store User',
              username: staff?.email || user.email || user.id,
              role: resolvedRole,
              permissions: (Array.isArray(staff?.permissions)
                ? staff.permissions
                : resolvedRole === 'STORE_ADMIN'
                ? ['all']
                : ['pos_billing']) as StaffPermission[],
              storeType: biz.store_type === 'FOOD' ? 'FOOD' : 'RETAIL',
              currency: biz.currency || '₹',
              authenticatedAt: new Date().toISOString(),
              expiresAt: Date.now() + 1000 * 3600 * 12,
            };
          }
        }
      }
    }
  }

  // Ensure businessId is populated if cookie session only had storeSlug
  if (session && !session.businessId && session.storeSlug) {
    const dbClient = adminClient || scopedAuthClient || serverClient;
    if (dbClient) {
      const { data: biz } = await dbClient
        .from('businesses')
        .select('id')
        .ilike('slug', session.storeSlug)
        .maybeSingle();
      if (biz?.id) {
        session.businessId = biz.id;
      }
    }
  }

  if (!session || (!session.sessionToken && !session.userId)) {
    return {
      authorized: false,
      response: NextResponse.json(
        { success: false, error: 'Authentication required. Please log in to your store.' },
        { status: 401 }
      ),
    };
  }

  if (options?.adminOnly && session.role !== 'STORE_ADMIN' && session.role !== 'SUPER_ADMIN') {
    return {
      authorized: false,
      response: NextResponse.json(
        { success: false, error: 'Store Administrator privileges are required for this action.' },
        { status: 403 }
      ),
    };
  }

  if (options?.permissions && !hasSessionPermission(session, options.permissions)) {
    return {
      authorized: false,
      response: NextResponse.json(
        { success: false, error: 'You do not have permission to perform this action.' },
        { status: 403 }
      ),
    };
  }

  if (options?.requireEnterprisePlan) {
    if (!serverClient) {
      return {
        authorized: false,
        response: NextResponse.json(
          { success: false, error: 'Database unavailable for plan verification.' },
          { status: 503 }
        ),
      };
    }

    const businessId = session.businessId;
    if (!businessId) {
      return {
        authorized: false,
        response: NextResponse.json(
          { success: false, error: 'Missing store identity for plan verification.' },
          { status: 403 }
        ),
      };
    }

    let tierStr = String(session.planId || '').toLowerCase();
    if (!tierStr) {
      const { data: sub } = await serverClient
        .from('subscriptions')
        .select('plan_id, plan_tier, status')
        .eq('business_id', businessId)
        .eq('status', 'ACTIVE')
        .maybeSingle();
      tierStr = String(sub?.plan_id || sub?.plan_tier || 'starter').toLowerCase();
    }
    if (!tierStr.includes('enterprise')) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            success: false,
            error: 'This feature is exclusively available on the Multi-Chain Enterprise (₹3,299/month) plan.',
            code: 'PLAN_UPGRADE_REQUIRED',
          },
          { status: 403 }
        ),
      };
    }
  }

  return {
    authorized: true,
    session: session as ServerStoreSession & { sessionToken: string },
  };
}

export async function requireDevCoreSession(request: NextRequest): Promise<{
  authorized: boolean;
  user?: { id: string; username: string; name: string; email: string; role: string; permissions: string[]; isPermanent: boolean };
  response?: NextResponse;
}> {
  const cookie = readDevCoreSessionFromRequest(request);
  const supabase = getSupabaseServerClient();

  if (!cookie) {
    return {
      authorized: false,
      response: NextResponse.json({ success: false, error: 'Dev Core authentication required.' }, { status: 401 }),
    };
  }

  if (!supabase) {
    return {
      authorized: false,
      response: NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 }),
    };
  }

  const { data: rpcData, error } = await (supabase as any).rpc('rpc_devcore_verify_session', {
    p_username: cookie.username,
  });

  const result = rpcData as {
    authorized?: boolean;
    user?: {
      id: string;
      username: string;
      name: string;
      email: string;
      role: string;
      permissions: string[];
      isPermanent: boolean;
    };
  } | null;

  if (error || !result?.authorized || !result.user) {
    return {
      authorized: false,
      response: NextResponse.json({ success: false, error: 'Invalid or disabled administrator session.' }, { status: 401 }),
    };
  }

  const user = result.user;
  return {
    authorized: true,
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role || 'SUPER_ADMIN',
      permissions: Array.isArray(user.permissions) ? user.permissions : ['all'],
      isPermanent: Boolean(user.isPermanent),
    },
  };
}

export function sanitizeSessionForClient(session: ServerStoreSession) {
  const { sessionToken: _hidden, ...safe } = session;
  return safe;
}
