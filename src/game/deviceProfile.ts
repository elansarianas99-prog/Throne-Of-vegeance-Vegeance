import type { QualityPreset } from '../types';

export type ResolvedQuality = 'high' | 'balanced' | 'compat';
export type PlatformKind = 'windows' | 'android' | 'ios' | 'mac' | 'linux' | 'other';

export interface DeviceProfile {
  platform: PlatformKind;
  platformLabel: string;
  deviceMode: 'pc' | 'phone';
  androidVersion: number | null;
  isLegacyAndroid: boolean;
  isLowSpec: boolean;
  recommendedQuality: ResolvedQuality;
}

export function parseAndroidVersion(ua: string): number | null {
  const m = ua.match(/Android\s+([0-9]+(?:\.[0-9]+)?)/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) ? v : null;
}

export function detectDeviceProfile(): DeviceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'other',
      platformLabel: 'متصفح الويب',
      deviceMode: 'pc',
      androidVersion: null,
      isLegacyAndroid: false,
      isLowSpec: false,
      recommendedQuality: 'high',
    };
  }

  const ua = navigator.userAgent || '';
  const androidVersion = parseAndroidVersion(ua);
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isWindows = /Windows/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
  const isLinux = /Linux/i.test(ua) && !isAndroid;

  let platform: PlatformKind = 'other';
  let platformLabel = 'جهاز ويب';
  if (isAndroid) {
    platform = 'android';
    platformLabel = androidVersion ? `Android ${androidVersion}` : 'Android';
  } else if (isIOS) {
    platform = 'ios';
    platformLabel = 'iPhone / iPad';
  } else if (isWindows) {
    platform = 'windows';
    if (/Windows NT 6\.1/i.test(ua)) platformLabel = 'Windows 7';
    else if (/Windows NT 6\.[23]/i.test(ua)) platformLabel = 'Windows 8';
    else platformLabel = 'Windows';
  } else if (isMac) {
    platform = 'mac';
    platformLabel = 'macOS';
  } else if (isLinux) {
    platform = 'linux';
    platformLabel = 'Linux';
  }

  const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const uaPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const deviceMode: 'pc' | 'phone' = coarse || uaPhone || window.innerWidth < 820 ? 'phone' : 'pc';

  const isLegacyAndroid = androidVersion !== null && androidVersion < 8.1;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  const isLegacyWindows = /Windows NT [56]\./i.test(ua);

  const isLowSpec = isLegacyAndroid || isLegacyWindows || mem <= 2 || cores <= 2;

  let recommendedQuality: ResolvedQuality = 'high';
  if (isLowSpec) {
    recommendedQuality = 'compat';
  } else if (deviceMode === 'phone' || mem <= 4 || cores <= 4) {
    recommendedQuality = 'balanced';
  }

  return {
    platform,
    platformLabel,
    deviceMode,
    androidVersion,
    isLegacyAndroid,
    isLowSpec,
    recommendedQuality,
  };
}

export function resolveQualityPreset(
  preset: QualityPreset,
  profile: DeviceProfile,
  isSoftwareGl: boolean,
  isWebGL2: boolean,
  maxTextureSize: number
): ResolvedQuality {
  if (preset !== 'auto') return preset;
  if (isSoftwareGl || !isWebGL2 || maxTextureSize <= 2048 || profile.isLowSpec) {
    return 'compat';
  }
  return profile.recommendedQuality;
}
