import { Download, Share2 } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="text-xs text-slate-500 dark:text-slate-400">
        Installed as an app
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors cursor-pointer ${
          compact
            ? 'min-h-[40px] px-3.5 text-xs bg-[#EBF1FF] dark:bg-[#38BDF8]/15 text-[#1D5BFF] dark:text-[#38BDF8] hover:bg-[#DCE7FF] dark:hover:bg-[#38BDF8]/25'
            : 'w-full min-h-[44px] px-4 text-sm bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] hover:bg-[#1448D6] dark:hover:bg-[#22D3EE]'
        }`}
      >
        <Download className="w-4 h-4" />
        <span>Add to Home Screen</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors cursor-pointer ${
          compact
            ? 'min-h-[40px] px-3.5 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            : 'w-full min-h-[44px] px-4 text-sm bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
        }`}
      >
        <Share2 className="w-4 h-4" />
        <span>{isIOS ? 'Install on iOS' : 'Add to Home Screen'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            role="dialog"
            aria-label="Add OrbitDrop to Home Screen"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
          >
            <h3 className="text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Add OrbitDrop to Home Screen
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isIOS ? (
                <>
                  1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.<br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </>
              ) : (
                <>
                  Open your browser menu (Chrome, Edge, or Safari) and choose{' '}
                  <strong>Install OrbitDrop</strong> or <strong>Add to Home Screen</strong> for a full-screen experience with zero download.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] text-sm font-medium cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
