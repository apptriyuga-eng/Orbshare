import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EDGE_MOTION_OPTIONS,
  EDGE_PORTAL_COMMIT_THRESHOLD,
  MAX_EDGE_PORTAL_THUMB_CHARS,
  clampYRatio,
  computeEdgeDragState,
  computeOrbEdgeSide,
  computePortalCardOffsetPx,
  getFileFormatBadge,
  isValidEdgeMotionStyle,
  oppositeEdge,
  pickRandomEdgeStyle,
  sanitizeEdgePortalThumb,
  shouldThrottleEdgeUpdate,
} from './edgePortal.ts';

test('oppositeEdge swaps left and right symmetrically', () => {
  assert.equal(oppositeEdge('left'), 'right');
  assert.equal(oppositeEdge('right'), 'left');
});

test('clampYRatio keeps peeking portal card inside safe vertical bounds', () => {
  assert.equal(clampYRatio(0, 800), 0.16);
  assert.equal(clampYRatio(800, 800), 0.84);
  assert.equal(clampYRatio(400, 800), 0.5);
  assert.equal(clampYRatio(100, 0), 0.5);
});

test('computeEdgeDragState detects left/right zones and ignores center area', () => {
  assert.equal(computeEdgeDragState(500, 400, 1000, 800), null);

  const left = computeEdgeDragState(20, 400, 1000, 800);
  assert.ok(left);
  assert.equal(left.edge, 'left');
  assert.ok(left.progress > 0.85);
  assert.equal(left.yRatio, 0.5);

  const right = computeEdgeDragState(1000, 750, 1000, 800);
  assert.ok(right);
  assert.equal(right.edge, 'right');
  assert.equal(right.progress, 1);
  assert.equal(right.yRatio, 0.84);
});

test('shouldThrottleEdgeUpdate enforces ~40ms cadence', () => {
  assert.equal(shouldThrottleEdgeUpdate(1000, 1020, 40), true);
  assert.equal(shouldThrottleEdgeUpdate(1000, 1040, 40), false);
  assert.equal(shouldThrottleEdgeUpdate(0, 45, 40), false);
});

test('computePortalCardOffsetPx slides card inward from the active screen edge', () => {
  assert.equal(computePortalCardOffsetPx('left', 1, 'entering', 248), 0);
  assert.equal(computePortalCardOffsetPx('right', 1, 'entering', 248), 0);
  assert.ok(computePortalCardOffsetPx('left', 0.2, 'peeking', 248) < 0);
  assert.ok(computePortalCardOffsetPx('right', 0.2, 'peeking', 248) > 0);
  assert.equal(computePortalCardOffsetPx('left', 0, 'released', 248), -248);
  assert.equal(computePortalCardOffsetPx('right', 0, 'released', 248), 248);
});

test('sanitizeEdgePortalThumb drops oversized thumbnails to protect DataChannel SCTP limits', () => {
  const small = 'data:image/jpeg;base64,' + 'a'.repeat(500);
  const oversized = 'data:image/jpeg;base64,' + 'a'.repeat(MAX_EDGE_PORTAL_THUMB_CHARS + 100);
  assert.equal(sanitizeEdgePortalThumb(undefined), undefined);
  assert.equal(sanitizeEdgePortalThumb(small), small);
  assert.equal(sanitizeEdgePortalThumb(oversized), undefined);
});

test('computeOrbEdgeSide maps orb position to nearest edge and commit threshold avoids OS back bezel', () => {
  assert.equal(computeOrbEdgeSide(120, 400), 'left');
  assert.equal(computeOrbEdgeSide(280, 400), 'right');
  assert.equal(EDGE_PORTAL_COMMIT_THRESHOLD, 0.55);
  assert.ok(EDGE_PORTAL_COMMIT_THRESHOLD <= 0.6);
});

test('getFileFormatBadge extracts crisp uppercase format badges safely', () => {
  assert.equal(getFileFormatBadge('Architecture_Notes.jpg', 'file'), 'JPG');
  assert.equal(getFileFormatBadge('Archive.tar.gz', 'file'), 'GZ');
  assert.equal(getFileFormatBadge('Quick memo', 'note'), 'NOTE');
  assert.equal(getFileFormatBadge('README', 'file'), 'FILE');
  assert.equal(getFileFormatBadge('slides.presentation', 'file'), 'PRES');
});

test('EDGE_MOTION_OPTIONS keeps only the 5 edge styles and randomizer avoids immediate repeats', () => {
  assert.deepEqual(
    EDGE_MOTION_OPTIONS.map((o) => o.id),
    ['edge-slit', 'edge-pinch', 'ripple', 'wave-sweep', 'horizon-beam']
  );
  for (const opt of EDGE_MOTION_OPTIONS) {
    assert.equal(isValidEdgeMotionStyle(opt.id), true);
  }
  assert.equal(isValidEdgeMotionStyle('orb-pull'), false);
  assert.equal(isValidEdgeMotionStyle('iris-bloom'), false);
  assert.equal(isValidEdgeMotionStyle('card-flip'), false);
  assert.equal(isValidEdgeMotionStyle('gravity-drop'), false);

  const first = pickRandomEdgeStyle(null, () => 0);
  assert.equal(first, 'edge-slit');

  // Even when rng returns 0, previous style must never repeat back-to-back
  const second = pickRandomEdgeStyle('edge-slit', () => 0);
  assert.notEqual(second, 'edge-slit');
  assert.equal(second, 'edge-pinch');

  const last = pickRandomEdgeStyle('horizon-beam', () => 0.9999);
  assert.notEqual(last, 'horizon-beam');
  assert.equal(isValidEdgeMotionStyle(last), true);
});
