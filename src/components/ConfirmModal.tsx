import { ModalPortal } from './ModalPortal';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  testId?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  testId = 'confirm-modal',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <ModalPortal
      open={open}
      onClose={onCancel}
      ariaLabel={title}
      role="alertdialog"
      zIndexClass="z-[85]"
      align="bottom-sm-center"
      testId={testId}
      backdropClassName="bg-black/65 backdrop-blur-md"
      contentClassName="w-full sm:max-w-sm animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.12] dark:border-white/[0.16] p-6 shadow-2xl pb-safe"
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
            {title}
          </h2>
          <p className="text-sm text-[#666666] dark:text-[#8A8A8A] leading-relaxed">
            {message}
          </p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            data-autofocus="true"
            data-testid={`${testId}-cancel`}
            onClick={onCancel}
            className="liquid-press w-full sm:flex-1 min-h-[46px] px-4 rounded-full text-sm font-semibold bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/[0.12] dark:hover:bg-white/[0.14] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid={`${testId}-confirm`}
            onClick={onConfirm}
            className="liquid-press w-full sm:flex-1 min-h-[46px] px-4 rounded-full text-sm font-semibold bg-[#000000] hover:bg-[#1A1A1A] dark:bg-[#FFFFFF] dark:hover:bg-[#E5E5E5] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
