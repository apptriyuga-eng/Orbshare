import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileText,
  Lock,
  LogOut,
  Mic,
  Moon,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collectRoomSafetyCodes,
  countOnlinePeers,
  deriveIslandMode,
  deriveIslandSideDot,
  getIslandGeometry,
  type CompletedDropAlert,
  type IslandToastState,
} from '../lib/dynamicIsland';
import { extractFirstHttpUrl } from '../lib/mediaPreview';
import { formatBytes, formatEta, formatRoomCode, formatSpeed } from '../shared/protocol';
import type {
  ActiveTransfer,
  ConnectedPeer,
  IncomingClipboardItem,
  IncomingOffer,
  IncomingPreview,
} from '../types/app';
import { ProgressRing } from './ProgressRing';

interface DynamicIslandProps {
  inRoom: boolean;
  isDemoMode: boolean;
  isWifiMode: boolean;
  roomCode: string;
  signalState: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'error';
  hasE2EE: boolean;
  isOnline: boolean;
  peers: ConnectedPeer[];
  offers: IncomingOffer[];
  clipboard: IncomingClipboardItem | null;
  completedDrop: CompletedDropAlert | null;
  preview: IncomingPreview | null;
  transfers: ActiveTransfer[];
  localScreenActive: boolean;
  localCameraActive: boolean;
  localCameraFacing: 'user' | 'environment';
  localWalkieActive: boolean;
  speakingPeerName: string | null;
  toast: IslandToastState | null;
  showNotifPrompt: boolean;
  onAcceptOnce: (offer: IncomingOffer) => void;
  onAlwaysAccept: (offer: IncomingOffer) => void;
  onDeclineOffer: (offer: IncomingOffer) => void;
  onDismissClipboard: () => void;
  onClipboardCopied: () => void;
  onDownloadCompletedDrop: (drop: CompletedDropAlert) => void;
  onPreviewCompletedDrop: (drop: CompletedDropAlert) => void;
  onDismissCompletedDrop: () => void;
  onCancelTransfer: (transfer: ActiveTransfer) => void;
  onStopScreenCast: () => void;
  onStopCameraCast: () => void;
  onDismissToast: () => void;
  onAllowNotifications: () => void;
  onDismissNotifPrompt: () => void;
  onLeaveRoom: () => void;
  onExitDemo: () => void;
  onCreateRoom: () => void;
  onOpenScanner: () => void;
  onToggleDemo: () => void;
  onCopiedRoomCode: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export function DynamicIsland({
  inRoom,
  isDemoMode,
  isWifiMode,
  roomCode,
  signalState,
  hasE2EE,
  isOnline,
  peers,
  offers,
  clipboard,
  completedDrop,
  preview,
  transfers,
  localScreenActive,
  localCameraActive,
  localCameraFacing,
  localWalkieActive,
  speakingPeerName,
  toast,
  showNotifPrompt,
  onAcceptOnce,
  onAlwaysAccept,
  onDeclineOffer,
  onDismissClipboard,
  onClipboardCopied,
  onDownloadCompletedDrop,
  onPreviewCompletedDrop,
  onDismissCompletedDrop,
  onCancelTransfer,
  onStopScreenCast,
  onStopCameraCast,
  onDismissToast,
  onAllowNotifications,
  onDismissNotifPrompt,
  onLeaveRoom,
  onExitDemo,
  onCreateRoom,
  onOpenScanner,
  onToggleDemo,
  onCopiedRoomCode,
  isDark = true,
  onToggleTheme,
}: DynamicIslandProps) {
  const [roomCardOpen, setRoomCardOpen] = useState(false);
  const [transferExpanded, setTransferExpanded] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedClip, setCopiedClip] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeTransfers = useMemo(
    () => transfers.filter((t) => t.status === 'transferring' || t.status === 'awaiting'),
    [transfers]
  );
  const primaryTransfer = activeTransfers[0] ?? null;

  useEffect(() => {
    if (!primaryTransfer) {
      setTransferExpanded(false);
    }
  }, [primaryTransfer]);

  useEffect(() => {
    if (!inRoom) {
      setRoomCardOpen(false);
    }
  }, [inRoom]);

  useEffect(() => {
    setCopiedClip(false);
  }, [clipboard?.id]);

