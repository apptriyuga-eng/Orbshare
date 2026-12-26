import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DeviceKind } from '../shared/protocol';
import { DeviceIcon } from './DeviceIcon';

interface DeviceNameModalProps {
  open: boolean;
  detectedName: string;
  deviceKind: DeviceKind;
  onConfirm: (chosenName: string) => void;
  onClose?: () => void;
}

export function DeviceNameModal({
  open,
  detectedName,
  deviceKind,
  onConfirm,
  onClose,
}: DeviceNameModalProps) {
  const [value, setValue] = useState(detectedName);

  useEffect(() => {
    setValue(detectedName);
  }, [detectedName, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(value.trim() || detectedName);
  };

  return (
    <div
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm sm:p-4"
    >
      <div
        role="dialog"
        aria-label="Confirm your device name"
        className="w-full sm:max-w-sm animate-sheet-up rounded-t-3xl sm:rounded-3xl liquid-glass-strong p-6 pb-safe"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-11 h-11 rounded-2xl bg-blue-500/15 dark:bg-sky-400/15 text-blue-600 dark:text-sky-300 shrink-0">
              <DeviceIcon kind={deviceKind} className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Name this device
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Shown to other devices in your room
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close device name dialog"
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label htmlFor="onboard-device-name" className="sr-only">
            Device name
          </label>
          <input
            id="onboard-device-name"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={32}
            autoFocus
            placeholder="e.g. Samsung Galaxy, MacBook Pro"
            className="liquid-input w-full min-h-[48px] px-4 rounded-2xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-sky-400"
          />
          <button
            type="submit"
            className="liquid-press w-full min-h-[48px] rounded-full text-sm font-semibold bg-blue-600 hover:bg-blue-500 dark:bg-sky-400 dark:hover:bg-sky-300 text-white dark:text-slate-950 transition-colors cursor-pointer"
          >
            {onClose ? 'Save Name' : 'Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
