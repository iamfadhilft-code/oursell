import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const ALLOWED_PLATFORMS = new Set(['windows', 'macos', 'android', 'ios', 'pwa']);
const ALLOWED_SOURCES = new Set(['WEB_PORTAL', 'AUTO_UPDATER', 'DIRECT_LINK', 'PWA_INSTALL']);
const ALLOWED_STATUSES = new Set(['REQUESTED', 'COMPLETED']);

export async function POST(request: NextRequest) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const platform = String(body.platform || '').toLowerCase();
    const releaseId = body.releaseId ? String(body.releaseId) : null;
    const version = body.version ? String(body.version).slice(0, 40) : null;
    const architecture = body.architecture ? String(body.architecture).slice(0, 32) : null;
    const downloadSource = ALLOWED_SOURCES.has(body.downloadSource)
      ? body.downloadSource
      : 'WEB_PORTAL';
    const eventStatus = ALLOWED_STATUSES.has(body.eventStatus)
      ? body.eventStatus
      : 'REQUESTED';

    if (!ALLOWED_PLATFORMS.has(platform)) {
      return NextResponse.json({ success: false, error: 'Invalid platform' }, { status: 400 });
    }

    if (releaseId) {
      const { data: rel } = await (supabase as any)
        .from('software_releases')
        .select('id, release_status')
        .eq('id', releaseId)
        .maybeSingle();

      if (!rel || rel.release_status !== 'PUBLISHED') {
        return NextResponse.json(
          { success: false, error: 'Release is not published' },
          { status: 404 }
        );
      }
    }

    const { error } = await (supabase as any).from('download_events').insert({
      release_id: releaseId,
      platform,
      version,
      architecture,
      download_source: downloadSource,
      event_status: eventStatus,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to record download event' },
      { status: 400 }
    );
  }
}
