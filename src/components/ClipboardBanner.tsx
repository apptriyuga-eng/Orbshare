import { Check, ClipboardPaste, Copy, ExternalLink, Send, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { extractFirstHttpUrl } from '../lib/mediaPreview';
import { safeCopyToClipboard, safeReadFromClipboard } from '../lib/thumbnails';
import { ModalPortal } from './ModalPortal';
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
    const ok = await safeCopyToClipboard(item.text);
    if (ok) {
      setCopied(true);
      onCopied();
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="incoming-clipboard-banner"
      className="fixed top-[calc(env(safe-area-inset-top)+62px)] inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-[66] animate-pill-morph"
    >
      <div className="rounded-3xl p-3.5 border border-black/[0.10] dark:border-white/[0.16] bg-[#FFFFFF]/95 dark:bg-[#0A0A0A]/95 backdrop-blur-2xl shadow-2xl flex flex-col gap-2.5">
        <div className="flex items-start gap-2.5">
          <span className="w-9 h-9 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0">
            <ClipboardPaste className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-[#666666] dark:text-[#8A8A8A] leading-tight">
              Clipboard from {item.senderName}
            </p>
            <p className="text-xs sm:text-[13px] text-[#000000] dark:text-[#FFFFFF] mt-0.5 break-words line-clamp-3 font-medium">
              {item.text}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss clipboard banner"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="liquid-press flex-1 min-h-[44px] px-3.5 rounded-full text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied!' : 'Copy'}</span>
          </button>

          {detectedUrl && (
            <a
              href={detectedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="liquid-press flex-1 min-h-[44px] px-3.5 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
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
    const { text: clip, ok } = await safeReadFromClipboard();
    if (!ok) {
      setPasteHint('Allow clipboard paste or paste manually below.');
      return;
    }
    if (clip) {
      setText(clip);
      setPasteHint(null);
    } else {
      setPasteHint('Clipboard is empty.');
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
    <ModalPortal
      open={open}
      onClose={onClose}
      ariaLabel="Send clipboard or link"
      zIndexClass="z-[80]"
      align="bottom-sm-center"
      testId="clipboard-send-modal"
      backdropClassName="bg-black/62 backdrop-blur-md p-3 sm:p-4"
      contentClassName="w-full max-w-md animate-sheet-up rounded-[28px] overflow-hidden border border-black/[0.10] dark:border-white/[0.16] bg-[#FFFFFF]/95 dark:bg-[#0A0A0A]/95 backdrop-blur-2xl shadow-2xl p-5"
    >
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#000000] dark:text-[#FFFFFF] leading-tight">
              Clipboard / Link
            </h2>
            <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] mt-0.5">
              Private &amp; Protected · Direct Transfer
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clipboard sender"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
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
                      ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                      : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF]'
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
                      ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                      : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF]'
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
                className="text-xs font-medium text-[#000000] dark:text-[#FFFFFF]"
              >
                Text, OTP, or URL
              </label>
              <button
                type="button"
                onClick={() => void handlePasteFromSystem()}
                className="text-[11px] font-semibold text-[#000000] dark:text-[#FFFFFF] inline-flex items-center gap-1 hover:underline cursor-pointer"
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
              data-autofocus="true"
              className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#666666] dark:placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30 resize-none"
            />
            {pasteHint && (
              <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A]">{pasteHint}</p>
            )}
            {detectedUrl && (
              <p className="text-[11px] text-[#000000] dark:text-[#FFFFFF] truncate">
                Link detected — receiver gets 1-tap Open Link button
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!text.trim() || peers.length === 0}
            className="liquid-press w-full min-h-[44px] rounded-full text-sm font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {targetId === SEND_ALL_TARGET_ID
                ? 'Send to All'
                : `Send to ${peers.find((p) => p.peerId === targetId)?.displayName ?? 'Device'}`}
            </span>
          </button>
        </form>
    </ModalPortal>
  );
}
