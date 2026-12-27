import { File as FileIcon, FileText, Lock, ShieldCheck } from 'lucide-react';
import { formatBytes } from '../shared/protocol';
import type { IncomingOffer } from '../types/app';
import { DeviceIcon } from './DeviceIcon';
import { ModalPortal } from './ModalPortal';

interface IncomingOfferModalProps {
  offers: IncomingOffer[];
  onAcceptOnce: (offer: IncomingOffer) => void;
  onAlwaysAllow: (offer: IncomingOffer) => void;
  onDecline: (offer: IncomingOffer) => void;
}

export function IncomingOfferModal({
  offers,
  onAcceptOnce,
  onAlwaysAllow,
  onDecline,
}: IncomingOfferModalProps) {
  const offer = offers[0] ?? null;

  return (
    <ModalPortal
      open={Boolean(offer)}
      onClose={offer ? () => onDecline(offer) : undefined}
      ariaLabel={offer ? `Incoming file from ${offer.senderName}` : 'Incoming file'}
      zIndexClass="z-[82]"
      align="bottom-sm-center"
      testId="incoming-offer-modal"
      backdropClassName="bg-black/65 backdrop-blur-md"
      contentClassName="w-full sm:max-w-md animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.12] dark:border-white/[0.16] p-6 shadow-2xl pb-safe"
    >
      {offer && (
        <div className="space-y-5">
          <div className="sm:hidden w-10 h-1 rounded-full bg-black/20 dark:bg-white/25 mx-auto -mt-2 mb-1" />

          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] border border-black/[0.10] dark:border-white/[0.14] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0">
              <DeviceIcon kind={offer.senderDeviceKind} className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#666666] dark:text-[#8A8A8A]">
                Incoming Transfer
                {offers.length > 1 ? ` · 1 of ${offers.length}` : ''}
              </p>
              <h2 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF] leading-snug break-words">
                {offer.senderName} wants to send
              </h2>
            </div>
          </div>

          <div className="rounded-2xl bg-[#F5F5F5] dark:bg-[#121212] border border-black/[0.08] dark:border-white/[0.12] p-3.5 space-y-3">
            {offer.thumbBase64 && (
              <div className="w-full max-h-52 overflow-hidden rounded-xl bg-black/5 dark:bg-black/40 border border-black/[0.06] dark:border-white/[0.10] flex items-center justify-center">
                <img
                  src={offer.thumbBase64}
                  alt={offer.name}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-52 object-contain block"
                />
              </div>
            )}

            <div className="flex items-start gap-3 min-w-0">
              {!offer.thumbBase64 && (
                <div className="w-11 h-11 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] flex items-center justify-center shrink-0">
                  {offer.itemKind === 'note' ? (
                    <FileText className="w-5 h-5" />
                  ) : (
                    <FileIcon className="w-5 h-5" />
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p
                  data-testid="incoming-offer-filename"
                  className="text-sm font-semibold text-[#000000] dark:text-[#FFFFFF] break-words leading-snug"
                >
                  {offer.name}
                </p>
                <p className="text-xs text-[#666666] dark:text-[#8A8A8A] tabular-nums mt-1 flex items-center flex-wrap gap-1.5">
                  <span>{offer.itemKind === 'note' ? 'Quick note' : formatBytes(offer.size)}</span>
                  {offer.encrypted && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>Private &amp; Protected</span>
                      </span>
                    </>
                  )}
                </p>
                {offer.verificationCode && (
                  <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] mt-1 font-mono tabular-nums">
                    Security Code: {offer.verificationCode}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5">
            <button
              type="button"
              data-testid="offer-decline-btn"
              onClick={() => onDecline(offer)}
              className="liquid-press w-full sm:flex-1 min-h-[46px] px-4 rounded-full text-sm font-semibold bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/[0.12] dark:hover:bg-white/[0.14] text-[#000000] dark:text-[#FFFFFF] whitespace-nowrap cursor-pointer"
            >
              Decline
            </button>
            <button
              type="button"
              data-testid="offer-accept-once-btn"
              data-autofocus="true"
              onClick={() => onAcceptOnce(offer)}
              className="liquid-press w-full sm:flex-1 min-h-[46px] px-4 rounded-full text-sm font-semibold bg-black/[0.12] dark:bg-white/[0.16] hover:bg-black/[0.18] dark:hover:bg-white/[0.22] text-[#000000] dark:text-[#FFFFFF] whitespace-nowrap cursor-pointer"
            >
              Accept Once
            </button>
            <button
              type="button"
              data-testid="offer-always-allow-btn"
              onClick={() => onAlwaysAllow(offer)}
              className="liquid-press w-full sm:flex-1 min-h-[46px] px-4 rounded-full text-sm font-semibold bg-[#000000] hover:bg-[#1A1A1A] dark:bg-[#FFFFFF] dark:hover:bg-[#E5E5E5] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Always Allow</span>
            </button>
          </div>
        </div>
      )}
    </ModalPortal>
  );
}
