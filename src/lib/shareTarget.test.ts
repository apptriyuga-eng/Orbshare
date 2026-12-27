import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractSharedNoteText,
  isShareTargetUrl,
  stripShareTargetParam,
} from './shareTarget';

test('isShareTargetUrl detects share-target=1 query param cleanly', () => {
  assert.equal(isShareTargetUrl('?share-target=1'), true);
  assert.equal(isShareTargetUrl('?foo=bar&share-target=1'), true);
  assert.equal(isShareTargetUrl('?share-target=0'), false);
  assert.equal(isShareTargetUrl(''), false);
});

test('stripShareTargetParam removes only share-target param while preserving room/hash', () => {
  assert.equal(
    stripShareTargetParam('https://example.com/?share-target=1'),
    '/'
  );
  assert.equal(
    stripShareTargetParam('https://example.com/?room=123456&share-target=1#room-123456'),
    '/?room=123456#room-123456'
  );
});

test('extractSharedNoteText deduplicates title/text/url cleanly', () => {
  assert.equal(extractSharedNoteText({}), null);
  assert.equal(
    extractSharedNoteText({ title: 'Photo', text: 'Check this', url: 'https://a.test' }),
    'Photo\nCheck this\nhttps://a.test'
  );
  assert.equal(
    extractSharedNoteText({ title: 'https://a.test', text: 'See https://a.test', url: 'https://a.test' }),
    'See https://a.test'
  );
});
