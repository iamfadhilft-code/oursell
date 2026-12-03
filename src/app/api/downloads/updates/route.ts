import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

function compareSemver(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map(Number);
  const pb = b.split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const platform = (searchParams.get('platform') || '').toLowerCase();
  const architecture = searchParams.get('arch') || '';
  const channel = (searchParams.get('channel') || 'STABLE').toUpperCase();
  const currentVersion = searchParams.get('currentVersion') || '0.0.0';

  if (!['windows', 'macos', 'android', 'ios', 'pwa'].includes(platform)) {
    return NextResponse.json({ success: false, error: 'Invalid platform parameter' }, { status: 400 });
  }

  if (platform === 'pwa') {
    const pwaVersion = process.env.NEXT_PUBLIC_APP_VERSION || '1.0.0';
    return NextResponse.json({
      success: true,
      platform: 'pwa',
      latestVersion: pwaVersion,
      updateAvailable: compareSemver(pwaVersion, currentVersion) > 0,
      channel: 'STABLE',
      releaseNotes: '',
    });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      success: true,
      platform,
      updateAvailable: false,
      latestVersion: null,
    });
  }

  let query = (supabase as any)
    .from('software_releases')
    .select('*')
    .eq('platform', platform)
    .eq('release_status', 'PUBLISHED')
    .eq('release_channel', channel)
    .order('published_at', { ascending: false })
    .limit(10);

  if (architecture) {
    query = query.eq('architecture', architecture);
  }

  const { data: releases, error } = await query;
  if (error || !Array.isArray(releases) || releases.length === 0) {
    return NextResponse.json({
      success: true,
      platform,
      updateAvailable: false,
      latestVersion: null,
    });
  }

  const latest = releases.find((r: any) => r.is_latest) || releases[0];
  const updateAvailable = compareSemver(latest.version, currentVersion) > 0;

  return NextResponse.json({
    success: true,
    platform,
    architecture: latest.architecture,
    channel: latest.release_channel,
    latestVersion: latest.version,
    updateAvailable,
    mandatory: false,
    packageType: latest.package_type,
    fileName: latest.file_name,
    fileSize: latest.file_size,
    checksumSha256: latest.checksum_sha256,
    minimumOsVersion: latest.minimum_os_version,
    releaseNotes: latest.release_notes,
    publishedAt: latest.published_at,
    downloadUrl: `/api/downloads/file/${latest.id}?source=AUTO_UPDATER`,
  });
}
