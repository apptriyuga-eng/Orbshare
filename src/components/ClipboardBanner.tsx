import { Check, ClipboardPaste, Copy, ExternalLink, Send, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { extractFirstHttpUrl } from '../lib/mediaPreview';
import { SEND_ALL_TARGET_ID } from './OrbitalStage';
import type { ConnectedPeer, IncomingClipboardItem } from '../types/app';

interface ClipboardBannerProps {
  item: IncomingClipboardItem | null;
  onDismiss: () => void;
  onCopied: () => void;
}

export function ClipboardBanner({ item, onDismiss, onCopied }: ClipboardBannerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [item?.id]);

  if (!item) return null;

  const detectedUrl = extractFirstHttpUrl(item.text);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.text);
      setCopied(true);
      onCopied();
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="incoming-clipboard-banner"
      className="fixed top-[calc(env(safe-area-inset-top)+62px)] inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-[66] animate-pill-morph"
    >
      <div className="rounded-3xl p-3.5 border border-slate-900/12 dark:border-white/18 bg-[rgba(255,255,255,0.96)] dark:bg-[rgba(16,20,32,0.96)] backdrop-blur-2xl shadow-[0_24px_60px_-14px_rgba(0,0,0,0.82),inset_0_1px_1px_rgba(255,255,255,0.28)] flex flex-col gap-2.5">
        <div className="flex items-start gap-2.5">
          <span className="w-9 h-9 rounded-2xl bg-sky-400/18 text-sky-300 flex items-center justify-center shrink-0">
            <ClipboardPaste className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-blue-600 dark:text-sky-300 leading-tight">
              Clipboard from {item.senderName}
            </p>
            <p className="text-xs sm:text-[13px] text-slate-900 dark:text-white mt-0.5 break-words line-clamp-3 font-medium">
              {item.text}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss clipboard banner"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="liquid-press flex-1 min-h-[38px] px-3.5 rounded-full text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied!' : 'Copy'}</span>
          </button>

          {detectedUrl && (
            <a
              href={detectedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="liquid-press flex-1 min-h-[38px] px-3.5 rounded-full text-xs font-semibold bg-slate-900/10 dark:bg-white/12 text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Link</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

interface ClipboardSendModalProps {
  open: boolean;
  peers: ConnectedPeer[];
  initialTargetId: string | null;
  onClose: () => void;
  onSend: (text: string, targetId: string) => void;
}

export function ClipboardSendModal({
  open,
  peers,
  initialTargetId,
  onClose,
  onSend,
}: ClipboardSendModalProps) {
  const [text, setText] = useState('');
  const [targetId, setTargetId] = useState<string>(SEND_ALL_TARGET_ID);
  const [pasteHint, setPasteHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPasteHint(null);
    if (initialTargetId) {
      setTargetId(initialTargetId);
    } else if (peers.length === 1) {
      setTargetId(peers[0].peerId);
    } else {
      setTargetId(SEND_ALL_TARGET_ID);
    }
  }, [open, initialTargetId, peers]);

  if (!open) return null;

  const detectedUrl = extractFirstHttpUrl(text);

  const handlePasteFromSystem = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setText(clip);
        setPasteHint(null);
      } else {
        setPasteHint('Clipboard is empty.');
      }
    } catch {
      setPasteHint('Clipboard permission blocked — paste manually below.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || peers.length === 0) return;
    onSend(trimmed, targetId);
    setText('');
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[68] flex items-end sm:items-center justify-center bg-black/58 backdrop-blur-md p-3 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send clipboard or link"
        data-testid="clipboard-send-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md animate-sheet-up rounded-[28px] overflow-hidden border border-slate-900/12 dark:border-white/18 bg-[rgba(255,255,255,0.95)] dark:bg-[rgba(16,20,32,0.94)] shadow-2xl p-5"
      >
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white leading-tight">
              Clipboard / Link
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Instant encrypted send over WebRTC
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clipboard sender"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {peers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {peers.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setTargetId(SEND_ALL_TARGET_ID)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    targetId === SEND_ALL_TARGET_ID
                      ? 'bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950'
                      : 'bg-slate-900/8 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  All Devices
                </button>
              )}
              {peers.map((peer) => (
                <button
                  key={peer.peerId}
                  type="button"
                  onClick={() => setTargetId(peer.peerId)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                    targetId === peer.peerId
                      ? 'bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950'
                      : 'bg-slate-900/8 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {peer.displayName}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="clipboard-send-textarea"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Text, OTP, or URL
              </label>
              <button
                type="button"
                onClick={() => void handlePasteFromSystem()}
                className="text-[11px] font-semibold text-blue-600 dark:text-sky-300 inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span>Paste</span>
              </button>
            </div>
            <textarea
              id="clipboard-send-textarea"
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste a link, OTP code, or snippet…"
              maxLength={8000}
              autoFocus
              className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400 resize-none"
            />
            {pasteHint && (
              <p className="text-[11px] text-amber-600 dark:text-amber-300">{pasteHint}</p>
            )}
            {detectedUrl && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
                Link detected — receiver gets 1-tap Open Link button
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!text.trim() || peers.length === 0}
            className="liquid-press w-full min-h-[44px] rounded-full text-sm font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {targetId === SEND_ALL_TARGET_ID
                ? 'Send to All'
                : `Send to ${peers.find((p) => p.peerId === targetId)?.displayName ?? 'Device'}`}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
