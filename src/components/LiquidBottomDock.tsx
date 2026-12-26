import {
  Camera,
  ClipboardPaste,
  Clock,
  Layers,
  MessageSquare,
  Plus,
  Radio,
  Sparkles,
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
  onToggleDemo: () => void;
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
  onCreateRoom,
  onOpenScanner,
  onToggleDemo,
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
              ? 'text-blue-600 dark:text-sky-300 ring-1 ring-blue-500/35 dark:ring-sky-300/35'
              : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          <Radio className="w-[19px] h-[19px] sm:w-[21px] sm:h-[21px]" strokeWidth={1.9} />
        </button>

        <div
          data-testid="dynamic-transfer-pill"
          data-mode={pillMode}
          className={`pointer-events-auto liquid-glass liquid-refract-layer flex-1 min-w-0 rounded-[28px] transition-[padding,box-shadow,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1.28,0.36,1)] ${
            pillMode === 'outbox'
              ? 'px-3 py-2.5'
              : 'rounded-full h-[54px] px-1.5 flex items-center'
          }`}
        >
          {pillMode === 'outbox' && queuedWaiting && (
            <div
              role="status"
              aria-live="polite"
              data-testid="outbox-waiting-pill"
              className="relative z-10 flex items-center gap-2.5 animate-pill-morph"
            >
              <div className="w-9 h-9 rounded-2xl bg-amber-500/15 dark:bg-amber-400/18 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  Waiting for {queuedWaiting.peerName} to come online
                </p>
                <p className="text-[10px] text-slate-600 dark:text-slate-300 truncate tabular-nums mt-0.5">
                  {queuedWaiting.count} queued · {queuedWaiting.latestName}
                </p>
              </div>
              {onCancelQueuedOutbox && (
                <button
                  type="button"
                  data-testid="outbox-cancel-btn"
                  onClick={() => onCancelQueuedOutbox(queuedWaiting.peerId)}
                  className="liquid-press min-h-[34px] px-2.5 rounded-full text-[11px] font-semibold text-rose-600 dark:text-rose-300 bg-rose-500/12 dark:bg-rose-500/20 hover:bg-rose-500/20 shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          )}

          {pillMode === 'idle' && (
            <div
              className={`relative z-10 w-full grid gap-0.5 sm:gap-1 ${
                inRoom ? 'grid-cols-5' : 'grid-cols-3'
              }`}
            >
              {inRoom ? (
                <>
                  <button
                    type="button"
                    onClick={onQuickSendFile}
                    disabled={!hasPeers}
                    className="liquid-press h-[42px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-[9.5px] sm:text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 shadow-sm disabled:opacity-40 whitespace-nowrap px-0.5 sm:px-1.5 cursor-pointer"
                    aria-label="Send file"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                    <span>Send</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenClipboard}
                    disabled={!hasPeers}
                    className="liquid-press h-[42px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-[9.5px] sm:text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 whitespace-nowrap px-0.5 sm:px-1.5 cursor-pointer"
                    aria-label="Send clipboard or link"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-sky-300" />
                    <span>Clip</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleChat}
                    aria-expanded={chatOpen}
                    aria-label={chatOpen ? 'Close room chat' : 'Open room chat'}
                    className={`liquid-press relative h-[42px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-[9.5px] sm:text-xs font-medium whitespace-nowrap px-0.5 sm:px-1.5 cursor-pointer transition-colors ${
                      chatOpen
                        ? 'bg-slate-900/12 dark:bg-white/18 text-slate-900 dark:text-white'
                        : 'text-slate-800 dark:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-sky-300" />
                    <span>Chat</span>
                    {chatUnreadCount > 0 && !chatOpen && (
                      <span className="absolute top-0.5 right-0.5 sm:static min-w-[14px] h-[14px] px-1 rounded-full bg-rose-500 text-[8.5px] font-bold text-white flex items-center justify-center tabular-nums">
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
                    className={`liquid-press relative h-[42px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-[9.5px] sm:text-xs font-medium whitespace-nowrap px-0.5 sm:px-1.5 cursor-pointer transition-colors ${
                      studioOpen
                        ? 'bg-slate-900/12 dark:bg-white/18 text-slate-900 dark:text-white'
                        : 'text-slate-800 dark:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-sky-300" />
                    <span>Live</span>
                    {isLiveActive && (
                      <span
                        data-testid="dock-live-dot"
                        className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-2 h-2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)] animate-pulse"
                      />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleShelf}
                    aria-expanded={shelfOpen}
                    aria-label={shelfOpen ? 'Close quick shelf' : 'Open quick shelf'}
                    className={`liquid-press relative h-[42px] rounded-full flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-[9.5px] sm:text-xs font-medium whitespace-nowrap px-0.5 sm:px-1.5 cursor-pointer transition-colors ${
                      shelfOpen
                        ? 'bg-slate-900/12 dark:bg-white/18 text-slate-900 dark:text-white'
                        : 'text-slate-800 dark:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-sky-300" />
                    <span>Shelf</span>
                    {shelfCount > 0 && !shelfOpen && (
                      <span className="absolute top-0.5 right-0.5 sm:static min-w-[14px] h-[14px] px-1 rounded-full bg-blue-600 dark:bg-sky-400 text-[8.5px] font-bold text-white dark:text-slate-950 flex items-center justify-center tabular-nums">
                        {shelfCount > 9 ? '9+' : shelfCount}
                      </span>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onCreateRoom}
                    className="liquid-press h-10 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 shadow-sm whitespace-nowrap px-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                    <span>Create</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenScanner}
                    className="liquid-press h-10 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap px-2 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-sky-300" />
                    <span>Scan</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleDemo}
                    className="liquid-press h-10 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap px-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-sky-300" />
                    <span>Demo</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          aria-label={`Open transfer history${historyCount > 0 ? ` (${historyCount} items)` : ''}`}
          className="pointer-events-auto liquid-orb liquid-press relative w-[46px] h-[46px] sm:w-[52px] sm:h-[52px] flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Clock className="w-[19px] h-[19px] sm:w-[21px] sm:h-[21px]" strokeWidth={1.9} />
          {historyCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-blue-600 dark:bg-sky-400 text-[9.5px] font-bold text-white dark:text-slate-950 flex items-center justify-center tabular-nums shadow">
              {historyCount > 99 ? '99+' : historyCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
