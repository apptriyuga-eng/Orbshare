import {
  ClipboardPaste,
  File as FileIcon,
  Lock,
  MessageSquare,
  Mic,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatExtensionBadge, tokenizeLinks } from '../lib/mediaPreview';
import { formatBytes } from '../shared/protocol';
import type { PreviewTarget, RoomChatMessage } from '../types/app';

interface RoomChatSheetProps {
  open: boolean;
  messages: RoomChatMessage[];
  peerCount: number;
  onClose: () => void;
  onSendMessage: (text: string) => void;
  onOpenClipboardSender: () => void;
  onPreviewAttachment: (target: PreviewTarget) => void;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function RoomChatSheet({
  open,
  messages,
  peerCount,
  onClose,
  onSendMessage,
  onOpenClipboardSender,
  onPreviewAttachment,
}: RoomChatSheetProps) {
  const [draft, setDraft] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages.length]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft('');
  };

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
        aria-label="Room Chat"
        data-testid="room-chat-sheet"
        className="fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[480px] bottom-[88px] z-[51] h-[min(62vh,520px)] flex flex-col animate-sheet-up rounded-[30px] overflow-hidden border border-black/[0.10] dark:border-white/[0.16] bg-[#FFFFFF]/95 dark:bg-[#0A0A0A]/95 backdrop-blur-2xl shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-black/[0.08] dark:border-white/[0.10] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#000000] dark:text-[#FFFFFF] leading-tight flex items-center gap-1.5">
              <span>Room Chat</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#666666] dark:text-[#8A8A8A]">
                <Lock className="w-2.5 h-2.5" />
                <span>Temporary</span>
              </span>
            </h2>
            <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] truncate">
              Direct Transfer · Clears when room closes
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenClipboardSender}
              aria-label="Send clipboard or link"
              title="Send clipboard or link"
              className="liquid-press min-h-[40px] px-3 rounded-full text-[11px] font-medium bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Clip</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close room chat"
              className="liquid-press h-10 w-10 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8">
              <div className="w-12 h-12 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center mb-3">
                <MessageSquare className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF]">
                No messages yet
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const tokens = tokenizeLinks(msg.text);
              const att = msg.attachment;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5 px-1">
                    <span className="text-[10px] font-medium text-[#666666] dark:text-[#8A8A8A]">
                      {msg.isSelf ? 'You' : msg.senderName}
                    </span>
                    <span className="text-[9px] text-[#666666] dark:text-[#8A8A8A] tabular-nums">
                      {formatClock(msg.sentAt)}
                    </span>
                  </div>

                  <div
                    className={`max-w-[84%] rounded-2xl px-3 py-2 text-xs sm:text-[13px] leading-relaxed ${
                      msg.isSelf
                        ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] rounded-br-sm'
                        : 'bg-[#F5F5F5] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] rounded-bl-sm'
                    }`}
                  >
                    {msg.text && (
                      <p className="whitespace-pre-wrap break-words">
                        {tokens.map((tok, i) =>
                          tok.type === 'url' ? (
                            <a
                              key={i}
                              href={tok.value}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline underline-offset-2 break-all font-semibold"
                            >
                              {tok.value}
                            </a>
                          ) : (
                            <span key={i}>{tok.value}</span>
                          )
                        )}
                      </p>
                    )}

                    {att && (
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewAttachment({
                            id: att.fileId,
                            name: att.name,
                            size: att.size,
                            mimeType: att.mimeType,
                            itemKind: 'file',
                            blob: att.blob,
                            url: att.previewUrl ?? att.thumbBase64,
                            peerName: msg.isSelf ? 'You' : msg.senderName,
                          })
                        }
                        className={`mt-1.5 w-full text-left rounded-xl p-2 flex items-center gap-2.5 transition-opacity hover:opacity-90 cursor-pointer ${
                          msg.isSelf
                            ? 'bg-white/15 dark:bg-black/10'
                            : 'bg-black/[0.06] dark:bg-white/[0.08]'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-black/15 flex items-center justify-center shrink-0">
                          {att.thumbBase64 || att.previewUrl ? (
                            <img
                              src={att.previewUrl ?? att.thumbBase64}
                              alt={att.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <FileIcon className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold truncate">{att.name}</p>
                          <p className="text-[10px] opacity-80 tabular-nums">
                            {formatExtensionBadge(att.name, att.mimeType)} · {formatBytes(att.size)} · Tap to preview
                          </p>
                        </div>
                      </button>
                    )}
                    {msg.voiceClip && (
                      <div
                        data-testid={`chat-voice-clip-${msg.voiceClip.id}`}
                        className={`mt-1 w-[236px] max-w-full rounded-xl p-2 flex flex-col gap-1.5 overflow-hidden ${
                          msg.isSelf
                            ? 'bg-white/15 dark:bg-black/10'
                            : 'bg-black/[0.06] dark:bg-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold opacity-90 tabular-nums">
                          <Mic className="w-3 h-3 shrink-0" />
                          <span>Voice clip</span>
                          <span className="opacity-70">
                            · {(Math.max(100, msg.voiceClip.durationMs) / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <audio
                          controls
                          preload="metadata"
                          src={msg.voiceClip.url}
                          className="w-full max-w-full h-8 block"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3 border-t border-black/[0.08] dark:border-white/[0.10] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            aria-label="Message room"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={peerCount === 0 ? 'Waiting for devices to join…' : 'Message room…'}
            maxLength={4000}
            className="liquid-input flex-1 min-h-[40px] px-3.5 rounded-full text-xs sm:text-sm text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#666666] dark:placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="liquid-press w-11 h-11 rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </>
  );
}
