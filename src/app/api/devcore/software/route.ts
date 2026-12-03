import { NextRequest, NextResponse } from 'next/server';
import { requireDevCoreSession } from '@/lib/auth/serverSession';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  deleteR2Object,
  getR2ConfigStatus,
  isR2Configured,
  verifyR2ObjectExists,
} from '@/lib/storage/r2';

const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[a-fA-F0-9]{64}$/;

export async function GET(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  try {
    const [platformsRes, releasesRes, assetsRes, eventsRes] = await Promise.all([
      (supabase as any).from('software_platforms').select('*').order('platform_name', { ascending: true }),
      (supabase as any).from('software_releases').select('*').order('created_at', { ascending: false }),
      (supabase as any).from('software_release_assets').select('*').order('created_at', { ascending: false }),
      (supabase as any)
        .from('download_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(2000),
    ]);

    return NextResponse.json({
      success: true,
      platforms: platformsRes.data || [],
      releases: releasesRes.data || [],
      assets: assetsRes.data || [],
      events: eventsRes.data || [],
      r2Status: getR2ConfigStatus(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load software distribution data' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = checkRateLimit(`devcore-software-write:${guard.user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const action = body.action || 'CREATE_RELEASE';

    if (action === 'UPDATE_PLATFORM') {
      const platformName = String(body.platformName || '').toLowerCase();
      if (!['windows', 'macos', 'android', 'ios', 'pwa'].includes(platformName)) {
        return NextResponse.json({ success: false, error: 'Invalid platform name' }, { status: 400 });
      }

      const storeUrl = body.storeUrl ? String(body.storeUrl).trim() : null;
      const testflightUrl = body.testflightUrl ? String(body.testflightUrl).trim() : null;
      if (storeUrl && !storeUrl.startsWith('https://')) {
        return NextResponse.json({ success: false, error: 'Store URL must use HTTPS.' }, { status: 400 });
      }
      if (testflightUrl && !testflightUrl.startsWith('https://')) {
        return NextResponse.json({ success: false, error: 'TestFlight URL must use HTTPS.' }, { status: 400 });
      }

      const { data, error } = await (supabase as any)
        .from('software_platforms')
        .update({
          platform_status: body.platformStatus || 'COMING_SOON',
          minimum_supported_version: body.minimumSupportedVersion || null,
          store_url: storeUrl,
          testflight_url: testflightUrl,
        })
        .eq('platform_name', platformName)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      await supabase.from('dev_core_audit_logs').insert({
        actor: guard.user.username,
        actor_role: guard.user.role,
        action: 'SOFTWARE_PLATFORM_UPDATED',
        target_entity: 'SOFTWARE_PLATFORM',
        target_id: platformName,
        details: { platformStatus: body.platformStatus, storeUrl, testflightUrl },
        severity: 'INFO',
      });

      return NextResponse.json({ success: true, platform: data });
    }

    // CREATE_RELEASE (Always starts as DRAFT unless store-link release explicitly validated)
    const platform = String(body.platform || '').toLowerCase();
    const architecture = String(body.architecture || '').trim();
    const version = String(body.version || '').trim();
    const releaseChannel = String(body.releaseChannel || 'STABLE').toUpperCase();
    const packageType = String(body.packageType || '').toUpperCase();
    const fileName = body.fileName ? String(body.fileName).trim() : null;
    const fileSize = Number(body.fileSize || 0);
    const storageKey = body.storageKey ? String(body.storageKey).trim() : null;
    const publicDownloadUrl = body.publicDownloadUrl ? String(body.publicDownloadUrl).trim() : null;
    const checksumSha256 = body.checksumSha256 ? String(body.checksumSha256).trim().toLowerCase() : null;
    const minimumOsVersion = body.minimumOsVersion ? String(body.minimumOsVersion).trim() : null;
    const releaseNotes = String(body.releaseNotes || '');

    if (!['windows', 'macos', 'android', 'ios', 'pwa'].includes(platform)) {
      return NextResponse.json({ success: false, error: 'Invalid platform' }, { status: 400 });
    }
    if (!SEMVER_RE.test(version)) {
      return NextResponse.json({ success: false, error: 'Invalid semantic version (e.g. 1.0.0)' }, { status: 400 });
    }
    if (checksumSha256 && !SHA256_RE.test(checksumSha256)) {
      return NextResponse.json({ success: false, error: 'SHA-256 checksum must be 64 hex characters' }, { status: 400 });
    }
    if (publicDownloadUrl && !publicDownloadUrl.startsWith('https://')) {
      return NextResponse.json({ success: false, error: 'Download URL must use HTTPS.' }, { status: 400 });
    }

    const { data: created, error } = await (supabase as any)
      .from('software_releases')
      .insert({
        product_name: 'OURSELL',
        platform,
        architecture,
        version,
        release_channel: releaseChannel,
        release_status: 'DRAFT',
        package_type: packageType,
        file_name: fileName,
        file_size: fileSize,
        storage_key: storageKey,
        public_download_url: publicDownloadUrl,
        checksum_sha256: checksumSha256,
        minimum_os_version: minimumOsVersion,
        release_notes: releaseNotes,
        is_latest: false,
        created_by: guard.user.username,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    await supabase.from('dev_core_audit_logs').insert({
      actor: guard.user.username,
      actor_role: guard.user.role,
      action: 'SOFTWARE_RELEASE_CREATED',
      target_entity: 'SOFTWARE_RELEASE',
      target_id: created.id,
      details: { platform, version, releaseChannel, packageType, status: 'DRAFT' },
      severity: 'INFO',
    });

    return NextResponse.json({ success: true, release: created });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create software release' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = checkRateLimit(`devcore-software-patch:${guard.user.id}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || '');
    const action = String(body.action || 'UPDATE');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Release ID is required' }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await (supabase as any)
      .from('software_releases')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ success: false, error: 'Release not found' }, { status: 404 });
    }

    if (action === 'PUBLISH') {
      const isStoreOrPwa = ['APP_STORE', 'TESTFLIGHT', 'PWA'].includes(existing.package_type);

      if (!isStoreOrPwa) {
        if (!existing.storage_key && !existing.public_download_url) {
          return NextResponse.json(
            { success: false, error: 'Cannot publish: no installer file uploaded to Supabase Storage or HTTPS URL provided.' },
            { status: 400 }
          );
        }
        if (!existing.checksum_sha256 || !SHA256_RE.test(existing.checksum_sha256)) {
          return NextResponse.json(
            { success: false, error: 'Cannot publish: valid 64-char SHA-256 checksum is required.' },
            { status: 400 }
          );
        }
        if (existing.storage_key && isR2Configured()) {
          const check = await verifyR2ObjectExists(existing.storage_key);
          if (!check.exists) {
            return NextResponse.json(
              { success: false, error: 'Cannot publish: installer object was not found in Supabase Storage.' },
              { status: 400 }
            );
          }
        }
      }

      // Unset previous is_latest for same platform + channel
      await (supabase as any)
        .from('software_releases')
        .update({ is_latest: false })
        .eq('platform', existing.platform)
        .eq('release_channel', existing.release_channel)
        .neq('id', existing.id);

      const nowIso = new Date().toISOString();
      const { data: updated, error: updErr } = await (supabase as any)
        .from('software_releases')
        .update({
          release_status: 'PUBLISHED',
          is_latest: true,
          published_at: existing.published_at || nowIso,
        })
        .eq('id', existing.id)
        .select()
        .single();

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
      }

      // Update software_platforms pointer and mark platform ACTIVE if STABLE
      const platformUpdate: Record<string, any> = {};
      if (existing.release_channel === 'STABLE') {
        platformUpdate.latest_stable_release_id = existing.id;
        platformUpdate.platform_status = 'ACTIVE';
      } else if (existing.release_channel === 'BETA') {
        platformUpdate.latest_beta_release_id = existing.id;
      }

      if (Object.keys(platformUpdate).length > 0) {
        await (supabase as any)
          .from('software_platforms')
          .update(platformUpdate)
          .eq('platform_name', existing.platform);
      }

      await supabase.from('dev_core_audit_logs').insert({
        actor: guard.user.username,
        actor_role: guard.user.role,
        action: 'SOFTWARE_RELEASE_PUBLISHED',
        target_entity: 'SOFTWARE_RELEASE',
        target_id: existing.id,
        details: { platform: existing.platform, version: existing.version, channel: existing.release_channel },
        severity: 'INFO',
      });

      return NextResponse.json({ success: true, release: updated });
    }

    if (action === 'UNPUBLISH' || action === 'ARCHIVE') {
      const nextStatus = action === 'ARCHIVE' ? 'ARCHIVED' : 'UNPUBLISHED';
      const { data: updated, error: updErr } = await (supabase as any)
        .from('software_releases')
        .update({
          release_status: nextStatus,
          is_latest: false,
        })
        .eq('id', existing.id)
        .select()
        .single();

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
      }

      await supabase.from('dev_core_audit_logs').insert({
        actor: guard.user.username,
        actor_role: guard.user.role,
        action: `SOFTWARE_RELEASE_${nextStatus}`,
        target_entity: 'SOFTWARE_RELEASE',
        target_id: existing.id,
        details: { platform: existing.platform, version: existing.version },
        severity: 'WARNING',
      });

      return NextResponse.json({ success: true, release: updated });
    }

    // General metadata update (for DRAFT releases or release notes edits)
    const patchFields: Record<string, any> = {};
    if (body.releaseNotes !== undefined) patchFields.release_notes = String(body.releaseNotes);
    if (body.minimumOsVersion !== undefined) patchFields.minimum_os_version = body.minimumOsVersion;
    if (body.publicDownloadUrl !== undefined) {
      const u = body.publicDownloadUrl ? String(body.publicDownloadUrl).trim() : null;
      if (u && !u.startsWith('https://')) {
        return NextResponse.json({ success: false, error: 'Download URL must use HTTPS.' }, { status: 400 });
      }
      patchFields.public_download_url = u;
    }

    const { data: updated, error: updErr } = await (supabase as any)
      .from('software_releases')
      .update(patchFields)
      .eq('id', existing.id)
      .select()
      .single();

    if (updErr) {
      return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, release: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update release' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  const id = request.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ success: false, error: 'Release ID is required' }, { status: 400 });
  }

  // Enforce archival policy when download records reference this release
  const { count } = await (supabase as any)
    .from('download_events')
    .select('id', { count: 'exact', head: true })
    .eq('release_id', id);

  if ((count || 0) > 0) {
    return NextResponse.json(
      {
        success: false,
        error:
          'This release has existing download history and cannot be permanently deleted. Please archive it instead.',
        code: 'HAS_DOWNLOAD_REFERENCES',
      },
      { status: 409 }
    );
  }

  const { data: existing } = await (supabase as any)
    .from('software_releases')
    .select('storage_key')
    .eq('id', id)
    .maybeSingle();

  const { error } = await (supabase as any).from('software_releases').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  if (existing?.storage_key) {
    await deleteR2Object(existing.storage_key).catch(() => undefined);
  }

  return NextResponse.json({ success: true });
}
