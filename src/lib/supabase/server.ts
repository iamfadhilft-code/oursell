import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from '@/types/supabase';
import {
  getSupabaseServiceRoleKey,
  isSupabasePublicConfigured,
  isSupabaseServiceRoleConfigured,
  SUPABASE_PROJECT_REF,
  SUPABASE_PUBLIC_KEY,
  SUPABASE_URL,
} from './config';

export const isSupabaseServerConfigured = isSupabasePublicConfigured;
export const isSupabaseAdminConfigured = isSupabaseServiceRoleConfigured();

export function getServerSupabaseProjectRef(): string | null {
  return SUPABASE_PROJECT_REF;
}

/**
 * Creates a request-scoped SSR Supabase client bound to Next.js HTTP-only cookies.
 * Enforces Supabase Auth JWT & Row Level Security (RLS).
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database> | null> {
  if (!isSupabaseServerConfigured) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is handled by src/proxy.ts
        }
      },
    },
  });
}

/**
 * Returns a server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * NEVER import or expose this in Client Components.
 * Returns null if SUPABASE_SERVICE_ROLE_KEY is not configured.
 */
export function getSupabaseAdminClient(): SupabaseClient<Database> | null {
  const serviceRoleKey = getSupabaseServiceRoleKey();
  if (!isSupabaseServerConfigured || !serviceRoleKey) {
    return null;
  }

  return createClient<Database>(SUPABASE_URL, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Creates a stateless public/anon Supabase client for server-side SECURITY DEFINER RPCs
 * and explicitly public reads. Never uses service-role credentials.
 */
export function createSupabasePublicServerClient(): SupabaseClient<Database> | null {
  if (!isSupabaseServerConfigured) {
    return null;
  }

  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseClientWithAccessToken(
  accessToken: string
): SupabaseClient<Database> | null {
  if (!isSupabaseServerConfigured || !accessToken) {
    return null;
  }

  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Legacy helper for server API routes: returns service-role client if available,
 * otherwise a stateless public/anon client (for SECURITY DEFINER RPCs and public reads).
 * For RLS-protected direct table queries, prefer `createSupabaseServerClient()` (user JWT)
 * or `getSupabaseAdminClient()` (explicitly checking for null).
 */
export function getSupabaseServerClient(): SupabaseClient<Database> | null {
  if (!isSupabaseServerConfigured) {
    return null;
  }

  const admin = getSupabaseAdminClient();
  if (admin) return admin;

  return createSupabasePublicServerClient();
}