  const mode = deriveIslandMode({
    inRoom,
    isDemoMode,
    isWifiMode,
    roomCode,
    isOnline,
    roomCardOpen,
    transferExpanded,
    offers,
    clipboard,
    completedDrop,
    preview,
    transfers,
    localScreenActive,
    localCameraActive,
    localWalkieActive,
    speakingPeerName,
    toast,
    showNotifPrompt,
  });

  const geometry = getIslandGeometry(mode, Boolean(roomCode) || inRoom);
  const sideDot = deriveIslandSideDot(mode, toast, hasE2EE);
  const onlinePeerCount = useMemo(() => countOnlinePeers(peers), [peers]);
  const safetyCodes = useMemo(() => collectRoomSafetyCodes(peers), [peers]);

  useEffect(() => {
    if (mode !== 'room-card' || !roomCode || isDemoMode) {
      setQrDataUrl('');
      return;
    }
    const url = `${window.location.origin}/?room=${roomCode}`;
    QRCode.toDataURL(url, {
      width: 196,
      margin: 1,
      color: { dark: '#0B1221', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [mode, roomCode, isDemoMode]);

  useEffect(() => {
    if (mode !== 'room-card' && mode !== 'transfer-expanded') return;
    const handleOutside = (e: PointerEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setRoomCardOpen(false);
        setTransferExpanded(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [mode]);

  const liveDotColor = !isOnline
    ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]'
    : !inRoom
    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
    : isDemoMode || signalState === 'open'
    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
    : signalState === 'error'
    ? 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.8)]'
    : 'bg-amber-400';

  const activeOffer = offers[0] ?? null;
  const clipboardUrl = clipboard ? extractFirstHttpUrl(clipboard.text) : null;

  const handleCopyRoomCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      onCopiedRoomCode();
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyClipboard = async () => {
    if (!clipboard) return;
    try {
      await navigator.clipboard.writeText(clipboard.text);
      setCopiedClip(true);
      onClipboardCopied();
      window.setTimeout(() => setCopiedClip(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const compactRoomLabel = !inRoom
    ? 'OrbitDrop'
    : isDemoMode
    ? 'Demo'
    : isWifiMode && !roomCode
    ? 'Same Wi-Fi'
    : formatRoomCode(roomCode);

  const liveMediaLabel =
    localScreenActive && localCameraActive
      ? 'Screen + Cam'
      : localScreenActive
      ? 'Screen Cast'
      : localCameraFacing === 'environment'
      ? 'Back Cam'
      : 'Front Cam';

  return (
    <div
      ref={containerRef}
      style={{ top: 'max(12px, env(safe-area-inset-top))' }}
      className="pointer-events-none fixed inset-x-0 z-[60] flex items-start justify-center px-3"
    >
      <div className="flex items-start justify-center gap-2 max-w-[94vw]">
        <div
          data-testid="dynamic-island"
          data-mode={mode}
          style={{
            width: `min(92vw, ${geometry.widthPx}px)`,
            minHeight: `${geometry.minHeightPx}px`,
            borderRadius: `${geometry.borderRadiusPx}px`,
          }}
          className={`pointer-events-auto dynamic-island overflow-hidden text-slate-900 dark:text-white ${
            geometry.expanded ? '' : 'flex flex-col justify-center'
          } ${
            mode === 'preview' ? 'animate-island-glow' : ''
          }`}
        >
          {/* 1. COMPACT IDLE */}
          {mode === 'idle' && (
            <button
              type="button"
              data-testid="dynamic-island-idle-btn"
              onClick={() => setRoomCardOpen(true)}
              aria-label={
                inRoom
                  ? `Room ${compactRoomLabel}, ${onlinePeerCount} peers connected. Tap for room card`
                  : 'OrbitDrop status. Tap for quick actions'
              }
              className="w-full h-[38px] px-3 flex items-center justify-between gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${liveDotColor}`} />
                <span
                  className={`truncate tracking-tight ${
                    inRoom && !isWifiMode && !isDemoMode ? 'font-mono tabular-nums text-[12px]' : 'text-[11.5px]'
                  }`}
                >
                  {compactRoomLabel}
                </span>
              </span>

              <span className="flex items-center gap-1.5 shrink-0">
                {(hasE2EE || !inRoom) && (
                  <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                )}
                {inRoom ? (
                  <span
                    data-testid="island-peer-count"
                    className="inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200"
                  >
                    <Users className="w-3 h-3 text-blue-600 dark:text-sky-300" />
                    <span>{onlinePeerCount}</span>
                  </span>
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                )}
              </span>
            </button>
          )}

          {/* 2. EXPANDED ROOM CARD */}
          {mode === 'room-card' && (
            <div data-testid="dynamic-island-room-card" className="px-5 py-4 animate-pill-morph">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${liveDotColor}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold tracking-tight truncate">
                      {!inRoom
                        ? 'OrbitDrop Ready'
                        : isDemoMode
                        ? 'Interactive Demo Space'
                        : isWifiMode && !roomCode
                        ? 'Same Wi-Fi Discovery'
                        : `Room ${formatRoomCode(roomCode)}`}
                    </p>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {!inRoom
                        ? 'DTLS 1.3 encrypted WebRTC mesh'
                        : `${onlinePeerCount} peer${onlinePeerCount === 1 ? '' : 's'} connected`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRoomCardOpen(false)}
                  aria-label="Collapse Dynamic Island"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>

              {inRoom ? (
                <>
                  <div className="mt-3 flex items-center gap-3">
                    {qrDataUrl ? (
                      <div className="p-1.5 rounded-2xl bg-white shadow-sm border border-slate-200/80 shrink-0">
                        <img
                          src={qrDataUrl}
                          alt="Room QR Code"
                          className="w-24 h-24 rounded-xl block"
                        />
                      </div>
                    ) : (
                      <div className="w-24 h-24 rounded-2xl bg-slate-900/5 dark:bg-white/5 border border-slate-900/10 dark:border-white/10 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 shrink-0 gap-1">
                        {isWifiMode ? (
                          <Wifi className="w-6 h-6 text-blue-600 dark:text-sky-300" />
                        ) : (
                          <QrCode className="w-6 h-6 text-blue-600 dark:text-sky-300" />
                        )}
                        <span className="text-[10px] font-medium">
                          {isDemoMode ? 'Demo' : isWifiMode ? 'LAN Mesh' : 'QR'}
                        </span>
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      {roomCode && !isDemoMode && (
                        <button
                          type="button"
                          data-testid="island-copy-code-btn"
                          onClick={() => void handleCopyRoomCode()}
                          className="liquid-press w-full min-h-[36px] px-3 rounded-full text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedCode ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Copied {formatRoomCode(roomCode)}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy {formatRoomCode(roomCode)}</span>
                            </>
                          )}
                        </button>
                      )}

                      <div className="rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/10 px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          <span>DTLS Safety Codes</span>
                        </p>
                        {safetyCodes.length === 0 ? (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Waiting for peer handshake
                          </p>
                        ) : (
                          <div className="mt-1 space-y-0.5 max-h-16 overflow-y-auto">
                            {safetyCodes.map((entry) => (
                              <div
                                key={entry.peerId}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="truncate text-slate-700 dark:text-slate-200">
                                  {entry.displayName}
                                </span>
                                <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300 shrink-0">
                                  {entry.code}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-900/10 dark:border-white/10 flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="island-leave-space-btn"
                      onClick={() => {
                        setRoomCardOpen(false);
                        if (isDemoMode) onExitDemo();
                        else onLeaveRoom();
                      }}
                      className="liquid-press flex-1 min-h-[36px] px-3 rounded-full text-xs font-semibold bg-rose-500/14 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 hover:bg-rose-500/22 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isDemoMode ? 'Exit Demo' : 'Leave Space'}</span>
                    </button>
                    {onToggleTheme && (
                      <button
                        type="button"
                        onClick={onToggleTheme}
                        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                        className="liquid-press w-9 h-9 rounded-full bg-slate-900/8 dark:bg-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRoomCardOpen(false);
                      onCreateRoom();
                    }}
                    className="liquid-press min-h-[38px] px-2 rounded-full text-[11px] font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoomCardOpen(false);
                      onOpenScanner();
                    }}
                    className="liquid-press min-h-[38px] px-2 rounded-full text-[11px] font-semibold bg-slate-900/8 dark:bg-white/10 text-slate-900 dark:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-blue-600 dark:text-sky-300" />
                    <span>Scan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoomCardOpen(false);
                      onToggleDemo();
                    }}
                    className="liquid-press min-h-[38px] px-2 rounded-full text-[11px] font-semibold bg-slate-900/8 dark:bg-white/10 text-slate-900 dark:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-sky-300" />
                    <span>Demo</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 3. LIVE TRANSFER (COMPACT) */}
          {mode === 'transfer-compact' && primaryTransfer && (
            <button
              type="button"
              data-testid="dynamic-island-transfer-compact"
              onClick={() => setTransferExpanded(true)}
              aria-label={`Transferring ${primaryTransfer.name}. Tap for details`}
              className="w-full h-[42px] px-2.5 flex items-center gap-2 text-left cursor-pointer"
            >
              <div className="relative w-7 h-7 flex items-center justify-center shrink-0">
                <ProgressRing
                  progress={primaryTransfer.status === 'awaiting' ? 0.16 : primaryTransfer.progress}
                  size={28}
                  strokeWidth={2.8}
                  className={`text-blue-600 dark:text-sky-300 ${
                    primaryTransfer.status === 'awaiting' ? 'animate-spin' : ''
                  }`}
                />
                <span className="absolute text-[8px] font-bold tabular-nums">
                  {primaryTransfer.status === 'awaiting'
                    ? '…'
                    : `${Math.round(primaryTransfer.progress * 100)}`}
                </span>
              </div>
              <span className="min-w-0 flex-1 text-xs font-semibold truncate">
                {primaryTransfer.name}
              </span>
              <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-sky-300 tabular-nums shrink-0">
                {primaryTransfer.status === 'awaiting'
                  ? 'Wait'
                  : formatSpeed(primaryTransfer.speedBytesPerSec)}
              </span>
            </button>
          )}

          {/* 4. LIVE TRANSFER (EXPANDED) */}
          {mode === 'transfer-expanded' && primaryTransfer && (
            <div data-testid="dynamic-island-transfer-expanded" className="px-5 py-4 animate-pill-morph">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-semibold text-blue-600 dark:text-sky-300 flex items-center gap-1">
                    <span className="truncate">
                      {primaryTransfer.direction === 'send'
                        ? primaryTransfer.status === 'awaiting'
                          ? `Waiting for ${primaryTransfer.peerName}`
                          : `Sending to ${primaryTransfer.peerName}`
                        : `Receiving from ${primaryTransfer.peerName}`}
                    </span>
                    {primaryTransfer.encrypted && (
                      <Lock className="w-2.5 h-2.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                    )}
                  </p>
                  <p className="text-xs font-bold truncate mt-0.5">{primaryTransfer.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTransferExpanded(false)}
                  aria-label="Collapse transfer details"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/8 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-2.5 w-full h-2 rounded-full bg-slate-900/10 dark:bg-white/12 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-400 to-cyan-300 transition-[width] duration-200"
                  style={{ width: `${Math.max(4, Math.round(primaryTransfer.progress * 100))}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                <span>
                  {formatBytes(primaryTransfer.transferredBytes)} / {formatBytes(primaryTransfer.size)}
                </span>
                <span>
                  {primaryTransfer.status === 'awaiting'
                    ? 'Awaiting…'
                    : `${formatSpeed(primaryTransfer.speedBytesPerSec)} · ${formatEta(primaryTransfer.etaSeconds)}`}
                </span>
              </div>

              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  data-testid="island-cancel-transfer-btn"
                  onClick={() => onCancelTransfer(primaryTransfer)}
                  className="liquid-press min-h-[34px] px-4 rounded-full text-xs font-semibold text-rose-600 dark:text-rose-300 bg-rose-500/14 dark:bg-rose-500/20 hover:bg-rose-500/22 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* 5. BUBBLE DROP INCOMING PREVIEW */}
          {mode === 'preview' && preview && (
            <div
              data-testid="dynamic-island-preview"
              role="status"
              aria-live="polite"
              className="px-3 py-2.5 flex items-center gap-2.5 animate-pill-morph"
            >
              <div className="w-10 h-10 rounded-2xl overflow-hidden bg-blue-500/15 dark:bg-sky-400/15 flex items-center justify-center shrink-0 border border-white/40 dark:border-white/20">
                {preview.thumbBase64 ? (
                  <img
                    src={preview.thumbBase64}
                    alt={preview.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : preview.itemKind === 'note' ? (
                  <FileText className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                ) : (
                  <FileIcon className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10.5px] font-semibold text-blue-600 dark:text-sky-300 truncate">
                  {preview.senderName} is dropping…
                </p>
                <p className="text-xs font-bold truncate">{preview.name}</p>
                <p className="text-[10.5px] text-slate-600 dark:text-slate-300 tabular-nums">
                  {preview.itemKind === 'note' ? 'Quick note' : formatBytes(preview.size)}
                </p>
              </div>
            </div>
          )}

          {/* 6. ONE-TIME TRUST OFFER */}
          {mode === 'offer' && activeOffer && (
            <div
              data-testid="dynamic-island-offer"
              role="dialog"
              aria-label={`Allow ${activeOffer.senderName} to send files`}
              className="px-5 py-4 animate-pill-morph"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-10 h-10 rounded-2xl overflow-hidden bg-blue-500/15 dark:bg-sky-400/15 flex items-center justify-center shrink-0 border border-white/40 dark:border-white/15">
                  {activeOffer.thumbBase64 ? (
                    <img
                      src={activeOffer.thumbBase64}
                      alt={activeOffer.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : activeOffer.itemKind === 'note' ? (
                    <FileText className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                  ) : (
                    <FileIcon className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold leading-tight truncate">
                    Allow {activeOffer.senderName}?
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5 tabular-nums">
                    {activeOffer.name} ·{' '}
                    {activeOffer.itemKind === 'note' ? 'Note' : formatBytes(activeOffer.size)}
                  </p>
                  {activeOffer.encrypted && (
                    <p className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">
                      <Lock className="w-2.5 h-2.5" />
                      <span>E2EE</span>
                      {activeOffer.verificationCode && (
                        <span className="font-mono tabular-nums">· {activeOffer.verificationCode}</span>
                      )}
                      {offers.length > 1 && (
                        <span className="text-slate-500 dark:text-slate-400">
                          · +{offers.length - 1} more
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeclineOffer(activeOffer)}
                  aria-label="Decline offer"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDeclineOffer(activeOffer)}
                  className="liquid-press min-h-[38px] px-2 rounded-full text-[11px] font-semibold bg-slate-900/8 dark:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={() => onAcceptOnce(activeOffer)}
                  className="liquid-press min-h-[38px] px-2 rounded-full text-[11px] font-semibold bg-blue-600/15 dark:bg-sky-400/20 text-blue-700 dark:text-sky-200 whitespace-nowrap cursor-pointer"
                >
                  Once
                </button>
                <button
                  type="button"
                  onClick={() => onAlwaysAccept(activeOffer)}
                  className="liquid-press min-h-[38px] px-2 rounded-full text-[11px] font-semibold inline-flex items-center justify-center gap-1 bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 shadow-sm cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  <span>Always</span>
                </button>
              </div>
            </div>
          )}

          {/* 7. CLIPBOARD DROP ALERT */}
          {mode === 'clipboard' && clipboard && (
            <div
              data-testid="dynamic-island-clipboard"
              role="status"
              aria-live="polite"
              className="px-5 py-4 animate-pill-morph"
            >
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-sky-400/18 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <ClipboardPaste className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-blue-600 dark:text-sky-300 leading-tight">
                    Clipboard from {clipboard.senderName}
                  </p>
                  <p className="text-xs mt-0.5 break-words line-clamp-3 font-medium">
                    {clipboard.text}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismissClipboard}
                  aria-label="Dismiss clipboard drop"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyClipboard()}
                  className="liquid-press flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedClip ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedClip ? 'Copied!' : 'Copy'}</span>
                </button>
                {clipboardUrl && (
                  <a
                    href={clipboardUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-press flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold bg-slate-900/10 dark:bg-white/12 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Link</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* 8. COMPLETED / OFFLINE DROP ALERT */}
          {mode === 'completed-drop' && completedDrop && (
            <div
              data-testid="dynamic-island-completed-drop"
              role="status"
              aria-live="polite"
              className="px-5 py-4 animate-pill-morph"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-10 h-10 rounded-2xl overflow-hidden bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0 border border-emerald-400/25">
                  {completedDrop.thumbBase64 ? (
                    <img
                      src={completedDrop.thumbBase64}
                      alt={completedDrop.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : completedDrop.itemKind === 'note' ? (
                    <FileText className="w-4 h-4" />
                  ) : (
                    <FileIcon className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 leading-tight flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">Drop from {completedDrop.senderName}</span>
                  </p>
                  <p className="text-xs font-bold truncate mt-0.5">{completedDrop.name}</p>
                  <p className="text-[10.5px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {completedDrop.itemKind === 'note' ? 'Encrypted note' : formatBytes(completedDrop.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismissCompletedDrop}
                  aria-label="Dismiss received drop alert"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="island-download-drop-btn"
                  onClick={() => onDownloadCompletedDrop(completedDrop)}
                  className="liquid-press flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold bg-emerald-600 dark:bg-emerald-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  data-testid="island-preview-drop-btn"
                  onClick={() => onPreviewCompletedDrop(completedDrop)}
                  className="liquid-press min-h-[38px] px-3.5 rounded-full text-xs font-semibold bg-slate-900/10 dark:bg-white/12 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
              </div>
            </div>
          )}

          {/* 9. WALKIE-TALKIE EQUALIZER MODE */}
          {mode === 'media-walkie' && (
            <div
              data-testid="dynamic-island-walkie"
              className="h-[40px] px-3.5 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="text-xs font-semibold truncate">
                  {localWalkieActive ? 'Walkie Live' : `${speakingPeerName} speaking`}
                </span>
              </div>
              <div className="flex items-end gap-[3px] h-4 shrink-0" aria-hidden="true">
                {[0, 0.14, 0.28, 0.1, 0.22].map((delay, idx) => (
                  <span
                    key={idx}
                    style={{ animationDelay: `${delay}s` }}
                    className="w-[3px] h-full rounded-full bg-emerald-500 dark:bg-emerald-400 animate-audio-bar"
                  />
                ))}
              </div>
            </div>
          )}

          {/* 10. LIVE SCREEN CAST / WIRELESS CAMERA MODE */}
          {mode === 'media-live' && (
            <div
              data-testid="dynamic-island-live"
              className="h-[40px] pl-3 pr-1.5 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9.5px] font-bold tracking-wider shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>
                <span className="text-xs font-semibold truncate">{liveMediaLabel}</span>
              </div>
              <button
                type="button"
                data-testid="island-stop-live-btn"
                onClick={() => {
                  if (localScreenActive) onStopScreenCast();
                  if (localCameraActive) onStopCameraCast();
                }}
                className="liquid-press h-7 px-2.5 rounded-full text-[11px] font-semibold bg-rose-500 hover:bg-rose-400 text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          )}

          {/* 11. STATUS TOAST / OFFLINE / NOTIFICATION PERMISSION PROMPT */}
          {mode === 'toast' && (
            <div
              data-testid="dynamic-island-toast"
              role="status"
              aria-live="polite"
              className="min-h-[42px] px-3 py-1.5 flex items-center justify-between gap-2 animate-pill-morph"
            >
              {!isOnline ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="text-xs font-medium truncate flex-1">
                    Offline — cached shell active
                  </span>
                </>
              ) : toast ? (
                <>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      toast.kind === 'error' ? 'bg-rose-500' : 'bg-sky-400'
                    }`}
                  />
                  <span className="text-xs font-medium truncate flex-1">{toast.text}</span>
                  <button
                    type="button"
                    onClick={onDismissToast}
                    aria-label="Dismiss status message"
                    className="w-6 h-6 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-sky-300 shrink-0" />
                  <span className="text-[11px] font-medium truncate flex-1">
                    Background drop alerts?
                  </span>
                  <button
                    type="button"
                    onClick={onAllowNotifications}
                    className="liquid-press h-7 px-2.5 rounded-full text-[11px] font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 shrink-0 cursor-pointer"
                  >
                    Allow
                  </button>
                  <button
                    type="button"
                    onClick={onDismissNotifPrompt}
                    aria-label="Dismiss notification prompt"
                    className="w-6 h-6 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Spring-animated detached side-dot */}
        {sideDot.visible && (
          <button
            type="button"
            data-testid="dynamic-island-side-dot"
            onClick={() => {
              if (mode === 'transfer-compact') setTransferExpanded(true);
            }}
            aria-label={
              sideDot.kind === 'lock'
                ? 'End-to-end encrypted transfer details'
                : sideDot.kind === 'live'
                ? 'Live stream active'
                : sideDot.kind === 'walkie'
                ? 'Walkie audio active'
                : 'Status notification'
            }
            className="pointer-events-auto dynamic-island-dot animate-island-dot-pop w-[40px] h-[40px] rounded-full flex items-center justify-center shrink-0 cursor-pointer"
          >
            {sideDot.kind === 'lock' && (
              <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            {sideDot.kind === 'live' && (
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shadow-[0_0_10px_rgba(244,63,94,0.9)]" />
            )}
            {sideDot.kind === 'walkie' && (
              <Mic className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 animate-pulse" />
            )}
            {sideDot.kind === 'toast' && (
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  sideDot.tone === 'rose'
                    ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]'
                    : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                }`}
              />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
