import {
  Camera,
  Download,
  Eraser,
  Mic,
  Monitor,
  MonitorOff,
  PenTool,
  Radio,
  RefreshCw,
  RotateCcw,
  Trash2,
  VideoOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  WHITEBOARD_COLORS,
  drawWhiteboardStroke,
  normalizePoint,
  type NormalizedPoint,
  type WhiteboardStroke,
} from '../lib/studioHelpers';
import type { RemoteMediaStream } from '../types/app';

export type StudioTab = 'stream' | 'talk' | 'board';

interface StudioLiveDrawerProps {
  open: boolean;
  initialTab?: StudioTab;
  selfPeerId: string;
  peerCount: number;
  isDemoMode: boolean;
  localScreenStream: MediaStream | null;
  localCameraStream: MediaStream | null;
  cameraFacing: 'user' | 'environment';
  localWalkieActive: boolean;
  remoteStreams: RemoteMediaStream[];
  mediaError: string | null;
  strokes: WhiteboardStroke[];
  onClose: () => void;
  onStartScreenCast: () => void;
  onStopScreenCast: () => void;
  onStartCameraCast: () => void;
  onStopCameraCast: () => void;
  onFlipCamera: () => void;
  onTalkPressStart: () => void;
  onTalkPressEnd: (durationMs: number) => void;
  onCommitStroke: (stroke: WhiteboardStroke) => void;
  onUndoStroke: () => void;
  onClearBoard: () => void;
  onClearMediaError: () => void;
}

