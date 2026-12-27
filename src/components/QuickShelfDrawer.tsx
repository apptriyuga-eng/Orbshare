import {
  Check,
  CheckSquare,
  Copy,
  File as FileIcon,
  FileText,
  Film,
  Link2,
  Music,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  countShelfCategories,
  filterShelfItems,
  getShelfItemBadge,
  type ShelfFilter,
} from '../lib/shelfHelpers';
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
  onRemoveItems: (ids: string[]) => void;
  onClearAll: () => void;
  onStartCardDrag: (item: ShelfItem, e: ReactPointerEvent<HTMLDivElement>) => void;
  onSelectForSend: (id: string | null) => void;
  onSendItemToTarget: (item: ShelfItem, targetId: string) => void;
  onSendBatchToTarget: (items: ShelfItem[], targetId: string) => void;
  onPreviewItem: (item: ShelfItem) => void;
  onCopiedNote?: () => void;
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
  onRemoveItems,
  onClearAll,
  onStartCardDrag,
  onSelectForSend,
  onSendItemToTarget,
  onSendBatchToTarget,
  onPreviewItem,
  onCopiedNote,
}: QuickShelfDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [isDesktopFileOver, setIsDesktopFileOver] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const swipeStartYRef = useRef<number | null>(null);
  const swipeOffsetRef = useRef(0);

  const [activeFilter, setActiveFilter] = useState<ShelfFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmClear, setConfirmClear] = useState(false);
  const [batchSendMenuOpen, setBatchSendMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const confirmClearTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const showNoteForm = noteOpen || noteComposerRequested;

  useEffect(() => {
    // Keep selectedIds synced with remaining items
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const alive = new Set(items.map((i) => i.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (alive.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
    if (items.length === 0) {
      setSelectMode(false);
      setBatchSendMenuOpen(false);
      setConfirmClear(false);
      setActiveFilter('all');
      setSearchQuery('');
    }
  }, [items]);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      setBatchSendMenuOpen(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (confirmClearTimerRef.current !== null) window.clearTimeout(confirmClearTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const counts = useMemo(() => countShelfCategories(items), [items]);

  const filteredItems = useMemo(
    () => filterShelfItems(items, activeFilter, searchQuery),
    [items, activeFilter, searchQuery]
  );

  const photoItems = useMemo(
    () =>
      filteredItems.filter(
        (item) => item.itemKind === 'file' && item.mimeType.startsWith('image/') && Boolean(item.previewUrl)
      ),
    [filteredItems]
  );

  const otherItems = useMemo(
    () =>
      filteredItems.filter(
        (item) => !(item.itemKind === 'file' && item.mimeType.startsWith('image/') && Boolean(item.previewUrl))
      ),
    [filteredItems]
  );

  const totalBytes = useMemo(
    () => items.reduce((acc, item) => acc + (Number.isFinite(item.size) ? item.size : 0), 0),
    [items]
  );

  const selectedItemsList = useMemo(
    () => items.filter((i) => selectedIds.has(i.id)),
    [items, selectedIds]
  );

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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

  const handleClearTap = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmClearTimerRef.current !== null) window.clearTimeout(confirmClearTimerRef.current);
      confirmClearTimerRef.current = window.setTimeout(() => {
        setConfirmClear(false);
      }, 2800);
      return;
    }
    setConfirmClear(false);
    if (confirmClearTimerRef.current !== null) window.clearTimeout(confirmClearTimerRef.current);
    onClearAll();
  };

  const handleCopyNote = async (item: ShelfItem) => {
    if (!item.noteText) return;
    try {
      await navigator.clipboard.writeText(item.noteText);
      setCopiedId(item.id);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 1500);
      onCopiedNote?.();
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTriggerBatchSend = (targetId: string) => {
    const batch = selectMode ? selectedItemsList : filteredItems;
    if (batch.length === 0) return;
    onSendBatchToTarget(batch, targetId);
    setBatchSendMenuOpen(false);
    setSelectMode(false);
    setSelectedIds(new Set());
    onClose();
  };

  const getItemTransfer = (fileId: string): ActiveTransfer | undefined =>
    transfers.find(
      (t) =>
        t.fileId === fileId &&
        t.direction === 'send' &&
        (t.status === 'transferring' || t.status === 'awaiting')
    );

  const filterTabs: Array<{ id: ShelfFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'photo', label: 'Photos', count: counts.photo },
    { id: 'file', label: 'Files', count: counts.file },
    { id: 'note', label: 'Notes', count: counts.note },
  ];

  const batchCount = selectMode ? selectedItemsList.length : filteredItems.length;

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
          transition:
            dragOffsetY > 0
              ? 'none'
              : 'transform 260ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 200ms ease',
        }}
        className={`fixed inset-x-2.5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[560px] bottom-3 sm:bottom-[88px] z-[51] max-h-[82dvh] sm:max-h-[72dvh] flex flex-col animate-sheet-up rounded-[28px] sm:rounded-[30px] overflow-hidden border border-black/[0.10] dark:border-white/[0.16] bg-[#FFFFFF]/95 dark:bg-[#0A0A0A]/95 backdrop-blur-2xl shadow-2xl ${
          draggingItemId ? 'opacity-25' : 'opacity-100'
        } ${isDesktopFileOver ? 'ring-2 ring-black/40 dark:ring-white/45' : ''}`}
      >
        {/* Drag-to-close Header */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerEnd}
          onPointerCancel={handleHeaderPointerEnd}
          style={{ touchAction: 'none' }}
          className="px-4 pt-2.5 pb-2.5 border-b border-black/[0.08] dark:border-white/[0.10] shrink-0 select-none cursor-grab active:cursor-grabbing"
        >
          <div className="w-10 h-1.5 rounded-full bg-black/20 dark:bg-white/25 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#000000] dark:text-[#FFFFFF] leading-tight">
                  Quick Shelf
                </h2>
                {items.length > 0 && (
                  <span
                    data-testid="shelf-item-count"
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums bg-black/[0.08] dark:bg-white/[0.12] text-[#000000] dark:text-[#FFFFFF]"
                  >
                    {items.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] truncate tabular-nums">
                {items.length === 0
                  ? 'Saved automatically across refreshes'
                  : `${formatBytes(totalBytes)} · Hold to drag · Scroll to browse`}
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
                className="liquid-press h-9 px-3 rounded-full text-xs font-medium bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Note</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="liquid-press h-9 px-3.5 rounded-full text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick shelf"
                className="liquid-press h-9 w-9 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Filter, Search & Bulk Actions */}
        {items.length > 0 && (
          <div className="px-3.5 pt-2.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 space-y-2">
            {items.length >= 4 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#666666] dark:text-[#8A8A8A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  data-testid="shelf-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files or notes…"
                  className="liquid-input w-full h-9 pl-8 pr-8 rounded-full text-xs text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#666666] dark:placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="w-7 h-7 rounded-full flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                {filterTabs.map((tab) => {
                  if (tab.id !== 'all' && tab.count === 0) return null;
                  const active = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`shelf-filter-${tab.id}`}
                      onClick={() => setActiveFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                          : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#555555] dark:text-[#A0A0A0] hover:bg-black/[0.09] dark:hover:bg-white/[0.12]'
                      }`}
                    >
                      {tab.label}
                      <span className="ml-1 opacity-70 tabular-nums">{tab.count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {items.length >= 2 && (
                  <button
                    type="button"
                    data-testid="shelf-select-mode-btn"
                    onClick={() => {
                      setSelectMode((prev) => !prev);
                      setSelectedIds(new Set());
                      setBatchSendMenuOpen(false);
                    }}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                      selectMode
                        ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                        : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#000000] dark:text-[#FFFFFF]'
                    }`}
                  >
                    <CheckSquare className="w-3 h-3" />
                    <span>{selectMode ? 'Done' : 'Select'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="shelf-clear-all-btn"
                  onClick={handleClearTap}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    confirmClear
                      ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000]'
                      : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#666666] dark:text-[#A0A0A0] hover:text-[#000000] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {confirmClear ? 'Clear all?' : 'Clear'}
                </button>
              </div>
            </div>

            {/* Bulk Send / Delete Action Bar */}
            {(selectMode || (peers.length > 0 && filteredItems.length >= 2)) && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  {selectMode && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedItemsList.length === filteredItems.length) {
                          setSelectedIds(new Set());
                        } else {
                          setSelectedIds(new Set(filteredItems.map((i) => i.id)));
                        }
                      }}
                      className="text-[11px] font-medium text-[#666666] dark:text-[#A0A0A0] hover:text-[#000000] dark:hover:text-[#FFFFFF] underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      {selectedItemsList.length === filteredItems.length && filteredItems.length > 0
                        ? 'Unselect all'
                        : 'Select all'}
                    </button>
                  )}
                  <span className="text-[11px] text-[#666666] dark:text-[#8A8A8A] truncate tabular-nums">
                    {selectMode
                      ? `${selectedItemsList.length} selected`
                      : `${filteredItems.length} ready`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {selectMode && selectedItemsList.length > 0 && (
                    <button
                      type="button"
                      data-testid="shelf-delete-selected-btn"
                      onClick={() => {
                        onRemoveItems(selectedItemsList.map((i) => i.id));
                        setSelectedIds(new Set());
                        setSelectMode(false);
                      }}
                      className="h-7 px-2.5 rounded-full text-[11px] font-medium bg-black/[0.08] dark:bg-white/[0.12] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  )}
                  {peers.length > 0 && batchCount > 0 && (
                    <button
                      type="button"
                      data-testid="shelf-batch-send-btn"
                      onClick={() => {
                        if (peers.length === 1) {
                          handleTriggerBatchSend(peers[0].peerId);
                        } else {
                          setBatchSendMenuOpen((prev) => !prev);
                        }
                      }}
                      className="h-7 px-3 rounded-full text-[11px] font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3 h-3" />
                      <span>
                        {selectMode ? `Send ${batchCount}` : `Send All (${batchCount})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {batchSendMenuOpen && peers.length >= 2 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleTriggerBatchSend(SEND_ALL_TARGET_ID)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
                >
                  Everyone
                </button>
                {peers.map((peer) => (
                  <button
                    key={peer.peerId}
                    type="button"
                    onClick={() => handleTriggerBatchSend(peer.peerId)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-black/[0.07] dark:bg-white/[0.12] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
                  >
                    {peer.displayName}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Native Smooth Scroll Container (pan-y so touch scrolling works everywhere) */}
        <div
          data-testid="shelf-scroll-area"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3 pb-[calc(env(safe-area-inset-bottom)+48px)] sm:pb-12 space-y-3"
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
        >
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
                className="liquid-input flex-1 min-h-[38px] px-3.5 rounded-full text-xs text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#666666] dark:placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30"
              />
              <button
                type="submit"
                disabled={!noteText.trim()}
                className="liquid-press min-h-[38px] px-3.5 rounded-full text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] disabled:opacity-40 cursor-pointer"
              >
                Save
              </button>
            </form>
          )}

          {items.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-8 px-4 rounded-2xl border border-dashed border-black/20 dark:border-white/20 bg-black/[0.03] dark:bg-white/[0.03] hover:bg-black/[0.06] dark:hover:bg-white/[0.06] transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
            >
              <Upload className="w-5 h-5 text-[#000000] dark:text-[#FFFFFF]" />
              <span className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF]">
                Add photos or files to your Shelf
              </span>
              <span className="text-[11px] text-[#666666] dark:text-[#8A8A8A]">
                Items stay saved even if you refresh
              </span>
            </button>
          ) : filteredItems.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-[#666666] dark:text-[#8A8A8A]">
                No items match this filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('all');
                  setSearchQuery('');
                }}
                className="px-3 py-1.5 rounded-full text-xs font-medium bg-black/[0.07] dark:bg-white/[0.12] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
              >
                Show all items
              </button>
            </div>
          ) : (
            <>
              {photoItems.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-start">
                  {photoItems.map((item) => {
                    const isDragging = draggingItemId === item.id;
                    const activeTransfer = getItemTransfer(item.id);
                    const isSendMenuOpen = selectedForSendId === item.id;
                    const isSelected = selectedIds.has(item.id);
                    const badge = getShelfItemBadge(item);

                    return (
                      <div
                        key={item.id}
                        data-testid={`shelf-card-${item.id}`}
                        onPointerDown={(e) => {
                          if (selectMode) return;
                          onStartCardDrag(item, e);
                        }}
                        onClick={(e) => {
                          if ((e.target as HTMLElement | null)?.closest('[data-no-drag="true"]')) return;
                          if (selectMode) {
                            toggleSelectId(item.id);
                            return;
                          }
                          onPreviewItem(item);
                        }}
                        style={{ touchAction: 'pan-y' }}
                        className={`group relative rounded-2xl overflow-hidden border select-none transition-transform duration-150 ${
                          isSelected
                            ? 'border-[#000000] dark:border-[#FFFFFF] ring-2 ring-[#000000] dark:ring-[#FFFFFF]'
                            : 'border-black/[0.10] dark:border-white/[0.16]'
                        } ${isDragging ? 'opacity-25 scale-95' : 'cursor-pointer active:scale-[0.98]'}`}
                      >
                        <div className="relative aspect-square w-full overflow-hidden bg-black/[0.05] dark:bg-white/[0.06]">
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            draggable={false}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover pointer-events-none"
                          />
                          {/* Crisp dark bottom scrim so white text stays legible over bright screenshots */}
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none" />

                          {/* Top-left format badge or selection checkbox */}
                          <div className="absolute top-2 left-2 pointer-events-none">
                            {selectMode ? (
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center border transition-colors ${
                                  isSelected
                                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                                    : 'bg-black/55 border-white/60 text-transparent'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold tracking-wide bg-black/65 border border-white/15 text-white">
                                {badge}
                              </span>
                            )}
                          </div>

                          {!selectMode && (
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
                                  className="w-8 h-8 flex items-center justify-center rounded-full bg-black/65 border border-white/15 backdrop-blur-md text-[#FFFFFF] hover:bg-[#000000] cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onRemoveItem(item.id)}
                                aria-label={`Remove ${item.name}`}
                                className="w-8 h-8 flex items-center justify-center rounded-full bg-black/65 border border-white/15 backdrop-blur-md text-white/95 hover:bg-[#000000] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          <div className="absolute inset-x-2.5 bottom-2 pointer-events-none">
                            <p className="text-[11px] font-semibold text-white truncate leading-tight">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-white/80 tabular-nums">
                              {formatBytes(item.size)}
                            </p>
                          </div>

                          {activeTransfer && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                              <div
                                className="h-full bg-[#FFFFFF] transition-all duration-150"
                                style={{
                                  width: `${Math.max(5, Math.round(activeTransfer.progress * 100))}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {isSendMenuOpen && peers.length > 0 && !selectMode && (
                          <div
                            data-no-drag="true"
                            onPointerDown={(e) => e.stopPropagation()}
                            className="p-1.5 bg-[#FFFFFF]/95 dark:bg-[#000000]/95 backdrop-blur-md flex flex-wrap gap-1 border-t border-black/[0.08] dark:border-white/[0.12]"
                          >
                            {peers.length >= 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSendItemToTarget(item, SEND_ALL_TARGET_ID);
                                  onSelectForSend(null);
                                  onClose();
                                }}
                                className="px-2 py-1 rounded-full text-[10px] font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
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
                                className="px-2 py-1 rounded-full text-[10px] font-medium bg-black/[0.06] dark:bg-white/[0.10] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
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
                    const isAudio = item.itemKind === 'file' && item.mimeType.startsWith('audio/');
                    const isLink =
                      item.itemKind === 'note' && item.noteText ? isSafeHttpUrl(item.noteText) : false;
                    const isSendMenuOpen = selectedForSendId === item.id;
                    const isSelected = selectedIds.has(item.id);
                    const badge = getShelfItemBadge(item);
                    const activeTransfer = getItemTransfer(item.id);

                    return (
                      <div
                        key={item.id}
                        data-testid={`shelf-card-${item.id}`}
                        onPointerDown={(e) => {
                          if (selectMode) return;
                          onStartCardDrag(item, e);
                        }}
                        onClick={(e) => {
                          if ((e.target as HTMLElement | null)?.closest('[data-no-drag="true"]')) return;
                          if (selectMode) {
                            toggleSelectId(item.id);
                            return;
                          }
                          onPreviewItem(item);
                        }}
                        style={{ touchAction: 'pan-y' }}
                        className={`rounded-2xl bg-[#F5F5F5] dark:bg-white/[0.05] border select-none overflow-hidden transition-transform ${
                          isSelected
                            ? 'border-[#000000] dark:border-[#FFFFFF] ring-1 ring-[#000000] dark:ring-[#FFFFFF]'
                            : 'border-black/[0.08] dark:border-white/[0.12]'
                        } ${isDragging ? 'opacity-25 scale-95' : 'cursor-pointer active:scale-[0.98]'}`}
                      >
                        <div className="px-3 py-2.5 flex items-center gap-2.5">
                          <span className="w-9 h-9 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0">
                            {selectMode ? (
                              <span
                                className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                                  isSelected
                                    ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] border-transparent'
                                    : 'border-black/35 dark:border-white/40 text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3" strokeWidth={2.8} />
                              </span>
                            ) : item.itemKind === 'note' ? (
                              isLink ? (
                                <Link2 className="w-4 h-4" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )
                            ) : isVideo ? (
                              <Film className="w-4 h-4" />
                            ) : isAudio ? (
                              <Music className="w-4 h-4" />
                            ) : (
                              <FileIcon className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF] truncate">
                                {item.name}
                              </p>
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-black/[0.07] dark:bg-white/[0.12] text-[#444444] dark:text-[#CCCCCC] shrink-0">
                                {badge}
                              </span>
                            </div>
                            <p className="text-[10.5px] text-[#666666] dark:text-[#8A8A8A] truncate tabular-nums">
                              {item.itemKind === 'note' ? item.noteText : formatBytes(item.size)}
                            </p>
                          </div>

                          {!selectMode && (
                            <div className="flex items-center gap-0.5 shrink-0" data-no-drag="true">
                              {item.itemKind === 'note' && item.noteText && (
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={() => void handleCopyNote(item)}
                                  aria-label={`Copy ${item.name}`}
                                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#666666] dark:text-[#A0A0A0] hover:text-[#000000] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
                                >
                                  {copiedId === item.id ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              {peers.length > 0 && (
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={() => onSelectForSend(isSendMenuOpen ? null : item.id)}
                                  aria-label={`Send ${item.name}`}
                                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onRemoveItem(item.id)}
                                aria-label={`Remove ${item.name}`}
                                className="w-8 h-8 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {activeTransfer && (
                          <div className="h-0.5 w-full bg-black/[0.08] dark:bg-white/[0.12]">
                            <div
                              className="h-full bg-[#000000] dark:bg-[#FFFFFF] transition-all duration-150"
                              style={{
                                width: `${Math.max(5, Math.round(activeTransfer.progress * 100))}%`,
                              }}
                            />
                          </div>
                        )}

                        {isSendMenuOpen && peers.length > 0 && !selectMode && (
                          <div
                            data-no-drag="true"
                            onPointerDown={(e) => e.stopPropagation()}
                            className="px-3 py-1.5 border-t border-black/[0.08] dark:border-white/[0.10] flex flex-wrap gap-1"
                          >
                            {peers.length >= 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSendItemToTarget(item, SEND_ALL_TARGET_ID);
                                  onSelectForSend(null);
                                  onClose();
                                }}
                                className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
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
                                className="px-2.5 py-1 rounded-full text-[10px] font-medium bg-black/[0.06] dark:bg-white/[0.10] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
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
