import {
  ClipboardPaste,
  Clock,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  Radio,
  Tv,
} from 'lucide-react';
import type { ActiveTransfer, IncomingOffer, IncomingPreview } from '../types/app';

interface LiquidBottomDockProps {
  inRoom: boolean;
  shelfOpen: boolean;
  chatOpen: boolean;
  studioOpen: boolean;
  isLiveActive: boolean;
  chatUnreadCount: number;
  shelfCount: number;
  historyCount: number;
  preview?: IncomingPreview | null;
  offers?: IncomingOffer[];
  transfers?: ActiveTransfer[];
  queuedWaiting?: {
    peerId: string;
    peerName: string;
    count: number;
    latestName: string;
  } | null;
  hasPeers: boolean;
  onRadarPress: () => void;
  onOpenHistory: () => void;
  onToggleShelf: () => void;
  onToggleChat: () => void;
  onToggleStudio: () => void;
  onOpenClipboard: () => void;
  onQuickSendFile: () => void;
  onCreateRoom: () => void;
  onOpenScanner: () => void;
  onAcceptOnce?: (offer: IncomingOffer) => void;
  onAlwaysAccept?: (offer: IncomingOffer) => void;
  onDeclineOffer?: (offer: IncomingOffer) => void;
  onCancelTransfer?: (transfer: ActiveTransfer) => void;
  onCancelQueuedOutbox?: (peerId: string) => void;
}

