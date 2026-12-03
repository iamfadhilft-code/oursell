import type { ReleaseChannel, SoftwarePlatformName } from '@/types/downloads';

export interface NativeUpdateCheckResult {
  success: boolean;
  platform: SoftwarePlatformName;
  latestVersion: string | null;
  updateAvailable: boolean;
  channel?: ReleaseChannel;
  releaseNotes?: string;
  checksumSha256?: string | null;
  downloadUrl?: string;
}

export async function checkForSoftwareUpdate(params: {
  platform: SoftwarePlatformName;
  currentVersion: string;
  arch?: string;
  channel?: ReleaseChannel;
}): Promise<NativeUpdateCheckResult> {
  const query = new URLSearchParams({
    platform: params.platform,
    currentVersion: params.currentVersion,
    ...(params.arch ? { arch: params.arch } : {}),
    ...(params.channel ? { channel: params.channel } : {}),
  });

  const res = await fetch(`/api/downloads/updates?${query.toString()}`, {
    cache: 'no-store',
  });
  return res.json();
}
