import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { validateDeviceNameInput } from '../lib/roomRouting';
import type { DeviceKind } from '../shared/protocol';
import { DeviceIcon } from './DeviceIcon';
import { ModalPortal } from './ModalPortal';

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

  const isEditing = Boolean(onClose);
  const validation = validateDeviceNameInput(value, detectedName, isEditing);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.canSave) return;
    onConfirm(validation.trimmed);
  };

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      ariaLabel="Confirm your device name"
      zIndexClass="z-[80]"
      align="bottom-sm-center"
      testId="device-name-modal"
      backdropClassName="bg-black/62 backdrop-blur-md"
      contentClassName="w-full sm:max-w-sm animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.12] dark:border-white/[0.16] p-6 pb-safe shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className="flex items-center justify-center w-11 h-11 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] border border-black/[0.10] dark:border-white/[0.14] text-[#000000] dark:text-[#FFFFFF] shrink-0">
            <DeviceIcon kind={deviceKind} className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
              Name this device
            </h2>
            <p className="text-xs text-[#666666] dark:text-[#8A8A8A]">
              Shown to other devices in your room
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device name dialog"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor="onboard-device-name" className="sr-only">
            Device name
          </label>
          <input
            id="onboard-device-name"
            data-testid="device-name-input"
            data-autofocus="true"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={32}
            aria-invalid={validation.isEmpty}
            placeholder="e.g. Samsung Galaxy, MacBook Pro"
            className="liquid-input w-full min-h-[48px] px-4 rounded-2xl text-sm font-medium text-[#000000] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30"
          />
          {validation.hint && (
            <p
              role="alert"
              data-testid="device-name-hint"
              className="mt-1.5 px-1 text-xs font-medium text-[#666666] dark:text-[#8A8A8A]"
            >
              {validation.hint}
            </p>
          )}
        </div>

        <div className={onClose ? 'flex flex-col-reverse sm:flex-row gap-2.5' : ''}>
          {onClose && (
            <button
              type="button"
              data-testid="device-name-cancel-btn"
              onClick={onClose}
              className="liquid-press w-full sm:flex-1 min-h-[48px] rounded-full text-sm font-semibold bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/[0.10] dark:hover:bg-white/[0.14] text-[#000000] dark:text-[#FFFFFF] transition-colors cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            data-testid="device-name-save-btn"
            disabled={!validation.canSave}
            className="liquid-press w-full sm:flex-1 min-h-[48px] rounded-full text-sm font-semibold bg-[#000000] hover:bg-neutral-800 dark:bg-[#FFFFFF] dark:hover:bg-neutral-200 text-[#FFFFFF] dark:text-[#000000] transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            {onClose ? 'Save Name' : 'Continue'}
          </button>
        </div>
      </form>
    </ModalPortal>
  );
}

