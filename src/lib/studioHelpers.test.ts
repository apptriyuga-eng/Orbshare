import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WHITEBOARD_COLORS,
  applyWhiteboardUndo,
  denormalizePoint,
  formatLatencyBadge,
  formatResolutionBadge,
  isScreenCastSupported,
  isVoiceClipTap,
  normalizePoint,
} from './studioHelpers';

test('WHITEBOARD_COLORS exposes 5 distinct monochrome inks', () => {
  assert.equal(WHITEBOARD_COLORS.length, 5);
  assert.equal(new Set(WHITEBOARD_COLORS.map((c) => c.hex)).size, 5);
});

test('normalizePoint and denormalizePoint round-trip and clamp cleanly', () => {
  const n = normalizePoint(200, 150, 400, 300);
  assert.deepEqual(n, { x: 0.5, y: 0.5 });
  assert.deepEqual(denormalizePoint(n, 800, 600), { x: 400, y: 300 });
  assert.deepEqual(normalizePoint(-10, 999, 400, 300), { x: 0, y: 1 });
});

test('applyWhiteboardUndo removes target stroke or pops last stroke', () => {
  const strokes = [
    { id: 'a', authorPeerId: 'p1', color: '#38bdf8', size: 4, points: [{ x: 0, y: 0 }] },
    { id: 'b', authorPeerId: 'p1', color: '#fb7185', size: 6, points: [{ x: 1, y: 1 }] },
  ];
  assert.deepEqual(applyWhiteboardUndo(strokes, 'a').map((s) => s.id), ['b']);
  assert.deepEqual(applyWhiteboardUndo(strokes).map((s) => s.id), ['a']);
  assert.deepEqual(applyWhiteboardUndo([]), []);
});

test('formatResolutionBadge and formatLatencyBadge produce crisp live labels', () => {
  assert.equal(formatResolutionBadge(1920, 1080), '1080p');
  assert.equal(formatResolutionBadge(1280, 720), '720p');
  assert.equal(formatResolutionBadge(3840, 2160), '4K');
  assert.equal(formatResolutionBadge(undefined, undefined), 'HD');
  assert.equal(formatLatencyBadge(18.4), '18 ms');
  assert.equal(formatLatencyBadge(null), 'Live');
});

test('isVoiceClipTap distinguishes brief tap clips from press-and-hold live talk', () => {
  assert.equal(isVoiceClipTap(220), true);
  assert.equal(isVoiceClipTap(549), true);
  assert.equal(isVoiceClipTap(550), false);
  assert.equal(isVoiceClipTap(1800), false);
});

test('isScreenCastSupported detects getDisplayMedia availability safely', () => {
  assert.equal(
    isScreenCastSupported({ mediaDevices: { getDisplayMedia: async () => ({}) } }),
    true
  );
  assert.equal(isScreenCastSupported({ mediaDevices: {} }), false);
  assert.equal(isScreenCastSupported({}), false);
  assert.equal(isScreenCastSupported(undefined), false);
});
