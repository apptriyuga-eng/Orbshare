import {
  MAX_ROOM_PEERS,
  SPACE_ID_REGEX,
  isValidPeerId,
  isValidRoomCode,
} from './protocol.ts';
import type { JoinMode, SignalingErrorCode } from './protocol.ts';

export const MAX_FAILED_JOINS_PER_MINUTE = 15;
export const JOIN_RATE_WINDOW_MS = 60_000;

export const INVALID_ROOM_MESSAGE = 'Enter a valid 6-digit room code.';
export const ROOM_NOT_FOUND_MESSAGE =
  'No active room found with that code. Check the 6 digits and try again.';
export const ROOM_LOCKED_MESSAGE =
  'This room is locked. Unlock it on a connected device to join.';
export const JOIN_RATE_LIMIT_MESSAGE =
  'Too many attempts — wait a moment and try again';

export function isValidSpaceToken(raw: unknown): raw is string {
  return typeof raw === 'string' && SPACE_ID_REGEX.test(raw);
}

/**
 * Tracks failed room join attempts per normalized client IP over a sliding 60s window
 * to prevent random 6-digit room code guessing across connections.
 */
export class JoinRateLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private attemptsByIp = new Map<string, number[]>();
  private opsSinceSweep = 0;

  constructor(
    maxAttempts = MAX_FAILED_JOINS_PER_MINUTE,
    windowMs = JOIN_RATE_WINDOW_MS
  ) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  private normalizeIpKey(ip: string): string {
    const trimmed = ip.trim().toLowerCase();
    return trimmed || 'unknown';
  }

  private pruneIp(key: string, nowMs: number): number[] {
    const list = this.attemptsByIp.get(key);
    if (!list || list.length === 0) return [];
    const cutoff = nowMs - this.windowMs;
    let firstValid = 0;
    while (firstValid < list.length && list[firstValid] <= cutoff) {
      firstValid += 1;
    }
    const active = firstValid === 0 ? list : list.slice(firstValid);
    if (active.length === 0) {
      this.attemptsByIp.delete(key);
    } else if (firstValid > 0) {
      this.attemptsByIp.set(key, active);
    }
    return active;
  }

  private sweepIfNeeded(nowMs: number): void {
    this.opsSinceSweep += 1;
    if (this.opsSinceSweep < 200) return;
    this.opsSinceSweep = 0;
    for (const key of Array.from(this.attemptsByIp.keys())) {
      this.pruneIp(key, nowMs);
    }
  }

  public isBlocked(ip: string, nowMs = Date.now()): boolean {
    const key = this.normalizeIpKey(ip);
    const active = this.pruneIp(key, nowMs);
    return active.length >= this.maxAttempts;
  }

  public getAttemptCount(ip: string, nowMs = Date.now()): number {
    const key = this.normalizeIpKey(ip);
    return this.pruneIp(key, nowMs).length;
  }

  public recordFailure(ip: string, nowMs = Date.now()): number {
    const key = this.normalizeIpKey(ip);
    const active = this.pruneIp(key, nowMs);
    active.push(nowMs);
    this.attemptsByIp.set(key, active);
    this.sweepIfNeeded(nowMs);
    return active.length;
  }
}

export interface ExistingRoomSnapshot {
  locked: boolean;
  memberCount: number;
  hasMember: boolean;
}

export type JoinValidationResult =
  | {
      ok: true;
      effectiveMode: JoinMode;
    }
  | {
      ok: false;
      code: SignalingErrorCode;
      message: string;
      recordFailure: boolean;
    };

export function sanitizeJoinMode(raw: unknown): JoinMode {
  if (raw === 'create' || raw === 'join' || raw === 'reconnect') {
    return raw;
  }
  return 'join';
}

export function validateJoinAccess(params: {
  mode: unknown;
  roomCode: unknown;
  spaceId: unknown;
  peerId: unknown;
  clientIp: string;
  existingRoom: ExistingRoomSnapshot | null;
  rateLimiter: JoinRateLimiter;
  nowMs?: number;
}): JoinValidationResult {
  const nowMs = params.nowMs ?? Date.now();
  const requestedMode = sanitizeJoinMode(params.mode);
  const effectiveMode: JoinMode =
    requestedMode === 'reconnect' && !isValidSpaceToken(params.spaceId)
      ? 'join'
      : requestedMode;

  if (effectiveMode !== 'create' && params.rateLimiter.isBlocked(params.clientIp, nowMs)) {
    return {
      ok: false,
      code: 'RATE_LIMIT',
      message: JOIN_RATE_LIMIT_MESSAGE,
      recordFailure: false,
    };
  }

  if (
    typeof params.roomCode !== 'string' ||
    !isValidRoomCode(params.roomCode) ||
    typeof params.peerId !== 'string' ||
    !isValidPeerId(params.peerId)
  ) {
    return {
      ok: false,
      code: 'INVALID_ROOM',
      message: INVALID_ROOM_MESSAGE,
      recordFailure: effectiveMode !== 'create',
    };
  }

  if (effectiveMode === 'create') {
    return { ok: true, effectiveMode: 'create' };
  }

  const room = params.existingRoom;
  if (!room || room.memberCount === 0) {
    if (effectiveMode === 'reconnect') {
      return { ok: true, effectiveMode: 'reconnect' };
    }
    return {
      ok: false,
      code: 'ROOM_NOT_FOUND',
      message: ROOM_NOT_FOUND_MESSAGE,
      recordFailure: true,
    };
  }

  if (room.locked && !room.hasMember) {
    return {
      ok: false,
      code: 'ROOM_LOCKED',
      message: ROOM_LOCKED_MESSAGE,
      recordFailure: true,
    };
  }

  if (!room.hasMember && room.memberCount >= MAX_ROOM_PEERS) {
    return {
      ok: false,
      code: 'ROOM_FULL',
      message: `This room already has ${MAX_ROOM_PEERS} connected devices.`,
      recordFailure: false,
    };
  }

  return { ok: true, effectiveMode };
}
