import { Check, Lock, QrCode, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import type { ActiveTransfer, ConnectedPeer } from '../types/app';
import { DeviceIcon } from './DeviceIcon';
import { ProgressRing } from './ProgressRing';

export const SEND_ALL_TARGET_ID = '__ALL__';

interface PeerBubbleBarProps {
  peers: ConnectedPeer[];
  hoveredTargetId: string | null;
  draggingItemId: string | null;
  transfers: ActiveTransfer[];
  isDemoMode: boolean;
  registerBubbleRef: (id: string, el: HTMLElement | null) => void;
  onOpenShare: () => void;
  onDirectPickForPeer: (targetId: string) => void;
  onDropOsFilesOnPeer: (targetId: string, files: FileList) => void;
}

export function PeerBubbleBar({
  peers,
  hoveredTargetId,
  draggingItemId,
  transfers,
  isDemoMode,
  registerBubbleRef,
  onOpenShare,
  onDirectPickForPeer,
  onDropOsFilesOnPeer,
}: PeerBubbleBarProps) {
  const [recentDonePeerIds, setRecentDonePeerIds] = useState<Set<string>>(new Set());
  const [osDragTargetId, setOsDragTargetId] = useState<string | null>(null);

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

  const getPeerProgress = (peerId: string): ActiveTransfer | undefined => {
    return transfers.find(
      (t) =>
        t.peerId === peerId && (t.status === 'transferring' || t.status === 'awaiting')
    );
  };

  const getBroadcastProgress = (): number | null => {
    const active = transfers.filter(
      (t) => t.direction === 'send' && t.status === 'transferring'
    );
    if (active.length < 2) return null;
    const sum = active.reduce((acc, item) => acc + item.progress, 0);
    return sum / active.length;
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

  const showSendAll = peers.length >= 2;
  const broadcastProgress = getBroadcastProgress();
  const isDragging = draggingItemId !== null || osDragTargetId !== null;
  const activeHoverId = osDragTargetId ?? hoveredTargetId;

  const encryptedPeer = peers.find((p) => p.e2eeReady && p.verificationCode);

  return (
    <section
      aria-label="Room Peers"
      className="sticky top-14 z-20 rounded-2xl sm:rounded-3xl bg-white/92 dark:bg-[#131D31]/92 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/80 shadow-sm shadow-slate-900/5 dark:shadow-black/25 px-4 py-3 sm:px-6 sm:py-4 transition-colors"
    >
      <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
              Room Peers
            </h2>
            {encryptedPeer && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                title="End-to-end encrypted via DTLS + Web Crypto ECDH/AES-GCM"
              >
                <Lock className="w-3 h-3 shrink-0" />
                <span>E2E Encrypted</span>
                <span className="hidden sm:inline opacity-75">· DTLS + AES-GCM</span>
              </span>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
            {peers.length === 0
              ? 'Waiting for another device to join'
              : (() => {
                  const connectedCount = peers.filter(
                    (p) => p.dataChannelOpen || p.connectionState === 'connected'
                  ).length;
                  const base =
                    connectedCount === peers.length
                      ? `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} ready · Tap to send`
                      : connectedCount > 0
                      ? `${connectedCount} ready · ${peers.length - connectedCount} connecting`
                      : `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} connecting…`;
                  return isDemoMode ? `${base} · Preview` : base;
                })()}
          </p>
        </div>

        {!isDemoMode && (
          <button
            type="button"
            onClick={onOpenShare}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs sm:text-sm font-medium text-[#1D5BFF] dark:text-[#38BDF8] bg-[#EBF1FF] dark:bg-[#38BDF8]/12 hover:bg-[#DCE7FF] dark:hover:bg-[#38BDF8]/22 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Invite</span>
          </button>
        )}
      </div>

      {peers.length === 0 ? (
        <div className="flex items-center justify-center sm:justify-start gap-3 py-2 text-left">
          <div className="relative flex items-center justify-center w-12 h-12 shrink-0">
            <span className="absolute inset-0 rounded-full border border-[#1D5BFF]/30 dark:border-[#38BDF8]/35 animate-orbit-breathe" />
            <span className="flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500">
              <QrCode className="w-4 h-4" />
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Open OrbitDrop on another device and scan the QR code or enter the 6-digit code.
          </p>
        </div>
      ) : (
        <div
          className={`flex items-start gap-3.5 sm:gap-6 overflow-x-auto pb-1 -mx-1 px-1 ${
            isDragging ? 'select-none' : ''
          }`}
          style={{ scrollbarWidth: 'none' }}
        >
          {showSendAll && (
            <button
              type="button"
              ref={(el) => registerBubbleRef(SEND_ALL_TARGET_ID, el)}
              data-testid="peer-bubble-all"
              onClick={() => onDirectPickForPeer(SEND_ALL_TARGET_ID)}
              onDragOver={(e) => handleOsDragOver(SEND_ALL_TARGET_ID, e)}
              onDragLeave={(e) => handleOsDragLeave(SEND_ALL_TARGET_ID, e)}
              onDrop={(e) => handleOsDrop(SEND_ALL_TARGET_ID, e)}
              className="group relative flex flex-col items-center gap-1.5 w-[76px] sm:w-[86px] shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5BFF] dark:focus-visible:ring-[#38BDF8] rounded-2xl cursor-pointer"
              aria-label="Send files to all connected peers"
            >
              <div className="relative flex items-center justify-center w-[64px] h-[64px] sm:w-[70px] sm:h-[70px]">
                {activeHoverId === SEND_ALL_TARGET_ID && (
                  <>
                    <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#1D5BFF]/65 dark:border-[#38BDF8]/75 animate-orbit-ripple" />
                    <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#1D5BFF]/45 dark:border-[#38BDF8]/55 animate-orbit-ripple-delayed" />
                    <span className="pointer-events-none absolute inset-0 rounded-full border border-[#1D5BFF]/30 dark:border-[#38BDF8]/40 animate-orbit-ripple-slow" />
                  </>
                )}

                {broadcastProgress !== null && (
                  <ProgressRing
                    progress={broadcastProgress}
                    size={70}
                    strokeWidth={3.5}
                    className="absolute text-[#1D5BFF] dark:text-[#38BDF8]"
                  />
                )}

                <span
                  className={`relative z-10 flex items-center justify-center w-[58px] h-[58px] sm:w-[64px] sm:h-[64px] rounded-full transition-all duration-200 ease-out active:scale-95 ${
                    activeHoverId === SEND_ALL_TARGET_ID
                      ? 'scale-110 bg-[#1D5BFF] dark:bg-[#0EA5E9] text-white shadow-lg shadow-[#1D5BFF]/30 dark:shadow-[#38BDF8]/35'
                      : isDragging
                      ? 'bg-[#EBF1FF] dark:bg-[#38BDF8]/15 text-[#1D5BFF] dark:text-[#38BDF8] border border-dashed border-[#1D5BFF]/60 dark:border-[#38BDF8]/60'
                      : 'bg-[#EBF1FF] dark:bg-[#38BDF8]/12 text-[#1D5BFF] dark:text-[#38BDF8] border border-[#1D5BFF]/20 dark:border-[#38BDF8]/25 group-hover:scale-105'
                  }`}
                >
                  <Users className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={1.9} />
                </span>
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] leading-tight text-center whitespace-nowrap">
                Send to All
              </span>
            </button>
          )}

          {peers.map((peer) => {
            const isHovered = activeHoverId === peer.peerId;
            const activeTransfer = getPeerProgress(peer.peerId);
            const justDone = recentDonePeerIds.has(peer.peerId);
            const dotClass =
              peer.dataChannelOpen || peer.connectionState === 'connected'
                ? 'bg-emerald-500'
                : peer.connectionState === 'failed'
                ? 'bg-rose-500'
                : 'bg-amber-400';

            return (
              <button
                key={peer.peerId}
                type="button"
                ref={(el) => registerBubbleRef(peer.peerId, el)}
                data-testid={`peer-bubble-${peer.peerId}`}
                onClick={() => onDirectPickForPeer(peer.peerId)}
                onDragOver={(e) => handleOsDragOver(peer.peerId, e)}
                onDragLeave={(e) => handleOsDragLeave(peer.peerId, e)}
                onDrop={(e) => handleOsDrop(peer.peerId, e)}
                className="group relative flex flex-col items-center gap-1.5 w-[76px] sm:w-[86px] shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5BFF] dark:focus-visible:ring-[#38BDF8] rounded-2xl cursor-pointer"
                aria-label={`Tap to send files to ${peer.displayName}${
                  peer.verificationCode ? `, verified code ${peer.verificationCode}` : ''
                }`}
              >
                <div className="relative flex items-center justify-center w-[64px] h-[64px] sm:w-[70px] sm:h-[70px]">
                  {isHovered && (
                    <>
                      <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#1D5BFF]/65 dark:border-[#22D3EE]/75 animate-orbit-ripple" />
                      <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#1D5BFF]/45 dark:border-[#38BDF8]/55 animate-orbit-ripple-delayed" />
                      <span className="pointer-events-none absolute inset-0 rounded-full border border-[#1D5BFF]/30 dark:border-[#38BDF8]/40 animate-orbit-ripple-slow" />
                    </>
                  )}

                  {activeTransfer && (
                    <ProgressRing
                      progress={
                        activeTransfer.status === 'awaiting' ? 0.14 : activeTransfer.progress
                      }
                      size={70}
                      strokeWidth={3.5}
                      className={`absolute text-[#1D5BFF] dark:text-[#38BDF8] ${
                        activeTransfer.status === 'awaiting' ? 'animate-spin' : ''
                      }`}
                    />
                  )}

                  <span
                    className={`relative z-10 flex items-center justify-center w-[58px] h-[58px] sm:w-[64px] sm:h-[64px] rounded-full transition-all duration-200 ease-out active:scale-95 ${
                      isHovered
                        ? 'scale-110 bg-[#1D5BFF] dark:bg-[#0EA5E9] text-white shadow-lg shadow-[#1D5BFF]/30 dark:shadow-[#22D3EE]/35'
                        : justDone
                        ? 'bg-emerald-500 text-white scale-105'
                        : isDragging
                        ? 'bg-slate-50 dark:bg-[#1B2842] text-[#0F172A] dark:text-[#F1F5F9] border border-dashed border-[#1D5BFF]/50 dark:border-[#38BDF8]/50'
                        : 'bg-slate-100 dark:bg-[#1A2740] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 group-hover:scale-105 group-hover:border-[#1D5BFF]/40 dark:group-hover:border-[#38BDF8]/40'
                    }`}
                  >
                    {justDone ? (
                      <Check className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.5} />
                    ) : (
                      <DeviceIcon kind={peer.deviceKind} className="w-5 h-5 sm:w-6 sm:h-6" />
                    )}
                  </span>

                  <span
                    className={`absolute bottom-0.5 right-0.5 z-20 w-3 h-3 rounded-full border-2 border-white dark:border-[#131D31] ${dotClass}`}
                    title={
                      peer.dataChannelOpen
                        ? 'Direct WebRTC connected'
                        : peer.connectionState === 'failed'
                        ? 'Connection failed'
                        : 'Connecting'
                    }
                  />
                </div>

                <div className="flex flex-col items-center max-w-[82px]">
                  <span className="text-[11px] sm:text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate max-w-full leading-tight">
                    {peer.displayName}
                  </span>
                  {activeTransfer ? (
                    <span className="text-[10px] font-medium text-[#1D5BFF] dark:text-[#38BDF8] tabular-nums mt-0.5">
                      {activeTransfer.status === 'awaiting'
                        ? 'Waiting'
                        : `${Math.round(activeTransfer.progress * 100)}%`}
                    </span>
                  ) : peer.e2eeReady && peer.verificationCode ? (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5"
                      title={`E2EE session verification code: ${peer.verificationCode}`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span>{peer.verificationCode}</span>
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {isDragging && (
        <p className="mt-2 text-center text-xs font-medium text-[#1D5BFF] dark:text-[#38BDF8]">
          {activeHoverId
            ? activeHoverId === SEND_ALL_TARGET_ID
              ? 'Release to send to all connected devices'
              : `Release to drop onto ${
                  peers.find((p) => p.peerId === activeHoverId)?.displayName ?? 'device'
                }`
            : 'Drop onto a peer bubble — pull away to cancel'}
        </p>
      )}
    </section>
  );
}
