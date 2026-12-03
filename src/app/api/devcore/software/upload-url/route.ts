import { NextRequest, NextResponse } from 'next/server';
import { requireDevCoreSession } from '@/lib/auth/serverSession';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  buildR2StorageKey,
  createR2PresignedUploadUrl,
  isR2Configured,
  validateInstallerMetadata,
} from '@/lib/storage/r2';
import type { PackageType, ReleaseChannel, SoftwarePlatformName } from '@/types/downloads';

const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

export async function POST(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = checkRateLimit(`devcore-upload-url:${guard.user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: 'Rate limit exceeded. Please wait before requesting another upload URL.' },
      { status: 429 }
    );
  }

  if (!isR2Configured()) {
    return NextResponse.json(
      {
        success: false,
        error:
          'Cloudflare R2 credentials are not configured on the server (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).',
        code: 'R2_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const platform = String(body.platform || '').toLowerCase() as SoftwarePlatformName;
    const packageType = String(body.packageType || '').toUpperCase() as PackageType;
    const channel = String(body.channel || 'STABLE').toUpperCase() as ReleaseChannel;
    const version = String(body.version || '').trim();
    const fileName = String(body.fileName || '').trim();
    const fileSize = Number(body.fileSize || 0);
    const mimeType = body.mimeType ? String(body.mimeType) : undefined;
    const checksumSha256 = body.checksumSha256 ? String(body.checksumSha256).trim().toLowerCase() : undefined;

    if (!SEMVER_RE.test(version)) {
      return NextResponse.json(
        { success: false, error: 'Invalid semantic version (expected e.g. 1.0.0 or 1.0.0-beta.1).' },
        { status: 400 }
      );
    }

    if (checksumSha256 && !/^[a-f0-9]{64}$/.test(checksumSha256)) {
      return NextResponse.json(
        { success: false, error: 'Invalid SHA-256 checksum format (must be 64 hex characters).' },
        { status: 400 }
      );
    }

    const validation = validateInstallerMetadata({
      platform,
      packageType,
      fileName,
      fileSize,
      mimeType,
    });

    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const storageKey = buildR2StorageKey({
      platform,
      channel,
      version,
      fileName,
    });

    const { uploadUrl, publicUrl } = await createR2PresignedUploadUrl({
      storageKey,
      contentType: validation.resolvedMimeType,
      contentLength: fileSize,
      checksumSha256,
    });

    return NextResponse.json({
      success: true,
      uploadUrl,
      storageKey,
      publicUrl,
      contentType: validation.resolvedMimeType,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to generate upload URL' },
      { status: 500 }
    );
  }
}
