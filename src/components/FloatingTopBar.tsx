import { Settings } from 'lucide-react';
import type { DeviceKind } from '../shared/protocol';
import { TriyugaLogo } from './TriyugaLogo';

interface FloatingTopBarProps {
  deviceName: string;
  deviceKind: DeviceKind;
  onOpenRename: () => void;
  onOpenSettings: () => void;
}

export function FloatingTopBar({
  deviceName,
  onOpenRename,
  onOpenSettings,
}: FloatingTopBarProps) {
  return (
    <header
      style={{ top: 'max(12px, env(safe-area-inset-top))' }}
      className="pointer-events-none fixed inset-x-0 z-50 px-3 sm:px-6"
    >
      <div className="max-w-5xl mx-auto flex items-center justify-between">
        {/* Left Corner Orb: TRIYUGA SHARE Mark / Device Name */}
        <button
          type="button"
          data-testid="corner-device-orb"
          onClick={onOpenRename}
          title={`TRIYUGA SHARE · ${deviceName}`}
          aria-label={`TRIYUGA SHARE device: ${deviceName}. Tap to rename`}
          className="pointer-events-auto liquid-orb liquid-press w-11 h-11 flex items-center justify-center text-[#000000] dark:text-[#FFFFFF] shrink-0 cursor-pointer"
        >
          <TriyugaLogo className="w-[19px] h-[19px] sm:w-5 sm:h-5" strokeWidth={2.5} />
        </button>

        {/* Right Corner Orb: Settings / Theme */}
        <button
          type="button"
          data-testid="corner-settings-orb"
          onClick={onOpenSettings}
          title="Settings & Theme"
          aria-label="Open settings and theme"
          className="pointer-events-auto liquid-orb liquid-press w-11 h-11 flex items-center justify-center text-[#000000] dark:text-[#FFFFFF] shrink-0 cursor-pointer"
        >
          <Settings className="w-[19px] h-[19px]" strokeWidth={1.8} />
        </button>
      </div>
    </header>
  );
}
