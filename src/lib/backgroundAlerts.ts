export const DEFAULT_APP_TITLE = 'OrbitDrop — Peer-to-Peer File Sharing';
export const NOTIFICATIONS_ENABLED_KEY = 'orbitdrop_notifications_enabled_v1';
export const NOTIFICATION_BANNER_DISMISSED_KEY = 'orbitdrop_notif_banner_dismissed_v1';

export type BackgroundAlertEvent =
  | { kind: 'offer'; senderName: string; fileName: string; sizeLabel?: string }
  | { kind: 'received'; senderName: string; fileName: string; sizeLabel?: string }
  | { kind: 'clipboard'; senderName: string; text: string }
  | { kind: 'chat'; senderName: string; text: string }
  | { kind: 'voice-clip'; senderName: string }
  | { kind: 'ring'; senderName: string };

export function formatUnreadTabTitle(unreadCount: number, senderName: string): string {
  if (!Number.isFinite(unreadCount) || unreadCount <= 0) {
    return DEFAULT_APP_TITLE;
  }
  const cleanSender = senderName.trim() || 'Device';
  return `(${Math.round(unreadCount)}) New from ${cleanSender} — OrbitDrop`;
}

export function buildNotificationPayload(event: BackgroundAlertEvent): {
  title: string;
  body: string;
  tag: string;
} {
  const sender = event.senderName.trim() || 'Nearby Device';
  switch (event.kind) {
    case 'offer':
      return {
        title: `Incoming file from ${sender}`,
        body: event.sizeLabel ? `${event.fileName} (${event.sizeLabel})` : event.fileName,
        tag: `orbitdrop-offer-${sender}`,
      };
    case 'received':
      return {
        title: `Received from ${sender}`,
        body: event.sizeLabel ? `${event.fileName} (${event.sizeLabel})` : event.fileName,
        tag: `orbitdrop-recv-${sender}`,
      };
    case 'clipboard':
      return {
        title: `Clipboard from ${sender}`,
        body: event.text.slice(0, 120),
        tag: `orbitdrop-clip-${sender}`,
      };
    case 'chat':
      return {
        title: `Message from ${sender}`,
        body: event.text.slice(0, 120) || 'Sent an attachment',
        tag: `orbitdrop-chat-${sender}`,
      };
    case 'voice-clip':
      return {
        title: `Voice clip from ${sender}`,
        body: 'Tap to listen in Room Chat',
        tag: `orbitdrop-voice-${sender}`,
      };
    case 'ring':
      return {
        title: `${sender} is ringing this device`,
        body: 'Tap to open OrbitDrop and stop chime',
        tag: 'orbitdrop-ring-alert',
      };
  }
}

export function updatePwaAppBadge(unreadCount: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(unreadCount).catch(() => undefined);
    } else if (unreadCount <= 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => undefined);
    }
  } catch {
    // Graceful fallback on browsers without Badging API
  }
}

export async function dispatchOsNotification(payload: {
  title: string;
  body: string;
  tag: string;
}): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  const options: NotificationOptions = {
    body: payload.body,
    tag: payload.tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { url: '/' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return;
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    const n = new Notification(payload.title, options);
    n.onclick = () => {
      try {
        window.focus();
        n.close();
      } catch {
        // ignore
      }
    };
  } catch {
    // Ignore restricted Notification constructor environments (e.g., Android Chrome)
  }
}

export class ScreenWakeLockManager {
  private sentinel: { release: () => Promise<void>; addEventListener?: (t: string, cb: () => void) => void } | null = null;
  private wanted = false;

  public async setActive(active: boolean): Promise<void> {
    this.wanted = active;
    if (active) {
      await this.acquire();
    } else {
      await this.release();
    }
  }

  public async handleVisibilityReturn(): Promise<void> {
    if (this.wanted && typeof document !== 'undefined' && !document.hidden && !this.sentinel) {
      await this.acquire();
    }
  }

  private async acquire(): Promise<void> {
    if (this.sentinel || typeof navigator === 'undefined') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{
          release: () => Promise<void>;
          addEventListener?: (t: string, cb: () => void) => void;
        }>;
      };
    };
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;
    try {
      const lock = await nav.wakeLock.request('screen');
      if (!this.wanted) {
        await lock.release().catch(() => undefined);
        return;
      }
      this.sentinel = lock;
      lock.addEventListener?.('release', () => {
        if (this.sentinel === lock) {
          this.sentinel = null;
        }
      });
    } catch {
      // Wake Lock not supported or blocked by battery saver
    }
  }

  public async release(): Promise<void> {
    const current = this.sentinel;
    this.sentinel = null;
    if (!current) return;
    try {
      await current.release();
    } catch {
      // ignore
    }
  }
}
