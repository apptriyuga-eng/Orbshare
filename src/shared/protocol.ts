export type DeviceKind = 'phone' | 'tablet' | 'laptop' | 'desktop';

export interface PeerInfo {
  peerId: string;
  displayName: string;
  deviceKind: DeviceKind;
  joinedAt: number;
}

export const MAX_ROOM_PEERS = 8;
export const CHUNK_SIZE_BYTES = 16384 - 8; // 16 KB binary wire packet minus 8-byte header
export const MIN_CHUNK_SIZE_BYTES = 1024;
export const MAX_CHUNK_SIZE_BYTES = 16384 - 8; // Safe <= 16,384 byte SCTP packet size for Android/iOS/Desktop browsers
export const MAX_SIGNALING_PAYLOAD_BYTES = 64 * 1024; // 64 KB cap — signaling never carries file bytes
export const ROOM_CODE_REGEX = /^\d{6}$/;
export const PEER_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;

export const SPACE_ID_REGEX = /^spc_[a-zA-Z0-9_-]{8,64}$/;

export type JoinMode = 'create' | 'join' | 'reconnect';

export type ClientSignalingMessage =
  | {
      type: 'join';
      mode?: JoinMode;
      roomCode: string;
      spaceId?: string;
      peerId: string;
      displayName: string;
      deviceKind: DeviceKind;
    }
  | {
      type: 'set-room-lock';
      locked: boolean;
    }
  | {
      type: 'wifi-presence';
      enabled: boolean;
      peerId: string;
      displayName: string;
      deviceKind: DeviceKind;
    }
  | {
      type: 'rename';
      displayName: string;
    }
  | {
      type: 'leave';
    }
  | {
      type: 'offer';
      targetPeerId: string;
      sdp: RTCSessionDescriptionInit;
      scope?: 'room' | 'wifi';
    }
  | {
      type: 'answer';
      targetPeerId: string;
      sdp: RTCSessionDescriptionInit;
      scope?: 'room' | 'wifi';
    }
  | {
      type: 'ice-candidate';
      targetPeerId: string;
      candidate: RTCIceCandidateInit;
      scope?: 'room' | 'wifi';
    }
  | {
      type: 'ping';
    };

export type SignalingErrorCode =
  | 'INVALID_ROOM'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_LOCKED'
  | 'ROOM_FULL'
  | 'INVALID_MESSAGE'
  | 'RATE_LIMIT';

export type ServerSignalingMessage =
  | {
      type: 'joined';
      roomCode: string;
      spaceId: string;
      locked?: boolean;
      self: PeerInfo;
      peers: PeerInfo[];
    }
  | {
      type: 'room-lock-changed';
      locked: boolean;
      byPeerId?: string;
    }
  | {
      type: 'wifi-peers';
      peers: PeerInfo[];
    }
  | {
      type: 'peer-joined';
      peer: PeerInfo;
    }
  | {
      type: 'peer-updated';
      peer: PeerInfo;
    }
  | {
      type: 'peer-left';
      peerId: string;
    }
  | {
      type: 'offer';
      fromPeerId: string;
      sdp: RTCSessionDescriptionInit;
      scope?: 'room' | 'wifi';
    }
  | {
      type: 'answer';
      fromPeerId: string;
      sdp: RTCSessionDescriptionInit;
      scope?: 'room' | 'wifi';
    }
  | {
      type: 'ice-candidate';
      fromPeerId: string;
      candidate: RTCIceCandidateInit;
      scope?: 'room' | 'wifi';
    }
  | {
      type: 'error';
      code: SignalingErrorCode;
      message: string;
    }
  | {
      type: 'pong';
    };

