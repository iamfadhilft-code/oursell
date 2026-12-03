import crypto from 'crypto';
import type { PackageType, ReleaseChannel, SoftwarePlatformName } from '@/types/downloads';

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID || '';
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID || '';
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY || '';
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || 'oursell-downloads';
const R2_PUBLIC_URL = (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '');

export const MAX_INSTALLER_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB

export function isR2Configured(): boolean {
  return Boolean(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET_NAME);
}

export function getR2ConfigStatus() {
  return {
    configured: isR2Configured(),
    bucket: R2_BUCKET_NAME,
    hasPublicUrl: Boolean(R2_PUBLIC_URL),
    publicUrl: R2_PUBLIC_URL || null,
  };
}

export function sanitizeInstallerFileName(name: string): string {
  return (
    (name || 'installer.bin')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || 'installer.bin'
  );
}

const PACKAGE_RULES: Record<PackageType, { extensions: string[]; mimeTypes: string[] }> = {
  EXE: {
    extensions: ['.exe'],
    mimeTypes: ['application/vnd.microsoft.portable-executable', 'application/x-msdownload', 'application/octet-stream'],
  },
  MSI: {
    extensions: ['.msi'],
    mimeTypes: ['application/x-msi', 'application/octet-stream'],
  },
  DMG: {
    extensions: ['.dmg'],
    mimeTypes: ['application/x-apple-diskimage', 'application/octet-stream'],
  },
  PKG: {
    extensions: ['.pkg'],
    mimeTypes: ['application/x-newton-compatible-pkg', 'application/octet-stream'],
  },
  APK: {
    extensions: ['.apk'],
    mimeTypes: ['application/vnd.android.package-archive', 'application/octet-stream'],
  },
  AAB: {
    extensions: ['.aab'],
    mimeTypes: ['application/x-authorware-bin', 'application/octet-stream'],
  },
  APP_STORE: { extensions: [], mimeTypes: [] },
  TESTFLIGHT: { extensions: [], mimeTypes: [] },
  PWA: { extensions: [], mimeTypes: [] },
};

export function validateInstallerMetadata(params: {
  platform: SoftwarePlatformName;
  packageType: PackageType;
  fileName: string;
  fileSize: number;
  mimeType?: string;
}): { valid: boolean; error?: string; resolvedMimeType: string } {
  const { platform, packageType, fileName, fileSize, mimeType } = params;

  if (platform === 'ios' || platform === 'pwa') {
    return {
      valid: false,
      error: `${platform.toUpperCase()} releases use official store or web manifest URLs rather than binary R2 uploads.`,
      resolvedMimeType: 'application/octet-stream',
    };
  }

  if (!fileName || fileSize <= 0) {
    return {
      valid: false,
      error: 'File name and positive file size are required.',
      resolvedMimeType: 'application/octet-stream',
    };
  }

  if (fileSize > MAX_INSTALLER_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size exceeds maximum limit of ${MAX_INSTALLER_SIZE_BYTES / (1024 * 1024)} MB.`,
      resolvedMimeType: 'application/octet-stream',
    };
  }

  const rule = PACKAGE_RULES[packageType];
  if (!rule || rule.extensions.length === 0) {
    return {
      valid: false,
      error: `Unsupported binary package type: ${packageType}`,
      resolvedMimeType: 'application/octet-stream',
    };
  }

  const lower = fileName.toLowerCase();
  const hasValidExt = rule.extensions.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) {
    return {
      valid: false,
      error: `Invalid file extension for ${packageType}. Expected: ${rule.extensions.join(', ')}`,
      resolvedMimeType: 'application/octet-stream',
    };
  }

  const resolvedMimeType =
    mimeType && rule.mimeTypes.includes(mimeType) ? mimeType : rule.mimeTypes[0];

  return { valid: true, resolvedMimeType };
}

export function buildR2StorageKey(params: {
  platform: SoftwarePlatformName;
  channel: ReleaseChannel;
  version: string;
  fileName: string;
}): string {
  const cleanName = sanitizeInstallerFileName(params.fileName);
  const channelDir = params.channel.toLowerCase();
  const versionDir = params.version.replace(/[^a-zA-Z0-9._-]/g, '');

  if (params.platform === 'windows' || params.platform === 'macos') {
    return `desktop/${params.platform}/${channelDir}/${versionDir}/${cleanName}`;
  }
  if (params.platform === 'android') {
    return `mobile/android/${channelDir}/${versionDir}/${cleanName}`;
  }
  return `assets/misc/${channelDir}/${versionDir}/${cleanName}`;
}

// ============================================================================
// Zero-Dependency AWS SigV4 Presigner & R2 REST Client
// ============================================================================

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function getSigningKey(secretKey: string, dateStamp: string, region: string, service: string): Buffer {
  const kDate = hmacSha256(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

function buildPresignedR2Url(params: {
  method: 'PUT' | 'GET' | 'HEAD' | 'DELETE';
  storageKey: string;
  expiresInSeconds: number;
  extraQuery?: Record<string, string>;
}): string {
  if (!isR2Configured()) {
    throw new Error(
      'Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.'
    );
  }

  const host = `${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const encodedKey = params.storageKey
    .split('/')
    .map((seg) => encodeRfc3986(seg))
    .join('/');
  const canonicalUri = `/${encodeRfc3986(R2_BUCKET_NAME)}/${encodedKey}`;

  const queryParams: Record<string, string> = {
    ...(params.extraQuery || {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${R2_ACCESS_KEY_ID}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(params.expiresInSeconds),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQuery = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(queryParams[k])}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(R2_SECRET_ACCESS_KEY, dateStamp, region, service);
  const signature = hmacSha256(signingKey, stringToSign).toString('hex');

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function createR2PresignedUploadUrl(params: {
  storageKey: string;
  contentType: string;
  contentLength: number;
  checksumSha256?: string;
}): Promise<{ uploadUrl: string; publicUrl: string | null }> {
  const uploadUrl = buildPresignedR2Url({
    method: 'PUT',
    storageKey: params.storageKey,
    expiresInSeconds: 900,
  });
  const publicUrl = R2_PUBLIC_URL ? `${R2_PUBLIC_URL}/${params.storageKey}` : null;
  return { uploadUrl, publicUrl };
}

export async function verifyR2ObjectExists(storageKey: string): Promise<{
  exists: boolean;
  contentLength?: number;
  contentType?: string;
}> {
  const url = buildPresignedR2Url({
    method: 'HEAD',
    storageKey,
    expiresInSeconds: 60,
  });
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return { exists: false };
    const len = res.headers.get('content-length');
    return {
      exists: true,
      contentLength: len ? Number(len) : undefined,
      contentType: res.headers.get('content-type') || undefined,
    };
  } catch {
    return { exists: false };
  }
}

export async function resolveR2DownloadUrl(
  storageKey: string,
  fileName?: string | null
): Promise<string> {
  if (R2_PUBLIC_URL) {
    return `${R2_PUBLIC_URL}/${storageKey}`;
  }
  return buildPresignedR2Url({
    method: 'GET',
    storageKey,
    expiresInSeconds: 3600,
    extraQuery: fileName
      ? { 'response-content-disposition': `attachment; filename="${sanitizeInstallerFileName(fileName)}"` }
      : undefined,
  });
}

export async function deleteR2Object(storageKey: string): Promise<void> {
  if (!isR2Configured() || !storageKey) return;
  const url = buildPresignedR2Url({
    method: 'DELETE',
    storageKey,
    expiresInSeconds: 60,
  });
  await fetch(url, { method: 'DELETE' });
}
