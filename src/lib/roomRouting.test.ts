import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLeaveSpaceMessage,
  buildRoomHash,
  formatJoinFeedback,
  parseRoomCodeFromLocation,
  validateDeviceNameInput,
} from './roomRouting.ts';

test('parseRoomCodeFromLocation parses query param and hash route cleanly', () => {
  assert.equal(parseRoomCodeFromLocation('?room=482910', ''), '482910');
  assert.equal(parseRoomCodeFromLocation('', '#room-901234'), '901234');
  assert.equal(parseRoomCodeFromLocation('?room=123', '#room-654321'), '654321');
  assert.equal(parseRoomCodeFromLocation('?foo=bar', '#other'), null);
  assert.equal(parseRoomCodeFromLocation('', '#room-12ab56'), null);
  assert.equal(buildRoomHash('482910'), '#room-482910');
});

test('formatJoinFeedback distinguishes active rooms from newly opened waiting rooms', () => {
  assert.equal(
    formatJoinFeedback('999999', 0),
    'Opened new room 999 999 — waiting for another device'
  );
  assert.equal(formatJoinFeedback('482910', 1), 'Joined room with 1 device');
  assert.equal(formatJoinFeedback('482910', 3), 'Joined room with 3 devices');
});

test('validateDeviceNameInput disables blank and unchanged edits with inline hint', () => {
  const blank = validateDeviceNameInput('   ', 'Pixel 9', true);
  assert.equal(blank.isEmpty, true);
  assert.equal(blank.canSave, false);
  assert.ok(blank.hint);

  const unchanged = validateDeviceNameInput('Pixel 9', 'Pixel 9', true);
  assert.equal(unchanged.isUnchanged, true);
  assert.equal(unchanged.canSave, false);
  assert.equal(unchanged.hint, null);

  const changed = validateDeviceNameInput('  My Phone  ', 'Pixel 9', true);
  assert.equal(changed.trimmed, 'My Phone');
  assert.equal(changed.canSave, true);
  assert.equal(changed.hint, null);

  const onboarding = validateDeviceNameInput('Pixel 9', 'Pixel 9', false);
  assert.equal(onboarding.canSave, true);
});

test('buildLeaveSpaceMessage warns when devices are connected or shelf has items', () => {
  assert.equal(
    buildLeaveSpaceMessage(0, 0),
    'You can create or join another room anytime.'
  );
  assert.match(buildLeaveSpaceMessage(1, 0), /1 connected device is still in this room/);
  assert.match(buildLeaveSpaceMessage(0, 2), /2 items are waiting on your Quick Shelf/);
  assert.match(
    buildLeaveSpaceMessage(2, 1),
    /2 connected devices are still in this room and 1 item is waiting on your Quick Shelf/
  );
});
