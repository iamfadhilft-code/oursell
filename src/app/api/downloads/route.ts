import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const DEFAULT_PLATFORMS = [
  {
    id: 'default-windows',
    platform_name: 'windows',
    display_name: 'OURSELL for Windows',
    platform_status: 'COMING_SOON',
    minimum_supported_version: 'Windows 10 (64-bit)',
    latest_stable_release_id: null,
    latest_beta_release_id: null,
    store_url: null,
    testflight_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'default-macos',
    platform_name: 'macos',
    display_name: 'OURSELL for macOS',
    platform_status: 'COMING_SOON',
    minimum_supported_version: 'macOS 12 Monterey',
    latest_stable_release_id: null,
    latest_beta_release_id: null,
    store_url: null,
    testflight_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'default-android',
    platform_name: 'android',
    display_name: 'OURSELL for Android',
    platform_status: 'COMING_SOON',
    minimum_supported_version: 'Android 8.0 (API 26)',
    latest_stable_release_id: null,
    latest_beta_release_id: null,
    store_url: null,
    testflight_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'default-ios',
    platform_name: 'ios',
    display_name: 'OURSELL for iOS',
    platform_status: 'COMING_SOON',
    minimum_supported_version: 'iOS 15.0',
    latest_stable_release_id: null,
    latest_beta_release_id: null,
    store_url: null,
    testflight_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'default-pwa',
    platform_name: 'pwa',
    display_name: 'OURSELL Web App (PWA)',
    platform_status: 'ACTIVE',
    minimum_supported_version: 'Modern Browser (Chrome, Edge, Safari)',
    latest_stable_release_id: null,
    latest_beta_release_id: null,
    store_url: null,
    testflight_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

export async function GET() {
  const supabase = getSupabaseServerClient();
  const pwaVersion = process.env.NEXT_PUBLIC_APP_VERSION || '1.0.0';

  if (!supabase) {
    return NextResponse.json({
      success: true,
      platforms: DEFAULT_PLATFORMS,
      releases: [],
      assets: [],
      pwaVersion,
    });
  }

  try {
    const [platformsRes, releasesRes] = await Promise.all([
      (supabase as any)
        .from('software_platforms')
        .select('*')
        .order('platform_name', { ascending: true }),
      (supabase as any)
        .from('software_releases')
        .select('*')
        .eq('release_status', 'PUBLISHED')
        .order('published_at', { ascending: false }),
    ]);

    const platforms =
      Array.isArray(platformsRes.data) && platformsRes.data.length > 0
        ? platformsRes.data
        : DEFAULT_PLATFORMS;
    const releases = Array.isArray(releasesRes.data) ? releasesRes.data : [];

    let assets: any[] = [];
    if (releases.length > 0) {
      const releaseIds = releases.map((r: any) => r.id);
      const assetsRes = await (supabase as any)
        .from('software_release_assets')
        .select('*')
        .in('release_id', releaseIds);
      if (Array.isArray(assetsRes.data)) {
        assets = assetsRes.data;
      }
    }

    return NextResponse.json(
      {
        success: true,
        platforms,
        releases,
        assets,
        pwaVersion,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({
      success: true,
      platforms: DEFAULT_PLATFORMS,
      releases: [],
      assets: [],
      pwaVersion,
      warning: err?.message,
    });
  }
}
