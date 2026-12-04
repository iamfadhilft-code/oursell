import { db, purgeStoreFromIndexedDb } from '@/db/posDb';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabasePublicConfigured, SUPABASE_PUBLIC_KEY, SUPABASE_URL } from '@/lib/supabase/config';
import { StaffPermission, StoreAccount } from '@/types/pos';

function getAuthSupabaseClient() {
  if (typeof window !== 'undefined') {
    return getSupabaseBrowserClient();
  }
  if (!isSupabasePublicConfigured) return null;
  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export interface PublicStoreNode {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string;
  statusText: string;
  isActive: boolean;
  businessCategory?: string;
}

export interface StoreDiscoveryResult {
  exists: boolean;
  store?: PublicStoreNode;
  matches?: PublicStoreNode[];
  error?: string;
}

export interface AuthSessionData {
  sessionToken?: string;
  businessId?: string;
  outletId?: string | null;
  userId?: string | null;
  storeSlug: string;
  storeName: string;
  accountId: string;
  employeeId?: string;
  name: string;
  username: string;
  avatarUrl?: string | null;
  role: 'STORE_ADMIN' | 'STORE_STAFF' | 'SUPER_ADMIN';
  permissions: StaffPermission[];
  storeType?: 'FOOD' | 'RETAIL';
  currency?: string;
  authenticatedAt: string;
  expiresAt: number;
}

export interface AuthResult {
  success: boolean;
  redirectUrl?: string;
  verifiedRole?: 'STORE_ADMIN' | 'STORE_STAFF' | 'SUPER_ADMIN';
  session?: AuthSessionData;
  error?: string;
}

/**
 * STEP 1: STORE DISCOVERY
 * Discovers a store node dynamically from Supabase without exposing private business info.
 * Offline IndexedDB fallback runs ONLY in browser contexts when offline.
 */
export async function discoverStoreNode(rawSlug: string): Promise<StoreDiscoveryResult> {
  const slug = (rawSlug || '').trim().toLowerCase();
  if (!slug) {
    return { exists: false, error: 'Please enter a store slug or username.' };
  }

  if (slug === 'devcore' || slug === 'dev core') {
    return {
      exists: true,
      store: {
        id: 'acc-devcore-root',
        slug: 'devcore',
        name: 'Dev Core Admin Control Centre',
        statusText: 'Super Admin Console',
        isActive: true,
        businessCategory: 'Control Centre',
      },
    };
  }

  const supabase = typeof window === 'undefined' ? getAuthSupabaseClient() : getAuthSupabaseClient();
  let supabaseReachable = false;
  if (supabase) {
    try {
      const { data: exact, error: exactErr } = await supabase
        .from('businesses')
        .select('id, slug, name, logo_url, is_active, registration_status, business_category')
        .ilike('slug', slug)
        .maybeSingle();

      if (!exactErr) {
        supabaseReachable = true;
      }

      if (!exactErr && exact) {
        if (!exact.is_active || exact.registration_status !== 'ACTIVE') {
          return {
            exists: false,
            error: `Store node "${slug}" is currently inactive or suspended.`,
          };
        }
        return {
          exists: true,
          store: {
            id: exact.id,
            slug: exact.slug,
            name: exact.name,
            logoUrl: exact.logo_url || undefined,
            statusText: 'Registered Store',
            isActive: Boolean(exact.is_active),
            businessCategory: exact.business_category || 'General Retail',
          },
        };
      }

      // Partial discovery search via safe RPC
      const { data: list, error: rpcErr } = await supabase.rpc('discover_active_stores', {
        p_query: slug,
      });

      if (!rpcErr) {
        supabaseReachable = true;
      }

      if (!rpcErr && Array.isArray(list) && list.length > 0) {
        const mapped: PublicStoreNode[] = list.map((b) => ({
          id: b.id,
          slug: b.slug,
          name: b.name,
          logoUrl: b.logo_url || undefined,
          statusText: 'Registered Store',
          isActive: Boolean(b.is_active),
          businessCategory: b.business_category || 'General Retail',
        }));

        const exactInList = mapped.find((m) => m.slug.toLowerCase() === slug) || mapped[0];
        return {
          exists: true,
          store: exactInList,
          matches: mapped,
        };
      }

      // If Supabase answered cleanly and found no matching store, purge any stale local cache
      if (supabaseReachable) {
        if (typeof window !== 'undefined') {
          await purgeStoreFromIndexedDb([slug]).catch(() => {});
        }
        return {
          exists: false,
          error: `Store node "${slug}" was not found or has been deleted.`,
        };
      }
    } catch (e) {
      console.warn('Supabase discovery check failed:', e);
    }
  }

  // Offline browser-only fallback (never run Dexie inside Node.js server handlers)
  if (typeof window !== 'undefined') {
    try {
      let brand = await db.brands.where('brandId').equalsIgnoreCase(slug).first();
      if (!brand) {
        brand = await db.brands.where('username').equalsIgnoreCase(slug).first();
      }
      if (!brand) {
        const allBrands = await db.brands.toArray();
        brand = allBrands.find(
          (b) =>
            b.brandName?.toLowerCase().includes(slug) ||
            b.brandId?.toLowerCase().includes(slug) ||
            b.username?.toLowerCase().includes(slug)
        );
      }

      if (brand) {
        if (brand.status === 'SUSPENDED') {
          return {
            exists: false,
            error: `Store node "${slug}" is currently suspended. Contact administration.`,
          };
        }

        return {
          exists: true,
          store: {
            id: brand.id || brand.brandId,
            slug: brand.brandId,
            name: brand.brandName,
            logoUrl: undefined,
            statusText: 'Registered Store (Offline Cache)',
            isActive: brand.status === 'ACTIVE',
            businessCategory: brand.businessCategory,
          },
        };
      }
    } catch (err) {
      console.error('Offline store discovery error:', err);
    }
  }

  return {
    exists: false,
    error: `Store node "${slug}" was not found. Please verify the store slug.`,
  };
}

/**
 * Authenticates store credentials against Supabase (or local offline cache when in browser offline mode).
 * Role and permissions are verified strictly on the backend.
 */
export async function authenticateStoreCredentials(
  storeSlug: string,
  identifier: string,
  secret: string,
  roleIntent: 'ADMIN' | 'STAFF' = 'STAFF',
  rememberMe: boolean = true
): Promise<AuthResult> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  const cleanId = (identifier || '').trim().toLowerCase();
  const cleanSecret = (secret || '').trim();

  if (!cleanSlug) {
    return { success: false, error: 'Store node identifier is missing.' };
  }
  if (!cleanId || !cleanSecret) {
    return { success: false, error: 'Please enter both your ID/email and password/PIN.' };
  }

  const discovery = await discoverStoreNode(cleanSlug);
  if (!discovery.exists || !discovery.store) {
    return {
      success: false,
      error: discovery.error || `Store node "${cleanSlug}" does not exist.`,
    };
  }

  const store = discovery.store;
  if (!store.isActive) {
    return {
      success: false,
      error: `Store node "${cleanSlug}" is inactive or suspended.`,
    };
  }

  const supabase = typeof window === 'undefined' ? getAuthSupabaseClient() : getAuthSupabaseClient();
  if (supabase) {
    try {
      const { data: rpcRaw, error: rpcErr } = await supabase.rpc('rpc_store_login', {
        p_store_slug: store.slug || cleanSlug,
        p_identifier: cleanId,
        p_secret: cleanSecret,
        p_role_intent: roleIntent,
        p_remember_days: rememberMe ? 30 : 1,
      });

      const rpcRes = rpcRaw as Record<string, any> | null;

      if (!rpcErr && rpcRes) {
        if (rpcRes.success && rpcRes.session_token && rpcRes.staff && rpcRes.business) {
          const staff = rpcRes.staff;
          const biz = rpcRes.business;
          const trueRole: 'STORE_ADMIN' | 'STORE_STAFF' =
            staff.role === 'STORE_ADMIN' || staff.role === 'ADMIN' ? 'STORE_ADMIN' : 'STORE_STAFF';

          // Enrich outlet_id / user_id / avatar_url if accessible
          let outletId: string | null = staff.outlet_id || null;
          let userId: string | null = staff.user_id || null;
          let avatarUrl: string | null = staff.avatar_url || null;

          if (!outletId || !userId) {
            try {
              const { data: staffDetail } = await supabase
                .from('staff_records')
                .select('outlet_id, user_id, avatar_url')
                .eq('id', staff.id)
                .maybeSingle();
              if (staffDetail) {
                outletId = staffDetail.outlet_id || null;
                userId = staffDetail.user_id || null;
                avatarUrl = staffDetail.avatar_url || null;
              }
            } catch {
              // Non-fatal if RLS prevents direct read before JWT issue
            }
          }

          const session: AuthSessionData = {
            sessionToken: rpcRes.session_token,
            businessId: biz.id,
            outletId,
            userId,
            storeSlug: biz.slug || store.slug || cleanSlug,
            storeName: biz.name || store.name,
            accountId: staff.id,
            employeeId: staff.employee_id,
            name: staff.name,
            username: staff.email || staff.employee_id,
            avatarUrl,
            role: trueRole,
            permissions: (Array.isArray(staff.permissions) ? staff.permissions : ['pos_billing']) as StaffPermission[],
            storeType: biz.store_type === 'FOOD' ? 'FOOD' : 'RETAIL',
            currency: biz.currency || '₹',
            authenticatedAt: new Date().toISOString(),
            expiresAt: Number(rpcRes.expires_at) || Date.now() + (rememberMe ? 30 * 24 : 10) * 3600 * 1000,
          };

          const redirectUrl =
            trueRole === 'STORE_ADMIN' ? `/shop/${session.storeSlug}/admin` : `/pos/register`;

          return {
            success: true,
            redirectUrl,
            verifiedRole: trueRole,
            session,
          };
        }

        if (rpcRes.error && rpcRes.error !== 'Store not found.') {
          return { success: false, error: rpcRes.error };
        }
      }
    } catch (e) {
      console.warn('Supabase RPC auth failed:', e);
      if (typeof window === 'undefined') {
        return { success: false, error: 'Authentication service temporarily unavailable.' };
      }
    }
  }

  // Browser offline-only POS fallback (never executes in Node.js server routes)
  if (typeof window === 'undefined') {
    return {
      success: false,
      error: `Invalid credentials or store node "${cleanSlug}" not found on server.`,
    };
  }

  try {
    const storeAccounts = await db.accounts
      .where('storeId')
      .equalsIgnoreCase(cleanSlug)
      .toArray();

    const brand = await db.brands
      .where('brandId')
      .equalsIgnoreCase(cleanSlug)
      .first();

    let matchedAccount: StoreAccount | null = null;
    for (const acc of storeAccounts) {
      if (
        acc.username.toLowerCase() === cleanId ||
        acc.email?.toLowerCase() === cleanId ||
        acc.id.toLowerCase() === cleanId
      ) {
        matchedAccount = acc;
        break;
      }
    }

    if (!matchedAccount && brand) {
      if (brand.username.toLowerCase() === cleanId || brand.email.toLowerCase() === cleanId) {
        matchedAccount = {
          id: `owner-${brand.brandId}`,
          storeId: brand.brandId,
          username: brand.username,
          email: brand.email,
          name: brand.ownerName,
          passwordHash: brand.passwordHash,
          role: 'STORE_ADMIN',
          permissions: ['all'],
          pin: brand.passwordHash,
          isActive: brand.status === 'ACTIVE',
          createdAt: brand.createdAt,
        };
      }
    }

    if (!matchedAccount) {
      return {
        success: false,
        error: `Invalid credentials for store node "${cleanSlug}". Please verify your Employee ID or Email.`,
      };
    }

    if (!matchedAccount.isActive) {
      return {
        success: false,
        error: 'This account has been deactivated. Please contact store management.',
      };
    }

    const validPass = matchedAccount.passwordHash === cleanSecret;
    const validPin = matchedAccount.pin === cleanSecret;

    if (!validPass && !validPin) {
      return {
        success: false,
        error: 'Incorrect Password or Access PIN. Please try again.',
      };
    }

    const verifiedRole: 'STORE_ADMIN' | 'STORE_STAFF' = matchedAccount.role;
    if (roleIntent === 'ADMIN' && verifiedRole !== 'STORE_ADMIN') {
      return {
        success: false,
        error: 'Unauthorized: This account only has STAFF access. Please switch to the STAFF tab to sign in.',
      };
    }

    const sessionDurationHours = rememberMe ? 24 * 30 : 10;
    const session: AuthSessionData = {
      storeSlug: cleanSlug,
      storeName: store.name,
      accountId: matchedAccount.id,
      name: matchedAccount.name,
      username: matchedAccount.username,
      role: verifiedRole,
      permissions: matchedAccount.permissions || [],
      authenticatedAt: new Date().toISOString(),
      expiresAt: Date.now() + sessionDurationHours * 3600 * 1000,
    };

    const redirectUrl = verifiedRole === 'STORE_ADMIN' ? `/shop/${cleanSlug}/admin` : `/pos/register`;

    return {
      success: true,
      redirectUrl,
      verifiedRole,
      session,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Authentication failed due to an internal error.',
    };
  }
}
