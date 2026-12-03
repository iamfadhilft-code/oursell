import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import {
  isSupabasePublicConfigured,
  SUPABASE_PROJECT_REF,
  SUPABASE_PUBLIC_KEY,
  SUPABASE_URL,
} from './config';

export const isSupabaseConfigured = isSupabasePublicConfigured;

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Returns the singleton SSR-compatible Supabase browser client.
 * Safely returns null if NEXT_PUBLIC_SUPABASE_URL or public key is not configured.
 */
export function getSupabaseBrowserClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient<Database>(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
  }

  return browserClient;
}

export function createSupabaseBrowserClient(): SupabaseClient<Database> | null {
  return getSupabaseBrowserClient();
}

export function getBrowserSupabaseProjectRef(): string | null {
  return SUPABASE_PROJECT_REF;
}

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? getSupabaseBrowserClient()
  : null;
