import type { SoftwarePlatformName } from '@/types/downloads';

export interface DetectedDevice {
  platform: SoftwarePlatformName;
  architecture: string;
  osLabel: string;
  isStandalonePwa: boolean;
}

export function detectClientDevice(): DetectedDevice {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'pwa',
      architecture: 'web',
      osLabel: 'Web Browser',
      isStandalonePwa: false,
    };
  }

  const ua = navigator.userAgent || '';
  const platformStr = ((navigator as any).userAgentData?.platform || navigator.platform || '').toLowerCase();
  const isStandalonePwa =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true;

  // Check iOS first (iPadOS may report MacIntel with touch points)
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (platformStr.includes('mac') && navigator.maxTouchPoints > 1);
  if (isIos) {
    return {
      platform: 'ios',
      architecture: 'arm64',
      osLabel: /iPad/i.test(ua) ? 'iPadOS' : 'iOS',
      isStandalonePwa,
    };
  }

  // Check Android
  if (/Android/i.test(ua)) {
    return {
      platform: 'android',
      architecture: 'arm64-v8a',
      osLabel: 'Android',
      isStandalonePwa,
    };
  }

  // Check Windows
  if (/Windows/i.test(ua) || platformStr.includes('win')) {
    const isArm = /ARM64|WOA/i.test(ua);
    return {
      platform: 'windows',
      architecture: isArm ? 'arm64' : 'x64',
      osLabel: isArm ? 'Windows (ARM64)' : 'Windows (64-bit)',
      isStandalonePwa,
    };
  }

  // Check macOS
  if (/Macintosh|Mac OS X/i.test(ua) || platformStr.includes('mac')) {
    return {
      platform: 'macos',
      architecture: 'arm64',
      osLabel: 'macOS',
      isStandalonePwa,
    };
  }

  return {
    platform: 'pwa',
    architecture: 'web',
    osLabel: 'Web Browser',
    isStandalonePwa,
  };
}
