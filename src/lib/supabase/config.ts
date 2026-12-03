/**
 * Centralized Supabase project configuration for OURSELL.
 * Single source of truth for Browser, SSR Server, Proxy/Middleware, and Admin clients.
 *
 * IMPORTANT: Never import or expose `getSupabaseServiceRoleKey()` in Client Components.
 */

export const EXPECTED_SUPABASE_PROJECT_REF =
  process.env.NEXT_PUBLIC_SUPABASE_PROJECT_REF || 'hdfiihcyfbjnzfpymzof';

const RAW_SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const RAW_PUBLISHABLE_KEY = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
const RAW_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

export const SUPABASE_URL = RAW_SUPABASE_URL;
export const SUPABASE_PUBLIC_KEY = RAW_PUBLISHABLE_KEY || RAW_ANON_KEY;

export function extractSupabaseProjectRef(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith('.supabase.co')) {
      return host.slice(0, -'.supabase.co'.length) || null;
    }
    return host || null;
  } catch {
    return null;
  }
}

export const SUPABASE_PROJECT_REF = extractSupabaseProjectRef(SUPABASE_URL);

export const isSupabasePublicConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_PUBLIC_KEY &&
    !SUPABASE_URL.includes('placeholder') &&
    SUPABASE_URL.startsWith('http')
);

export function getSupabaseServiceRoleKey(): string {
  if (typeof window !== 'undefined') {
    return '';
  }
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function isSupabaseServiceRoleConfigured(): boolean {
  return Boolean(isSupabasePublicConfigured && getSupabaseServiceRoleKey());
}

export function doesProjectMatchExpected(): boolean {
  if (!SUPABASE_PROJECT_REF || !EXPECTED_SUPABASE_PROJECT_REF) return false;
  return SUPABASE_PROJECT_REF === EXPECTED_SUPABASE_PROJECT_REF;
}

export interface SupabaseConfigStatus {
  configured: boolean;
  hasUrl: boolean;
  hasAnonKey: boolean;
  hasPublishableKey: boolean;
  hasServiceRoleKey: boolean;
  projectRef: string | null;
  expectedProjectRef: string;
  matchesExpectedProject: boolean;
}

/**
 * Returns safe, non-secret configuration diagnostics for health checks and logs.
 */
export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  return {
    configured: isSupabasePublicConfigured,
    hasUrl: Boolean(SUPABASE_URL && SUPABASE_URL.startsWith('http')),
    hasAnonKey: Boolean(RAW_ANON_KEY),
    hasPublishableKey: Boolean(RAW_PUBLISHABLE_KEY),
    hasServiceRoleKey: Boolean(getSupabaseServiceRoleKey()),
    projectRef: SUPABASE_PROJECT_REF,
    expectedProjectRef: EXPECTED_SUPABASE_PROJECT_REF,
    matchesExpectedProject: doesProjectMatchExpected(),
  };
}