export type DataChannelControlMessage =
  | {
      type: 'preview';
      fileId: string;
      name: string;
      size: number;
      mimeType: string;
      thumbBase64?: string;
      itemKind: 'file' | 'note';
      noteText?: string;
    }
  | {
      type: 'cancel';
      fileId: string;
    }
  | {
      type: 'commit';
      fileId: string;
      name: string;
      size: number;
      mimeType: string;
      thumbBase64?: string;
      itemKind: 'file' | 'note';
      noteText?: string;
      totalChunks: number;
    }
  | {
      type: 'accept';
      fileId: string;
    }
  | {
      type: 'decline';
      fileId: string;
    }
  | {
      type: 'complete';
      fileId: string;
    }
  | {
      type: 'abort';
      fileId: string;
    }
  | {
      type: 'clipboard';
      id: string;
      text: string;
      sentAt: number;
    }
  | {
      type: 'chat';
      id: string;
      text: string;
      sentAt: number;
      attachment?: {
        fileId: string;
        name: string;
        size: number;
        mimeType: string;
        thumbBase64?: string;
      };
    }
  | {
      type: 'ring';
      id: string;
      action: 'start' | 'stop';
    }
  | {
      type: 'battery';
      level: number;
      charging: boolean;
    }
  | {
      type: 'media-meta';
      streamKind: 'screen' | 'camera' | 'walkie';
      active: boolean;
      facing?: 'user' | 'environment';
      width?: number;
      height?: number;
    }
  | {
      type: 'wb-stroke';
      stroke: {
        id: string;
        authorPeerId: string;
        color: string;
        size: number;
        points: Array<{ x: number; y: number }>;
      };
    }
  | {
      type: 'wb-undo';
      strokeId: string;
    }
  | {
      type: 'wb-clear';
    }
  | {
      type: 'voice-clip';
      id: string;
      mimeType: string;
      durationMs: number;
      dataBase64: string;
      sentAt: number;
    }
  | {
      type: 'edge-portal';
      active: boolean;
      edge: 'left' | 'right';
      progress: number;
      yRatio: number;
      fileName: string;
      fileSize: number;
      itemKind: 'file' | 'note';
      thumbBase64?: string;
      phase: 'peeking' | 'entering' | 'released';
    };

