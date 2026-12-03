import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/types/supabase';

const STORE_SESSION_COOKIE = 'oursell_session';
const DEVCORE_SESSION_COOKIE = 'devcore_session';

function hasValidJsonCookie(request: NextRequest, name: string): boolean {
  const raw = request.cookies.get(name)?.value;
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return false;
    if (name === STORE_SESSION_COOKIE) {
      return Boolean(parsed.storeSlug && parsed.role && (!parsed.expiresAt || parsed.expiresAt > Date.now()));
    }
    if (name === DEVCORE_SESSION_COOKIE) {
      const twelveHours = 12 * 3600 * 1000;
      return Boolean(parsed.username && (!parsed.timestamp || Date.now() - Number(parsed.timestamp) < twelveHours));
    }
    return true;
  } catch {
    return false;
  }
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';

  let hasSupabaseUser = false;

  if (supabaseUrl && supabaseKey && supabaseUrl.startsWith('http')) {
    const supabase = createServerClient<Database>(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    });

    try {
      const { data } = await supabase.auth.getClaims();
      hasSupabaseUser = Boolean(data?.claims?.sub);
    } catch {
      hasSupabaseUser = false;
    }
  }

  const pathname = request.nextUrl.pathname;

  // Protected DevCore routes (exclude login page and API routes)
  if (pathname.startsWith('/devcore') && !pathname.startsWith('/devcore/login')) {
    const hasDevCoreCookie = hasValidJsonCookie(request, DEVCORE_SESSION_COOKIE);
    if (!hasDevCoreCookie && !hasSupabaseUser) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/devcore/login';
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Protected Store POS & Backoffice routes (keep /pos/kiosk and public /shop/:slug open)
  const isProtectedStoreRoute =
    pathname.startsWith('/backoffice') ||
    pathname === '/pos' ||
    pathname.startsWith('/pos/register') ||
    pathname.startsWith('/pos/shifts') ||
    /^\/shop\/[^/]+\/(admin|barcodes)(\/|$)/.test(pathname);

  if (isProtectedStoreRoute) {
    const hasStoreCookie = hasValidJsonCookie(request, STORE_SESSION_COOKIE);
    if (!hasStoreCookie && !hasSupabaseUser) {
      const slugMatch = pathname.match(/^\/shop\/([^/]+)\//);
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = slugMatch ? `/login/${slugMatch[1]}` : '/login';
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return supabaseResponse;
}
