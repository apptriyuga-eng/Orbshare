import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCardTilt,
  computeOptimalChunkSize,
  computeTransferEtaSeconds,
  computeTransferProgress,
  formatBytes,
  formatEta,
  formatRoomCode,
  formatSpeed,
  isPointInBubble,
  isSafeHttpUrl,
  isValidPeerId,
  isValidRoomCode,
  normalizeRoomCode,
  parseRoomCodeFromInput,
  pickClosestBubbleTarget,
  sanitizeDisplayName,
  sanitizeFileName,
} from './protocol';
import { parseFallbackDeviceInfo } from '../lib/deviceDetect';

test('room code validation and formatting', () => {
  assert.equal(isValidRoomCode('482910'), true);
  assert.equal(isValidRoomCode('12345'), false);
  assert.equal(isValidRoomCode('12345a'), false);
  assert.equal(normalizeRoomCode('482-910 ext 99'), '482910');
  assert.equal(formatRoomCode('482910'), '482 910');
  assert.equal(parseRoomCodeFromInput('482 910'), '482910');
  assert.equal(parseRoomCodeFromInput('https://orbitdrop.app/?room=739201'), '739201');
  assert.equal(parseRoomCodeFromInput('https://orbitdrop.app/?room=abc'), null);
});

test('sanitizes peer names, peer ids, filenames, and URLs', () => {
  assert.equal(isValidPeerId('peer_abc123456'), true);
  assert.equal(isValidPeerId('bad id!'), false);
  assert.equal(sanitizeDisplayName('  Android\nPhone  '), 'Android Phone');
  assert.equal(sanitizeDisplayName(''), 'Device');
  assert.equal(sanitizeFileName('../../secret/photo?.png'), '.._.._secret_photo.png');
  assert.equal(sanitizeFileName('..'), 'orbitdrop-file');
  assert.equal(isSafeHttpUrl('https://example.com/file'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
});

test('formats byte sizes and computes transfer progress safely', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(65536), '64.0 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(computeTransferProgress(0, 100), 0);
  assert.equal(computeTransferProgress(50, 100), 0.5);
  assert.equal(computeTransferProgress(150, 100), 1);
  assert.equal(computeTransferProgress(0, 0), 1);
});

test('bubble drop hit testing and tilt physics', () => {
  const bubbles = [
    { id: 'peer_1', rect: { left: 40, top: 80, width: 72, height: 72 } },
    { id: 'peer_2', rect: { left: 160, top: 80, width: 72, height: 72 } },
  ];
  assert.equal(isPointInBubble(76, 116, bubbles[0].rect, 20), true);
  assert.equal(isPointInBubble(300, 300, bubbles[0].rect, 20), false);
  assert.equal(pickClosestBubbleTarget(80, 110, bubbles, 28), 'peer_1');
  assert.equal(pickClosestBubbleTarget(198, 120, bubbles, 28), 'peer_2');
  assert.equal(pickClosestBubbleTarget(20, 420, bubbles, 28), null);
  assert.equal(computeCardTilt(500), 11);
  assert.equal(computeCardTilt(-500), -11);
  assert.equal(computeCardTilt(0), 0);
});

test('optimal SCTP chunk size, speed, and ETA helpers', () => {
  assert.equal(computeOptimalChunkSize(262144), 16384 - 8);
  assert.equal(computeOptimalChunkSize(16384), 16384 - 8);
  assert.equal(computeOptimalChunkSize(8192), 8192 - 8);
  assert.equal(computeOptimalChunkSize(undefined), 16384 - 8);
  assert.equal(formatSpeed(0), '0 MB/s');
  assert.equal(formatSpeed(10 * 1024 * 1024), '10.0 MB/s');
  assert.equal(formatSpeed(250 * 1024), '0.24 MB/s');
  assert.equal(computeTransferEtaSeconds(100 * 1024 * 1024, 10 * 1024 * 1024), 10);
  assert.equal(formatEta(10), '10s left');
  assert.equal(formatEta(95), '1m 35s left');
  assert.equal(formatEta(0), 'Done');
  assert.equal(formatEta(null), 'Calculating…');
});

test('parses specific device names from user agent strings', () => {
  assert.equal(
    parseFallbackDeviceInfo('Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36').displayName,
    'Samsung Galaxy S'
  );
  assert.equal(
    parseFallbackDeviceInfo('Mozilla/5.0 (Linux; Android 14; Pixel 9 Pro) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36').displayName,
    'Pixel 9 Pro'
  );
  assert.equal(
    parseFallbackDeviceInfo('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1').displayName,
    'iPhone Safari'
  );
  assert.equal(
    parseFallbackDeviceInfo('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36').displayName,
    'Linux Chrome'
  );
});

