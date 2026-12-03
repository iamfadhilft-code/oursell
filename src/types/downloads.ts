export type SoftwarePlatformName = 'windows' | 'macos' | 'android' | 'ios' | 'pwa';

export type SoftwareArchitecture =
  | 'x64'
  | 'arm64'
  | 'universal'
  | 'arm64-v8a'
  | 'armeabi-v7a'
  | 'web';

export type ReleaseChannel = 'STABLE' | 'BETA' | 'ALPHA';

export type ReleaseStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';

export type PackageType =
  | 'EXE'
  | 'MSI'
  | 'DMG'
  | 'PKG'
  | 'APK'
  | 'AAB'
  | 'APP_STORE'
  | 'TESTFLIGHT'
  | 'PWA';

export type PlatformStatus = 'ACTIVE' | 'COMING_SOON' | 'BETA_ONLY' | 'MAINTENANCE';

export interface SoftwarePlatform {
  id: string;
  platform_name: SoftwarePlatformName;
  display_name: string;
  platform_status: PlatformStatus;
  minimum_supported_version: string | null;
  latest_stable_release_id: string | null;
  latest_beta_release_id: string | null;
  store_url: string | null;
  testflight_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SoftwareRelease {
  id: string;
  product_name: string;
  platform: SoftwarePlatformName;
  architecture: SoftwareArchitecture;
  version: string;
  release_channel: ReleaseChannel;
  release_status: ReleaseStatus;
  package_type: PackageType;
  file_name: string | null;
  file_size: number;
  storage_key: string | null;
  public_download_url: string | null;
  checksum_sha256: string | null;
  minimum_os_version: string | null;
  release_notes: string;
  is_latest: boolean;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SoftwareReleaseAsset {
  id: string;
  release_id: string;
  asset_type: 'SCREENSHOT' | 'ICON' | 'RELEASE_NOTE_MD' | 'CHECKSUM_FILE' | 'SIGNATURE';
  asset_url: string;
  storage_key: string | null;
  created_at: string;
}

export interface DownloadEvent {
  id: string;
  release_id: string | null;
  platform: SoftwarePlatformName;
  version: string | null;
  architecture: string | null;
  download_source: 'WEB_PORTAL' | 'AUTO_UPDATER' | 'DIRECT_LINK' | 'PWA_INSTALL';
  event_status: 'REQUESTED' | 'COMPLETED';
  created_at: string;
}

export interface DownloadsPublicPayload {
  success: boolean;
  platforms: SoftwarePlatform[];
  releases: SoftwareRelease[];
  assets: SoftwareReleaseAsset[];
  pwaVersion: string;
}
