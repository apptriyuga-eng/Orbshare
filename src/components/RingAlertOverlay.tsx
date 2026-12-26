import { BellRing, VolumeX } from 'lucide-react';
import type { IncomingRingAlert } from '../types/app';

interface RingAlertOverlayProps {
  alert: IncomingRingAlert | null;
  onStop: () => void;
}

export function RingAlertOverlay({ alert, onStop }: RingAlertOverlayProps) {
  if (!alert) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={`Ringing from ${alert.senderName}`}
      data-testid="incoming-ring-overlay"
      className="fixed inset-0 z-[75] flex items-center justify-center p-6 bg-black/68 backdrop-blur-xl animate-pill-morph"
    >
      <div className="liquid-glass-strong rounded-[34px] p-7 w-full max-w-xs flex flex-col items-center text-center gap-5 shadow-[0_30px_80px_rgba(14,165,233,0.3)]">
        <div className="relative flex items-center justify-center w-24 h-24">
          <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-sky-400/75 animate-ring-pulse" />
          <span
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-cyan-300/60 animate-ring-pulse"
            style={{ animationDelay: '0.45s' }}
          />
          <div className="relative z-10 w-20 h-20 rounded-full bg-gradient-to-br from-sky-400 to-cyan-300 text-slate-950 flex items-center justify-center shadow-[0_0_32px_rgba(56,189,248,0.6)]">
            <BellRing className="w-9 h-9" strokeWidth={2} />
          </div>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Finding this device
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            {alert.senderName} is ringing your device
          </p>
        </div>

        <button
          type="button"
          onClick={onStop}
          className="liquid-press w-full min-h-[48px] rounded-full text-sm font-semibold bg-rose-500 hover:bg-rose-400 text-white inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-500/30 cursor-pointer"
        >
          <VolumeX className="w-4 h-4" />
          <span>Stop Ringing</span>
        </button>
      </div>
    </div>
  );
}
