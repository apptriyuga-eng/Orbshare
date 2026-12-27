import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JOIN_RATE_LIMIT_MESSAGE,
  JOIN_RATE_WINDOW_MS,
  JoinRateLimiter,
  MAX_FAILED_JOINS_PER_MINUTE,
  ROOM_LOCKED_MESSAGE,
  ROOM_NOT_FOUND_MESSAGE,
  validateJoinAccess,
} from './roomSecurity';

test('strict join validation: only create or valid saved space reconnect may create, manual join rejects missing rooms', () => {
  const limiter = new JoinRateLimiter();
  const base = 1_700_000_000_000;

  // Missing room + join mode -> ROOM_NOT_FOUND
  const missingJoin = validateJoinAccess({
    mode: 'join',
    roomCode: '999999',
    spaceId: undefined,
    peerId: 'peer_abc12345',
    clientIp: '203.0.113.10',
    existingRoom: null,
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.deepEqual(missingJoin, {
    ok: false,
    code: 'ROOM_NOT_FOUND',
    message: ROOM_NOT_FOUND_MESSAGE,
    recordFailure: true,
  });

  // Omitted mode defaults safely to join
  const omittedMode = validateJoinAccess({
    mode: undefined,
    roomCode: '999999',
    spaceId: undefined,
    peerId: 'peer_abc12345',
    clientIp: '203.0.113.10',
    existingRoom: null,
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.equal(omittedMode.ok, false);
  if (!omittedMode.ok) assert.equal(omittedMode.code, 'ROOM_NOT_FOUND');

  // Reconnect without a valid space token falls back strictly to join and rejects
  const spoofedReconnect = validateJoinAccess({
    mode: 'reconnect',
    roomCode: '999999',
    spaceId: 'not-a-valid-space',
    peerId: 'peer_abc12345',
    clientIp: '203.0.113.10',
    existingRoom: null,
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.equal(spoofedReconnect.ok, false);
  if (!spoofedReconnect.ok) assert.equal(spoofedReconnect.code, 'ROOM_NOT_FOUND');

  // Create mode is allowed to create a new room
  const createRes = validateJoinAccess({
    mode: 'create',
    roomCode: '482910',
    spaceId: 'spc_1234567890abcdef',
    peerId: 'peer_creator1',
    clientIp: '203.0.113.10',
    existingRoom: null,
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.deepEqual(createRes, { ok: true, effectiveMode: 'create' });

  // Saved Space reconnect with valid space token is allowed across restarts
  const reconnectRes = validateJoinAccess({
    mode: 'reconnect',
    roomCode: '482910',
    spaceId: 'spc_1234567890abcdef',
    peerId: 'peer_creator1',
    clientIp: '203.0.113.10',
    existingRoom: null,
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.deepEqual(reconnectRes, { ok: true, effectiveMode: 'reconnect' });
});

test('room lock blocks new devices while allowing existing room members and unlocked rooms', () => {
  const limiter = new JoinRateLimiter();
  const base = 1_700_000_000_000;

  const blockedNewPeer = validateJoinAccess({
    mode: 'join',
    roomCode: '482910',
    spaceId: undefined,
    peerId: 'peer_intruder1',
    clientIp: '198.51.100.5',
    existingRoom: { locked: true, memberCount: 2, hasMember: false },
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.deepEqual(blockedNewPeer, {
    ok: false,
    code: 'ROOM_LOCKED',
    message: ROOM_LOCKED_MESSAGE,
    recordFailure: true,
  });

  const existingPeerAllowed = validateJoinAccess({
    mode: 'join',
    roomCode: '482910',
    spaceId: undefined,
    peerId: 'peer_existing1',
    clientIp: '198.51.100.5',
    existingRoom: { locked: true, memberCount: 2, hasMember: true },
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.deepEqual(existingPeerAllowed, { ok: true, effectiveMode: 'join' });

  const unlockedAllowed = validateJoinAccess({
    mode: 'join',
    roomCode: '482910',
    spaceId: undefined,
    peerId: 'peer_intruder1',
    clientIp: '198.51.100.5',
    existingRoom: { locked: false, memberCount: 2, hasMember: false },
    rateLimiter: limiter,
    nowMs: base,
  });
  assert.deepEqual(unlockedAllowed, { ok: true, effectiveMode: 'join' });
});

test('rate limits failed join attempts to 15 tries per minute per IP and resets after 60s', () => {
  const limiter = new JoinRateLimiter();
  const start = 1_700_000_000_000;
  const attackerIp = '192.0.2.44';
  const innocentIp = '192.0.2.99';

  // Attempts 1..15 return ROOM_NOT_FOUND (and record failure)
  for (let i = 0; i < MAX_FAILED_JOINS_PER_MINUTE; i++) {
    const attempt = validateJoinAccess({
      mode: 'join',
      roomCode: String(100000 + i),
      spaceId: undefined,
      peerId: 'peer_guesser1',
      clientIp: attackerIp,
      existingRoom: null,
      rateLimiter: limiter,
      nowMs: start + i * 500,
    });
    assert.equal(attempt.ok, false);
    if (!attempt.ok) {
      assert.equal(attempt.code, 'ROOM_NOT_FOUND');
      assert.equal(attempt.recordFailure, true);
      limiter.recordFailure(attackerIp, start + i * 500);
    }
  }

  // Attempt 16 from same IP is blocked even if the guessed room code happens to exist!
  const sixteenthAttempt = validateJoinAccess({
    mode: 'join',
    roomCode: '482910',
    spaceId: undefined,
    peerId: 'peer_guesser1',
    clientIp: attackerIp,
    existingRoom: { locked: false, memberCount: 1, hasMember: false },
    rateLimiter: limiter,
    nowMs: start + 10_000,
  });
  assert.deepEqual(sixteenthAttempt, {
    ok: false,
    code: 'RATE_LIMIT',
    message: JOIN_RATE_LIMIT_MESSAGE,
    recordFailure: false,
  });

  // Different IP is completely unaffected
  const otherIpAttempt = validateJoinAccess({
    mode: 'join',
    roomCode: '482910',
    spaceId: undefined,
    peerId: 'peer_friend01',
    clientIp: innocentIp,
    existingRoom: { locked: false, memberCount: 1, hasMember: false },
    rateLimiter: limiter,
    nowMs: start + 10_000,
  });
  assert.deepEqual(otherIpAttempt, { ok: true, effectiveMode: 'join' });

  // After sliding window expires (60s + 1ms), attacker IP can try again
  const afterCooldown = validateJoinAccess({
    mode: 'join',
    roomCode: '482910',
    spaceId: undefined,
    peerId: 'peer_guesser1',
    clientIp: attackerIp,
    existingRoom: { locked: false, memberCount: 1, hasMember: false },
    rateLimiter: limiter,
    nowMs: start + JOIN_RATE_WINDOW_MS + 7_001,
  });
  assert.deepEqual(afterCooldown, { ok: true, effectiveMode: 'join' });
});
