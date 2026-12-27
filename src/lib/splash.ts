export const SPLASH_SESSION_KEY = 'triyuga_splash_seen_v1';
export const SPLASH_FADE_START_MS = 1900;
export const SPLASH_TOTAL_MS = 2200;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function shouldShowSplash(storage?: StorageLike | null): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(SPLASH_SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markSplashSeen(storage?: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.setItem(SPLASH_SESSION_KEY, '1');
  } catch {
    // ignore storage restrictions
  }
}
