import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('placeholder') &&
    supabaseUrl.startsWith('http')
);

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Returns the singleton SSR-compatible Supabase browser client.
 * Safely returns null if NEXT_PUBLIC_SUPABASE_URL or key is not configured.
 */
export function getSupabaseBrowserClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
  }

  return browserClient;
}

export function createSupabaseBrowserClient(): SupabaseClient<Database> | null {
  return getSupabaseBrowserClient();
}

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? getSupabaseBrowserClient()
  : null;
