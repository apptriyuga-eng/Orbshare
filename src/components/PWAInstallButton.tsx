import { Download, Share2 } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ModalPortal } from './ModalPortal';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="text-xs text-[#666666] dark:text-[#8A8A8A]">
        Installed as an app
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors cursor-pointer ${
          compact
            ? 'min-h-[40px] px-3.5 text-xs bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.10] dark:hover:bg-white/[0.14]'
            : 'w-full min-h-[44px] px-4 text-sm bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] hover:bg-neutral-800 dark:hover:bg-neutral-200'
        }`}
      >
        <Download className="w-4 h-4" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors cursor-pointer ${
          compact
            ? 'min-h-[44px] px-3.5 text-xs bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.10] dark:hover:bg-white/[0.14]'
            : 'w-full min-h-[44px] px-4 text-sm bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.10] dark:hover:bg-white/[0.14]'
        }`}
      >
        <Share2 className="w-4 h-4" />
        <span>Install App</span>
      </button>

      <ModalPortal
        open={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        ariaLabel="Install TRIYUGA SHARE"
        zIndexClass="z-[85]"
        align="center"
        testId="pwa-install-guide-modal"
        backdropClassName="bg-black/65 backdrop-blur-md"
        contentClassName="w-full max-w-sm rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border border-black/[0.10] dark:border-white/[0.16] p-6 shadow-2xl"
      >
        <h3 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
          Install TRIYUGA SHARE
        </h3>
        <p className="mt-2.5 text-sm leading-relaxed text-[#666666] dark:text-[#8A8A8A]">
          {isIOS ? (
            <>
              1. Tap the <strong className="text-[#000000] dark:text-[#FFFFFF]">Share</strong> icon in Safari&apos;s toolbar.<br />
              2. Scroll down and tap <strong className="text-[#000000] dark:text-[#FFFFFF]">Add to Home Screen</strong>.
            </>
          ) : (
            <>
              Open your browser menu (Chrome, Edge, or Safari) and choose{' '}
              <strong className="text-[#000000] dark:text-[#FFFFFF]">Install TRIYUGA SHARE</strong> or{' '}
              <strong className="text-[#000000] dark:text-[#FFFFFF]">Add to Home Screen</strong> for a full-screen app experience.
            </>
          )}
        </p>
        <button
          type="button"
          data-autofocus="true"
          onClick={() => setShowIOSGuide(false)}
          className="mt-5 w-full min-h-[44px] rounded-full bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] text-sm font-semibold cursor-pointer"
        >
          Got it
        </button>
      </ModalPortal>
    </>
  );
}
