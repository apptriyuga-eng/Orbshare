import {
  File as FileIcon,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, DragEvent as ReactDragEvent } from 'react';
import { formatBytes, isSafeHttpUrl } from '../shared/protocol';
import type { ActiveTransfer, ConnectedPeer, ShelfItem } from '../types/app';
import { SEND_ALL_TARGET_ID } from './PeerBubbleBar';

interface ShelfSectionProps {
  items: ShelfItem[];
  peers: ConnectedPeer[];
  transfers: ActiveTransfer[];
  draggingItemId: string | null;
  selectedForSendId: string | null;
  onAddFiles: (files: FileList | File[]) => void;
  onAddNote: (text: string) => void;
  onRemoveItem: (id: string) => void;
  onStartCardDrag: (item: ShelfItem, e: ReactPointerEvent<HTMLDivElement>) => void;
  onSelectForSend: (id: string | null) => void;
  onSendItemToTarget: (item: ShelfItem, targetId: string) => void;
}

export function ShelfSection({
  items,
  peers,
  transfers,
  draggingItemId,
  selectedForSendId,
  onAddFiles,
  onAddNote,
  onRemoveItem,
  onStartCardDrag,
  onSelectForSend,
  onSendItemToTarget,
}: ShelfSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [isDesktopFileOver, setIsDesktopFileOver] = useState(false);

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed) return;
    onAddNote(trimmed);
    setNoteText('');
    setNoteOpen(false);
  };

  const handleDragOver = (e: ReactDragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setIsDesktopFileOver(true);
  };

  const handleDragLeave = (e: ReactDragEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDesktopFileOver(false);
  };

  const handleDrop = (e: ReactDragEvent<HTMLElement>) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    setIsDesktopFileOver(false);
    onAddFiles(e.dataTransfer.files);
  };

  const getItemTransfer = (fileId: string): ActiveTransfer | undefined => {
    return transfers.find(
      (t) =>
        t.fileId === fileId &&
        t.direction === 'send' &&
        (t.status === 'transferring' || t.status === 'awaiting')
    );
  };

  const photoItems = items.filter(
    (item) => item.itemKind === 'file' && item.mimeType.startsWith('image/') && Boolean(item.previewUrl)
  );
  const otherItems = items.filter(
    (item) => !(item.itemKind === 'file' && item.mimeType.startsWith('image/') && Boolean(item.previewUrl))
  );

  return (
    <section
      aria-label="My Shelf"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131D31] border transition-colors px-4 py-4 sm:px-6 sm:py-5 ${
        isDesktopFileOver
          ? 'border-[#1D5BFF] dark:border-[#38BDF8] bg-[#EBF1FF]/60 dark:bg-[#38BDF8]/10'
          : 'border-slate-200/80 dark:border-slate-800/80'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            My Shelf
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Optional staging tray — drag any card onto a peer bubble above
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => setNoteOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              noteOpen
                ? 'bg-slate-200 dark:bg-slate-700 text-[#0F172A] dark:text-white'
                : 'bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700/80'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Note</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-medium bg-[#1D5BFF] hover:bg-[#1448D6] dark:bg-[#38BDF8] dark:hover:bg-[#22D3EE] text-white dark:text-[#082F49] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.3} />
            <span>Stage Files</span>
          </button>
        </div>
      </div>

      {noteOpen && (
        <form
          onSubmit={handleNoteSubmit}
          className="mb-4 flex flex-col sm:flex-row gap-2 p-2.5 rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/80 dark:border-slate-800"
        >
          <label htmlFor="orbit-note-input" className="sr-only">
            Quick text or link note
          </label>
          <input
            id="orbit-note-input"
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Paste a link or write a quick note..."
            maxLength={2000}
            autoFocus
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D5BFF] dark:focus:ring-[#38BDF8]"
          />
          <button
            type="submit"
            disabled={!noteText.trim()}
            className="min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-medium bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add
          </button>
        </form>
      )}

      {items.length === 0 ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-7 px-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0E1626]/70 hover:border-[#1D5BFF]/60 dark:hover:border-[#38BDF8]/60 hover:bg-[#EBF1FF]/40 dark:hover:bg-[#38BDF8]/5 transition-colors flex items-center justify-center gap-3 text-left cursor-pointer"
        >
          <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200/80 dark:border-slate-700/80 text-[#1D5BFF] dark:text-[#38BDF8] shrink-0">
            <Upload className="w-4 h-4" />
          </span>
          <div>
            <span className="block text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Stage photos or files for Bubble Drop
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Or tap any peer bubble above to send directly in one step
            </span>
          </div>
        </button>
      ) : (
        <div className="space-y-3.5">
          {/* Compact 2-column grid of square photo cards on mobile (expands on desktop) */}
          {photoItems.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {photoItems.map((item) => {
                const isDragging = draggingItemId === item.id;
                const activeTransfer = getItemTransfer(item.id);
                const isSendMenuOpen = selectedForSendId === item.id;

                return (
                  <div
                    key={item.id}
                    data-testid={`shelf-card-${item.id}`}
                    onPointerDown={(e) => onStartCardDrag(item, e)}
                    style={{ touchAction: 'none' }}
                    className={`group relative rounded-2xl bg-slate-100 dark:bg-[#0E1626] border border-slate-200/80 dark:border-slate-800/90 overflow-hidden select-none transition-all duration-150 ${
                      isDragging
                        ? 'opacity-25 scale-[0.96]'
                        : 'hover:border-[#1D5BFF]/45 dark:hover:border-[#38BDF8]/45 cursor-grab active:cursor-grabbing'
                    }`}
                  >
                    <div className="relative aspect-square w-full overflow-hidden">
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        draggable={false}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover pointer-events-none"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none" />

                      {/* Compact top-right actions */}
                      <div
                        className="absolute top-2 right-2 flex items-center gap-1"
                        data-no-drag="true"
                      >
                        {peers.length > 0 && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => onSelectForSend(isSendMenuOpen ? null : item.id)}
                            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg bg-black/45 backdrop-blur-md text-white hover:bg-[#1D5BFF] dark:hover:bg-[#0EA5E9] transition-colors cursor-pointer"
                            aria-label={`Send ${item.name}`}
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onRemoveItem(item.id)}
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg bg-black/45 backdrop-blur-md text-white/90 hover:bg-rose-500 transition-colors cursor-pointer"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="absolute inset-x-2.5 bottom-2 pointer-events-none">
                        <p className="text-xs font-medium text-white truncate leading-tight">
                          {item.name}
                        </p>
                        <p className="text-[10px] text-white/80 tabular-nums mt-0.5">
                          {formatBytes(item.size)}
                        </p>
                      </div>

                      {activeTransfer && (
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25 overflow-hidden">
                          <div
                            className="h-full bg-[#38BDF8] transition-all duration-150"
                            style={{ width: `${Math.max(5, Math.round(activeTransfer.progress * 100))}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {isSendMenuOpen && peers.length > 0 && (
                      <div
                        data-no-drag="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className="p-2 bg-white dark:bg-[#131D31] border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap gap-1"
                      >
                        {peers.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              onSendItemToTarget(item, SEND_ALL_TARGET_ID);
                              onSelectForSend(null);
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] cursor-pointer"
                          >
                            All
                          </button>
                        )}
                        {peers.map((peer) => (
                          <button
                            key={peer.peerId}
                            type="button"
                            onClick={() => {
                              onSendItemToTarget(item, peer.peerId);
                              onSelectForSend(null);
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
                          >
                            {peer.displayName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Slim 1-row cards for videos, documents, and notes */}
          {otherItems.length > 0 && (
            <div className="flex flex-col gap-2">
              {otherItems.map((item) => {
                const isDragging = draggingItemId === item.id;
                const activeTransfer = getItemTransfer(item.id);
                const isVideo = item.itemKind === 'file' && item.mimeType.startsWith('video/');
                const isLink = item.itemKind === 'note' && item.noteText ? isSafeHttpUrl(item.noteText) : false;
                const isSendMenuOpen = selectedForSendId === item.id;

                return (
                  <div
                    key={item.id}
                    data-testid={`shelf-card-${item.id}`}
                    onPointerDown={(e) => onStartCardDrag(item, e)}
                    style={{ touchAction: 'none' }}
                    className={`rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/80 dark:border-slate-800/90 overflow-hidden select-none transition-all duration-150 ${
                      isDragging
                        ? 'opacity-25 scale-[0.98]'
                        : 'hover:border-[#1D5BFF]/40 dark:hover:border-[#38BDF8]/40 cursor-grab active:cursor-grabbing'
                    }`}
                  >
                    <div className="px-3.5 py-2.5 flex items-center gap-3">
                      <span className="flex items-center justify-center w-9 h-9 rounded-xl bg-white dark:bg-[#162238] border border-slate-200/70 dark:border-slate-700/70 text-[#1D5BFF] dark:text-[#38BDF8] shrink-0">
                        {item.itemKind === 'note' ? (
                          isLink ? (
                            <Link2 className="w-4 h-4" />
                          ) : (
                            <FileText className="w-4 h-4" />
                          )
                        ) : isVideo ? (
                          <Film className="w-4 h-4" />
                        ) : item.mimeType.startsWith('image/') ? (
                          <ImageIcon className="w-4 h-4" />
                        ) : (
                          <FileIcon className="w-4 h-4" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {item.itemKind === 'note'
                            ? item.noteText
                            : `${formatBytes(item.size)} · ${item.mimeType || 'File'}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                        {peers.length > 0 && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => onSelectForSend(isSendMenuOpen ? null : item.id)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#1D5BFF] dark:text-[#38BDF8] hover:bg-[#EBF1FF] dark:hover:bg-[#38BDF8]/15 transition-colors cursor-pointer"
                            aria-label={`Send ${item.name}`}
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onRemoveItem(item.id)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {activeTransfer && (
                      <div className="h-1 w-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-[#1D5BFF] dark:bg-[#38BDF8] transition-all duration-150"
                          style={{ width: `${Math.max(5, Math.round(activeTransfer.progress * 100))}%` }}
                        />
                      </div>
                    )}

                    {isSendMenuOpen && peers.length > 0 && (
                      <div
                        data-no-drag="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131D31] px-3 py-2 flex flex-wrap gap-1.5"
                      >
                        {peers.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              onSendItemToTarget(item, SEND_ALL_TARGET_ID);
                              onSelectForSend(null);
                            }}
                            className="px-3 py-1 rounded-lg text-xs font-medium bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] cursor-pointer"
                          >
                            Send to All
                          </button>
                        )}
                        {peers.map((peer) => (
                          <button
                            key={peer.peerId}
                            type="button"
                            onClick={() => {
                              onSendItemToTarget(item, peer.peerId);
                              onSelectForSend(null);
                            }}
                            className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
                          >
                            {peer.displayName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
