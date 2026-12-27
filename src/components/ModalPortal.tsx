import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// Track open modal stack so Escape only dismisses the topmost layer
const openModalStack: string[] = [];
let bodyLockCount = 0;
let previousBodyOverflow = '';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

interface ModalPortalProps {
  open: boolean;
  onClose?: () => void;
  ariaLabel: string;
  role?: 'dialog' | 'alertdialog';
  zIndexClass?: string;
  align?: 'center' | 'bottom-sm-center';
  backdropClassName?: string;
  contentClassName?: string;
  closeOnBackdropClick?: boolean;
  testId?: string;
  children: ReactNode;
}

export function ModalPortal({
  open,
  onClose,
  ariaLabel,
  role = 'dialog',
  zIndexClass = 'z-[80]',
  align = 'bottom-sm-center',
  backdropClassName = 'bg-black/60 backdrop-blur-md',
  contentClassName = '',
  closeOnBackdropClick = true,
  testId,
  children,
}: ModalPortalProps) {
  const modalId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    const active = document.activeElement;
    triggerRef.current = active instanceof HTMLElement ? active : null;

    openModalStack.push(modalId);
    if (bodyLockCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    bodyLockCount += 1;

    const focusTimer = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (dialog.contains(document.activeElement)) return;

      const explicitTarget = dialog.querySelector<HTMLElement>('[data-autofocus="true"]');
      if (explicitTarget) {
        explicitTarget.focus();
        return;
      }

      const focusables = getFocusableElements(dialog);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        dialog.focus();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      const isTopModal = openModalStack[openModalStack.length - 1] === modalId;
      if (!isTopModal) return;

      if (e.key === 'Escape') {
        if (onCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = getFocusableElements(dialog);
        if (focusables.length === 0) {
          e.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const current = document.activeElement;

        if (e.shiftKey) {
          if (current === first || !dialog.contains(current)) {
            e.preventDefault();
            last.focus();
          }
        } else if (current === last || !dialog.contains(current)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);

      const idx = openModalStack.lastIndexOf(modalId);
      if (idx !== -1) openModalStack.splice(idx, 1);

      bodyLockCount = Math.max(0, bodyLockCount - 1);
      if (bodyLockCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }

      const trigger = triggerRef.current;
      if (trigger && trigger.isConnected) {
        window.requestAnimationFrame(() => {
          trigger.focus();
        });
      }
    };
  }, [open, modalId]);

  if (!open || typeof document === 'undefined') return null;

  const alignClass =
    align === 'center'
      ? 'items-center justify-center p-4'
      : 'items-end sm:items-center justify-center sm:p-4';

  return createPortal(
    <div
      data-testid={testId ? `${testId}-backdrop` : undefined}
      onClick={() => {
        if (closeOnBackdropClick && onClose) onClose();
      }}
      className={`fixed inset-0 ${zIndexClass} flex ${alignClass} ${backdropClassName}`}
    >
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        data-testid={testId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`outline-none ${contentClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
