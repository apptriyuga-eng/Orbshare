import { Laptop, Monitor, Smartphone, Tablet } from 'lucide-react';
import type { DeviceKind } from '../shared/protocol';

interface DeviceIconProps {
  kind: DeviceKind;
  className?: string;
  strokeWidth?: number;
}

export function DeviceIcon({ kind, className = 'w-6 h-6', strokeWidth = 1.75 }: DeviceIconProps) {
  switch (kind) {
    case 'phone':
      return <Smartphone className={className} strokeWidth={strokeWidth} />;
    case 'tablet':
      return <Tablet className={className} strokeWidth={strokeWidth} />;
    case 'laptop':
      return <Laptop className={className} strokeWidth={strokeWidth} />;
    case 'desktop':
    default:
      return <Monitor className={className} strokeWidth={strokeWidth} />;
  }
}
