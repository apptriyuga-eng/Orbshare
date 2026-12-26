import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampBatteryPercent,
  classifyPreviewKind,
  extractFirstHttpUrl,
  formatExtensionBadge,
  formatMediaDuration,
  tokenizeLinks,
} from './mediaPreview';

test('classifyPreviewKind identifies video, audio, image, pdf, text, and binary formats', () => {
  assert.equal(classifyPreviewKind('clip.mp4', ''), 'video');
  assert.equal(classifyPreviewKind('movie.mov', 'video/quicktime'), 'video');
  assert.equal(classifyPreviewKind('track.mp3', ''), 'audio');
  assert.equal(classifyPreviewKind('voice.m4a', 'audio/mp4'), 'audio');
  assert.equal(classifyPreviewKind('photo.webp', 'image/webp'), 'image');
  assert.equal(classifyPreviewKind('icon.svg', 'image/svg+xml'), 'image');
  assert.equal(classifyPreviewKind('report.pdf', 'application/pdf'), 'pdf');
  assert.equal(classifyPreviewKind('notes.md', ''), 'text');
  assert.equal(classifyPreviewKind('config.json', 'application/json'), 'text');
  assert.equal(classifyPreviewKind('script.py', ''), 'text');
  assert.equal(classifyPreviewKind('app.apk', 'application/vnd.android.package-archive'), 'binary');
  assert.equal(classifyPreviewKind('archive.zip', 'application/zip'), 'binary');
});

test('formatExtensionBadge produces clean uppercase labels', () => {
  assert.equal(formatExtensionBadge('archive.zip'), 'ZIP');
  assert.equal(formatExtensionBadge('release.apk'), 'APK');
  assert.equal(formatExtensionBadge('README', 'text/plain'), 'PLAIN');
  assert.equal(formatExtensionBadge('blob', 'application/octet-stream'), 'FILE');
});

test('formatMediaDuration handles seconds, minutes, and hours', () => {
  assert.equal(formatMediaDuration(0), '0:00');
  assert.equal(formatMediaDuration(65), '1:05');
  assert.equal(formatMediaDuration(3661), '1:01:01');
  assert.equal(formatMediaDuration(Number.NaN), '0:00');
});

test('extractFirstHttpUrl extracts safe URLs and strips trailing punctuation', () => {
  assert.equal(
    extractFirstHttpUrl('Check this out: https://orbitdrop.app/docs?v=1.'),
    'https://orbitdrop.app/docs?v=1'
  );
  assert.equal(extractFirstHttpUrl('OTP code is 482913'), null);
  assert.equal(extractFirstHttpUrl('javascript:alert(1)'), null);
});

test('tokenizeLinks splits mixed text and clickable URLs safely', () => {
  const tokens = tokenizeLinks('Open https://example.com/a, then share!');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Open ' },
    { type: 'url', value: 'https://example.com/a' },
    { type: 'text', value: ', then share!' },
  ]);
});

test('clampBatteryPercent normalizes ratio and percentage inputs', () => {
  assert.equal(clampBatteryPercent(0.84), 84);
  assert.equal(clampBatteryPercent(42.6), 43);
  assert.equal(clampBatteryPercent(-5), 0);
  assert.equal(clampBatteryPercent(130), 100);
});
