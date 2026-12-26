import assert from 'node:assert/strict';
import test from 'node:test';
import { computePeerOrbitPoints } from './orbitLayout.ts';

test('returns empty array for zero peers', () => {
  assert.deepEqual(computePeerOrbitPoints(0), []);
});

test('places a single peer cleanly on the radar stage', () => {
  const pts = computePeerOrbitPoints(1);
  assert.equal(pts.length, 1);
  assert.ok(pts[0].xPct === 50);
});

test('places 2 peers on opposite sides of the center Send to All orb', () => {
  const pts = computePeerOrbitPoints(2, { hasCenterOrb: true, isCompact: true });
  assert.equal(pts.length, 2);
  assert.ok(pts[0].xPct < 50);
  assert.ok(pts[1].xPct > 50);
});

test('clamps all 8 orbital points safely inside viewport margins', () => {
  const pts = computePeerOrbitPoints(8, { hasCenterOrb: true, isCompact: true });
  assert.equal(pts.length, 8);
  for (const pt of pts) {
    assert.ok(pt.xPct >= 15 && pt.xPct <= 85);
    assert.ok(pt.yPct >= 17 && pt.yPct <= 79);
  }
});

test('keeps distinct peer orbs separated for 6 peers', () => {
  const pts = computePeerOrbitPoints(6, { hasCenterOrb: true, isCompact: false });
  assert.equal(pts.length, 6);
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dist = Math.hypot(pts[i].xPct - pts[j].xPct, pts[i].yPct - pts[j].yPct);
      assert.ok(dist > 15, `expected separation > 15, got ${dist}`);
    }
  }
});
