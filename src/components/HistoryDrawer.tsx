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
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { StoredTransferRecord } from '../lib/indexedDb';
import { triggerBlobDownload } from '../lib/thumbnails';
import { formatBytes, formatSpeed, sanitizeFileName } from '../shared/protocol';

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

  if (!open) return null;

  const filtered = records.filter((r) => (filter === 'all' ? true : r.direction === filter));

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
    try {
      await navigator.clipboard.writeText(record.noteText ?? '');
      setCopiedId(record.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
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
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Transfer History"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[86vh] flex flex-col animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131D31] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3 shrink-0" />

        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Transfer History
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {records.length} {records.length === 1 ? 'transfer' : 'transfers'} stored locally
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {records.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter & List/Grid View Toolbar */}
        <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0E1626]">
            {(['all', 'receive', 'send'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-white dark:bg-[#1A2740] text-[#0F172A] dark:text-[#F1F5F9] shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'receive' ? 'Received' : 'Sent'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0E1626]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              className={`min-h-[30px] min-w-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#1A2740] text-[#1D5BFF] dark:text-[#38BDF8] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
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
                  ? 'bg-white dark:bg-[#1A2740] text-[#1D5BFF] dark:text-[#38BDF8] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No transfers yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Sent and received files will appear here with speed and status details.
              </p>
            </div>
          ) : viewMode === 'list' ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((record) => {
                const canDownload = record.direction === 'receive' && record.status === 'completed' && (Boolean(record.blob) || record.itemKind === 'note');
                const isCopied = copiedId === record.id;

                return (
                  <div
                    key={record.id}
                    onClick={() => onPreviewRecord(record)}
                    className="py-3 first:pt-0 last:pb-0 flex items-center gap-3 cursor-pointer hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] rounded-xl px-1.5 -mx-1.5 transition-colors"
                  >
                    <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#0E1626] flex items-center justify-center shrink-0">
                      {record.thumbBase64 ? (
                        <img
                          src={record.thumbBase64}
                          alt={record.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : record.itemKind === 'note' ? (
                        <FileText className="w-4 h-4 text-[#1D5BFF] dark:text-[#38BDF8]" />
                      ) : (
                        <FileIcon className="w-4 h-4 text-[#1D5BFF] dark:text-[#38BDF8]" />
                      )}
                      <span
                        className={`absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-white ${
                          record.direction === 'receive' ? 'bg-emerald-500' : 'bg-[#1D5BFF] dark:bg-[#0EA5E9]'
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
                      <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">
                        {record.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 flex items-center gap-1 flex-wrap">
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
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-rose-500 dark:text-rose-400 font-medium'
                          }
                        >
                          {statusLabel(record.status)}
                        </span>
                        {record.encrypted && <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />}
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
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-[#1D5BFF] dark:text-[#38BDF8] hover:bg-[#EBF1FF] dark:hover:bg-[#38BDF8]/15 cursor-pointer"
                          >
                            {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownload(record)}
                            aria-label={`Download ${record.name}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-[#1D5BFF] dark:text-[#38BDF8] hover:bg-[#EBF1FF] dark:hover:bg-[#38BDF8]/15 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(record.id)}
                        aria-label={`Delete ${record.name}`}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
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
                    className="rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col cursor-pointer hover:border-sky-400/50 transition-colors"
                  >
                    <div className="relative aspect-square bg-slate-100 dark:bg-[#162238] flex items-center justify-center overflow-hidden">
                      {record.thumbBase64 ? (
                        <img
                          src={record.thumbBase64}
                          alt={record.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : record.itemKind === 'note' ? (
                        <FileText className="w-7 h-7 text-[#1D5BFF] dark:text-[#38BDF8]" />
                      ) : (
                        <FileIcon className="w-7 h-7 text-[#1D5BFF] dark:text-[#38BDF8]" />
                      )}
                      <span
                        className={`absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center text-white shadow ${
                          record.direction === 'receive' ? 'bg-emerald-500' : 'bg-[#1D5BFF] dark:bg-[#0EA5E9]'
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
                          className="absolute bottom-2 right-2 w-8 h-8 rounded-xl bg-black/55 backdrop-blur-md text-white flex items-center justify-center hover:bg-[#1D5BFF] transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                        {record.name}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 truncate">
                        {record.peerName} · {record.itemKind === 'note' ? 'Note' : formatBytes(record.size)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
