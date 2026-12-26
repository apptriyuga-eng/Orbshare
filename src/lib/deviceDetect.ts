import type { DeviceKind } from '../shared/protocol';
import { sanitizeDisplayName } from '../shared/protocol';

interface UADataValues {
  model?: string;
  platform?: string;
}

interface NavigatorUAData {
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<UADataValues>;
}

function parseBrowserName(ua: string): string {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/opr\/|opera/i.test(ua)) return 'Opera';
  if (/samsungbrowser/i.test(ua)) return 'Samsung Browser';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/crios|chrome/i.test(ua) && !/edg\//i.test(ua)) return 'Chrome';
  if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) return 'Safari';
  return '';
}

function mapSamsungModel(model: string): string {
  const upper = model.toUpperCase();
  if (/^SM-S9[0-9]/.test(upper)) return 'Samsung Galaxy S';
  if (/^SM-F9[0-9]/.test(upper)) return 'Galaxy Z Fold';
  if (/^SM-F7[0-9]/.test(upper)) return 'Galaxy Z Flip';
  if (/^SM-A[0-9]/.test(upper)) return 'Samsung Galaxy A';
  if (/^SM-T[0-9]/.test(upper) || /^SM-X[0-9]/.test(upper)) return 'Galaxy Tab';
  if (/^SM-/.test(upper)) return 'Samsung Galaxy';
  return model;
}

export function parseFallbackDeviceInfo(uaRaw: string): { displayName: string; deviceKind: DeviceKind } {
  const ua = uaRaw || '';
  const lower = ua.toLowerCase();
  const browser = parseBrowserName(ua);

  if (/ipad/.test(lower)) {
    return { displayName: browser ? `iPad ${browser}` : 'iPad', deviceKind: 'tablet' };
  }
  if (/iphone/.test(lower)) {
    return { displayName: browser ? `iPhone ${browser}` : 'iPhone', deviceKind: 'phone' };
  }
  if (/pixel\s?([0-9a-z\s]{1,12})/i.test(ua)) {
    const match = ua.match(/pixel\s?([0-9]{1,2}(?:\s?pro|\s?xl|\s?a)?)/i);
    const label = match ? `Pixel ${match[1].trim()}` : 'Google Pixel';
    return { displayName: sanitizeDisplayName(label), deviceKind: 'phone' };
  }
  if (/sm-[a-z0-9]+/i.test(ua)) {
    const match = ua.match(/sm-[a-z0-9]+/i);
    const label = match ? mapSamsungModel(match[0]) : 'Samsung Galaxy';
    const isTab = /sm-[tx]/i.test(label) || /tab/i.test(label);
    return { displayName: sanitizeDisplayName(label), deviceKind: isTab ? 'tablet' : 'phone' };
  }
  if (/samsung|gt-i|shv-/i.test(lower)) {
    return { displayName: 'Samsung Galaxy', deviceKind: 'phone' };
  }
  if (/oneplus/i.test(lower)) {
    return { displayName: 'OnePlus Phone', deviceKind: 'phone' };
  }
  if (/redmi|xiaomi|poco/i.test(lower)) {
    return { displayName: 'Xiaomi Phone', deviceKind: 'phone' };
  }
  if (/android/.test(lower) && /mobile/.test(lower)) {
    return { displayName: browser ? `Android ${browser}` : 'Android Phone', deviceKind: 'phone' };
  }
  if (/android/.test(lower)) {
    return { displayName: browser ? `Android Tablet ${browser}` : 'Android Tablet', deviceKind: 'tablet' };
  }
  if (/macintosh|mac os x/.test(lower)) {
    return { displayName: browser ? `MacBook ${browser}` : 'MacBook', deviceKind: 'laptop' };
  }
  if (/windows/.test(lower)) {
    return { displayName: browser ? `Windows ${browser}` : 'Windows PC', deviceKind: 'desktop' };
  }
  if (/cros/.test(lower)) {
    return { displayName: browser ? `Chromebook ${browser}` : 'Chromebook', deviceKind: 'laptop' };
  }
  if (/linux/.test(lower)) {
    return { displayName: browser ? `Linux ${browser}` : 'Linux PC', deviceKind: 'desktop' };
  }
  return { displayName: browser ? `Orbit ${browser}` : 'Orbit Device', deviceKind: 'laptop' };
}

export async function detectDetailedDeviceInfo(): Promise<{
  displayName: string;
  deviceKind: DeviceKind;
}> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const fallback = parseFallbackDeviceInfo(ua);

  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { userAgentData?: NavigatorUAData })
    : undefined;

  if (!nav?.userAgentData?.getHighEntropyValues) {
    return fallback;
  }

  try {
    const hints = await nav.userAgentData.getHighEntropyValues(['model', 'platform']);
    const rawModel = (hints.model || '').trim();
    const platform = (hints.platform || nav.userAgentData.platform || '').trim();
    const browser = parseBrowserName(ua);

    if (rawModel) {
      const friendlyModel = mapSamsungModel(rawModel);
      const isTablet = /tab|ipad|pad/i.test(friendlyModel) || (!nav.userAgentData.mobile && /android/i.test(platform));
      return {
        displayName: sanitizeDisplayName(friendlyModel),
        deviceKind: isTablet ? 'tablet' : 'phone',
      };
    }

    if (platform) {
      const normalizedPlatform =
        /macos|mac/i.test(platform) ? 'MacBook' :
        /win/i.test(platform) ? 'Windows' :
        /chrome\s?os/i.test(platform) ? 'Chromebook' :
        /android/i.test(platform) ? 'Android' :
        /ios/i.test(platform) ? 'iPhone' :
        /linux/i.test(platform) ? 'Linux' :
        platform;
      const combined = browser ? `${normalizedPlatform} ${browser}` : normalizedPlatform;
      return {
        displayName: sanitizeDisplayName(combined),
        deviceKind: fallback.deviceKind,
      };
    }
  } catch {
    // High-entropy values unavailable; fall back to parsed UA
  }

  return fallback;
}
