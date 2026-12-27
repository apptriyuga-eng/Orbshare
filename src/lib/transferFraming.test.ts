import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BACKPRESSURE_POLL_MS,
  BINARY_HEADER_BYTES,
  DATA_CHANNEL_HIGH_WATERMARK,
  DATA_CHANNEL_LOW_THRESHOLD,
  DEFAULT_CHUNK_PAYLOAD_BYTES,
  LANE_COUNT,
  MAX_WIRE_PACKET_BYTES,
  READ_AHEAD_BLOCK_BYTES,
  WATCHDOG_TIMEOUT_MS,
  computeBeamDurationSeconds,
  computePacketPayloadBytes,
  deriveDtlsVerificationCode,
  extractDtlsFingerprintFromSdp,
  hashTransferId,
  packChunkPacket,
  selectReadyLaneIndex,
  unpackChunkPacket,
} from './transferFraming.ts';

test('hashTransferId returns deterministic unsigned 32-bit values', () => {
  const h1 = hashTransferId('file-abc-123');
  const h2 = hashTransferId('file-abc-123');
  const h3 = hashTransferId('file-xyz-999');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.ok(h1 >= 0 && h1 <= 0xffffffff);
});

test('packChunkPacket and unpackChunkPacket round-trip header and payload within 16,384 B limit', () => {
  const transferIdHash = hashTransferId('transfer-42');
  const payload = new Uint8Array([0, 12, 255, 64, 9]);
  const packet = packChunkPacket(transferIdHash, 1337, payload);

  assert.equal(packet.byteLength, BINARY_HEADER_BYTES + payload.byteLength);

  const maxPayload = new Uint8Array(DEFAULT_CHUNK_PAYLOAD_BYTES);
  const maxPacket = packChunkPacket(transferIdHash, 0, maxPayload);
  assert.equal(maxPacket.byteLength, MAX_WIRE_PACKET_BYTES);
  assert.ok(maxPacket.byteLength <= 16384);

  const wireBuffer = packet.buffer.slice(
    packet.byteOffset,
    packet.byteOffset + packet.byteLength,
  ) as ArrayBuffer;
  const unpacked = unpackChunkPacket(wireBuffer);
  assert.ok(unpacked);
  assert.equal(unpacked.transferIdHash, transferIdHash);
  assert.equal(unpacked.chunkIndex, 1337);
  assert.deepEqual(Array.from(unpacked.payload), Array.from(payload));
});

test('unpackChunkPacket rejects truncated buffers', () => {
  assert.equal(unpackChunkPacket(new ArrayBuffer(0)), null);
  assert.equal(unpackChunkPacket(new ArrayBuffer(7)), null);
});

test('computePacketPayloadBytes and channel thresholds enforce safe WebRTC limits', () => {
  assert.equal(LANE_COUNT, 1);
  assert.equal(DEFAULT_CHUNK_PAYLOAD_BYTES, 16376);
  assert.equal(READ_AHEAD_BLOCK_BYTES, 4 * 1024 * 1024);
  assert.equal(DATA_CHANNEL_LOW_THRESHOLD, 128 * 1024);
  assert.equal(DATA_CHANNEL_HIGH_WATERMARK, 512 * 1024);
  assert.equal(BACKPRESSURE_POLL_MS, 100);
  assert.equal(WATCHDOG_TIMEOUT_MS, 15000);

  assert.equal(computePacketPayloadBytes(undefined), 16384 - BINARY_HEADER_BYTES);
  assert.equal(computePacketPayloadBytes(262144), 16384 - BINARY_HEADER_BYTES);
  assert.equal(computePacketPayloadBytes(16384), 16384 - BINARY_HEADER_BYTES);
  assert.equal(computePacketPayloadBytes(8192), 8192 - BINARY_HEADER_BYTES);
  assert.equal(computePacketPayloadBytes(512), 16384 - BINARY_HEADER_BYTES);
});

test('extractDtlsFingerprintFromSdp parses and normalizes sha-256 fingerprint', () => {
  const sdp = [
    'v=0',
    'a=fingerprint:sha-256 aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99:aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99',
  ].join('\r\n');
  assert.equal(
    extractDtlsFingerprintFromSdp(sdp),
    'AABBCCDDEEFF00112233445566778899AABBCCDDEEFF00112233445566778899',
  );
  assert.equal(extractDtlsFingerprintFromSdp('v=0\r\n'), null);
});

test('deriveDtlsVerificationCode is symmetric across local and remote peers', async () => {
  const sdpA =
    'a=fingerprint:sha-256 11:22:33:44:55:66:77:88:99:00:aa:bb:cc:dd:ee:ff:11:22:33:44:55:66:77:88:99:00:aa:bb:cc:dd:ee:ff';
  const sdpB =
    'a=fingerprint:sha-256 ff:ee:dd:cc:bb:aa:00:99:88:77:66:55:44:33:22:11:ff:ee:dd:cc:bb:aa:00:99:88:77:66:55:44:33:22:11';
  const codeAB = await deriveDtlsVerificationCode(sdpA, sdpB);
  const codeBA = await deriveDtlsVerificationCode(sdpB, sdpA);
  assert.ok(codeAB);
  assert.match(codeAB, /^\d{4}$/);
  assert.equal(codeAB, codeBA);
  assert.equal(await deriveDtlsVerificationCode(sdpA, null), null);
});

test('selectReadyLaneIndex picks round-robin open lane below high-water mark', () => {
  const hm = 4 * 1024 * 1024;
  assert.equal(selectReadyLaneIndex([hm, 100, 0, hm], 0, hm), 1);
  assert.equal(selectReadyLaneIndex([hm, hm, 200, hm], 3, hm), 2);
  assert.equal(selectReadyLaneIndex([hm, hm, hm, hm], 0, hm), -1);
});

test('computeBeamDurationSeconds speeds up as throughput rises', () => {
  const slow = computeBeamDurationSeconds(0);
  const med = computeBeamDurationSeconds(8 * 1024 * 1024);
  const fast = computeBeamDurationSeconds(35 * 1024 * 1024);
  assert.ok(slow > med);
  assert.ok(med > fast);
  assert.ok(fast >= 0.38);
  assert.ok(slow <= 2.0);
});
