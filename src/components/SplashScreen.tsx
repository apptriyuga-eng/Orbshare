import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SPLASH_FADE_START_MS,
  SPLASH_TOTAL_MS,
  markSplashSeen,
} from '../lib/splash';
import { getSafeSessionStorage } from '../lib/thumbnails';
import { TriyugaLogo } from './TriyugaLogo';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);
  const dismissTimerRef = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    markSplashSeen(getSafeSessionStorage());
    setExiting(true);
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = window.setTimeout(() => {
      onDone();
    }, 300);
  }, [onDone]);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, SPLASH_FADE_START_MS);

    const doneTimer = window.setTimeout(() => {
      markSplashSeen(getSafeSessionStorage());
      onDone();
    }, SPLASH_TOTAL_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, [onDone]);

  return (
    <div
      role="status"
      aria-label="TRIYUGA SHARE — Made by Ayush"
      data-testid="startup-splash"
      onClick={dismiss}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#FFFFFF] dark:bg-[#000000] text-[#000000] dark:text-[#FFFFFF] select-none cursor-pointer transition-[opacity,transform,filter] duration-300 ease-out ${
        exiting
          ? 'opacity-0 scale-[1.03] blur-[8px] pointer-events-none'
          : 'opacity-100 scale-100 blur-0'
      }`}
    >
      {/* 0.0s - 0.75s: SVG Orbital Arc Draw + Shockwave Ring */}
      <div className="relative flex items-center justify-center w-24 h-24">
        <span
          aria-hidden="true"
          className="triyuga-shockwave pointer-events-none absolute inset-0 rounded-full border border-black/35 dark:border-white/45"
        />
        <TriyugaLogo
          animated
          strokeWidth={2.2}
          className="w-20 h-20 text-[#000000] dark:text-[#FFFFFF]"
        />
      </div>

      {/* 0.65s - 1.35s: Masked Wordmark Reveal + Sheen */}
      <div className="mt-6 overflow-hidden">
        <h1 className="triyuga-wordmark text-lg sm:text-xl font-semibold uppercase text-[#000000] dark:text-[#FFFFFF]">
          TRIYUGA SHARE
        </h1>
      </div>

      {/* 1.15s - 1.75s: 1px Hairline + Author Signature */}
      <div className="mt-3.5 flex flex-col items-center gap-2.5">
        <span
          aria-hidden="true"
          className="triyuga-hairline block h-px bg-black/45 dark:bg-white/45"
        />
        <p className="triyuga-author text-[10px] font-medium uppercase tracking-[0.28em] text-[#666666] dark:text-[#8A8A8A]">
          MADE BY AYUSH
        </p>
      </div>
    </div>
  );
}
