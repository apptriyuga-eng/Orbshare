import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectRoomSafetyCodes,
  countOnlinePeers,
  deriveIslandMode,
  deriveIslandSideDot,
  getIslandGeometry,
  type DeriveIslandInput,
} from './dynamicIsland.ts';
import type { ConnectedPeer } from '../types/app.ts';

function baseInput(overrides: Partial<DeriveIslandInput> = {}): DeriveIslandInput {
  return {
    inRoom: true,
    isWifiMode: false,
    roomCode: '482910',
    isOnline: true,
    roomCardOpen: false,
    transferExpanded: false,
    offers: [],
    clipboard: null,
    completedDrop: null,
    preview: null,
    transfers: [],
    localScreenActive: false,
    localCameraActive: false,
    localWalkieActive: false,
    speakingPeerName: null,
    toast: null,
    showNotifPrompt: false,
    ...overrides,
  };
}

test('deriveIslandMode resolves idle and room-card states accurately', () => {
  assert.equal(deriveIslandMode(baseInput()), 'idle');
  assert.equal(deriveIslandMode(baseInput({ roomCardOpen: true })), 'room-card');
});

test('deriveIslandMode prioritizes urgent interactive alerts over background states', () => {
  const withTransfer = baseInput({
    transfers: [
      {
        id: 't1',
        fileId: 'f1',
        peerId: 'p1',
        peerName: 'MacBook Pro',
        direction: 'send',
        name: 'deck.pdf',
        size: 1024,
        transferredBytes: 512,
        speedBytesPerSec: 1024,
        etaSeconds: 1,
        progress: 0.5,
        status: 'transferring',
        updatedAt: Date.now(),
      },
    ],
  });
  assert.equal(deriveIslandMode(withTransfer), 'transfer-compact');
  assert.equal(
    deriveIslandMode({ ...withTransfer, transferExpanded: true }),
    'transfer-expanded'
  );

  // Incoming offers now render in IncomingOfferModal instead of hijacking the top pill
  const withOffer = deriveIslandMode({
    ...withTransfer,
    localScreenActive: true,
    toast: { kind: 'info', text: 'Dropped' },
    offers: [
      {
        fileId: 'f2',
        fromPeerId: 'p2',
        senderName: 'Pixel 9',
        senderDeviceKind: 'phone',
        name: 'photo.jpg',
        size: 2048,
        mimeType: 'image/jpeg',
        itemKind: 'file',
        totalChunks: 1,
        encrypted: true,
      },
    ],
  });
  assert.equal(withOffer, 'media-live');

  // Clipboard & Completed Drop beat preview and active transfer
  assert.equal(
    deriveIslandMode({
      ...withTransfer,
      clipboard: {
        id: 'c1',
        fromPeerId: 'p1',
        senderName: 'MacBook Pro',
        text: 'https://example.com',
        receivedAt: Date.now(),
      },
    }),
    'clipboard'
  );

  assert.equal(
    deriveIslandMode({
      ...withTransfer,
      completedDrop: {
        id: 'd1',
        name: 'report.pdf',
        size: 4096,
        mimeType: 'application/pdf',
        itemKind: 'file',
        senderName: 'Pixel 9',
        timestamp: Date.now(),
      },
    }),
    'completed-drop'
  );
});

test('deriveIslandMode resolves media-walkie, media-live, preview, and toast correctly', () => {
  assert.equal(deriveIslandMode(baseInput({ localWalkieActive: true })), 'media-walkie');
  assert.equal(
    deriveIslandMode(baseInput({ speakingPeerName: 'Pixel 9' })),
    'media-walkie'
  );
  assert.equal(deriveIslandMode(baseInput({ localScreenActive: true })), 'media-live');
  assert.equal(deriveIslandMode(baseInput({ localCameraActive: true })), 'media-live');
  assert.equal(
    deriveIslandMode(
      baseInput({
        preview: {
          fileId: 'p1',
          fromPeerId: 'peer1',
          senderName: 'Pixel 9',
          name: 'shot.png',
          size: 500,
          mimeType: 'image/png',
          itemKind: 'file',
        },
      })
    ),
    'preview'
  );
  assert.equal(
    deriveIslandMode(baseInput({ toast: { kind: 'error', text: 'Connection lost' } })),
    'toast'
  );
  assert.equal(deriveIslandMode(baseInput({ isOnline: false })), 'toast');
});

test('getIslandGeometry matches compact ~168x44 idle capsule and expanded shapes', () => {
  const idle = getIslandGeometry('idle', true);
  assert.equal(idle.widthPx, 168);
  assert.equal(idle.minHeightPx, 44);
  assert.equal(idle.expanded, false);

  const roomCard = getIslandGeometry('room-card', true);
  assert.ok(roomCard.widthPx >= 340);
  assert.equal(roomCard.expanded, true);

  const compactXfer = getIslandGeometry('transfer-compact', true);
  assert.equal(compactXfer.expanded, false);
  assert.ok(compactXfer.widthPx > idle.widthPx);
});

test('deriveIslandSideDot activates split side-dot on compact transfer, toast, and live media', () => {
  assert.equal(deriveIslandSideDot('idle', null, true).visible, false);
  const xferDot = deriveIslandSideDot('transfer-compact', null, true);
  assert.equal(xferDot.visible, true);
  assert.equal(xferDot.tone, 'emerald');
  assert.equal(xferDot.kind, 'lock');

  const toastDot = deriveIslandSideDot(
    'toast',
    { kind: 'error', text: 'Error' },
    true
  );
  assert.equal(toastDot.visible, true);
  assert.equal(toastDot.tone, 'rose');

  const liveDot = deriveIslandSideDot('media-live', null, true);
  assert.equal(liveDot.visible, true);
  assert.equal(liveDot.kind, 'live');
});

test('collectRoomSafetyCodes & countOnlinePeers exclude offline saved placeholders', () => {
  const peers: ConnectedPeer[] = [
    {
      peerId: 'p1',
      displayName: 'MacBook Pro',
      deviceKind: 'laptop',
      joinedAt: 1,
      connectionState: 'connected',
      dataChannelOpen: true,
      e2eeReady: true,
      verificationCode: '4829',
    },
    {
      peerId: 'p2',
      displayName: 'iPad Air',
      deviceKind: 'tablet',
      joinedAt: 2,
      connectionState: 'disconnected',
      dataChannelOpen: false,
      e2eeReady: false,
      verificationCode: '9999',
      isOfflineSaved: true,
    },
  ];
  assert.equal(countOnlinePeers(peers), 1);
  assert.deepEqual(collectRoomSafetyCodes(peers), [
    { peerId: 'p1', displayName: 'MacBook Pro', code: '4829' },
  ]);
});
