import { Orbit, Settings } from 'lucide-react';
import type { DeviceKind } from '../shared/protocol';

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
        {/* Left Corner Orb: OrbitDrop / Device Name */}
        <button
          type="button"
          data-testid="corner-device-orb"
          onClick={onOpenRename}
          title={`Device: ${deviceName}`}
          aria-label={`OrbitDrop device: ${deviceName}. Tap to rename`}
          className="pointer-events-auto liquid-orb liquid-press w-[38px] h-[38px] sm:w-10 sm:h-10 flex items-center justify-center text-blue-600 dark:text-sky-300 shrink-0 cursor-pointer"
        >
          <Orbit className="w-[18px] h-[18px] sm:w-5 sm:h-5" strokeWidth={2.1} />
        </button>

        {/* Right Corner Orb: Settings / Theme */}
        <button
          type="button"
          data-testid="corner-settings-orb"
          onClick={onOpenSettings}
          title="Settings & Theme"
          aria-label="Open settings and theme"
          className="pointer-events-auto liquid-orb liquid-press w-[38px] h-[38px] sm:w-10 sm:h-10 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
        >
          <Settings className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.95} />
        </button>
      </div>
    </header>
  );
}
