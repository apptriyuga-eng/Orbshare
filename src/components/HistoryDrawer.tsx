import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  File as FileIcon,
  FileText,
  LayoutGrid,
  List,
  Lock,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { StoredTransferRecord } from '../lib/indexedDb';
import { safeCopyToClipboard, triggerBlobDownload } from '../lib/thumbnails';
import { formatBytes, formatSpeed, sanitizeFileName } from '../shared/protocol';
import { ModalPortal } from './ModalPortal';

interface HistoryDrawerProps {
  open: boolean;
  records: StoredTransferRecord[];
  onClose: () => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onPreviewRecord: (record: StoredTransferRecord) => void;
}

function formatTimeAgo(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HistoryDrawer({
  open,
  records,
  onClose,
  onDelete,
  onClearAll,
  onPreviewRecord,
}: HistoryDrawerProps) {
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [filter, setFilter] = useState<'all' | 'receive' | 'send'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingClear, setPendingClear] = useState(false);
  const clearTimerRef = useRef<number | null>(null);
  const onClearAllRef = useRef(onClearAll);

  useEffect(() => {
    onClearAllRef.current = onClearAll;
  }, [onClearAll]);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
        onClearAllRef.current();
      }
    };
  }, []);

  if (!open) return null;

  const visibleRecords = pendingClear ? [] : records;
  const filtered = visibleRecords.filter((r) => (filter === 'all' ? true : r.direction === filter));

  const handleRequestClearAll = () => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }
    setPendingClear(true);
    clearTimerRef.current = window.setTimeout(() => {
      clearTimerRef.current = null;
      setPendingClear(false);
      onClearAllRef.current();
    }, 5000);
  };

  const handleUndoClearAll = () => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setPendingClear(false);
  };

  const handleDownload = (record: StoredTransferRecord) => {
    if (record.itemKind === 'note') {
      triggerBlobDownload(
        new Blob([record.noteText ?? ''], { type: 'text/plain;charset=utf-8' }),
        sanitizeFileName(`${record.name}.txt`)
      );
      return;
    }
    if (!record.blob) return;
    triggerBlobDownload(record.blob, sanitizeFileName(record.name));
  };

  const handleCopy = async (record: StoredTransferRecord) => {
    const ok = await safeCopyToClipboard(record.noteText ?? '');
    if (ok) {
      setCopiedId(record.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    }
  };

  const statusLabel = (status: StoredTransferRecord['status']) => {
    switch (status) {
      case 'completed':
        return 'Done';
      case 'cancelled':
        return 'Cancelled';
      case 'declined':
        return 'Declined';
      case 'failed':
        return 'Failed';
    }
  };

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      ariaLabel="Transfer History"
      zIndexClass="z-[80]"
      align="bottom-sm-center"
      testId="history-drawer"
      backdropClassName="bg-black/62 backdrop-blur-md"
      contentClassName="w-full sm:max-w-2xl max-h-[86vh] flex flex-col animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.10] dark:border-white/[0.16] shadow-2xl overflow-hidden"
    >
        <div className="sm:hidden w-10 h-1 rounded-full bg-black/20 dark:bg-white/25 mx-auto mt-3 shrink-0" />

        <div className="px-5 pt-4 pb-3 border-b border-black/[0.08] dark:border-white/[0.10] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
              Transfer History
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#8A8A8A] tabular-nums">
              {visibleRecords.length} {visibleRecords.length === 1 ? 'transfer' : 'transfers'} · Saved on this device
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {visibleRecords.length > 0 && (
              <button
                type="button"
                data-testid="history-clear-all-btn"
                onClick={handleRequestClearAll}
                className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-[#666666] hover:text-[#000000] dark:text-[#8A8A8A] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {pendingClear && (
          <div
            role="status"
            data-testid="history-undo-bar"
            className="mx-5 mt-3 px-4 py-2.5 rounded-2xl bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] flex items-center justify-between gap-3 shrink-0"
          >
            <span className="text-xs font-medium">History cleared</span>
            <button
              type="button"
              data-testid="history-undo-btn"
              onClick={handleUndoClearAll}
              className="min-h-[36px] px-3 rounded-full text-xs font-semibold bg-white/15 dark:bg-black/12 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          </div>
        )}

        {/* Filter & List/Grid View Toolbar */}
        <div className="px-5 py-2.5 border-b border-black/[0.08] dark:border-white/[0.10] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F5F5F5] dark:bg-[#000000]">
            {(['all', 'receive', 'send'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-[#FFFFFF] dark:bg-[#171717] text-[#000000] dark:text-[#FFFFFF] shadow-sm'
                    : 'text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'receive' ? 'Received' : 'Sent'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F5F5F5] dark:bg-[#000000]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              className={`min-h-[30px] min-w-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#FFFFFF] dark:bg-[#171717] text-[#000000] dark:text-[#FFFFFF] shadow-sm'
                  : 'text-[#666666] dark:text-[#8A8A8A]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={`min-h-[30px] min-w-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#FFFFFF] dark:bg-[#171717] text-[#000000] dark:text-[#FFFFFF] shadow-sm'
                  : 'text-[#666666] dark:text-[#8A8A8A]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF]">
                No transfers yet
              </p>
            </div>
          ) : viewMode === 'list' ? (
            <div className="divide-y divide-black/[0.08] dark:divide-white/[0.08]">
              {filtered.map((record) => {
                const canDownload = record.direction === 'receive' && record.status === 'completed' && (Boolean(record.blob) || record.itemKind === 'note');
                const isCopied = copiedId === record.id;

                return (
                  <div
                    key={record.id}
                    onClick={() => onPreviewRecord(record)}
                    className="py-3 first:pt-0 last:pb-0 flex items-center gap-3 cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04] rounded-xl px-1.5 -mx-1.5 transition-colors"
                  >
                    <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-[#F5F5F5] dark:bg-[#141414] border border-black/[0.08] dark:border-white/[0.12] flex items-center justify-center shrink-0">
                      {record.thumbBase64 ? (
                        <img
                          src={record.thumbBase64}
                          alt={record.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : record.itemKind === 'note' ? (
                        <FileText className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF]" />
                      ) : (
                        <FileIcon className="w-4 h-4 text-[#000000] dark:text-[#FFFFFF]" />
                      )}
                      <span
                        className={`absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${
                          record.direction === 'receive'
                            ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] border-white/25 dark:border-black/25'
                            : 'bg-[#FFFFFF] dark:bg-[#0A0A0A] text-[#000000] dark:text-[#FFFFFF] border-black/20 dark:border-white/25'
                        }`}
                        title={record.direction === 'receive' ? 'Received' : 'Sent'}
                      >
                        {record.direction === 'receive' ? (
                          <ArrowDownLeft className="w-2.5 h-2.5" strokeWidth={2.75} />
                        ) : (
                          <ArrowUpRight className="w-2.5 h-2.5" strokeWidth={2.75} />
                        )}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] truncate">
                        {record.name}
                      </p>
                      <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] tabular-nums mt-0.5 flex items-center gap-1 flex-wrap">
                        <span>{record.peerName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{record.itemKind === 'note' ? 'Note' : formatBytes(record.size)}</span>
                        {record.speedBytesPerSec && record.speedBytesPerSec > 0 && record.status === 'completed' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatSpeed(record.speedBytesPerSec)}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatTimeAgo(record.timestamp)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            record.status === 'completed'
                              ? 'text-[#000000] dark:text-[#FFFFFF] font-medium'
                              : 'text-[#666666] dark:text-[#8A8A8A] font-medium'
                          }
                        >
                          {statusLabel(record.status)}
                        </span>
                        {record.encrypted && <Lock className="w-2.5 h-2.5 text-[#000000] dark:text-[#FFFFFF]" />}
                      </p>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canDownload && (
                        record.itemKind === 'note' ? (
                          <button
                            type="button"
                            onClick={() => void handleCopy(record)}
                            aria-label={`Copy ${record.name}`}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
                          >
                            {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownload(record)}
                            aria-label={`Download ${record.name}`}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(record.id)}
                        aria-label={`Delete ${record.name}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filtered.map((record) => {
                const canDownload = record.direction === 'receive' && record.status === 'completed' && (Boolean(record.blob) || record.itemKind === 'note');
                return (
                  <div
                    key={record.id}
                    onClick={() => onPreviewRecord(record)}
                    className="rounded-2xl bg-[#F5F5F5] dark:bg-[#000000] border border-black/[0.08] dark:border-white/[0.14] overflow-hidden flex flex-col cursor-pointer hover:border-black/25 dark:hover:border-white/30 transition-colors"
                  >
                    <div className="relative aspect-square bg-black/[0.04] dark:bg-[#121212] flex items-center justify-center overflow-hidden">
                      {record.thumbBase64 ? (
                        <img
                          src={record.thumbBase64}
                          alt={record.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : record.itemKind === 'note' ? (
                        <FileText className="w-7 h-7 text-[#000000] dark:text-[#FFFFFF]" />
                      ) : (
                        <FileIcon className="w-7 h-7 text-[#000000] dark:text-[#FFFFFF]" />
                      )}
                      <span
                        className={`absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center shadow border ${
                          record.direction === 'receive'
                            ? 'bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] border-white/25 dark:border-black/25'
                            : 'bg-[#FFFFFF] dark:bg-[#0A0A0A] text-[#000000] dark:text-[#FFFFFF] border-black/20 dark:border-white/25'
                        }`}
                      >
                        {record.direction === 'receive' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                      {canDownload && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownload(record);
                          }}
                          aria-label={`Download ${record.name}`}
                          className="absolute bottom-2 right-2 w-10 h-10 rounded-xl bg-black/70 backdrop-blur-md text-[#FFFFFF] flex items-center justify-center hover:bg-[#000000] transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF] truncate">
                        {record.name}
                      </p>
                      <p className="text-[10px] text-[#666666] dark:text-[#8A8A8A] tabular-nums mt-0.5 truncate">
                        {record.peerName} · {record.itemKind === 'note' ? 'Note' : formatBytes(record.size)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
    </ModalPortal>
  );
}
