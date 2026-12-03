import type { PackageType, ReleaseChannel, SoftwarePlatformName } from '@/types/downloads';
import { getSupabaseServerClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import {
  deleteR2Object as deleteSupabaseObject,
  headR2Object,
  isLegacyR2Reference,
  LegacyR2MigrationError,
} from '@/lib/r2/client';

export const SOFTWARE_STORAGE_BUCKET = 'software';
export const MAX_INSTALLER_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB

export function isR2Configured(): boolean {
  return isSupabaseServerConfigured;
}

export function getR2ConfigStatus() {
  return {
    configured: isSupabaseServerConfigured,
    provider: 'supabase',
    bucket: SOFTWARE_STORAGE_BUCKET,
    missingEnvVars: [] as string[],
    hasPublicUrl: false,
    publicUrl: null as string | null,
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
      error: `${platform.toUpperCase()} releases use official store or web manifest URLs rather than binary storage uploads.`,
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

export async function createR2PresignedUploadUrl(params: {
  storageKey: string;
  contentType: string;
  contentLength: number;
  checksumSha256?: string;
}): Promise<{ uploadUrl: string; publicUrl: string | null }> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    throw new Error('Supabase Storage is not configured on the server.');
  }

  const { data, error } = await supabase.storage
    .from(SOFTWARE_STORAGE_BUCKET)
    .createSignedUploadUrl(params.storageKey, { upsert: true });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to generate Supabase Storage signed upload URL.');
  }

  return { uploadUrl: data.signedUrl, publicUrl: null };
}

export async function verifyR2ObjectExists(storageKey: string): Promise<{
  exists: boolean;
  contentLength?: number;
  contentType?: string;
}> {
  if (isLegacyR2Reference(null, storageKey)) {
    return { exists: false };
  }
  return await headR2Object(storageKey, SOFTWARE_STORAGE_BUCKET);
}

export async function resolveR2DownloadUrl(
  storageKey: string,
  fileName?: string | null
): Promise<string> {
  if (isLegacyR2Reference(null, storageKey)) {
    throw new LegacyR2MigrationError();
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    throw new Error('Supabase Storage is not configured on the server.');
  }

  const safeName = fileName ? sanitizeInstallerFileName(fileName) : true;
  const { data, error } = await supabase.storage
    .from(SOFTWARE_STORAGE_BUCKET)
    .createSignedUrl(storageKey, 3600, { download: safeName });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to generate Supabase Storage download URL.');
  }

  return data.signedUrl;
}

export async function deleteR2Object(storageKey: string): Promise<void> {
  if (!isR2Configured() || !storageKey) return;
  await deleteSupabaseObject(storageKey, SOFTWARE_STORAGE_BUCKET);
}
