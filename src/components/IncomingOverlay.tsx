import { File as FileIcon, FileText, Lock, ShieldCheck, X } from 'lucide-react';
import { formatBytes, formatEta, formatSpeed } from '../shared/protocol';
import type { ActiveTransfer, IncomingOffer, IncomingPreview } from '../types/app';
import { ProgressRing } from './ProgressRing';

interface IncomingOverlayProps {
  preview: IncomingPreview | null;
  offers: IncomingOffer[];
  transfers: ActiveTransfer[];
  onAcceptOnce: (offer: IncomingOffer) => void;
  onAlwaysAccept: (offer: IncomingOffer) => void;
  onDeclineOffer: (offer: IncomingOffer) => void;
  onCancelTransfer: (transfer: ActiveTransfer) => void;
}

export function IncomingOverlay({
  preview,
  offers,
  transfers,
  onAcceptOnce,
  onAlwaysAccept,
  onDeclineOffer,
  onCancelTransfer,
}: IncomingOverlayProps) {
  const activeTransfers = transfers.filter(
    (t) => t.status === 'transferring' || t.status === 'awaiting'
  );

  const hasBottomContent = Boolean(preview) || offers.length > 0 || activeTransfers.length > 0;
  if (!hasBottomContent) return null;

  return (
    <div className="pointer-events-none fixed bottom-0 inset-x-0 z-50 px-3 pb-3 sm:left-auto sm:right-6 sm:bottom-6 sm:px-0 sm:pb-0 sm:w-[400px] pb-safe flex flex-col gap-2.5">
      {/* Incoming Bubble Drop preview inside bottom sheet — never overlaps header buttons */}
      {preview && (
        <div
          role="status"
          aria-live="polite"
          data-testid="incoming-preview-bubble"
          className="pointer-events-auto animate-sheet-up relative rounded-3xl bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-xl border border-[#1D5BFF]/30 dark:border-[#38BDF8]/40 shadow-2xl shadow-[#1D5BFF]/15 dark:shadow-[#22D3EE]/20 p-3.5"
        >
          <span className="pointer-events-none absolute -inset-1 rounded-[26px] border border-[#1D5BFF]/35 dark:border-[#22D3EE]/45 animate-orbit-ripple" />
          <div className="relative flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl overflow-hidden bg-[#EBF1FF] dark:bg-[#38BDF8]/15 flex items-center justify-center shrink-0 border border-[#1D5BFF]/15 dark:border-[#38BDF8]/25">
              {preview.thumbBase64 ? (
                <img
                  src={preview.thumbBase64}
                  alt={preview.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : preview.itemKind === 'note' ? (
                <FileText className="w-5 h-5 text-[#1D5BFF] dark:text-[#38BDF8]" />
              ) : (
                <FileIcon className="w-5 h-5 text-[#1D5BFF] dark:text-[#38BDF8]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[#1D5BFF] dark:text-[#38BDF8] truncate">
                {preview.senderName}
              </p>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate mt-0.5">
                {preview.name}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {preview.itemKind === 'note' ? 'Quick note' : formatBytes(preview.size)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* One-time "Allow [Device Name] to send files?" Trust Bottom Sheet */}
      {offers.map((offer) => (
        <div
          key={`${offer.fileId}:${offer.fromPeerId}`}
          role="dialog"
          aria-label={`Allow ${offer.senderName} to send files`}
          className="pointer-events-auto animate-sheet-up rounded-3xl bg-white/97 dark:bg-[#131D31]/97 backdrop-blur-xl border border-slate-200 dark:border-slate-700/90 shadow-2xl p-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl overflow-hidden bg-[#EBF1FF] dark:bg-[#38BDF8]/15 flex items-center justify-center shrink-0">
              {offer.thumbBase64 ? (
                <img
                  src={offer.thumbBase64}
                  alt={offer.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : offer.itemKind === 'note' ? (
                <FileText className="w-5 h-5 text-[#1D5BFF] dark:text-[#38BDF8]" />
              ) : (
                <FileIcon className="w-5 h-5 text-[#1D5BFF] dark:text-[#38BDF8]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] leading-snug">
                Allow {offer.senderName} to send files?
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-1">
                {offer.name}
                <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                <span className="tabular-nums">
                  {offer.itemKind === 'note' ? 'Note' : formatBytes(offer.size)}
                </span>
              </p>
              {offer.encrypted && (
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <Lock className="w-3 h-3" />
                  <span>E2E Encrypted</span>
                  {offer.verificationCode && (
                    <span className="font-mono tabular-nums">· Code {offer.verificationCode}</span>
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDeclineOffer(offer)}
              aria-label="Decline transfer"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onDeclineOffer(offer)}
              className="min-h-[42px] px-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => onAcceptOnce(offer)}
              className="min-h-[42px] px-2 rounded-xl text-xs font-semibold bg-[#EBF1FF] dark:bg-[#38BDF8]/15 text-[#1D5BFF] dark:text-[#38BDF8] hover:bg-[#DCE7FF] dark:hover:bg-[#38BDF8]/25 transition-colors cursor-pointer"
            >
              Accept Once
            </button>
            <button
              type="button"
              onClick={() => onAlwaysAccept(offer)}
              className="min-h-[42px] px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 bg-[#1D5BFF] hover:bg-[#1448D6] dark:bg-[#38BDF8] dark:hover:bg-[#22D3EE] text-white dark:text-[#082F49] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Always</span>
            </button>
          </div>
        </div>
      ))}

      {/* Active transfer progress toast with live speed (MB/s), ETA, and Cancel button */}
      {activeTransfers.map((transfer) => (
        <div
          key={transfer.id}
          role="status"
          aria-live="polite"
          data-testid="active-transfer-toast"
          className="pointer-events-auto animate-sheet-up rounded-2xl bg-white/97 dark:bg-[#131D31]/97 backdrop-blur-xl border border-slate-200 dark:border-slate-700/90 shadow-xl px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center w-11 h-11 shrink-0">
              <ProgressRing
                progress={transfer.status === 'awaiting' ? 0.14 : transfer.progress}
                size={44}
                strokeWidth={3.5}
                className={`text-[#1D5BFF] dark:text-[#38BDF8] ${
                  transfer.status === 'awaiting' ? 'animate-spin' : ''
                }`}
              />
              <span className="absolute text-[10px] font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                {transfer.status === 'awaiting' ? '…' : `${Math.round(transfer.progress * 100)}%`}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#1D5BFF] dark:text-[#38BDF8]">
                <span className="truncate">
                  {transfer.direction === 'send'
                    ? transfer.status === 'awaiting'
                      ? `Waiting for ${transfer.peerName}`
                      : `Sending to ${transfer.peerName}`
                    : `Receiving from ${transfer.peerName}`}
                </span>
                {transfer.encrypted && (
                  <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                {transfer.name}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {transfer.status === 'awaiting' ? (
                  'Waiting for recipient approval…'
                ) : (
                  <>
                    <span>{formatSpeed(transfer.speedBytesPerSec)}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{formatEta(transfer.etaSeconds)}</span>
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onCancelTransfer(transfer)}
              className="min-h-[34px] px-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/12 hover:bg-rose-100 dark:hover:bg-rose-500/22 transition-colors shrink-0 cursor-pointer"
              aria-label={`Cancel ${transfer.name}`}
            >
              Cancel
            </button>
          </div>

          <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#1D5BFF] dark:bg-[#38BDF8] transition-all duration-150"
              style={{
                width: `${
                  transfer.status === 'awaiting'
                    ? 12
                    : Math.max(4, Math.round(transfer.progress * 100))
                }%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