export function LiquidBottomDock({
  inRoom,
  shelfOpen,
  chatOpen,
  studioOpen,
  isLiveActive,
  chatUnreadCount,
  shelfCount,
  historyCount,
  queuedWaiting = null,
  hasPeers,
  onRadarPress,
  onOpenHistory,
  onToggleShelf,
  onToggleChat,
  onToggleStudio,
  onOpenClipboard,
  onQuickSendFile,
  onCancelQueuedOutbox,
}: LiquidBottomDockProps) {
  const pillMode = queuedWaiting ? 'outbox' : 'idle';
  const isExpanded = pillMode === 'outbox';

  return (
    <div className="pointer-events-none fixed bottom-0 inset-x-0 z-40 px-2.5 sm:px-6 pb-safe-dock">
      <div className="max-w-xl mx-auto flex items-end justify-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onRadarPress}
          aria-label={inRoom ? (shelfOpen ? 'Close shelf and show Radar' : 'Radar view') : 'Home'}
          aria-pressed={inRoom && !shelfOpen && !chatOpen && !studioOpen && !isExpanded}
          className={`pointer-events-auto liquid-orb liquid-press w-[46px] h-[46px] sm:w-[52px] sm:h-[52px] flex items-center justify-center shrink-0 cursor-pointer transition-all ${
            inRoom && !shelfOpen && !chatOpen && !studioOpen
              ? 'text-[#000000] dark:text-[#FFFFFF] ring-1 ring-black/25 dark:ring-white/30'
              : 'text-[#666666] dark:text-[#8A8A8A]'
          }`}
        >
          <Radio className="w-[19px] h-[19px] sm:w-[21px] sm:h-[21px]" strokeWidth={1.8} />
        </button>

        <div
          data-testid="dynamic-transfer-pill"
          data-mode={pillMode}
          className={`pointer-events-auto liquid-glass liquid-refract-layer flex-1 min-w-0 rounded-[28px] transition-[padding,box-shadow,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1.28,0.36,1)] ${
            pillMode === 'outbox'
              ? 'px-3 py-2.5'
              : 'rounded-full h-[58px] px-1.5 flex items-center'
          }`}
        >
          {pillMode === 'outbox' && queuedWaiting && (
            <div
              role="status"
              aria-live="polite"
              data-testid="outbox-waiting-pill"
              className="relative z-10 flex items-center gap-2.5 animate-pill-morph"
            >
              <div className="w-9 h-9 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF] truncate">
                  Waiting for {queuedWaiting.peerName} to come online
                </p>
                <p className="text-[10px] text-[#666666] dark:text-[#8A8A8A] truncate tabular-nums mt-0.5">
                  {queuedWaiting.count} waiting (kept 24h) · {queuedWaiting.latestName}
                </p>
              </div>
              {onCancelQueuedOutbox && (
                <button
                  type="button"
                  data-testid="outbox-cancel-btn"
                  onClick={() => onCancelQueuedOutbox(queuedWaiting.peerId)}
                  className="liquid-press min-h-[44px] px-3.5 rounded-full text-[11px] font-semibold text-[#000000] dark:text-[#FFFFFF] bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/12 dark:hover:bg-white/14 shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          )}

          {pillMode === 'idle' && (
            inRoom ? (
              <div className="relative z-10 w-full grid grid-cols-5 gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={onQuickSendFile}
                  disabled={!hasPeers}
                  className="liquid-press min-h-[46px] h-[46px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] disabled:opacity-35 whitespace-nowrap px-1 sm:px-2 cursor-pointer"
                  aria-label="Send file"
                >
                  <Plus className="w-4 h-4 shrink-0" strokeWidth={2.4} />
                  <span>Send</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenClipboard}
                  disabled={!hasPeers}
                  className="liquid-press min-h-[46px] h-[46px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 whitespace-nowrap px-1 sm:px-2 cursor-pointer"
                  aria-label="Send clipboard or link"
                >
                  <ClipboardPaste className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                  <span>Clip</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleChat}
                  aria-expanded={chatOpen}
                  aria-label={chatOpen ? 'Close room chat' : 'Open room chat'}
                  className={`liquid-press relative min-h-[46px] h-[46px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-medium whitespace-nowrap px-1 sm:px-2 cursor-pointer transition-colors ${
                    chatOpen
                      ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                      : 'text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <MessageSquare className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                  <span>Chat</span>
                  {chatUnreadCount > 0 && !chatOpen && (
                    <span className="absolute top-0.5 right-0.5 sm:static min-w-[14px] h-[14px] px-1 rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[8.5px] font-bold text-[#FFFFFF] dark:text-[#000000] flex items-center justify-center tabular-nums">
                      {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="dock-live-btn"
                  onClick={onToggleStudio}
                  aria-expanded={studioOpen}
                  aria-label={studioOpen ? 'Close Studio Live' : 'Open Studio Live'}
                  className={`liquid-press relative min-h-[46px] h-[46px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-medium whitespace-nowrap px-1 sm:px-2 cursor-pointer transition-colors ${
                    studioOpen
                      ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                      : 'text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Tv className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                  <span>Live</span>
                  {isLiveActive && (
                    <span
                      data-testid="dock-live-dot"
                      className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-2 h-2 rounded-full bg-[#000000] dark:bg-[#FFFFFF] animate-pulse"
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleShelf}
                  aria-expanded={shelfOpen}
                  aria-label={shelfOpen ? 'Close quick shelf' : 'Open quick shelf'}
                  className={`liquid-press relative min-h-[46px] h-[46px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-medium whitespace-nowrap px-1 sm:px-2 cursor-pointer transition-colors ${
                    shelfOpen
                      ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                      : 'text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Layers className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                  <span>Shelf</span>
                  {shelfCount > 0 && !shelfOpen && (
                    <span className="absolute top-0.5 right-0.5 sm:static min-w-[14px] h-[14px] px-1 rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[8.5px] font-bold text-[#FFFFFF] dark:text-[#000000] flex items-center justify-center tabular-nums">
                      {shelfCount > 9 ? '9+' : shelfCount}
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div
                data-testid="home-dock-privacy-pill"
                className="relative z-10 w-full min-h-[46px] px-3 flex items-center justify-center gap-2 text-xs font-medium text-[#666666] dark:text-[#8A8A8A] select-none"
              >
                <Lock className="w-3.5 h-3.5 shrink-0 text-[#000000] dark:text-[#FFFFFF]" />
                <span className="truncate">Private &amp; Protected · Direct Transfer</span>
              </div>
            )
          )}
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          aria-label={`Open transfer history${historyCount > 0 ? ` (${historyCount} items)` : ''}`}
          className="pointer-events-auto liquid-orb liquid-press relative w-[46px] h-[46px] sm:w-[52px] sm:h-[52px] flex items-center justify-center shrink-0 text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
        >
          <Clock className="w-[19px] h-[19px] sm:w-[21px] sm:h-[21px]" strokeWidth={1.8} />
          {historyCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[9.5px] font-bold text-[#FFFFFF] dark:text-[#000000] flex items-center justify-center tabular-nums">
              {historyCount > 99 ? '99+' : historyCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
