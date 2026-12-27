import { BellRing, VolumeX } from 'lucide-react';
import type { IncomingRingAlert } from '../types/app';
import { ModalPortal } from './ModalPortal';

interface RingAlertOverlayProps {
  alert: IncomingRingAlert | null;
  onStop: () => void;
}

export function RingAlertOverlay({ alert, onStop }: RingAlertOverlayProps) {
  return (
    <ModalPortal
      open={Boolean(alert)}
      onClose={onStop}
      ariaLabel={alert ? `Ringing from ${alert.senderName}` : 'Ringing alert'}
      role="alertdialog"
      zIndexClass="z-[86]"
      align="center"
      closeOnBackdropClick={false}
      testId="incoming-ring-overlay"
      backdropClassName="bg-black/70 backdrop-blur-xl p-6"
      contentClassName="liquid-glass-strong rounded-[34px] p-7 w-full max-w-xs flex flex-col items-center text-center gap-5 shadow-2xl"
    >
      {alert && (
        <>
          <div className="relative flex items-center justify-center w-24 h-24">
            <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-black/45 dark:border-white/65 animate-ring-pulse" />
            <span
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-black/25 dark:border-white/40 animate-ring-pulse"
              style={{ animationDelay: '0.45s' }}
            />
            <div className="relative z-10 w-20 h-20 rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] flex items-center justify-center shadow-xl">
              <BellRing className="w-9 h-9" strokeWidth={2} />
            </div>
          </div>

          <div>
            <h2 className="text-lg font-bold text-[#000000] dark:text-[#FFFFFF] tracking-tight">
              Finding this device
            </h2>
            <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-1">
              {alert.senderName} is ringing your device
            </p>
          </div>

          <button
            type="button"
            data-autofocus="true"
            onClick={onStop}
            className="liquid-press w-full min-h-[48px] rounded-full text-sm font-semibold bg-[#000000] hover:bg-neutral-800 dark:bg-[#FFFFFF] dark:hover:bg-neutral-200 text-[#FFFFFF] dark:text-[#000000] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <VolumeX className="w-4 h-4" />
            <span>Stop Ringing</span>
          </button>
        </>
      )}
    </ModalPortal>
  );
}

