import { formatRoomCode, isValidRoomCode } from '../shared/protocol.ts';

const ROOM_HASH_PATTERN = /^#room-(\d{6})$/;

/**
 * Extracts a valid 6-digit room code from either `?room=XXXXXX` or `#room-XXXXXX`.
 */
export function parseRoomCodeFromLocation(search: string, hash: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const queryRoom = params.get('room')?.trim();
    if (queryRoom && isValidRoomCode(queryRoom)) {
      return queryRoom;
    }
  } catch {
    // ignore malformed query string
  }

  const hashMatch = ROOM_HASH_PATTERN.exec(hash.trim());
  if (hashMatch && isValidRoomCode(hashMatch[1])) {
    return hashMatch[1];
  }

  return null;
}

export function buildRoomHash(roomCode: string): string {
  return `#room-${roomCode}`;
}

export function formatJoinFeedback(roomCode: string, onlinePeerCount: number): string {
  const formatted = formatRoomCode(roomCode);
  if (onlinePeerCount > 0) {
    return `Joined room with ${onlinePeerCount} ${onlinePeerCount === 1 ? 'device' : 'devices'}`;
  }
  return `Opened new room ${formatted} — waiting for another device`;
}

export interface DeviceNameValidation {
  trimmed: string;
  isEmpty: boolean;
  isUnchanged: boolean;
  canSave: boolean;
  hint: string | null;
}

export function validateDeviceNameInput(
  raw: string,
  currentName: string,
  isEditing: boolean
): DeviceNameValidation {
  const trimmed = raw.trim();
  const currentTrimmed = currentName.trim();
  const isEmpty = trimmed.length === 0;
  const isUnchanged = isEditing && trimmed === currentTrimmed;
  const canSave = !isEmpty && !isUnchanged;

  let hint: string | null = null;
  if (isEmpty) {
    hint = 'Enter a name so other devices can recognize you.';
  }

  return {
    trimmed,
    isEmpty,
    isUnchanged,
    canSave,
    hint,
  };
}

export function buildLeaveSpaceMessage(onlinePeerCount: number, shelfCount: number): string {
  const parts: string[] = [];
  if (onlinePeerCount > 0) {
    parts.push(
      `${onlinePeerCount} connected ${onlinePeerCount === 1 ? 'device is' : 'devices are'} still in this room`
    );
  }
  if (shelfCount > 0) {
    parts.push(
      `${shelfCount} ${shelfCount === 1 ? 'item is' : 'items are'} waiting on your Quick Shelf`
    );
  }

  if (parts.length === 0) {
    return 'You can create or join another room anytime.';
  }

  return `${parts.join(' and ')}. Active transfers will stop if you leave.`;
}
