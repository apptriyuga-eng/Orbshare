import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SPLASH_FADE_START_MS,
  SPLASH_SESSION_KEY,
  SPLASH_TOTAL_MS,
  markSplashSeen,
  shouldShowSplash,
  type StorageLike,
} from './splash.ts';

function makeStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test('shouldShowSplash returns true on fresh session and false once marked seen', () => {
  const store = makeStorage();
  assert.equal(shouldShowSplash(store), true);
  markSplashSeen(store);
  assert.equal(store.getItem(SPLASH_SESSION_KEY), '1');
  assert.equal(shouldShowSplash(store), false);
});

test('shouldShowSplash handles missing or throwing storage safely', () => {
  assert.equal(shouldShowSplash(null), true);
  const broken: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(shouldShowSplash(broken), true);
  markSplashSeen(broken);
});

test('splash timing constants honor ~1.9s exit fade and ~2.2s total duration', () => {
  assert.equal(SPLASH_FADE_START_MS, 1900);
  assert.equal(SPLASH_TOTAL_MS, 2200);
  assert.ok(SPLASH_TOTAL_MS > SPLASH_FADE_START_MS);
});
