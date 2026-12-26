import {
  Battery,
  BatteryCharging,
  BellRing,
  Check,
  ClipboardPaste,
  Lock,
  MoreHorizontal,
  QrCode,
  Upload,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { computePeerOrbitPoints, getCenterOrbPoint } from '../lib/orbitLayout';
import { computeBeamDurationSeconds } from '../lib/transferFraming';
import type { ActiveTransfer, ConnectedPeer } from '../types/app';
import { DeviceIcon } from './DeviceIcon';
import { ProgressRing } from './ProgressRing';

export const SEND_ALL_TARGET_ID = '__ALL__';

interface OrbitalStageProps {
  peers: ConnectedPeer[];
  hoveredTargetId: string | null;
  draggingItemId: string | null;
  transfers: ActiveTransfer[];
  isDemoMode: boolean;
  isWifiDiscovery?: boolean;
  roomCode: string;
  shelfOpen?: boolean;
  ringingPeerIds: Set<string>;
  outboxCountsByPeerId?: Record<string, number>;
  registerBubbleRef: (id: string, el: HTMLElement | null) => void;
  onOpenShare: () => void;
  onDirectPickForPeer: (targetId: string) => void;
  onDropOsFilesOnPeer: (targetId: string, files: FileList) => void;
  onSendClipboardToPeer: (peerId: string) => void;
  onToggleRingPeer: (peerId: string) => void;
  onClearPeerOutbox?: (peerId: string) => void;
}

export function OrbitalStage({
  peers,
  hoveredTargetId,
  draggingItemId,
  transfers,
  isDemoMode,
  isWifiDiscovery = false,
  roomCode,
  shelfOpen = false,
  ringingPeerIds,
  outboxCountsByPeerId = {},
  registerBubbleRef,
  onOpenShare,
  onDirectPickForPeer,
  onDropOsFilesOnPeer,
  onSendClipboardToPeer,
  onToggleRingPeer,
  onClearPeerOutbox,
}: OrbitalStageProps) {
  const [recentDonePeerIds, setRecentDonePeerIds] = useState<Set<string>>(new Set());
  const [osDragTargetId, setOsDragTargetId] = useState<string | null>(null);
  const [menuPeerId, setMenuPeerId] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [isCompact, setIsCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : true
  );

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  const startLongPress = (peerId: string, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    longPressTriggeredRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setMenuPeerId(peerId);
    }, 480);
  };

  const menuPeer = menuPeerId ? peers.find((p) => p.peerId === menuPeerId) ?? null : null;

  useEffect(() => {
    const onResize = () => setIsCompact(window.innerWidth < 640);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const completed = transfers.filter(
      (t) => t.status === 'completed' && Date.now() - t.updatedAt < 1800
    );
    if (completed.length === 0) return;

    const ids = new Set(completed.map((t) => t.peerId));
    setRecentDonePeerIds(ids);
    const timer = window.setTimeout(() => setRecentDonePeerIds(new Set()), 1600);
    return () => window.clearTimeout(timer);
  }, [transfers]);

  const onlinePeerCount = useMemo(() => peers.filter((p) => !p.isOfflineSaved).length, [peers]);
  const showSendAll = onlinePeerCount >= 2;

  const orbitPoints = useMemo(
    () =>
      computePeerOrbitPoints(peers.length, {
        hasCenterOrb: showSendAll,
        isCompact,
      }),
    [peers.length, showSendAll, isCompact]
  );

  const centerPoint = useMemo(() => getCenterOrbPoint(), []);

  const getPeerProgress = (peerId: string): ActiveTransfer | undefined =>
    transfers.find(
      (t) => t.peerId === peerId && (t.status === 'transferring' || t.status === 'awaiting')
    );

  const getBroadcastProgress = (): number | null => {
    const active = transfers.filter(
      (t) => t.direction === 'send' && t.status === 'transferring'
    );
    if (active.length < 2) return null;
    return active.reduce((acc, item) => acc + item.progress, 0) / active.length;
  };

  const handleOsDragOver = (targetId: string, e: ReactDragEvent<HTMLButtonElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setOsDragTargetId(targetId);
  };

  const handleOsDragLeave = (targetId: string, e: ReactDragEvent<HTMLButtonElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setOsDragTargetId((curr) => (curr === targetId ? null : curr));
  };

  const handleOsDrop = (targetId: string, e: ReactDragEvent<HTMLButtonElement>) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    setOsDragTargetId(null);
    onDropOsFilesOnPeer(targetId, e.dataTransfer.files);
  };

  const broadcastProgress = getBroadcastProgress();
  const isDragging = draggingItemId !== null || osDragTargetId !== null;
  const activeHoverId = osDragTargetId ?? hoveredTargetId;
  const encryptedPeer = peers.find((p) => p.e2eeReady && p.verificationCode);
  const orbSizeClass = isCompact ? 'w-[76px] h-[76px]' : 'w-[92px] h-[92px]';
  const ringPx = isCompact ? 86 : 104;

  // Curved glowing SVG energy beams flowing from bottom dock origin to active transferring orbs
  const activeBeams = useMemo(() => {
    const active = transfers.filter((t) => t.status === 'transferring');
    if (active.length === 0) return [];
    const seen = new Set<string>();
    const beams: Array<{ id: string; path: string; durationSec: number }> = [];

    for (const xfer of active) {
      if (seen.has(xfer.peerId)) continue;
      seen.add(xfer.peerId);
      const peerIdx = peers.findIndex((p) => p.peerId === xfer.peerId);
      if (peerIdx === -1) continue;
      const targetPt = orbitPoints[peerIdx] ?? centerPoint;
      const startX = 50;
      const startY = 100;
      const endX = targetPt.xPct;
      const endY = targetPt.yPct;
      const curveOffset = endX < 50 ? -12 : endX > 50 ? 12 : 0;
      const ctrlX = (startX + endX) / 2 + curveOffset;
      const ctrlY = (startY + endY) / 2 - 6;

      beams.push({
        id: `${xfer.peerId}-${xfer.direction}`,
        path:
          xfer.direction === 'send'
            ? `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`
            : `M ${endX} ${endY} Q ${ctrlX} ${ctrlY} ${startX} ${startY}`,
        durationSec: computeBeamDurationSeconds(xfer.speedBytesPerSec),
      });
    }
    return beams;
  }, [transfers, peers, orbitPoints, centerPoint]);

  return (
    <section
      aria-label="Room Peers Orbital Radar"
      data-testid="orbital-radar-stage"
      className="relative w-full flex-1 flex flex-col items-center justify-center min-h-[420px] sm:min-h-[520px] overflow-hidden select-none"
    >
      {/* Concentric Hairline Radar Rings & Rotating Optical Sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="relative w-[min(92vw,540px)] aspect-square flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-slate-900/[0.08] dark:border-white/[0.09] animate-orbit-breathe" />
          <div
            className="absolute inset-[16%] rounded-full border border-slate-900/[0.09] dark:border-white/[0.11]"
            style={{ boxShadow: 'inset 0 0 40px rgba(56, 189, 248, 0.05)' }}
          />
          <div className="absolute inset-[34%] rounded-full border border-blue-600/[0.14] dark:border-sky-300/[0.16]" />
          <div
            className="animate-radar-sweep absolute inset-[16%] rounded-full opacity-45 dark:opacity-60"
            style={{
              background:
                'conic-gradient(from 0deg, transparent 0deg, rgba(34, 211, 238, 0.2) 48deg, transparent 84deg)',
              maskImage: 'radial-gradient(circle, transparent 20%, black 100%)',
              WebkitMaskImage: 'radial-gradient(circle, transparent 20%, black 100%)',
            }}
          />
        </div>
      </div>

      {/* Top Radar Status Cue (fades out cleanly when Quick Shelf opens) */}
      <div
        className={`pointer-events-none absolute top-2 sm:top-4 inset-x-4 flex flex-col items-center gap-1 z-20 text-center transition-opacity duration-200 ${
          shelfOpen && !isDragging ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {isDragging ? (
          <div className="liquid-glass px-4 py-1.5 rounded-full text-xs font-medium text-blue-700 dark:text-sky-200 animate-pill-morph">
            {activeHoverId
              ? activeHoverId === SEND_ALL_TARGET_ID
                ? 'Release to drop onto all devices'
                : `Release to drop onto ${
                    peers.find((p) => p.peerId === activeHoverId)?.displayName ?? 'device'
                  }`
              : 'Drag onto a floating glass orb to send'}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>
              {peers.length === 0
                ? 'Waiting for nearby devices'
                : isDemoMode
                ? `${peers.length} preview devices · Tap any orb to send`
                : isWifiDiscovery
                ? `Same Wi-Fi · ${onlinePeerCount} ${onlinePeerCount === 1 ? 'device' : 'devices'}`
                : onlinePeerCount === peers.length
                ? `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} · Tap an orb to send`
                : `${onlinePeerCount} online · ${peers.length - onlinePeerCount} offline`}
            </span>
            {encryptedPeer && (
              <>
                <span aria-hidden="true" className="opacity-45">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                  <Lock className="w-3 h-3" />
                  <span>E2EE</span>
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Empty Waiting State */}
      {peers.length === 0 ? (
        <div
          className={`relative z-10 flex flex-col items-center text-center px-6 max-w-sm transition-opacity duration-200 ${
            shelfOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="relative flex items-center justify-center w-28 h-28 mb-5">
            <span className="pointer-events-none absolute inset-0 rounded-full border border-blue-500/30 dark:border-sky-400/35 animate-orbit-ripple" />
            <span className="pointer-events-none absolute inset-0 rounded-full border border-blue-500/20 dark:border-sky-400/25 animate-orbit-ripple-delayed" />
            <button
              type="button"
              onClick={onOpenShare}
              aria-label="Show QR code to invite another device"
              className="liquid-orb liquid-press relative z-10 w-24 h-24 flex flex-col items-center justify-center gap-1 text-blue-700 dark:text-sky-200 cursor-pointer"
            >
              <QrCode className="w-7 h-7" strokeWidth={1.7} />
              <span className="text-[11px] font-semibold">Invite</span>
            </button>
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            Room ready
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
            Open OrbitDrop on another device and scan the QR code or enter{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
              {roomCode.slice(0, 3)} {roomCode.slice(3)}
            </span>
            .
          </p>
        </div>
      ) : (
        <div className="relative z-10 w-full h-full max-w-3xl flex-1 min-h-[360px] sm:min-h-[460px]">
          {/* Curved Glowing SVG Energy Beams (strictly behind z-10 orbs & labels) */}
          {activeBeams.length > 0 && (
            <svg
              aria-hidden="true"
              data-testid="active-energy-beams"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full z-0 overflow-visible"
            >
              <defs>
                <linearGradient id="orbit-beam-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(56, 189, 248, 0.25)" />
                  <stop offset="48%" stopColor="rgba(34, 211, 238, 0.95)" />
                  <stop offset="100%" stopColor="rgba(167, 139, 250, 0.95)" />
                </linearGradient>
                <filter id="orbit-beam-glow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="1.4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {activeBeams.map((beam) => (
                <g key={beam.id} filter="url(#orbit-beam-glow)">
                  <path
                    d={beam.path}
                    fill="none"
                    stroke="rgba(56, 189, 248, 0.28)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={beam.path}
                    fill="none"
                    stroke="url(#orbit-beam-grad)"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeDasharray="6 10"
                    vectorEffect="non-scaling-stroke"
                    className="animate-energy-beam"
                    style={{ animationDuration: `${beam.durationSec}s` }}
                  />
                  <path
                    d={beam.path}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.92)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeDasharray="2.5 21.5"
                    vectorEffect="non-scaling-stroke"
                    className="animate-energy-beam"
                    style={{ animationDuration: `${beam.durationSec * 0.85}s` }}
                  />
                </g>
              ))}
            </svg>
          )}

          {/* Center "Send to All" Glass Orb */}
          {showSendAll && (
            <div
              style={{
                left: `${centerPoint.xPct}%`,
                top: `${centerPoint.yPct}%`,
                transform: 'translate3d(-50%, -50%, 0)',
              }}
              className="absolute z-10"
            >
              <button
                type="button"
                ref={(el) => registerBubbleRef(SEND_ALL_TARGET_ID, el)}
                data-testid="peer-bubble-all"
                onClick={() => onDirectPickForPeer(SEND_ALL_TARGET_ID)}
                onDragOver={(e) => handleOsDragOver(SEND_ALL_TARGET_ID, e)}
                onDragLeave={(e) => handleOsDragLeave(SEND_ALL_TARGET_ID, e)}
                onDrop={(e) => handleOsDrop(SEND_ALL_TARGET_ID, e)}
                className="animate-orb-pop group flex flex-col items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-full cursor-pointer"
                aria-label="Send files to all connected devices"
              >
                <div className="relative flex items-center justify-center">
                  {activeHoverId === SEND_ALL_TARGET_ID && (
                    <>
                      <span className="pointer-events-none absolute -inset-3 rounded-full border-2 border-blue-500/70 dark:border-sky-300/80 animate-orbit-ripple" />
                      <span className="pointer-events-none absolute -inset-3 rounded-full border-2 border-blue-500/45 dark:border-sky-400/55 animate-orbit-ripple-delayed" />
                      <span className="pointer-events-none absolute -inset-3 rounded-full border border-indigo-400/35 dark:border-cyan-300/45 animate-orbit-ripple-slow" />
                    </>
                  )}
                  {broadcastProgress !== null && (
                    <ProgressRing
                      progress={broadcastProgress}
                      size={ringPx + 6}
                      strokeWidth={3.5}
                      className="absolute text-blue-600 dark:text-sky-300"
                    />
                  )}
                  <span
                    className={`liquid-orb liquid-press relative z-10 flex items-center justify-center ${
                      isCompact ? 'w-[80px] h-[80px]' : 'w-[98px] h-[98px]'
                    } transition-transform duration-200 ${
                      activeHoverId === SEND_ALL_TARGET_ID
                        ? 'liquid-orb-active scale-110 text-white'
                        : isDragging
                        ? 'text-blue-700 dark:text-sky-200 ring-2 ring-dashed ring-blue-500/55 dark:ring-sky-300/60'
                        : 'text-blue-700 dark:text-sky-200 group-hover:scale-105'
                    }`}
                  >
                    <Users className="relative z-10 w-6 h-6 sm:w-7 sm:h-7" strokeWidth={1.85} />
                  </span>
                </div>
                <span className="text-[11px] sm:text-xs font-semibold text-slate-800 dark:text-white tracking-tight whitespace-nowrap drop-shadow-sm">
                  Send to All
                </span>
              </button>
            </div>
          )}

          {/* Individual Peer Orbs */}
          {peers.map((peer, idx) => {
            const point = orbitPoints[idx] ?? { xPct: 50, yPct: 35 };
            const isHovered = activeHoverId === peer.peerId;
            const activeTransfer = getPeerProgress(peer.peerId);
            const justDone = recentDonePeerIds.has(peer.peerId);
            const isOffline = Boolean(peer.isOfflineSaved);
            const queuedCount = outboxCountsByPeerId[peer.peerId] ?? 0;
            const dotClass = isOffline
              ? 'bg-slate-400 dark:bg-slate-500'
              : peer.dataChannelOpen || peer.connectionState === 'connected'
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
              : peer.connectionState === 'failed'
              ? 'bg-rose-400'
              : 'bg-amber-400';

            return (
              <div
                key={peer.peerId}
                style={{
                  left: `${point.xPct}%`,
                  top: `${point.yPct}%`,
                  transform: 'translate3d(-50%, -50%, 0)',
                }}
                className="absolute z-10"
              >
                <div className="animate-orb-pop" style={{ animationDelay: `${idx * 70}ms` }}>
                  <div
                    className={
                      isDragging || isOffline
                        ? ''
                        : idx % 2 === 0
                        ? 'animate-orb-float'
                        : 'animate-orb-float-alt'
                    }
                    style={{ animationDelay: `${idx * 0.65}s` }}
                  >
                    <button
                      type="button"
                      ref={(el) => registerBubbleRef(peer.peerId, el)}
                      data-testid={`peer-bubble-${peer.peerId}`}
                      onPointerDown={(e) => startLongPress(peer.peerId, e)}
                      onPointerUp={clearLongPress}
                      onPointerCancel={clearLongPress}
                      onPointerLeave={clearLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        clearLongPress();
                        setMenuPeerId(peer.peerId);
                      }}
                      onClick={() => {
                        if (longPressTriggeredRef.current) {
                          longPressTriggeredRef.current = false;
                          return;
                        }
                        onDirectPickForPeer(peer.peerId);
                      }}
                      onDragOver={(e) => handleOsDragOver(peer.peerId, e)}
                      onDragLeave={(e) => handleOsDragLeave(peer.peerId, e)}
                      onDrop={(e) => handleOsDrop(peer.peerId, e)}
                      className="group relative flex flex-col items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-full cursor-pointer"
                      aria-label={`Tap to send files to ${peer.displayName}${
                        peer.verificationCode ? `, verified code ${peer.verificationCode}` : ''
                      }. Hold for more actions.`}
                    >
                      <div className="relative flex items-center justify-center">
                        {(isHovered || ringingPeerIds.has(peer.peerId) || peer.isSpeaking) && (
                          <>
                            <span
                              className={`pointer-events-none absolute -inset-3 rounded-full border-2 animate-orbit-ripple ${
                                ringingPeerIds.has(peer.peerId)
                                  ? 'border-amber-400/80'
                                  : peer.isSpeaking
                                  ? 'border-emerald-400/90 shadow-[0_0_20px_rgba(52,211,153,0.55)]'
                                  : 'border-blue-500/70 dark:border-cyan-300/80'
                              }`}
                            />
                            <span
                              className={`pointer-events-none absolute -inset-3 rounded-full border-2 animate-orbit-ripple-delayed ${
                                peer.isSpeaking
                                  ? 'border-sky-400/75'
                                  : 'border-blue-500/45 dark:border-sky-300/55'
                              }`}
                            />
                            <span
                              className={`pointer-events-none absolute -inset-3 rounded-full border animate-orbit-ripple-slow ${
                                peer.isSpeaking
                                  ? 'border-cyan-300/55'
                                  : 'border-indigo-400/35 dark:border-sky-300/40'
                              }`}
                            />
                          </>
                        )}

                        {activeTransfer && (
                          <ProgressRing
                            progress={
                              activeTransfer.status === 'awaiting' ? 0.14 : activeTransfer.progress
                            }
                            size={ringPx}
                            strokeWidth={3.5}
                            className={`absolute text-blue-600 dark:text-sky-300 ${
                              activeTransfer.status === 'awaiting' ? 'animate-spin' : ''
                            }`}
                          />
                        )}

                        <span
                          className={`liquid-orb liquid-press relative z-10 flex items-center justify-center ${orbSizeClass} transition-all duration-200 ${
                            isHovered
                              ? 'liquid-orb-active scale-110 text-white'
                              : justDone
                              ? 'liquid-orb-done scale-105 text-white'
                              : isOffline
                              ? 'opacity-55 saturate-50 text-slate-600 dark:text-slate-300 group-hover:opacity-80 group-hover:scale-105'
                              : isDragging
                              ? 'text-slate-800 dark:text-white ring-2 ring-dashed ring-blue-500/50 dark:ring-sky-300/55'
                              : 'text-slate-800 dark:text-white group-hover:scale-105'
                          }`}
                        >
                          {justDone ? (
                            <Check className="w-6 h-6 sm:w-7 sm:h-7" strokeWidth={2.5} />
                          ) : ringingPeerIds.has(peer.peerId) ? (
                            <BellRing className="w-6 h-6 sm:w-7 sm:h-7 text-amber-300 animate-pulse" strokeWidth={2} />
                          ) : (
                            <DeviceIcon
                              kind={peer.deviceKind}
                              className="w-6 h-6 sm:w-7 sm:h-7"
                              strokeWidth={1.75}
                            />
                          )}
                        </span>

                        {queuedCount > 0 && (
                          <span
                            data-testid={`peer-queued-badge-${peer.peerId}`}
                            className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9.5px] font-bold whitespace-nowrap shadow-md tabular-nums"
                          >
                            {queuedCount} queued
                          </span>
                        )}

                        <span
                          className={`absolute bottom-1 right-1 z-20 w-3 h-3 rounded-full border-2 border-white/90 dark:border-[#04070f] ${dotClass}`}
                          title={
                            isOffline
                              ? 'Offline — tap or drop to queue'
                              : peer.dataChannelOpen
                              ? 'Direct WebRTC connected'
                              : peer.connectionState === 'failed'
                              ? 'Connection failed'
                              : 'Connecting'
                          }
                        />
                      </div>

                      <div className="flex flex-col items-center max-w-[116px] sm:max-w-[136px]">
                        <span
                          className={`text-xs font-semibold truncate max-w-full leading-tight ${
                            isOffline
                              ? 'text-slate-600 dark:text-slate-300'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {peer.displayName}
                        </span>
                        {activeTransfer ? (
                          <span className="text-[11px] font-medium text-blue-700 dark:text-sky-300 tabular-nums mt-0.5">
                            {activeTransfer.status === 'awaiting'
                              ? 'Waiting'
                              : `${Math.round(activeTransfer.progress * 100)}%`}
                          </span>
                        ) : isOffline ? (
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                            Offline
                          </span>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5 mt-0.5">
                            {peer.e2eeReady && peer.verificationCode && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums"
                                title={`DTLS verification code: ${peer.verificationCode}`}
                              >
                                <Lock className="w-2.5 h-2.5" />
                                <span>{peer.verificationCode}</span>
                              </span>
                            )}
                            {typeof peer.batteryLevel === 'number' && (
                              <span
                                data-testid={`peer-battery-${peer.peerId}`}
                                className={`inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums ${
                                  peer.batteryLevel <= 20 && !peer.batteryCharging
                                    ? 'text-rose-500 dark:text-rose-400'
                                    : peer.batteryCharging
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                                title={`Battery: ${peer.batteryLevel}%${peer.batteryCharging ? ' (Charging)' : ''}`}
                              >
                                {peer.batteryCharging ? (
                                  <BatteryCharging className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Battery className="w-3 h-3 shrink-0" />
                                )}
                                <span>{peer.batteryLevel}%</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>

                    {/* Subtle quick-menu trigger button for tap accessibility (desktop & mobile) */}
                    {!isDragging && (
                      <button
                        type="button"
                        data-testid={`peer-menu-btn-${peer.peerId}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuPeerId(peer.peerId);
                        }}
                        aria-label={`More actions for ${peer.displayName}`}
                        className="absolute -top-1 right-0 sm:-right-1 z-20 w-6 h-6 rounded-full bg-white/80 dark:bg-slate-900/85 border border-slate-900/12 dark:border-white/18 backdrop-blur-md text-slate-600 dark:text-slate-200 hover:text-blue-600 dark:hover:text-sky-300 flex items-center justify-center shadow-sm transition-transform active:scale-90 cursor-pointer"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Peer Quick Action Menu portaled above main stacking context & bottom dock */}
      {menuPeer &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setMenuPeerId(null)}
            className="fixed inset-0 z-[68] flex items-end sm:items-center justify-center bg-black/58 backdrop-blur-md p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Actions for ${menuPeer.displayName}`}
              data-testid="peer-quick-menu"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs animate-sheet-up rounded-[28px] border border-slate-900/12 dark:border-white/18 bg-[rgba(255,255,255,0.96)] dark:bg-[rgba(16,20,32,0.96)] backdrop-blur-2xl shadow-2xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-900/[0.08] dark:border-white/[0.1]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-sky-400/15 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                    <DeviceIcon kind={menuPeer.deviceKind} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {menuPeer.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {menuPeer.isOfflineSaved
                        ? 'Offline · Outbox ready'
                        : menuPeer.verificationCode
                        ? `Code ${menuPeer.verificationCode}`
                        : 'Connected'}
                      {typeof menuPeer.batteryLevel === 'number'
                        ? ` · ${menuPeer.batteryLevel}%${menuPeer.batteryCharging ? '⚡' : ''}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuPeerId(null)}
                  aria-label="Close actions menu"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const pid = menuPeer.peerId;
                  setMenuPeerId(null);
                  onDirectPickForPeer(pid);
                }}
                className="liquid-press w-full min-h-[44px] px-3.5 rounded-2xl bg-slate-900/6 dark:bg-white/8 hover:bg-slate-900/10 dark:hover:bg-white/14 text-slate-900 dark:text-white text-sm font-medium flex items-center gap-3 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                <span>{menuPeer.isOfflineSaved ? 'Queue File for Offline Peer' : 'Send File'}</span>
              </button>

              {menuPeer.isOfflineSaved ? (
                (outboxCountsByPeerId[menuPeer.peerId] ?? 0) > 0 && onClearPeerOutbox && (
                  <button
                    type="button"
                    onClick={() => {
                      const pid = menuPeer.peerId;
                      setMenuPeerId(null);
                      onClearPeerOutbox(pid);
                    }}
                    className="liquid-press w-full min-h-[44px] px-3.5 rounded-2xl bg-rose-500/12 dark:bg-rose-500/18 text-rose-600 dark:text-rose-300 text-sm font-medium flex items-center gap-3 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    <span>Cancel Queued ({outboxCountsByPeerId[menuPeer.peerId]})</span>
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const pid = menuPeer.peerId;
                      setMenuPeerId(null);
                      onSendClipboardToPeer(pid);
                    }}
                    className="liquid-press w-full min-h-[44px] px-3.5 rounded-2xl bg-slate-900/6 dark:bg-white/8 hover:bg-slate-900/10 dark:hover:bg-white/14 text-slate-900 dark:text-white text-sm font-medium flex items-center gap-3 cursor-pointer"
                  >
                    <ClipboardPaste className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                    <span>Clipboard / Link</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const pid = menuPeer.peerId;
                      setMenuPeerId(null);
                      onToggleRingPeer(pid);
                    }}
                    className={`liquid-press w-full min-h-[44px] px-3.5 rounded-2xl text-sm font-semibold flex items-center gap-3 cursor-pointer ${
                      ringingPeerIds.has(menuPeer.peerId)
                        ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25'
                        : 'bg-amber-500/15 dark:bg-amber-400/18 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                    }`}
                  >
                    {ringingPeerIds.has(menuPeer.peerId) ? (
                      <>
                        <VolumeX className="w-4 h-4" />
                        <span>Stop Ringing</span>
                      </>
                    ) : (
                      <>
                        <BellRing className="w-4 h-4" />
                        <span>Ring Device</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
