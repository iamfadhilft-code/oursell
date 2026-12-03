import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isR2Configured, resolveR2DownloadUrl } from '@/lib/storage/r2';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ releaseId: string }> }
) {
  const { releaseId } = await context.params;
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  const { data: release, error } = await (supabase as any)
    .from('software_releases')
    .select('*')
    .eq('id', releaseId)
    .eq('release_status', 'PUBLISHED')
    .maybeSingle();

  if (error || !release) {
    return NextResponse.json(
      { success: false, error: 'Published release not found.' },
      { status: 404 }
    );
  }

  const sourceParam = request.nextUrl.searchParams.get('source') || 'WEB_PORTAL';
  const validSource = ['WEB_PORTAL', 'AUTO_UPDATER', 'DIRECT_LINK', 'PWA_INSTALL'].includes(sourceParam)
    ? sourceParam
    : 'WEB_PORTAL';

  // Record download request (privacy-conscious: no PII, IP, or tokens stored)
  await (supabase as any)
    .from('download_events')
    .insert({
      release_id: release.id,
      platform: release.platform,
      version: release.version,
      architecture: release.architecture,
      download_source: validSource,
      event_status: 'REQUESTED',
    })
    .then(() => undefined)
    .catch(() => undefined);

  // Resolve target URL (HTTPS only)
  let targetUrl: string | null = null;

  if (release.storage_key && isR2Configured()) {
    try {
      targetUrl = await resolveR2DownloadUrl(release.storage_key, release.file_name);
    } catch {
      targetUrl = null;
    }
  }

  if (!targetUrl && release.public_download_url) {
    targetUrl = release.public_download_url;
  }

  if (!targetUrl || !targetUrl.startsWith('https://')) {
    return NextResponse.json(
      {
        success: false,
        error: 'Installer file is not currently available via HTTPS.',
      },
      { status: 404 }
    );
  }

  return NextResponse.redirect(targetUrl, { status: 302 });
}
