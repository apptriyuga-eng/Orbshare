import {
  File as FileIcon,
  FileText,
  Film,
  Link2,
  Plus,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, DragEvent as ReactDragEvent } from 'react';
import { formatBytes, isSafeHttpUrl } from '../shared/protocol';
import type { ActiveTransfer, ConnectedPeer, ShelfItem } from '../types/app';
import { SEND_ALL_TARGET_ID } from './OrbitalStage';

interface QuickShelfDrawerProps {
  open: boolean;
  items: ShelfItem[];
  peers: ConnectedPeer[];
  transfers: ActiveTransfer[];
  draggingItemId: string | null;
  selectedForSendId: string | null;
  noteComposerRequested: boolean;
  onConsumeNoteRequest: () => void;
  onClose: () => void;
  onAddFiles: (files: FileList | File[]) => void;
  onAddNote: (text: string) => void;
  onRemoveItem: (id: string) => void;
  onStartCardDrag: (item: ShelfItem, e: ReactPointerEvent<HTMLDivElement>) => void;
  onSelectForSend: (id: string | null) => void;
  onSendItemToTarget: (item: ShelfItem, targetId: string) => void;
  onPreviewItem: (item: ShelfItem) => void;
}

export function QuickShelfDrawer({
  open,
  items,
  peers,
  transfers,
  draggingItemId,
  selectedForSendId,
  noteComposerRequested,
  onConsumeNoteRequest,
  onClose,
  onAddFiles,
  onAddNote,
  onRemoveItem,
  onStartCardDrag,
  onSelectForSend,
  onSendItemToTarget,
  onPreviewItem,
}: QuickShelfDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [isDesktopFileOver, setIsDesktopFileOver] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const swipeStartYRef = useRef<number | null>(null);
  const swipeOffsetRef = useRef(0);

  const showNoteForm = noteOpen || noteComposerRequested;

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, label')) return;
    swipeStartYRef.current = e.clientY;
    swipeOffsetRef.current = 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleHeaderPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - swipeStartYRef.current);
    swipeOffsetRef.current = delta;
    setDragOffsetY(delta);
  };

  const handleHeaderPointerEnd = () => {
    if (swipeStartYRef.current === null) return;
    const finalOffset = swipeOffsetRef.current;
    swipeStartYRef.current = null;
    swipeOffsetRef.current = 0;
    setDragOffsetY(0);
    if (finalOffset > 68) onClose();
  };

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed) return;
    onAddNote(trimmed);
    setNoteText('');
    setNoteOpen(false);
    onConsumeNoteRequest();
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

  const getItemTransfer = (fileId: string): ActiveTransfer | undefined =>
    transfers.find(
      (t) =>
        t.fileId === fileId &&
        t.direction === 'send' &&
        (t.status === 'transferring' || t.status === 'awaiting')
    );

  const photoItems = items.filter(
    (item) => item.itemKind === 'file' && item.mimeType.startsWith('image/') && Boolean(item.previewUrl)
  );
  const otherItems = items.filter(
    (item) => !(item.itemKind === 'file' && item.mimeType.startsWith('image/') && Boolean(item.previewUrl))
  );

  if (!open) return null;

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="quick-shelf-backdrop"
        onClick={onClose}
        className={`fixed inset-0 z-50 transition-opacity duration-200 ${
          draggingItemId
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
        }}
      />

      <section
        aria-label="Quick Shelf"
        data-testid="quick-shelf-drawer"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        style={{
          transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined,
          transition: dragOffsetY > 0 ? 'none' : 'transform 260ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 200ms ease',
        }}
        className={`fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[540px] bottom-[88px] z-[51] max-h-[52vh] flex flex-col animate-sheet-up rounded-[30px] overflow-hidden border border-slate-900/12 dark:border-white/18 bg-[rgba(255,255,255,0.94)] dark:bg-[rgba(16,20,32,0.92)] backdrop-blur-2xl shadow-[0_24px_64px_-12px_rgba(0,0,0,0.72),inset_0_1px_1px_rgba(255,255,255,0.34)] ${
          draggingItemId ? 'opacity-25 pointer-events-none' : 'opacity-100'
        } ${isDesktopFileOver ? 'ring-2 ring-sky-400' : ''}`}
      >
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerEnd}
          onPointerCancel={handleHeaderPointerEnd}
          style={{ touchAction: 'none' }}
          className="px-4 pt-2.5 pb-2.5 border-b border-slate-900/[0.08] dark:border-white/[0.1] shrink-0 select-none cursor-grab active:cursor-grabbing"
        >
          <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/30 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                Quick Shelf
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                Drag onto an orb
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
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
                onClick={() => {
                  if (showNoteForm) {
                    setNoteOpen(false);
                    onConsumeNoteRequest();
                  } else {
                    setNoteOpen(true);
                  }
                }}
                className="liquid-press h-8 px-2.5 rounded-full text-xs font-medium bg-slate-900/8 dark:bg-white/10 text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Note</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="liquid-press h-8 px-2.5 rounded-full text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick shelf"
                className="liquid-press h-8 w-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
          {showNoteForm && (
            <form onSubmit={handleNoteSubmit} className="flex gap-2">
              <label htmlFor="orbit-note-input" className="sr-only">
                Quick text or link note
              </label>
              <input
                id="orbit-note-input"
                type="text"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Paste a link or write a note…"
                maxLength={2000}
                autoFocus
                className="liquid-input flex-1 min-h-[38px] px-3.5 rounded-full text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <button
                type="submit"
                disabled={!noteText.trim()}
                className="liquid-press min-h-[38px] px-3.5 rounded-full text-xs font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-40 cursor-pointer"
              >
                Save
              </button>
            </form>
          )}

          {items.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-5 px-4 rounded-2xl border border-dashed border-slate-400/45 dark:border-white/20 bg-white/30 dark:bg-white/[0.03] hover:bg-white/45 dark:hover:bg-white/[0.06] transition-colors flex items-center justify-center gap-3 text-left cursor-pointer"
            >
              <Upload className="w-4 h-4 text-blue-600 dark:text-sky-300 shrink-0" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Add photos or files to stage for Bubble Drop
              </span>
            </button>
          ) : (
            <>
              {photoItems.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-start">
                  {photoItems.map((item) => {
                    const isDragging = draggingItemId === item.id;
                    const activeTransfer = getItemTransfer(item.id);
                    const isSendMenuOpen = selectedForSendId === item.id;

                    return (
                      <div
                        key={item.id}
                        data-testid={`shelf-card-${item.id}`}
                        onPointerDown={(e) => onStartCardDrag(item, e)}
                        onClick={(e) => {
                          if ((e.target as HTMLElement | null)?.closest('[data-no-drag="true"]')) return;
                          onPreviewItem(item);
                        }}
                        style={{ touchAction: 'none' }}
                        className={`group relative rounded-2xl overflow-hidden border border-white/45 dark:border-white/15 select-none transition-transform duration-150 ${
                          isDragging ? 'opacity-20 scale-95' : 'cursor-pointer active:scale-[0.98]'
                        }`}
                      >
                        <div className="relative aspect-square w-full overflow-hidden bg-slate-900/10 dark:bg-white/5">
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover pointer-events-none"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none" />

                          <div
                            className="absolute top-1.5 right-1.5 flex items-center gap-1"
                            data-no-drag="true"
                          >
                            {peers.length > 0 && (
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onSelectForSend(isSendMenuOpen ? null : item.id)}
                                aria-label={`Send ${item.name}`}
                                className="w-7 h-7 flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white hover:bg-blue-600 cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => onRemoveItem(item.id)}
                              aria-label={`Remove ${item.name}`}
                              className="w-7 h-7 flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white/90 hover:bg-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="absolute inset-x-2 bottom-1.5 pointer-events-none">
                            <p className="text-[11px] font-medium text-white truncate leading-tight">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-white/75 tabular-nums">
                              {formatBytes(item.size)}
                            </p>
                          </div>

                          {activeTransfer && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                              <div
                                className="h-full bg-sky-300 transition-all duration-150"
                                style={{ width: `${Math.max(5, Math.round(activeTransfer.progress * 100))}%` }}
                              />
                            </div>
                          )}
                        </div>

                        {isSendMenuOpen && peers.length > 0 && (
                          <div
                            data-no-drag="true"
                            onPointerDown={(e) => e.stopPropagation()}
                            className="p-1.5 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md flex flex-wrap gap-1"
                          >
                            {peers.length >= 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSendItemToTarget(item, SEND_ALL_TARGET_ID);
                                  onSelectForSend(null);
                                  onClose();
                                }}
                                className="px-2 py-1 rounded-full text-[10px] font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 cursor-pointer"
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
                                  onClose();
                                }}
                                className="px-2 py-1 rounded-full text-[10px] font-medium bg-slate-900/10 dark:bg-white/10 text-slate-900 dark:text-white cursor-pointer"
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

              {otherItems.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {otherItems.map((item) => {
                    const isDragging = draggingItemId === item.id;
                    const isVideo = item.itemKind === 'file' && item.mimeType.startsWith('video/');
                    const isLink =
                      item.itemKind === 'note' && item.noteText ? isSafeHttpUrl(item.noteText) : false;
                    const isSendMenuOpen = selectedForSendId === item.id;

                    return (
                      <div
                        key={item.id}
                        data-testid={`shelf-card-${item.id}`}
                        onPointerDown={(e) => onStartCardDrag(item, e)}
                        onClick={(e) => {
                          if ((e.target as HTMLElement | null)?.closest('[data-no-drag="true"]')) return;
                          onPreviewItem(item);
                        }}
                        style={{ touchAction: 'none' }}
                        className={`rounded-2xl bg-white/55 dark:bg-white/[0.06] border border-white/50 dark:border-white/12 select-none overflow-hidden transition-transform ${
                          isDragging ? 'opacity-20 scale-95' : 'cursor-pointer active:scale-[0.98]'
                        }`}
                      >
                        <div className="px-3 py-2 flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-blue-600/12 dark:bg-sky-400/15 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                            {item.itemKind === 'note' ? (
                              isLink ? <Link2 className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />
                            ) : isVideo ? (
                              <Film className="w-3.5 h-3.5" />
                            ) : (
                              <FileIcon className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-slate-600 dark:text-slate-300 truncate tabular-nums">
                              {item.itemKind === 'note' ? item.noteText : formatBytes(item.size)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                            {peers.length > 0 && (
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onSelectForSend(isSendMenuOpen ? null : item.id)}
                                aria-label={`Send ${item.name}`}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-blue-600 dark:text-sky-300 hover:bg-blue-500/15 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => onRemoveItem(item.id)}
                              aria-label={`Remove ${item.name}`}
                              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isSendMenuOpen && peers.length > 0 && (
                          <div
                            data-no-drag="true"
                            onPointerDown={(e) => e.stopPropagation()}
                            className="px-3 py-1.5 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap gap-1"
                          >
                            {peers.length >= 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSendItemToTarget(item, SEND_ALL_TARGET_ID);
                                  onSelectForSend(null);
                                  onClose();
                                }}
                                className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-blue-600 dark:bg-sky-400 text-white dark:text-slate-950 cursor-pointer"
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
                                  onClose();
                                }}
                                className="px-2.5 py-1 rounded-full text-[10px] font-medium bg-slate-900/10 dark:bg-white/10 text-slate-900 dark:text-white cursor-pointer"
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
            </>
          )}
        </div>
      </section>
    </>
  );
}
