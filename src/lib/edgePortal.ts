export type EdgePortalSide = 'left' | 'right';
export type EdgePortalPhase = 'peeking' | 'entering' | 'released';
export type EdgeMotionStyle =
  | 'edge-slit'
  | 'edge-pinch'
  | 'ripple'
  | 'wave-sweep'
  | 'horizon-beam';

export interface EdgeMotionOption {
  id: EdgeMotionStyle;
  label: string;
  shortHint: string;
}

export const EDGE_MOTION_OPTIONS: EdgeMotionOption[] = [
  {
    id: 'edge-slit',
    label: 'Edge Slit',
    shortHint: 'Clean vertical light seam opens along the screen edge as the photo glides out.',
  },
  {
    id: 'edge-pinch',
    label: 'Edge Pinch',
    shortHint: 'Screen edge curves inward like liquid glass as the photo slides through.',
  },
  {
    id: 'ripple',
    label: 'Water Ripple',
    shortHint: 'A single calm ripple expands from the entry edge carrying the photo card.',
  },
  {
    id: 'wave-sweep',
    label: 'Glass Wave',
    shortHint: 'A soft light wave washes across the screen unveiling the photo card.',
  },
  {
    id: 'horizon-beam',
    label: 'Horizon Beam',
    shortHint: 'A crisp hairline beam sweeps from the edge and reveals the photo card.',
  },
];

export function isValidEdgeMotionStyle(value: unknown): value is EdgeMotionStyle {
  return (
    value === 'edge-slit' ||
    value === 'edge-pinch' ||
    value === 'ripple' ||
    value === 'wave-sweep' ||
    value === 'horizon-beam'
  );
}

/**
 * Picks a random edge animation style, avoiding the previous style when possible
 * so back-to-back transfers always feel fresh and varied.
 */
export function pickRandomEdgeStyle(
  previous?: EdgeMotionStyle | null,
  rng: () => number = Math.random
): EdgeMotionStyle {
  const pool =
    previous && EDGE_MOTION_OPTIONS.length > 1
      ? EDGE_MOTION_OPTIONS.filter((option) => option.id !== previous)
      : EDGE_MOTION_OPTIONS;
  const raw = rng();
  const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0;
  const index = Math.floor(clamped * pool.length);
  return pool[index]?.id ?? 'edge-slit';
}

export interface EdgePortalState {
  active: boolean;
  edge: EdgePortalSide;
  progress: number; // 0..1
  yRatio: number; // 0.16..0.84
  fileName: string;
  fileSize: number;
  itemKind: 'file' | 'note';
  senderName: string;
  thumbBase64?: string;
  phase: EdgePortalPhase;
}

export const EDGE_PORTAL_MIN_INTERVAL_MS = 40;
export const EDGE_PORTAL_ZONE_RATIO = 0.28;
/** Keep well away from the outer ~20px bezel where Android/iOS OS back gestures fire pointercancel. */
export const EDGE_PORTAL_COMMIT_THRESHOLD = 0.55;
/** Safe thumbnail budget for an initial edge-portal DataChannel control packet. */
export const MAX_EDGE_PORTAL_THUMB_CHARS = 8_000;
/** Hard cap for serialized edge-portal control frames so WebRTC SCTP never drops/throws (<= 16 KB). */
export const MAX_EDGE_PORTAL_PACKET_BYTES = 14_000;

export function oppositeEdge(edge: EdgePortalSide): EdgePortalSide {
  return edge === 'left' ? 'right' : 'left';
}

export function sanitizeEdgePortalThumb(thumbBase64?: string): string | undefined {
  if (!thumbBase64) return undefined;
  return thumbBase64.length <= MAX_EDGE_PORTAL_THUMB_CHARS ? thumbBase64 : undefined;
}

export function computeOrbEdgeSide(
  orbCenterX: number,
  viewportWidth: number
): EdgePortalSide {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return 'right';
  return orbCenterX < viewportWidth / 2 ? 'left' : 'right';
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function clampYRatio(clientY: number, viewportHeight: number): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return 0.5;
  const raw = clientY / viewportHeight;
  return Math.max(0.16, Math.min(0.84, raw));
}

/**
 * Maps pointer position to an active left/right edge portal drag state.
 * Returns null when the pointer is inside the neutral center band.
 */
export function computeEdgeDragState(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
  zoneRatio = EDGE_PORTAL_ZONE_RATIO
): { edge: EdgePortalSide; progress: number; yRatio: number } | null {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return null;
  const zonePx = Math.max(64, viewportWidth * zoneRatio);
  const yRatio = clampYRatio(clientY, viewportHeight);

  if (clientX <= zonePx) {
    const progress = clampUnit(1 - clientX / zonePx);
    return { edge: 'left', progress, yRatio };
  }
  if (clientX >= viewportWidth - zonePx) {
    const progress = clampUnit((clientX - (viewportWidth - zonePx)) / zonePx);
    return { edge: 'right', progress, yRatio };
  }
  return null;
}

export function shouldThrottleEdgeUpdate(
  lastSentAtMs: number,
  nowMs: number,
  minIntervalMs = EDGE_PORTAL_MIN_INTERVAL_MS
): boolean {
  return nowMs - lastSentAtMs < minIntervalMs;
}

/**
 * Horizontal translateX offset (px) for the peeking / entering portal card.
 * Left-edge cards enter from -cardWidth -> 0; right-edge cards enter from +cardWidth -> 0.
 */
export function computePortalCardOffsetPx(
  edge: EdgePortalSide,
  progress: number,
  phase: EdgePortalPhase,
  cardWidth = 248
): number {
  const safeWidth = Math.max(120, cardWidth);
  if (phase === 'entering') return 0;
  if (phase === 'released') return edge === 'left' ? -safeWidth : safeWidth;
  const hiddenFraction = 1 - clampUnit(progress);
  const hiddenPx = Math.round(hiddenFraction * safeWidth * 0.88);
  if (hiddenPx === 0) return 0;
  return edge === 'left' ? -hiddenPx : hiddenPx;
}

/**
 * Extracts a short uppercase format badge (e.g. "JPG", "PDF", "MP4", "NOTE")
 * for clean card typography when no thumbnail image is available.
 */
export function getFileFormatBadge(
  fileName: string,
  itemKind: 'file' | 'note'
): string {
  if (itemKind === 'note') return 'NOTE';
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return 'FILE';
  const ext = fileName.slice(dot + 1).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return ext ? ext.slice(0, 4) : 'FILE';
}