export function isValidRoomCode(value: string): boolean {
  return ROOM_CODE_REGEX.test(value.trim());
}

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function generateRoomCode(): string {
  const randomValues = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(randomValues);
    return String(100000 + (randomValues[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function isValidPeerId(value: string): boolean {
  return PEER_ID_REGEX.test(value);
}

export function sanitizeDisplayName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  return cleaned || 'Device';
}

export function sanitizeDeviceKind(raw: unknown): DeviceKind {
  if (raw === 'phone' || raw === 'tablet' || raw === 'laptop' || raw === 'desktop') {
    return raw;
  }
  return 'desktop';
}

export function sanitizeFileName(raw: string): string {
  const base = raw
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .trim();
  if (!base || base === '.' || base === '..') {
    return 'orbitdrop-file';
  }
  return base.slice(0, 120);
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unitIndex]}`;
}

export function formatRoomCode(code: string): string {
  const digits = normalizeRoomCode(code);
  if (digits.length <= 3) return digits;
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function parseRoomCodeFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const direct = normalizeRoomCode(trimmed);
  if (/^\d{6}$/.test(trimmed.replace(/\s+/g, '')) && direct.length === 6) {
    return direct;
  }
  try {
    const url = new URL(trimmed);
    const param = url.searchParams.get('room');
    if (param && isValidRoomCode(param)) {
      return param.trim();
    }
  } catch {
    const match = trimmed.match(/room=(\d{6})/);
    if (match) return match[1];
  }
  return null;
}

export function computeTransferProgress(transferredBytes: number, totalBytes: number): number {
  if (totalBytes <= 0) return 1;
  return Math.max(0, Math.min(1, transferredBytes / totalBytes));
}

export function detectDeviceInfo(userAgent = ''): { displayName: string; deviceKind: DeviceKind } {
  const ua = userAgent.toLowerCase();
  if (/ipad/.test(ua)) return { displayName: 'iPad', deviceKind: 'tablet' };
  if (/iphone/.test(ua)) return { displayName: 'iPhone', deviceKind: 'phone' };
  if (/android/.test(ua) && /mobile/.test(ua)) return { displayName: 'Android Phone', deviceKind: 'phone' };
  if (/android/.test(ua)) return { displayName: 'Android Tablet', deviceKind: 'tablet' };
  if (/macintosh|mac os x/.test(ua)) return { displayName: 'MacBook', deviceKind: 'laptop' };
  if (/windows/.test(ua)) return { displayName: 'Windows PC', deviceKind: 'desktop' };
  if (/linux/.test(ua)) return { displayName: 'Linux PC', deviceKind: 'desktop' };
  if (/cros/.test(ua)) return { displayName: 'Chromebook', deviceKind: 'laptop' };
  return { displayName: 'Orbit Device', deviceKind: 'laptop' };
}

export function createPeerId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `peer_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `peer_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
}

export function createItemId(prefix = 'item'): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function isPointInBubble(
  pointX: number,
  pointY: number,
  rect: { left: number; top: number; width: number; height: number },
  hitPadding = 28
): boolean {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const radius = Math.max(rect.width, rect.height) / 2 + hitPadding;
  const dx = pointX - cx;
  const dy = pointY - cy;
  return dx * dx + dy * dy <= radius * radius;
}

export function computeCardTilt(deltaX: number): number {
  return Math.max(-11, Math.min(11, deltaX * 0.045));
}

export function pickClosestBubbleTarget(
  pointX: number,
  pointY: number,
  bubbles: Array<{ id: string; rect: { left: number; top: number; width: number; height: number } }>,
  hitPadding = 30
): string | null {
  let closestId: string | null = null;
  let closestDistSq = Number.POSITIVE_INFINITY;

  for (const bubble of bubbles) {
    if (!isPointInBubble(pointX, pointY, bubble.rect, hitPadding)) continue;
    const cx = bubble.rect.left + bubble.rect.width / 2;
    const cy = bubble.rect.top + bubble.rect.height / 2;
    const distSq = (pointX - cx) ** 2 + (pointY - cy) ** 2;
    if (distSq < closestDistSq) {
      closestDistSq = distSq;
      closestId = bubble.id;
    }
  }

  return closestId;
}

export function computeOptimalChunkSize(sctpMaxMessageSize?: number | null): number {
  const headerHeadroom = 8; // 4B transferIdHash + 4B chunkIndex
  if (typeof sctpMaxMessageSize !== 'number' || !Number.isFinite(sctpMaxMessageSize) || sctpMaxMessageSize <= headerHeadroom + 1024) {
    return CHUNK_SIZE_BYTES;
  }
  const safeMax = Math.floor(Math.min(16384, sctpMaxMessageSize) - headerHeadroom);
  return Math.max(1024, safeMax);
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 MB/s';
  const mbps = bytesPerSecond / (1024 * 1024);
  if (mbps >= 100) return `${mbps.toFixed(0)} MB/s`;
  if (mbps >= 10) return `${mbps.toFixed(1)} MB/s`;
  if (mbps >= 0.1) return `${mbps.toFixed(2)} MB/s`;
  return `${Math.max(1, Math.round(bytesPerSecond / 1024))} KB/s`;
}

export function computeTransferEtaSeconds(
  remainingBytes: number,
  bytesPerSecond: number
): number | null {
  if (!Number.isFinite(remainingBytes) || remainingBytes <= 0) return 0;
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 1024) return null;
  return Math.max(0, Math.ceil(remainingBytes / bytesPerSecond));
}

export function formatEta(seconds: number | null): string {
  if (seconds === null) return 'Calculating…';
  if (seconds <= 0) return 'Done';
  if (seconds < 60) return `${seconds}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s left` : `${mins}m left`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m left`;
}

