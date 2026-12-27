export const WHITEBOARD_COLORS = [
  { id: 'white', label: 'Pure White', hex: '#FFFFFF' },
  { id: 'silver', label: 'Silver', hex: '#D4D4D4' },
  { id: 'ash', label: 'Ash Gray', hex: '#A3A3A3' },
  { id: 'slate', label: 'Neutral Gray', hex: '#737373' },
  { id: 'graphite', label: 'Graphite', hex: '#404040' },
] as const;

export const VOICE_TAP_THRESHOLD_MS = 550;
export const MAX_VOICE_CLIP_BASE64_LEN = 48 * 1024; // keeps voice clips within safe DataChannel control cap

export interface NormalizedPoint {
  x: number; // 0..1
  y: number; // 0..1
}

export interface WhiteboardStroke {
  id: string;
  authorPeerId: string;
  color: string;
  size: number;
  points: NormalizedPoint[];
}

export function normalizePoint(
  x: number,
  y: number,
  width: number,
  height: number
): NormalizedPoint {
  const safeW = width > 0 ? width : 1;
  const safeH = height > 0 ? height : 1;
  return {
    x: Math.max(0, Math.min(1, Number((x / safeW).toFixed(4)))),
    y: Math.max(0, Math.min(1, Number((y / safeH).toFixed(4)))),
  };
}

export function denormalizePoint(
  pt: NormalizedPoint,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: pt.x * width,
    y: pt.y * height,
  };
}

export function applyWhiteboardUndo(
  strokes: WhiteboardStroke[],
  strokeId?: string
): WhiteboardStroke[] {
  if (strokes.length === 0) return strokes;
  if (strokeId) {
    return strokes.filter((s) => s.id !== strokeId);
  }
  return strokes.slice(0, -1);
}

export function formatResolutionBadge(width?: number, height?: number): string {
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height)) {
    return 'HD';
  }
  const h = Math.round(height);
  const w = Math.round(width);
  if (h >= 2160) return '4K';
  if (h >= 1440) return '1440p';
  if (h >= 1080) return '1080p';
  if (h >= 720) return '720p';
  if (h >= 480) return '480p';
  return `${w}×${h}`;
}

export function formatLatencyBadge(rttMs?: number | null): string {
  if (typeof rttMs !== 'number' || !Number.isFinite(rttMs) || rttMs <= 0) {
    return 'Live';
  }
  return `${Math.max(1, Math.round(rttMs))} ms`;
}

export function isVoiceClipTap(holdDurationMs: number): boolean {
  return holdDurationMs < VOICE_TAP_THRESHOLD_MS;
}

export function isScreenCastSupported(
  nav: { mediaDevices?: { getDisplayMedia?: unknown } } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined
): boolean {
  return Boolean(nav?.mediaDevices && typeof nav.mediaDevices.getDisplayMedia === 'function');
}

export function drawWhiteboardStroke(
  ctx: CanvasRenderingContext2D,
  stroke: WhiteboardStroke,
  width: number,
  height: number
): void {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = Math.max(1.5, stroke.size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.14)';
  ctx.shadowBlur = Math.min(4, stroke.size * 0.35);

  if (stroke.points.length === 1) {
    const p = denormalizePoint(stroke.points[0], width, height);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, stroke.size / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const first = denormalizePoint(stroke.points[0], width, height);
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < stroke.points.length - 1; i++) {
    const curr = denormalizePoint(stroke.points[i], width, height);
    const next = denormalizePoint(stroke.points[i + 1], width, height);
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }
  const last = denormalizePoint(stroke.points[stroke.points.length - 1], width, height);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}
