import test from 'node:test';
import assert from 'node:assert/strict';
import { DailyIpHasher, getUtcDayKey, normalizeClientIp } from './wifiDiscovery';

test('normalizeClientIp handles IPv4-mapped IPv6, forwarded lists, ports, and localhost', () => {
  assert.equal(normalizeClientIp('::ffff:192.168.1.42'), '192.168.1.42');
  assert.equal(normalizeClientIp('203.0.113.10, 10.0.0.1'), '203.0.113.10');
  assert.equal(normalizeClientIp('203.0.113.10:55231'), '203.0.113.10');
  assert.equal(normalizeClientIp('::1'), '127.0.0.1');
  assert.equal(normalizeClientIp(undefined, '::ffff:127.0.0.1'), '127.0.0.1');
});

test('DailyIpHasher produces deterministic hashes on same UTC day and rotates daily', () => {
  const day1 = Date.UTC(2026, 11, 26, 10, 0, 0);
  const day1Later = Date.UTC(2026, 11, 26, 22, 30, 0);
  const day2 = Date.UTC(2026, 11, 27, 0, 5, 0);

  assert.equal(getUtcDayKey(day1), '2026-12-26');
  assert.equal(getUtcDayKey(day2), '2026-12-27');

  const hasher = new DailyIpHasher('test-secret', day1);
  const h1 = hasher.hashIp('203.0.113.9', day1);
  const h1b = hasher.hashIp('203.0.113.9', day1Later);
  const hOther = hasher.hashIp('198.51.100.2', day1Later);

  assert.equal(h1.length, 24);
  assert.equal(h1, h1b);
  assert.notEqual(h1, hOther);

  const h2 = hasher.hashIp('203.0.113.9', day2);
  assert.notEqual(h1, h2);
});
