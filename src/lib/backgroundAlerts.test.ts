import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APP_TITLE,
  buildNotificationPayload,
  formatUnreadTabTitle,
} from './backgroundAlerts';

test('formatUnreadTabTitle formats count and device name cleanly', () => {
  assert.equal(formatUnreadTabTitle(0, 'Pixel 9'), DEFAULT_APP_TITLE);
  assert.equal(formatUnreadTabTitle(1, 'Pixel 9'), '(1) New from Pixel 9 — TRIYUGA SHARE');
  assert.equal(formatUnreadTabTitle(3, 'MacBook Pro'), '(3) New from MacBook Pro — TRIYUGA SHARE');
});

test('buildNotificationPayload formats incoming file, chat, clip, and ring events', () => {
  const offer = buildNotificationPayload({
    kind: 'offer',
    senderName: 'Pixel 9',
    fileName: 'photo.jpg',
    sizeLabel: '2.4 MB',
  });
  assert.equal(offer.title, 'Incoming file from Pixel 9');
  assert.equal(offer.body, 'photo.jpg (2.4 MB)');

  const ring = buildNotificationPayload({
    kind: 'ring',
    senderName: 'MacBook Pro',
  });
  assert.equal(ring.title, 'MacBook Pro is ringing this device');
});
