import { Check, Copy, Download, ExternalLink, File as FileIcon, FileText, Lock, X } from 'lucide-react';
import { useState } from 'react';
import type { StoredTransferRecord } from '../lib/indexedDb';
import { formatBytes, isSafeHttpUrl, sanitizeFileName } from '../shared/protocol';
import { triggerBlobDownload } from '../lib/thumbnails';

interface ReceivedTrayProps {
  files: StoredTransferRecord[];
  onDismiss: (id: string) => void;
  onClearAll: () => void;
  onOpenHistory?: () => void;
}

export function ReceivedTray({ files, onDismiss, onClearAll, onOpenHistory }: ReceivedTrayProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const received = files.filter(
    (r) => r.direction === 'receive' && r.status === 'completed'
  );

  if (received.length === 0) return null;

  const handleDownload = (record: StoredTransferRecord) => {
    if (record.itemKind === 'note') {
      const text = record.noteText ?? '';
      triggerBlobDownload(
        new Blob([text], { type: 'text/plain;charset=utf-8' }),
        sanitizeFileName(`${record.name}.txt`)
      );
      return;
    }
    if (!record.blob) return;
    triggerBlobDownload(record.blob, sanitizeFileName(record.name));
  };

  const handleCopyNote = async (record: StoredTransferRecord) => {
    try {
      await navigator.clipboard.writeText(record.noteText ?? '');
      setCopiedId(record.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section
      aria-label="Received Files"
      className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131D31] border border-slate-200/80 dark:border-slate-800/80 px-4 py-4 sm:px-6 sm:py-5"
    >
      <div className="flex items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            Received
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {received.length} {received.length === 1 ? 'item' : 'items'} saved locally in your browser
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="text-xs font-medium text-[#1D5BFF] dark:text-[#38BDF8] px-2.5 py-1.5 rounded-lg hover:bg-[#EBF1FF] dark:hover:bg-[#38BDF8]/15 transition-colors cursor-pointer"
            >
              History
            </button>
          )}
          {received.length > 1 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {received.slice(0, 6).map((record) => {
          const isNote = record.itemKind === 'note';
          const isLink = isNote && Boolean(record.noteText) && isSafeHttpUrl(record.noteText!);
          const isCopied = copiedId === record.id;

          return (
            <div
              key={record.id}
              className="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#EBF1FF] dark:bg-[#38BDF8]/12 flex items-center justify-center shrink-0">
                {record.thumbBase64 ? (
                  <img
                    src={record.thumbBase64}
                    alt={record.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : isNote ? (
                  <FileText className="w-4 h-4 text-[#1D5BFF] dark:text-[#38BDF8]" />
                ) : (
                  <FileIcon className="w-4 h-4 text-[#1D5BFF] dark:text-[#38BDF8]" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {record.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 flex items-center gap-1 flex-wrap">
                  <span>{record.peerName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{isNote ? (isLink ? 'Link' : 'Note') : formatBytes(record.size)}</span>
                  {record.encrypted && (
                    <>
                      <span aria-hidden="true">·</span>
                      <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                    </>
                  )}
                </p>
                {isNote && record.noteText && isLink && (
                  <a
                    href={record.noteText.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#1D5BFF] dark:text-[#38BDF8] hover:underline truncate max-w-full"
                  >
                    <span className="truncate">{record.noteText}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isNote ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyNote(record)}
                    className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-xl text-xs font-medium bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] cursor-pointer"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDownload(record)}
                    className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-xl text-xs font-medium bg-[#1D5BFF] hover:bg-[#1448D6] dark:bg-[#38BDF8] dark:hover:bg-[#22D3EE] text-white dark:text-[#082F49] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Save</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDismiss(record.id)}
                  aria-label={`Dismiss ${record.name}`}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