export function StudioLiveDrawer({
  open,
  initialTab = 'stream',
  selfPeerId,
  peerCount,
  isDemoMode,
  localScreenStream,
  localCameraStream,
  cameraFacing,
  localWalkieActive,
  remoteStreams,
  mediaError,
  strokes,
  onClose,
  onStartScreenCast,
  onStopScreenCast,
  onStartCameraCast,
  onStopCameraCast,
  onFlipCamera,
  onTalkPressStart,
  onTalkPressEnd,
  onCommitStroke,
  onUndoStroke,
  onClearBoard,
  onClearMediaError,
}: StudioLiveDrawerProps) {
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [penColor, setPenColor] = useState<string>(WHITEBOARD_COLORS[0].hex);
  const [penSize, setPenSize] = useState<number>(5);
  const [talkStartedAt, setTalkStartedAt] = useState<number | null>(null);
  const [talkElapsedMs, setTalkElapsedMs] = useState(0);

  const talkStartedRef = useRef<number | null>(null);
  const localPreviewRef = useRef<HTMLVideoElement | null>(null);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const [canvasDims, setCanvasDims] = useState({ width: 340, height: 250 });

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    const el = localPreviewRef.current;
    const previewStream = localCameraStream ?? localScreenStream;
    if (!el || !previewStream) return;
    if (el.srcObject !== previewStream) {
      el.srcObject = previewStream;
    }
    el.play().catch(() => undefined);
  }, [localScreenStream, localCameraStream, tab, open]);

  useEffect(() => {
    if (talkStartedAt === null) {
      setTalkElapsedMs(0);
      return;
    }
    const id = window.setInterval(() => {
      setTalkElapsedMs(Date.now() - talkStartedAt);
    }, 60);
    return () => window.clearInterval(id);
  }, [talkStartedAt]);

  useEffect(() => {
    if (!open || tab !== 'board') return;
    const wrap = canvasWrapRef.current;
    if (!wrap) return;

    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setCanvasDims({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    measure();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(wrap);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open, tab]);

  useEffect(() => {
    if (!open || tab !== 'board') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = canvasDims;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const s of strokes) {
      drawWhiteboardStroke(ctx, s, width, height);
    }
    if (activeStrokeRef.current) {
      drawWhiteboardStroke(ctx, activeStrokeRef.current, width, height);
    }
  }, [open, tab, strokes, canvasDims]);

  if (!open) return null;

  const redrawActive = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = canvasDims;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const s of strokes) {
      drawWhiteboardStroke(ctx, s, width, height);
    }
    if (activeStrokeRef.current) {
      drawWhiteboardStroke(ctx, activeStrokeRef.current, width, height);
    }
  };

  const getNormPoint = (e: ReactPointerEvent<HTMLCanvasElement>): NormalizedPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return normalizePoint(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
  };

  const handleBoardPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pt = getNormPoint(e);
    activeStrokeRef.current = {
      id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      authorPeerId: selfPeerId,
      color: penColor,
      size: penSize,
      points: [pt],
    };
    redrawActive();
  };

  const handleBoardPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    e.preventDefault();
    const pt = getNormPoint(e);
    const last = stroke.points[stroke.points.length - 1];
    if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.0025) return;
    if (stroke.points.length < 600) {
      stroke.points.push(pt);
    }
    redrawActive();
  };

  const finishBoardStroke = () => {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    activeStrokeRef.current = null;
    if (stroke.points.length > 0) {
      onCommitStroke({ ...stroke, points: [...stroke.points] });
    }
  };

  const handleSaveBoardPng = () => {
    const out = document.createElement('canvas');
    const scale = 2;
    const width = Math.max(360, canvasDims.width);
    const height = Math.max(260, canvasDims.height);
    out.width = width * scale;
    out.height = height * scale;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#070b14');
    grad.addColorStop(1, '#0d1528');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 20; x < width; x += 24) {
      for (let y = 20; y < height; y += 24) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    for (const s of strokes) {
      drawWhiteboardStroke(ctx, s, width, height);
    }

    const dataUrl = out.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `orbitdrop-board-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleTalkDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (talkStartedRef.current !== null) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const now = Date.now();
    talkStartedRef.current = now;
    setTalkStartedAt(now);
    onTalkPressStart();
  };

  const handleTalkUp = () => {
    if (talkStartedRef.current === null) return;
    const durationMs = Date.now() - talkStartedRef.current;
    talkStartedRef.current = null;
    setTalkStartedAt(null);
    onTalkPressEnd(durationMs);
  };

  const isStreamingLocal = Boolean(localScreenStream || localCameraStream);
  const activeVideoStreamCount = remoteStreams.filter(
    (s) => s.kind === 'screen' || s.kind === 'camera'
  ).length;
  const activeTalkers = remoteStreams.filter((s) => s.kind === 'walkie').length;

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-md"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label="Studio Live"
        data-testid="studio-live-drawer"
        className="fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[500px] bottom-[88px] z-[51] max-h-[min(74vh,600px)] flex flex-col animate-sheet-up rounded-[30px] overflow-hidden border border-slate-900/12 dark:border-white/18 bg-[rgba(255,255,255,0.96)] dark:bg-[rgba(14,19,32,0.96)] backdrop-blur-2xl shadow-[0_24px_64px_-12px_rgba(0,0,0,0.78)]"
      >
        <div className="px-4 py-3 border-b border-slate-900/[0.08] dark:border-white/[0.1] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-2">
              <Radio className="w-4 h-4 text-sky-500 dark:text-sky-300 shrink-0" />
              <span>Studio Live</span>
              {(isStreamingLocal || localWalkieActive || activeVideoStreamCount > 0 || activeTalkers > 0) && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 dark:text-rose-300 text-[10px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  Live
                </span>
              )}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {peerCount === 0
                ? 'Peer-to-peer WebRTC · Waiting for devices'
                : isDemoMode
                ? 'Preview mode · Draw, test Talk & export PNG'
                : `Direct WebRTC to ${peerCount} ${peerCount === 1 ? 'device' : 'devices'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio Live"
            className="liquid-press h-8 w-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2 shrink-0">
          <div
            role="tablist"
            aria-label="Studio Live tools"
            className="grid grid-cols-3 gap-1 p-1 rounded-full bg-slate-900/[0.06] dark:bg-white/[0.07] border border-slate-900/[0.06] dark:border-white/[0.08]"
          >
            {(
              [
                { id: 'stream', label: 'Stream', icon: Monitor },
                { id: 'talk', label: 'Talk', icon: Mic },
                { id: 'board', label: 'Board', icon: PenTool },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`studio-tab-${id}`}
                  onClick={() => {
                    setTab(id);
                    if (mediaError) onClearMediaError();
                  }}
                  className={`liquid-press h-9 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    active
                      ? 'bg-white dark:bg-sky-400 text-slate-900 dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {mediaError && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-200 shrink-0">
            <span className="min-w-0">{mediaError}</span>
            <button
              type="button"
              onClick={onClearMediaError}
              aria-label="Dismiss error"
              className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-rose-500/20 shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          {tab === 'stream' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="studio-cast-screen-btn"
                  onClick={localScreenStream ? onStopScreenCast : onStartScreenCast}
                  className={`liquid-press p-3.5 rounded-[22px] border text-left flex flex-col gap-2 cursor-pointer transition-all ${
                    localScreenStream
                      ? 'bg-rose-500/15 border-rose-400/45 text-rose-700 dark:text-rose-200'
                      : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/[0.08] dark:border-white/[0.12] hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.1] text-slate-900 dark:text-white'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                      localScreenStream
                        ? 'bg-rose-500 text-white'
                        : 'bg-sky-500/15 text-blue-600 dark:text-sky-300'
                    }`}
                  >
                    {localScreenStream ? (
                      <MonitorOff className="w-4 h-4" />
                    ) : (
                      <Monitor className="w-4 h-4" />
                    )}
                  </span>
                  <div>
                    <p className="text-xs font-semibold leading-tight">
                      {localScreenStream ? 'Stop Casting' : 'Cast Screen'}
                    </p>
                    <p className="text-[10px] opacity-70 mt-0.5 leading-snug">
                      {localScreenStream ? 'Sharing live display' : 'Share screen or tab'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="studio-stream-camera-btn"
                  onClick={localCameraStream ? onStopCameraCast : onStartCameraCast}
                  className={`liquid-press p-3.5 rounded-[22px] border text-left flex flex-col gap-2 cursor-pointer transition-all ${
                    localCameraStream
                      ? 'bg-indigo-500/15 border-indigo-400/45 text-indigo-700 dark:text-indigo-200'
                      : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/[0.08] dark:border-white/[0.12] hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.1] text-slate-900 dark:text-white'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                      localCameraStream
                        ? 'bg-indigo-500 text-white'
                        : 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                    }`}
                  >
                    {localCameraStream ? (
                      <VideoOff className="w-4 h-4" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                  </span>
                  <div>
                    <p className="text-xs font-semibold leading-tight">
                      {localCameraStream ? 'Stop Camera' : 'Stream Camera'}
                    </p>
                    <p className="text-[10px] opacity-70 mt-0.5 leading-snug">
                      {localCameraStream
                        ? `Live ${cameraFacing === 'environment' ? 'Back' : 'Front'} cam`
                        : 'Wireless phone cam'}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.09]">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                    Camera Lens
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {cameraFacing === 'environment' ? 'Back (environment)' : 'Front (selfie)'}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="studio-flip-camera-btn"
                  onClick={onFlipCamera}
                  className="liquid-press h-8 px-3 rounded-full bg-slate-900/8 dark:bg-white/10 hover:bg-slate-900/14 dark:hover:bg-white/16 text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Flip</span>
                </button>
              </div>

              {isStreamingLocal && (
                <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-black aspect-video">
                  <video
                    ref={localPreviewRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-contain ${
                      localCameraStream && !localScreenStream && cameraFacing === 'user'
                        ? '-scale-x-100'
                        : ''
                    }`}
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-semibold text-white inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                    <span>{localScreenStream ? 'Your Screen' : 'Your Camera'}</span>
                  </span>
                </div>
              )}

              {remoteStreams.filter((s) => s.kind !== 'walkie').length > 0 && (
                <p className="text-[11px] text-center text-sky-600 dark:text-sky-300 font-medium">
                  Receiving {remoteStreams.filter((s) => s.kind !== 'walkie').length} live stream
                  {remoteStreams.filter((s) => s.kind !== 'walkie').length > 1 ? 's' : ''} in viewer
                </p>
              )}
            </div>
          )}

          {tab === 'talk' && (
            <div className="py-5 flex flex-col items-center justify-center text-center gap-4">
              <div className="relative flex items-center justify-center w-36 h-36">
                {localWalkieActive && (
                  <>
                    <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-400/75 animate-orbit-ripple" />
                    <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-sky-400/60 animate-orbit-ripple-delayed" />
                    <span className="pointer-events-none absolute inset-0 rounded-full border border-cyan-300/45 animate-orbit-ripple-slow" />
                  </>
                )}
                <button
                  type="button"
                  data-testid="studio-hold-to-talk-btn"
                  onPointerDown={handleTalkDown}
                  onPointerUp={handleTalkUp}
                  onPointerCancel={handleTalkUp}
                  onPointerLeave={handleTalkUp}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-label="Hold to talk live or tap to drop voice clip"
                  className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center gap-1 touch-none select-none cursor-pointer transition-all duration-150 ${
                    localWalkieActive
                      ? 'scale-105 bg-gradient-to-br from-emerald-400 to-sky-500 text-slate-950 shadow-[0_0_40px_rgba(52,211,153,0.65)] ring-2 ring-white/60'
                      : 'liquid-orb text-blue-700 dark:text-sky-200 hover:scale-[1.03]'
                  }`}
                >
                  <Mic className="w-8 h-8" strokeWidth={2} />
                  <span className="text-[11px] font-bold tracking-tight">
                    {localWalkieActive ? 'Talking…' : 'Hold to Talk'}
                  </span>
                </button>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                  {localWalkieActive
                    ? `Live · ${(talkElapsedMs / 1000).toFixed(1)}s`
                    : 'Press & hold to stream live audio'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[260px]">
                  Quick tap drops a playable voice clip straight into Room Chat.
                </p>
              </div>
            </div>
          )}

          {tab === 'board' && (
            <div className="space-y-2.5 pt-1">
              <div
                ref={canvasWrapRef}
                className="relative w-full h-[250px] sm:h-[270px] rounded-[22px] overflow-hidden border border-white/15 bg-[#080c17]"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(255,255,255,0.12) 1px, transparent 1px)',
                  backgroundSize: '22px 22px',
                }}
              >
                <canvas
                  ref={canvasRef}
                  data-testid="studio-whiteboard-canvas"
                  onPointerDown={handleBoardPointerDown}
                  onPointerMove={handleBoardPointerMove}
                  onPointerUp={finishBoardStroke}
                  onPointerCancel={finishBoardStroke}
                  className="w-full h-full block touch-none cursor-crosshair"
                />
                {strokes.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <p className="text-xs text-slate-400/70 flex items-center gap-1.5">
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Sketch anything — synced live P2P</span>
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-center justify-center sm:justify-start gap-2.5" role="group" aria-label="Pen colors">
                  {WHITEBOARD_COLORS.map((c) => {
                    const selected = penColor === c.hex;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        data-testid={`wb-color-${c.id}`}
                        aria-label={`${c.label} pen`}
                        aria-pressed={selected}
                        onClick={() => setPenColor(c.hex)}
                        className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                          selected
                            ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-900'
                            : 'hover:scale-105'
                        }`}
                        style={{
                          backgroundColor: c.hex,
                          boxShadow: selected ? `0 0 12px ${c.hex}` : undefined,
                        }}
                      />
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-1">
                  <button
                    type="button"
                    data-testid="wb-undo-btn"
                    onClick={onUndoStroke}
                    disabled={strokes.length === 0}
                    aria-label="Undo last stroke"
                    className="liquid-press h-8 px-2.5 rounded-full text-[11px] font-medium bg-slate-900/8 dark:bg-white/10 text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    data-testid="wb-clear-btn"
                    onClick={onClearBoard}
                    disabled={strokes.length === 0}
                    aria-label="Clear whiteboard"
                    className="liquid-press h-8 px-2.5 rounded-full text-[11px] font-medium bg-slate-900/8 dark:bg-white/10 text-rose-600 dark:text-rose-300 inline-flex items-center justify-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                  <button
                    type="button"
                    data-testid="wb-save-png-btn"
                    onClick={handleSaveBoardPng}
                    aria-label="Save whiteboard as PNG"
                    className="liquid-press h-8 px-2.5 rounded-full text-[11px] font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PNG</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 px-3 py-1.5 rounded-full bg-slate-900/[0.04] dark:bg-white/[0.06]">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide shrink-0">
                  Size
                </span>
                <input
                  type="range"
                  min={2}
                  max={22}
                  step={1}
                  value={penSize}
                  onChange={(e) => setPenSize(Number(e.target.value))}
                  aria-label="Brush size"
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <span
                    className="rounded-full"
                    style={{
                      width: Math.max(4, Math.min(20, penSize)),
                      height: Math.max(4, Math.min(20, penSize)),
                      backgroundColor: penColor,
                      boxShadow: `0 0 8px ${penColor}`,
                    }}
                  />
                </span>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
