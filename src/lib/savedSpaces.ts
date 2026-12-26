import type { DeviceKind } from '../shared/protocol';
import { isValidRoomCode, sanitizeDisplayName } from '../shared/protocol';
import type { ConnectedPeer } from '../types/app';

export interface SavedSpacePeer {
  peerId: string;
  displayName: string;
  deviceKind: DeviceKind;
  lastSeenAt: number;
}

export interface SavedSpace {
  spaceId: string;
  roomCode: string;
  createdAt: number;
  lastActiveAt: number;
  peers: SavedSpacePeer[];
}

export const SAVED_SPACES_STORAGE_KEY = 'orbitdrop_saved_spaces_v1';
export const ACTIVE_SPACE_ID_STORAGE_KEY = 'orbitdrop_active_space_id_v1';
export const KEEP_PAIRED_STORAGE_KEY = 'orbitdrop_keep_paired_v1';
export const VISIBLE_ON_WIFI_STORAGE_KEY = 'orbitdrop_visible_on_wifi_v1';
export const PERSISTENT_PEER_ID_STORAGE_KEY = 'orbitdrop_persistent_peer_id_v1';

const SPACE_ID_REGEX = /^spc_[a-zA-Z0-9_-]{8,64}$/;

export function isValidSpaceId(value: unknown): value is string {
  return typeof value === 'string' && SPACE_ID_REGEX.test(value);
}

export function createSpaceId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `spc_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `spc_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
}

export function loadSavedSpaces(storage?: Pick<Storage, 'getItem'>): SavedSpace[] {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!store) return [];
    const raw = store.getItem(SAVED_SPACES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: SavedSpace[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<SavedSpace>;
      if (!isValidSpaceId(obj.spaceId) || typeof obj.roomCode !== 'string' || !isValidRoomCode(obj.roomCode)) {
        continue;
      }
      const peers: SavedSpacePeer[] = Array.isArray(obj.peers)
        ? obj.peers
            .filter(
              (p): p is SavedSpacePeer =>
                Boolean(p) && typeof p.peerId === 'string' && p.peerId.length >= 6
            )
            .map((p) => ({
              peerId: p.peerId,
              displayName: sanitizeDisplayName(p.displayName || 'Device'),
              deviceKind: p.deviceKind ?? 'desktop',
              lastSeenAt: typeof p.lastSeenAt === 'number' ? p.lastSeenAt : Date.now(),
            }))
        : [];
      valid.push({
        spaceId: obj.spaceId,
        roomCode: obj.roomCode,
        createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
        lastActiveAt: typeof obj.lastActiveAt === 'number' ? obj.lastActiveAt : Date.now(),
        peers,
      });
    }
    valid.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    return valid;
  } catch {
    return [];
  }
}

export function saveSpacesToStorage(
  spaces: SavedSpace[],
  storage?: Pick<Storage, 'setItem'>
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!store) return;
    store.setItem(SAVED_SPACES_STORAGE_KEY, JSON.stringify(spaces.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertSavedSpace(
  spaces: SavedSpace[],
  entry: { spaceId: string; roomCode: string; now?: number }
): SavedSpace[] {
  const now = entry.now ?? Date.now();
  const existing = spaces.find(
    (s) => s.spaceId === entry.spaceId || s.roomCode === entry.roomCode
  );
  const nextSpace: SavedSpace = existing
    ? {
        ...existing,
        spaceId: entry.spaceId,
        roomCode: entry.roomCode,
        lastActiveAt: now,
      }
    : {
        spaceId: entry.spaceId,
        roomCode: entry.roomCode,
        createdAt: now,
        lastActiveAt: now,
        peers: [],
      };
  const rest = spaces.filter(
    (s) => s.spaceId !== entry.spaceId && s.roomCode !== entry.roomCode
  );
  return [nextSpace, ...rest].slice(0, 12);
}

export function mergeSpacePeers(
  spaces: SavedSpace[],
  spaceId: string,
  onlinePeers: Array<{ peerId: string; displayName: string; deviceKind: DeviceKind }>,
  selfPeerId: string,
  now = Date.now()
): SavedSpace[] {
  return spaces.map((space) => {
    if (space.spaceId !== spaceId) return space;
    const byId = new Map<string, SavedSpacePeer>();
    for (const p of space.peers) {
      if (p.peerId !== selfPeerId) byId.set(p.peerId, p);
    }
    for (const online of onlinePeers) {
      if (online.peerId === selfPeerId) continue;
      byId.set(online.peerId, {
        peerId: online.peerId,
        displayName: sanitizeDisplayName(online.displayName || 'Device'),
        deviceKind: online.deviceKind,
        lastSeenAt: now,
      });
    }
    const merged = Array.from(byId.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt).slice(0, 12);
    return {
      ...space,
      lastActiveAt: now,
      peers: merged,
    };
  });
}

export function forgetSavedSpace(spaces: SavedSpace[], spaceId: string): SavedSpace[] {
  return spaces.filter((s) => s.spaceId !== spaceId);
}

export function computeOfflineSpacePeers(
  activeSpace: SavedSpace | null,
  onlinePeers: ConnectedPeer[],
  selfPeerId: string
): ConnectedPeer[] {
  if (!activeSpace) return [];
  const onlineIds = new Set(onlinePeers.map((p) => p.peerId));
  return activeSpace.peers
    .filter((p) => p.peerId !== selfPeerId && !onlineIds.has(p.peerId))
    .map((p) => ({
      peerId: p.peerId,
      displayName: p.displayName,
      deviceKind: p.deviceKind,
      joinedAt: p.lastSeenAt,
      connectionState: 'disconnected' as const,
      dataChannelOpen: false,
      e2eeReady: false,
      isOfflineSaved: true,
    }));
}

export function formatQueuedBadgeLabel(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  return `${Math.round(count)} queued`;
}
