import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOfflineSpacePeers,
  createSpaceId,
  forgetSavedSpace,
  formatQueuedBadgeLabel,
  isValidSpaceId,
  mergeSpacePeers,
  upsertSavedSpace,
} from './savedSpaces';
import type { ConnectedPeer } from '../types/app';

test('SavedSpace lifecycle: create, upsert, merge peers, forget', () => {
  const spaceId = createSpaceId();
  assert.equal(isValidSpaceId(spaceId), true);

  let spaces = upsertSavedSpace([], { spaceId, roomCode: '482910', now: 1000 });
  assert.equal(spaces.length, 1);
  assert.equal(spaces[0].roomCode, '482910');

  spaces = mergeSpacePeers(
    spaces,
    spaceId,
    [
      { peerId: 'peer_self01', displayName: 'My Phone', deviceKind: 'phone' },
      { peerId: 'peer_laptop1', displayName: 'MacBook Pro', deviceKind: 'laptop' },
      { peerId: 'peer_tablet1', displayName: 'iPad Air', deviceKind: 'tablet' },
    ],
    'peer_self01',
    2000
  );

  assert.equal(spaces[0].peers.length, 2);
  assert.equal(spaces[0].peers.some((p) => p.peerId === 'peer_self01'), false);

  const forgotten = forgetSavedSpace(spaces, spaceId);
  assert.equal(forgotten.length, 0);
});

test('computeOfflineSpacePeers filters out online peers and builds offline orbs', () => {
  const spaceId = createSpaceId();
  let spaces = upsertSavedSpace([], { spaceId, roomCode: '123456', now: 1000 });
  spaces = mergeSpacePeers(
    spaces,
    spaceId,
    [
      { peerId: 'peer_laptop1', displayName: 'MacBook Pro', deviceKind: 'laptop' },
      { peerId: 'peer_pixel9', displayName: 'Pixel 9', deviceKind: 'phone' },
    ],
    'peer_self',
    2000
  );

  const online: ConnectedPeer[] = [
    {
      peerId: 'peer_laptop1',
      displayName: 'MacBook Pro',
      deviceKind: 'laptop',
      joinedAt: 1,
      connectionState: 'connected',
      dataChannelOpen: true,
      e2eeReady: true,
    },
  ];

  const offline = computeOfflineSpacePeers(spaces[0], online, 'peer_self');
  assert.equal(offline.length, 1);
  assert.equal(offline[0].peerId, 'peer_pixel9');
  assert.equal(offline[0].isOfflineSaved, true);
  assert.equal(offline[0].dataChannelOpen, false);
  assert.equal(formatQueuedBadgeLabel(2), '2 queued');
});
