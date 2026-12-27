import {
  Bell,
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
  QrCode,
  ShieldCheck,
  Square,
  Sun,
  Unlock,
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
import { safeCopyToClipboard } from '../lib/thumbnails';
import { formatBytes, formatEta, formatRoomCode, formatSpeed } from '../shared/protocol';
import type {
  ActiveTransfer,
  ConnectedPeer,
  IncomingClipboardItem,
  IncomingOffer,
  IncomingPreview,
} from '../types/app';
import { ModalPortal } from './ModalPortal';
import { ProgressRing } from './ProgressRing';

interface DynamicIslandProps {
  inRoom: boolean;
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
  onAcceptOnce?: (offer: IncomingOffer) => void;
  onAlwaysAccept?: (offer: IncomingOffer) => void;
  onDeclineOffer?: (offer: IncomingOffer) => void;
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
  onCreateRoom?: () => void;
  onOpenScanner?: () => void;
  onCopiedRoomCode: () => void;
  roomLocked?: boolean;
  onToggleRoomLock?: (locked: boolean) => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export function DynamicIsland({
  inRoom,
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
  onCopiedRoomCode,
  roomLocked = false,
  onToggleRoomLock,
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
    isWifiMode,
    roomCode,
    isOnline,
    roomCardOpen: false,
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
    if (!roomCardOpen || !roomCode) {
      setQrDataUrl('');
      return;
    }
    const url = `${window.location.origin}/?room=${roomCode}`;
    QRCode.toDataURL(url, {
      width: 196,
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [roomCardOpen, roomCode]);

  useEffect(() => {
    if (mode !== 'transfer-expanded') return;
    const handleOutside = (e: PointerEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setTransferExpanded(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTransferExpanded(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [mode]);

  const liveDotColor = !isOnline
    ? 'bg-[#666666] dark:bg-[#8A8A8A]'
    : !inRoom || signalState === 'open'
    ? 'bg-[#000000] dark:bg-[#FFFFFF]'
    : signalState === 'error'
    ? 'border border-[#000000] dark:border-[#FFFFFF] bg-transparent'
    : 'bg-[#666666] dark:bg-[#8A8A8A] animate-pulse';

  const clipboardUrl = clipboard ? extractFirstHttpUrl(clipboard.text) : null;

  const handleCopyRoomCode = async () => {
    if (!roomCode) return;
    const ok = await safeCopyToClipboard(roomCode);
    if (ok) {
      setCopiedCode(true);
      onCopiedRoomCode();
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCopyClipboard = async () => {
    if (!clipboard) return;
    const ok = await safeCopyToClipboard(clipboard.text);
    if (ok) {
      setCopiedClip(true);
      onClipboardCopied();
      window.setTimeout(() => setCopiedClip(false), 1800);
    }
  };

  const compactRoomLabel = !inRoom
    ? 'TRIYUGA SHARE'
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

  const resolvedWidthPx = !inRoom && mode === 'idle' ? 196 : geometry.widthPx;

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
            width: `min(92vw, ${resolvedWidthPx}px)`,
            minHeight: `${geometry.minHeightPx}px`,
            borderRadius: `${geometry.borderRadiusPx}px`,
          }}
          className={`pointer-events-auto dynamic-island overflow-hidden text-[#000000] dark:text-[#FFFFFF] ${
            geometry.expanded ? '' : 'flex flex-col justify-center'
          } ${mode === 'preview' ? 'animate-island-glow' : ''}`}
        >
          {/* 1. COMPACT IDLE */}
          {mode === 'idle' && (
            <button
              type="button"
              data-testid="dynamic-island-idle-btn"
              onClick={() => setRoomCardOpen(true)}
              aria-label={
                inRoom
                  ? `Room ${compactRoomLabel}, ${onlinePeerCount} connected ${
                      onlinePeerCount === 1 ? 'device' : 'devices'
                    }. Tap for room details`
                  : 'TRIYUGA SHARE status. Tap for device status'
              }
              className="w-full min-h-[44px] h-[44px] px-3.5 flex items-center justify-between gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${liveDotColor}`} />
                <span
                  className={`truncate ${
                    inRoom && !isWifiMode
                      ? 'font-mono tabular-nums text-[12px] tracking-tight'
                      : !inRoom
                      ? 'text-[10.5px] font-bold tracking-[0.1em]'
                      : 'text-[11.5px] tracking-tight'
                  }`}
                >
                  {compactRoomLabel}
                </span>
              </span>

              <span className="flex items-center gap-1.5 shrink-0">
                {(hasE2EE || roomLocked || !inRoom) && (
                  <Lock
                    className={`w-3 h-3 ${
                      roomLocked && inRoom
                        ? 'text-[#000000] dark:text-[#FFFFFF]'
                        : 'text-[#666666] dark:text-[#8A8A8A]'
                    }`}
                  />
                )}
                {inRoom ? (
                  <span
                    data-testid="island-peer-count"
                    className="inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums text-[#000000] dark:text-[#FFFFFF]"
                  >
                    <Users className="w-3 h-3 text-[#666666] dark:text-[#8A8A8A]" />
                    <span>{onlinePeerCount}</span>
                  </span>
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#666666] dark:text-[#8A8A8A]" />
                )}
              </span>
            </button>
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
                  className={`text-[#000000] dark:text-[#FFFFFF] ${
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
              <span className="text-[11px] font-mono font-semibold text-[#666666] dark:text-[#8A8A8A] tabular-nums shrink-0">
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
                  <p className="text-[10.5px] font-semibold text-[#666666] dark:text-[#8A8A8A] flex items-center gap-1">
                    <span className="truncate">
                      {primaryTransfer.direction === 'send'
                        ? primaryTransfer.status === 'awaiting'
                          ? `Waiting for ${primaryTransfer.peerName}`
                          : `Sending to ${primaryTransfer.peerName}`
                        : `Receiving from ${primaryTransfer.peerName}`}
                    </span>
                    {primaryTransfer.encrypted && (
                      <Lock className="w-2.5 h-2.5 text-[#000000] dark:text-[#FFFFFF] shrink-0" />
                    )}
                  </p>
                  <p className="text-xs font-bold truncate mt-0.5">{primaryTransfer.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTransferExpanded(false)}
                  aria-label="Collapse transfer details"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] shrink-0 cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-2.5 w-full h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#000000] dark:bg-[#FFFFFF] transition-[width] duration-200"
                  style={{ width: `${Math.max(4, Math.round(primaryTransfer.progress * 100))}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#666666] dark:text-[#8A8A8A] tabular-nums">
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
                  className="liquid-press min-h-[34px] px-4 rounded-full text-xs font-semibold text-[#000000] dark:text-[#FFFFFF] bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/12 dark:hover:bg-white/14 cursor-pointer"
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
              className="px-4 py-2.5 flex items-center gap-2.5 animate-pill-morph"
            >
              <div className="w-10 h-10 rounded-2xl overflow-hidden bg-black/[0.06] dark:bg-white/[0.08] flex items-center justify-center shrink-0 border border-black/10 dark:border-white/16">
                {preview.thumbBase64 ? (
                  <img
                    src={preview.thumbBase64}
                    alt={preview.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : preview.itemKind === 'note' ? (
                  <FileText className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF]" />
                ) : (
                  <FileIcon className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10.5px] font-semibold text-[#666666] dark:text-[#8A8A8A] truncate">
                  {preview.senderName} is dropping…
                </p>
                <p className="text-xs font-bold truncate">{preview.name}</p>
                <p className="text-[10.5px] text-[#666666] dark:text-[#8A8A8A] tabular-nums">
                  {preview.itemKind === 'note' ? 'Quick note' : formatBytes(preview.size)}
                </p>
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
                <span className="w-9 h-9 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0">
                  <ClipboardPaste className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-[#666666] dark:text-[#8A8A8A] leading-tight">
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
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyClipboard()}
                  className="liquid-press flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedClip ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedClip ? 'Copied' : 'Copy'}</span>
                </button>
                {clipboardUrl && (
                  <a
                    href={clipboardUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-press flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                <div className="w-10 h-10 rounded-2xl overflow-hidden bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0 border border-black/10 dark:border-white/16">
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
                  <p className="text-[11px] font-semibold text-[#666666] dark:text-[#8A8A8A] leading-tight flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">Drop from {completedDrop.senderName}</span>
                  </p>
                  <p className="text-xs font-bold truncate mt-0.5">{completedDrop.name}</p>
                  <p className="text-[10.5px] text-[#666666] dark:text-[#8A8A8A] tabular-nums">
                    {completedDrop.itemKind === 'note' ? 'Private note' : formatBytes(completedDrop.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismissCompletedDrop}
                  aria-label="Dismiss received drop alert"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="island-download-drop-btn"
                  onClick={() => onDownloadCompletedDrop(completedDrop)}
                  className="liquid-press flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  data-testid="island-preview-drop-btn"
                  onClick={() => onPreviewCompletedDrop(completedDrop)}
                  className="liquid-press min-h-[38px] px-3.5 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                <span className="w-2 h-2 rounded-full bg-[#000000] dark:bg-[#FFFFFF] animate-pulse shrink-0" />
                <span className="text-xs font-semibold truncate">
                  {localWalkieActive ? 'Walkie Live' : `${speakingPeerName} speaking`}
                </span>
              </div>
              <div className="flex items-end gap-[3px] h-4 shrink-0" aria-hidden="true">
                {[0, 0.14, 0.28, 0.1, 0.22].map((delay, idx) => (
                  <span
                    key={idx}
                    style={{ animationDelay: `${delay}s` }}
                    className="w-[3px] h-full rounded-full bg-[#000000] dark:bg-[#FFFFFF] animate-audio-bar"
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
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] text-[9.5px] font-bold tracking-wider shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FFFFFF] dark:bg-[#000000] animate-pulse" />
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
                className="liquid-press h-7 px-2.5 rounded-full text-[11px] font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center gap-1 shrink-0 cursor-pointer"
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
                  <WifiOff className="w-3.5 h-3.5 text-[#666666] dark:text-[#8A8A8A] shrink-0" />
                  <span className="text-xs font-medium truncate flex-1">
                    Offline — ready when connected
                  </span>
                </>
              ) : toast ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#000000] dark:bg-[#FFFFFF] shrink-0" />
                  <span className="text-xs font-medium leading-snug flex-1 min-w-0 break-words">{toast.text}</span>
                  <button
                    type="button"
                    onClick={onDismissToast}
                    aria-label="Dismiss status message"
                    className="w-7 h-7 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5 text-[#666666] dark:text-[#8A8A8A] shrink-0" />
                  <span className="text-[11px] font-medium truncate flex-1">
                    Background drop alerts?
                  </span>
                  <button
                    type="button"
                    onClick={onAllowNotifications}
                    className="liquid-press h-7 px-2.5 rounded-full text-[11px] font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] shrink-0 cursor-pointer"
                  >
                    Allow
                  </button>
                  <button
                    type="button"
                    onClick={onDismissNotifPrompt}
                    aria-label="Dismiss notification prompt"
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF] shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Spring-animated detached monochrome side-dot */}
        {sideDot.visible && (
          <button
            type="button"
            data-testid="dynamic-island-side-dot"
            onClick={() => {
              if (mode === 'transfer-compact') setTransferExpanded(true);
            }}
            aria-label={
              sideDot.kind === 'lock'
                ? 'Private transfer details'
                : sideDot.kind === 'live'
                ? 'Live stream active'
                : sideDot.kind === 'walkie'
                ? 'Walkie audio active'
                : 'Status notification'
            }
            className="pointer-events-auto dynamic-island-dot animate-island-dot-pop w-[40px] h-[40px] rounded-full flex items-center justify-center shrink-0 cursor-pointer text-[#000000] dark:text-[#FFFFFF]"
          >
            {sideDot.kind === 'lock' && <Lock className="w-3.5 h-3.5" />}
            {sideDot.kind === 'live' && (
              <span className="w-2.5 h-2.5 rounded-full bg-[#000000] dark:bg-[#FFFFFF] animate-pulse" />
            )}
            {sideDot.kind === 'walkie' && <Mic className="w-3.5 h-3.5 animate-pulse" />}
            {sideDot.kind === 'toast' && (
              <span className="w-2 h-2 rounded-full bg-[#000000] dark:bg-[#FFFFFF]" />
            )}
          </button>
        )}
      </div>

      {/* Portaled Room Details / Device Status Overlay (above DynamicIsland & Radar Invite) */}
      <ModalPortal
        open={roomCardOpen}
        onClose={() => setRoomCardOpen(false)}
        ariaLabel={inRoom ? 'Room details' : 'Device status and privacy'}
        zIndexClass="z-[80]"
        align="bottom-sm-center"
        testId="dynamic-island-room-card"
        backdropClassName="bg-black/62 backdrop-blur-md"
        contentClassName="w-full sm:max-w-md max-h-[86vh] overflow-y-auto animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.12] dark:border-white/[0.16] p-5 sm:p-6 shadow-2xl pb-safe text-[#000000] dark:text-[#FFFFFF]"
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-black/20 dark:bg-white/25 mx-auto mb-4" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${liveDotColor}`} />
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate">
                {!inRoom
                  ? 'Device Status'
                  : isWifiMode && !roomCode
                  ? 'Same Wi-Fi Discovery'
                  : `Room ${formatRoomCode(roomCode)}`}
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#8A8A8A] tabular-nums">
                {!inRoom
                  ? isOnline
                    ? 'Ready to connect'
                    : 'Offline — waiting for network'
                  : `${onlinePeerCount} connected ${
                      onlinePeerCount === 1 ? 'device' : 'devices'
                    }${!isWifiMode && roomLocked ? ' · Locked' : ''}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRoomCardOpen(false)}
            aria-label={inRoom ? 'Close room details' : 'Close device status'}
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {inRoom ? (
          <>
            <div className="mt-4 flex items-center gap-3.5">
              {qrDataUrl ? (
                <div className="p-2 rounded-2xl bg-white border border-black/10 shrink-0">
                  <img
                    src={qrDataUrl}
                    alt="Room QR Code"
                    className="w-28 h-28 rounded-xl block"
                  />
                </div>
              ) : (
                <div className="w-28 h-28 rounded-2xl bg-[#F5F5F5] dark:bg-[#121212] border border-black/10 dark:border-white/15 flex flex-col items-center justify-center text-[#666666] dark:text-[#8A8A8A] shrink-0 gap-1">
                  {isWifiMode ? (
                    <Wifi className="w-7 h-7 text-[#000000] dark:text-[#FFFFFF]" />
                  ) : (
                    <QrCode className="w-7 h-7 text-[#000000] dark:text-[#FFFFFF]" />
                  )}
                  <span className="text-[11px] font-medium">
                    {isWifiMode ? 'Same Wi-Fi' : 'QR'}
                  </span>
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2.5">
                {roomCode && (
                  <button
                    type="button"
                    data-testid="island-copy-code-btn"
                    onClick={() => void handleCopyRoomCode()}
                    className="liquid-press w-full min-h-[44px] px-3.5 rounded-full text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Copied {formatRoomCode(roomCode)}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy {formatRoomCode(roomCode)}</span>
                      </>
                    )}
                  </button>
                )}

                <div className="rounded-2xl bg-[#F5F5F5] dark:bg-[#121212] border border-black/10 dark:border-white/12 px-3 py-2.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#666666] dark:text-[#8A8A8A] flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#000000] dark:text-[#FFFFFF]" />
                    <span>Security Code</span>
                  </p>
                  {safetyCodes.length === 0 ? (
                    <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] mt-1 leading-snug">
                      Check that this code matches on both devices once connected.
                    </p>
                  ) : (
                    <>
                      <p className="text-[10.5px] text-[#666666] dark:text-[#8A8A8A] mt-0.5 leading-snug">
                        Check that this code matches on both devices
                      </p>
                      <div className="mt-1.5 space-y-1 max-h-20 overflow-y-auto">
                        {safetyCodes.map((entry) => (
                          <div
                            key={entry.peerId}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="truncate text-[#666666] dark:text-[#8A8A8A]">
                              {entry.displayName}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#000000] dark:text-[#FFFFFF] shrink-0">
                              {entry.code}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {!isWifiMode && onToggleRoomLock && (
              <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl bg-[#F5F5F5] dark:bg-[#121212] border border-black/10 dark:border-white/12 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                    {roomLocked ? (
                      <Lock className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF]" />
                    ) : (
                      <Unlock className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF]" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight text-[#000000] dark:text-[#FFFFFF]">
                      Lock Room
                    </p>
                    <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] leading-snug">
                      {roomLocked
                        ? 'New devices cannot enter'
                        : 'Block new devices from joining'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={roomLocked}
                  aria-label="Lock Room"
                  data-testid="island-lock-room-switch"
                  onClick={() => onToggleRoomLock(!roomLocked)}
                  className="min-w-[48px] min-h-[44px] inline-flex items-center justify-end cursor-pointer shrink-0"
                >
                  <span
                    className={`relative inline-block w-11 h-6 rounded-full transition-colors ${
                      roomLocked
                        ? 'bg-[#000000] dark:bg-[#FFFFFF]'
                        : 'bg-black/15 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform ${
                        roomLocked
                          ? 'translate-x-5 bg-[#FFFFFF] dark:bg-[#000000]'
                          : 'translate-x-0 bg-[#FFFFFF]'
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-black/10 dark:border-white/12 flex items-center gap-2.5">
              <button
                type="button"
                data-testid="island-leave-space-btn"
                onClick={() => {
                  setRoomCardOpen(false);
                  onLeaveRoom();
                }}
                className="liquid-press flex-1 min-h-[44px] px-4 rounded-full text-sm font-semibold bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] hover:bg-black/10 dark:hover:bg-white/15 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Leave Space</span>
              </button>
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="liquid-press w-11 h-11 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl bg-[#F5F5F5] dark:bg-[#121212] border border-black/[0.08] dark:border-white/[0.12] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF]">
                    Private &amp; Protected
                  </p>
                  <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] leading-snug mt-0.5">
                    Files go directly between your devices and are protected while in transit.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                {isOnline ? (
                  <Wifi className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF] mt-0.5 shrink-0" />
                ) : (
                  <WifiOff className="w-4 h-4 text-[#666666] dark:text-[#8A8A8A] mt-0.5 shrink-0" />
                )}
                <div>
                  <p className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF]">
                    {isOnline ? 'Connection Ready' : 'Currently Offline'}
                  </p>
                  <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] leading-snug mt-0.5">
                    {isOnline
                      ? 'Create a room or enter a 6-digit code to start sharing.'
                      : 'Reconnect to Wi-Fi or mobile data to join a room.'}
                  </p>
                </div>
              </div>
            </div>

            {onToggleTheme && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs font-medium text-[#666666] dark:text-[#8A8A8A]">
                  {isDark ? 'AMOLED Dark theme' : 'Pure Light theme'}
                </span>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="liquid-press min-h-[44px] px-4 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{isDark ? 'Switch to Light' : 'Switch to Dark'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
