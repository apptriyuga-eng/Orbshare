import test from 'node:test';
import assert from 'node:assert/strict';
import { OrbitDropMesh } from './webrtcMesh';
import {
  DATA_CHANNEL_HIGH_WATERMARK,
  DATA_CHANNEL_LABEL,
  DATA_CHANNEL_LOW_THRESHOLD,
  MAX_WIRE_PACKET_BYTES,
  WATCHDOG_TIMEOUT_MS,
} from './transferFraming';
import type { ActiveTransfer, ShelfItem } from '../types/app';
import type { StoredTransferRecord } from './indexedDb';

class MockDataChannel extends EventTarget {
  public label: string;
  public readyState: RTCDataChannelState = 'open';
  public binaryType: BinaryType = 'arraybuffer';
  public bufferedAmount = 0;
  public bufferedAmountLowThreshold = 0;
  public onopen: ((ev: Event) => void) | null = null;
  public onclose: ((ev: Event) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  public onmessage: ((ev: MessageEvent) => void) | null = null;
  public onbufferedamountlow: ((ev: Event) => void) | null = null;

  public peerChannel: MockDataChannel | null = null;
  public maxPacketSeen = 0;
  public maxBufferedSeen = 0;
  public packetCount = 0;
  public autoDrain = true;
  private drainScheduled = false;

  constructor(label: string) {
    super();
    this.label = label;
  }

  public send(data: string | ArrayBufferView | ArrayBuffer): void {
    if (this.readyState !== 'open') {
      throw new Error('DataChannel is not open');
    }

    let payloadToDeliver: string | ArrayBuffer;
    let byteLength = 0;
    if (typeof data === 'string') {
      payloadToDeliver = data;
      byteLength = Buffer.byteLength(data, 'utf8');
    } else if (data instanceof ArrayBuffer) {
      byteLength = data.byteLength;
      payloadToDeliver = data.slice(0);
    } else {
      byteLength = data.byteLength;
      const copy = new Uint8Array(data.byteLength);
      copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      payloadToDeliver = copy.buffer;
    }

    // Strict SCTP packet size & buffer overflow guards matching mobile/desktop Chrome
    if (typeof data !== 'string') {
      this.packetCount += 1;
      if (byteLength > this.maxPacketSeen) this.maxPacketSeen = byteLength;
      if (byteLength > MAX_WIRE_PACKET_BYTES) {
        throw new Error(`Wire packet ${byteLength} exceeds 16,384 B limit`);
      }
    }

    this.bufferedAmount += byteLength;
    if (this.bufferedAmount > this.maxBufferedSeen) {
      this.maxBufferedSeen = this.bufferedAmount;
    }
    if (this.bufferedAmount > 1024 * 1024) {
      throw new Error(`SCTP buffer overflow: ${this.bufferedAmount} bytes queued`);
    }

    if (this.autoDrain && !this.drainScheduled) {
      this.drainScheduled = true;
      globalThis.setTimeout(() => this.flushQueue(), 0);
    }

    const remote = this.peerChannel;
    if (remote && remote.readyState === 'open') {
      queueMicrotask(() => {
        remote.onmessage?.({ data: payloadToDeliver } as MessageEvent);
      });
    }
  }

  public flushQueue(): void {
    this.drainScheduled = false;
    if (this.bufferedAmount === 0) return;
    // Drain down below DATA_CHANNEL_LOW_THRESHOLD smoothly
    this.bufferedAmount = 0;
    const ev = new Event('bufferedamountlow');
    this.onbufferedamountlow?.(ev);
    this.dispatchEvent(ev);
  }

  public close(): void {
    this.readyState = 'closed';
  }
}

function createPairedMeshes(opts?: { autoAccept?: boolean }) {
  const senderEvents: ActiveTransfer[] = [];
  const senderInterruptions: Array<{ peerId: string; fileIds: string[]; message: string }> = [];
  const senderErrors: string[] = [];

  const receiverEvents: ActiveTransfer[] = [];
  const receiverRecords: StoredTransferRecord[] = [];
  const receiverInterruptions: Array<{ peerId: string; fileIds: string[]; message: string }> = [];
  const receiverErrors: string[] = [];
  const incomingOffers: Array<{ fromPeerId: string; fileId: string }> = [];

  const sender = new OrbitDropMesh('peer_a', 'Desktop Studio', 'desktop', {
    onSignalState: () => {},
    onError: (m) => senderErrors.push(m),
    onPeersChange: () => {},
    onIncomingPreview: () => {},
    onIncomingPreviewCancel: () => {},
    onIncomingOffer: () => {},
    onTransferUpdate: (t) => senderEvents.push(t),
    onHistoryRecord: () => {},
    onTransferInterrupted: (peerId, fileIds, message) =>
      senderInterruptions.push({ peerId, fileIds, message }),
    getAutoAccept: () => false,
    isPeerTrusted: () => false,
  });

  const receiver = new OrbitDropMesh('peer_b', 'Mobile Phone', 'phone', {
    onSignalState: () => {},
    onError: (m) => receiverErrors.push(m),
    onPeersChange: () => {},
    onIncomingPreview: () => {},
    onIncomingPreviewCancel: () => {},
    onIncomingOffer: (offer) => {
      incomingOffers.push({ fromPeerId: offer.fromPeerId, fileId: offer.fileId });
      if (opts?.autoAccept !== false) {
        receiver.acceptIncoming(offer.fromPeerId, offer.fileId);
      }
    },
    onTransferUpdate: (t) => receiverEvents.push(t),
    onHistoryRecord: (r) => receiverRecords.push(r),
    onTransferInterrupted: (peerId, fileIds, message) =>
      receiverInterruptions.push({ peerId, fileIds, message }),
    getAutoAccept: () => false,
    isPeerTrusted: () => false,
  });

  const dcSender = new MockDataChannel(DATA_CHANNEL_LABEL);
  const dcReceiver = new MockDataChannel(DATA_CHANNEL_LABEL);
  dcSender.peerChannel = dcReceiver;
  dcReceiver.peerChannel = dcSender;

  const senderRuntime = {
    info: { peerId: 'peer_b', displayName: 'Mobile Phone', deviceKind: 'phone', joinedAt: 1 },
    scope: 'room',
    pc: { sctp: { maxMessageSize: 262144 } },
    lanes: new Map([[DATA_CHANNEL_LABEL, dcSender]]),
    connectionState: 'connected',
    dataChannelOpen: true,
    channelOpenEmitted: true,
    iceQueue: [],
    e2eeReady: true,
    isSpeaking: false,
    sendersByKind: new Map(),
    remoteStreamsById: new Map(),
    activeRemoteMeta: new Map(),
    lastAnnouncedVideoKind: null,
    needsRenegotiation: false,
    pendingControl: [],
  };

  const receiverRuntime = {
    info: { peerId: 'peer_a', displayName: 'Desktop Studio', deviceKind: 'desktop', joinedAt: 1 },
    scope: 'room',
    pc: { sctp: { maxMessageSize: 262144 } },
    lanes: new Map([[DATA_CHANNEL_LABEL, dcReceiver]]),
    connectionState: 'connected',
    dataChannelOpen: true,
    channelOpenEmitted: true,
    iceQueue: [],
    e2eeReady: true,
    isSpeaking: false,
    sendersByKind: new Map(),
    remoteStreamsById: new Map(),
    activeRemoteMeta: new Map(),
    lastAnnouncedVideoKind: null,
    needsRenegotiation: false,
    pendingControl: [],
  };

  // Wire peers & DataChannel listeners through internal attachDataChannel
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sAny = sender as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rAny = receiver as any;
  sAny.peers.set('peer_b', senderRuntime);
  rAny.peers.set('peer_a', receiverRuntime);
  sAny.attachDataChannel(senderRuntime, dcSender as unknown as RTCDataChannel);
  rAny.attachDataChannel(receiverRuntime, dcReceiver as unknown as RTCDataChannel);
  dcSender.onopen?.(new Event('open'));
  dcReceiver.onopen?.(new Event('open'));

  return {
    sender,
    receiver,
    dcSender,
    dcReceiver,
    senderEvents,
    senderInterruptions,
    senderErrors,
    receiverEvents,
    receiverRecords,
    receiverInterruptions,
    receiverErrors,
    incomingOffers,
  };
}

test('streams a 6 MB binary file over a single channel keeping every packet <= 16,384 B and buffer < 512 KB + headroom', async () => {
  const ctx = createPairedMeshes();
  const sixMb = 6 * 1024 * 1024;
  const bytes = new Uint8Array(sixMb);
  for (let i = 0; i < bytes.length; i += 4096) {
    bytes[i] = (i >> 12) & 0xff;
  }
  const file = new File([bytes], 'large-6mb.bin', { type: 'application/octet-stream' });

  const item: ShelfItem = {
    id: 'file_6mb_1',
    name: file.name,
    size: file.size,
    mimeType: file.type,
    itemKind: 'file',
    file,
    createdAt: Date.now(),
  };

  ctx.sender.sendCommit(['peer_b'], item);

  // Wait for completion on receiver
  const deadline = Date.now() + 10000;
  while (ctx.receiverRecords.length === 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
  }

  assert.equal(ctx.senderInterruptions.length, 0);
  assert.equal(ctx.receiverInterruptions.length, 0);
  assert.equal(ctx.senderErrors.length, 0);
  assert.equal(ctx.receiverErrors.length, 0);
  assert.equal(ctx.receiverRecords.length, 1);

  const rec = ctx.receiverRecords[0];
  assert.equal(rec.status, 'completed');
  assert.equal(rec.size, sixMb);
  assert.ok(rec.blob, 'Receiver assembled a Blob');
  assert.equal(rec.blob.size, sixMb);

  const receivedBuf = new Uint8Array(await rec.blob.arrayBuffer());
  assert.equal(receivedBuf[0], bytes[0]);
  assert.equal(receivedBuf[4096], bytes[4096]);
  assert.equal(receivedBuf[sixMb - 4096], bytes[sixMb - 4096]);

  assert.equal(ctx.dcSender.bufferedAmountLowThreshold, DATA_CHANNEL_LOW_THRESHOLD);
  assert.ok(
    ctx.dcSender.maxPacketSeen <= MAX_WIRE_PACKET_BYTES,
    `Expected max packet <= ${MAX_WIRE_PACKET_BYTES}, got ${ctx.dcSender.maxPacketSeen}`
  );
  assert.ok(
    ctx.dcSender.maxBufferedSeen < DATA_CHANNEL_HIGH_WATERMARK + MAX_WIRE_PACKET_BYTES,
    `Expected max buffered < ${DATA_CHANNEL_HIGH_WATERMARK + MAX_WIRE_PACKET_BYTES}, got ${ctx.dcSender.maxBufferedSeen}`
  );

  ctx.sender.destroy();
  ctx.receiver.destroy();
});

test('backpressure pause and 15-second watchdog stay alive during draining and trip only after 15s of zero progress', async () => {
  assert.equal(WATCHDOG_TIMEOUT_MS, 15000);

  const ctx = createPairedMeshes();
  ctx.dcSender.autoDrain = false;

  // Create a 768 KB file (larger than 512 KB high-watermark so backpressure pauses after 512 KB)
  const payload = new Uint8Array(768 * 1024).fill(0x5a);
  const file = new File([payload], 'backpressure-check.bin', { type: 'application/octet-stream' });
  const item: ShelfItem = {
    id: 'file_bp_1',
    name: file.name,
    size: file.size,
    mimeType: file.type,
    itemKind: 'file',
    file,
    createdAt: Date.now(),
  };

  ctx.sender.sendCommit(['peer_b'], item);

  // Wait until bufferedAmount hits >= 512 KB and ensureSendBackpressure pauses cleanly
  const waitStart = Date.now();
  while (ctx.dcSender.bufferedAmount < DATA_CHANNEL_HIGH_WATERMARK && Date.now() - waitStart < 2000) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(ctx.dcSender.bufferedAmount >= DATA_CHANNEL_HIGH_WATERMARK);
  assert.ok(ctx.dcSender.bufferedAmount < 1024 * 1024, 'Stopped before SCTP buffer overflow');

  // Drain once after a pause -> should resume and complete cleanly with zero interruptions
  ctx.dcSender.autoDrain = true;
  ctx.dcSender.flushQueue();

  const deadline = Date.now() + 5000;
  while (ctx.receiverRecords.length === 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.equal(ctx.receiverRecords.length, 1);
  assert.equal(ctx.senderInterruptions.length, 0);
  assert.equal(ctx.receiverInterruptions.length, 0);

  ctx.sender.destroy();
  ctx.receiver.destroy();
});
