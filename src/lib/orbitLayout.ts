export interface OrbitPoint {
  xPct: number;
  yPct: number;
}

export interface OrbitOptions {
  hasCenterOrb: boolean;
  isCompact: boolean;
}

export function getCenterOrbPoint(): OrbitPoint {
  return { xPct: 50, yPct: 48 };
}

function clampPoint(xPct: number, yPct: number): OrbitPoint {
  return {
    xPct: Math.max(15, Math.min(85, Number(xPct.toFixed(2)))),
    yPct: Math.max(17, Math.min(79, Number(yPct.toFixed(2)))),
  };
}

/**
 * Computes balanced, non-overlapping orbital coordinates (in % of the radar stage)
 * for up to 8 connected peer orbs around the optional center "Send to All" orb.
 */
export function computePeerOrbitPoints(
  peerCount: number,
  options: OrbitOptions = { hasCenterOrb: true, isCompact: true },
): OrbitPoint[] {
  const count = Math.max(0, Math.min(8, Math.floor(peerCount)));
  if (count === 0) return [];

  if (count === 1) {
    return [clampPoint(50, 44)];
  }

  const center = getCenterOrbPoint();
  const radiusX = options.isCompact ? 31 : 27;
  const radiusY = options.isCompact ? 27 : 28;

  if (count === 2) {
    return [
      clampPoint(center.xPct - radiusX, center.yPct - (options.isCompact ? 11 : 4)),
      clampPoint(center.xPct + radiusX, center.yPct + (options.isCompact ? 11 : 4)),
    ];
  }

  const startAngle = -Math.PI / 2;
  const points: OrbitPoint[] = [];
  for (let i = 0; i < count; i++) {
    const angle = startAngle + (i * 2 * Math.PI) / count;
    const x = center.xPct + Math.cos(angle) * (radiusX + (count >= 6 ? 2 : 0));
    const y = center.yPct + Math.sin(angle) * (radiusY + (count >= 6 ? 2 : 0));
    points.push(clampPoint(x, y));
  }
  return points;
}
