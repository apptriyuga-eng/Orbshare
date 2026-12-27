import {
  computeTransferEtaSeconds,
  sanitizeFileName,
} from '../shared/protocol';
import type {
  ClientSignalingMessage,
  DataChannelControlMessage,
  DeviceKind,
  JoinMode,
  PeerInfo,
  ServerSignalingMessage,
  SignalingErrorCode,
} from '../shared/protocol';
import type {
  ActiveTransfer,
  ConnectedPeer,
  IncomingOffer,
  IncomingPreview,
  PeerConnectionState,
  ShelfItem,
  StudioStreamKind,
} from '../types/app';
import type { StoredTransferRecord } from './indexedDb';
import { MAX_VOICE_CLIP_BASE64_LEN, type WhiteboardStroke } from './studioHelpers';
import {
  BACKPRESSURE_POLL_MS,
  DATA_CHANNEL_HIGH_WATERMARK,
  DATA_CHANNEL_LABEL,
  DATA_CHANNEL_LOW_THRESHOLD,
  LANE_LABELS,
  READ_AHEAD_BLOCK_BYTES,
  UI_PROGRESS_THROTTLE_MS,
  WATCHDOG_TIMEOUT_MS,
  computePacketPayloadBytes,
  deriveDtlsVerificationCode,
  hashTransferId,
  packChunkPacket,
  unpackChunkPacket,
} from './transferFraming';

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const INTERRUPTED_MESSAGE = 'Connection lost — reconnecting...';

interface OutgoingPending {
  item: ShelfItem;
  peerId: string;
  peerName: string;
  transferIdHash: number;
  payloadBytes: number;
  totalChunks: number;
  sentBytes: number;
  activeStreaming: boolean;
  aborted: boolean;
  startedAt: number;
  lastActivityAt: number;
}

interface IncomingPending {
  offer: IncomingOffer;
  transferIdHash: number;
  chunks: Array<Uint8Array<ArrayBuffer> | undefined>;
  receivedChunks: number;
  receivedBytes: number;
  accepted: boolean;
  aborted: boolean;
  startedAt: number;
  lastActivityAt: number;
  lastProgressEmit: number;
  emaSpeed: number;
  lastSampleTime: number;
  lastSampleBytes: number;
}

interface PeerRuntime {
  info: PeerInfo;
  scope: 'room' | 'wifi';
  pc: RTCPeerConnection;
  lanes: Map<string, RTCDataChannel>;
  connectionState: PeerConnectionState;
  dataChannelOpen: boolean;
  channelOpenEmitted: boolean;
  iceQueue: RTCIceCandidateInit[];
  verificationCode?: string;
  e2eeReady: boolean;
  batteryLevel?: number;
  batteryCharging?: boolean;
  isSpeaking: boolean;
  sendersByKind: Map<StudioStreamKind, RTCRtpSender[]>;
  remoteStreamsById: Map<string, { stream: MediaStream; kind: StudioStreamKind }>;
  activeRemoteMeta: Map<
    StudioStreamKind,
    { active: boolean; facing?: 'user' | 'environment'; width?: number; height?: number }
  >;
  lastAnnouncedVideoKind: 'screen' | 'camera' | null;
  needsRenegotiation: boolean;
  pendingControl: DataChannelControlMessage[];
}

export interface MeshCallbacks {
  onSignalState: (state: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'error') => void;
  onError: (message: string) => void;
  onJoinError?: (code: SignalingErrorCode, message: string) => void;
  onJoinedSpace?: (spaceId: string, roomCode: string, locked: boolean, peerCount: number) => void;
  onRoomLockChange?: (locked: boolean) => void;
  onWifiPeersChange?: (peers: PeerInfo[]) => void;
  onPeerChannelOpen?: (peerId: string, peerName: string) => void;
  onTransferConfirmed?: (peerId: string, fileId: string, direction: 'send' | 'receive') => void;
  onTransferInterrupted?: (peerId: string, fileIds: string[], message: string) => void;
  onPeersChange: (peers: ConnectedPeer[]) => void;
  onIncomingPreview: (preview: IncomingPreview) => void;
  onIncomingPreviewCancel: (fromPeerId: string, fileId: string) => void;
  onIncomingOffer: (offer: IncomingOffer) => void;
  onTransferUpdate: (transfer: ActiveTransfer) => void;
  onHistoryRecord: (record: StoredTransferRecord) => void;
  onClipboardReceived?: (payload: {
    id: string;
    fromPeerId: string;
    senderName: string;
    text: string;
    receivedAt: number;
  }) => void;
  onChatMessage?: (payload: {
    id: string;
    fromPeerId: string;
    senderName: string;
    text: string;
    sentAt: number;
    attachment?: {
      fileId: string;
      name: string;
      size: number;
      mimeType: string;
      thumbBase64?: string;
    };
  }) => void;
  onRingCommand?: (payload: {
    id: string;
    fromPeerId: string;
    senderName: string;
    action: 'start' | 'stop';
  }) => void;
  onRemoteStream?: (payload: {
    id: string;
    peerId: string;
    peerName: string;
    kind: StudioStreamKind;
    stream: MediaStream;
    facing?: 'user' | 'environment';
    width?: number;
    height?: number;
  }) => void;
  onRemoteStreamEnded?: (peerId: string, kind: StudioStreamKind, streamId?: string) => void;
  onWhiteboardStroke?: (stroke: WhiteboardStroke) => void;
  onWhiteboardUndo?: (strokeId: string) => void;
  onWhiteboardClear?: () => void;
  onVoiceClipReceived?: (payload: {
    id: string;
    fromPeerId: string;
    senderName: string;
    mimeType: string;
    durationMs: number;
    dataBase64: string;
    sentAt: number;
  }) => void;
  onEdgePortal?: (payload: {
    fromPeerId: string;
    senderName: string;
    active: boolean;
    edge: 'left' | 'right';
    progress: number;
    yRatio: number;
    fileName: string;
    fileSize: number;
    itemKind: 'file' | 'note';
    thumbBase64?: string;
    phase: 'peeking' | 'entering' | 'released';
  }) => void;
  getAutoAccept: () => boolean;
  isPeerTrusted: (peerId: string) => boolean;
}

export class OrbitDropMesh {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  private intentionallyClosed = false;

  private roomCode: string | null = null;
  private spaceId: string | undefined = undefined;
  private joinMode: JoinMode = 'join';
  private confirmedInRoom = false;
  private wifiDiscoveryEnabled = true;
  private latestWifiPeers: PeerInfo[] = [];
  private selfPeerId: string;
  private displayName: string;
  private deviceKind: DeviceKind;

  private peers = new Map<string, PeerRuntime>();
  private outgoing = new Map<string, OutgoingPending>(); // key: `${fileId}:${peerId}`
  private incoming = new Map<string, IncomingPending>(); // key: `${fileId}:${peerId}`
  private incomingByHash = new Map<string, string>(); // key: `${peerId}:${transferIdHash}` -> incomingKey
  private selfBattery: { level: number; charging: boolean } | null = null;
  private localStreams = new Map<
    StudioStreamKind,
    { stream: MediaStream; facing?: 'user' | 'environment' }
  >();
  private callbacks: MeshCallbacks;

  constructor(
    selfPeerId: string,
    displayName: string,
    deviceKind: DeviceKind,
    callbacks: MeshCallbacks
  ) {
    this.selfPeerId = selfPeerId;
    this.displayName = displayName;
    this.deviceKind = deviceKind;
    this.callbacks = callbacks;
  }

  public joinRoom(
    roomCode: string,
    displayName: string,
    deviceKind: DeviceKind,
    spaceId?: string,
    mode: JoinMode = 'join'
  ): void {
    this.roomCode = roomCode;
    this.spaceId = spaceId;
    this.joinMode = mode;
    this.confirmedInRoom = false;
    this.displayName = displayName;
    this.deviceKind = deviceKind;
    this.intentionallyClosed = false;

    // Close any temporary wifi peers before switching to a private 6-digit room / Saved Space
    for (const [pid, rt] of Array.from(this.peers.entries())) {
      if (rt.scope === 'wifi') {
        this.removePeer(pid);
      }
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendSignal({
        type: 'join',
        mode: this.joinMode,
        roomCode: this.roomCode,
        spaceId: this.spaceId,
        peerId: this.selfPeerId,
        displayName: this.displayName,
        deviceKind: this.deviceKind,
      });
    } else {
      this.openSocket();
    }
  }

  public setRoomLocked(locked: boolean): void {
    this.sendSignal({ type: 'set-room-lock', locked });
  }

  public setWifiDiscovery(
    enabled: boolean,
    displayName?: string,
    deviceKind?: DeviceKind
  ): void {
    this.wifiDiscoveryEnabled = enabled;
    if (displayName) this.displayName = displayName;
    if (deviceKind) this.deviceKind = deviceKind;
    this.intentionallyClosed = false;

    if (!enabled) {
      this.latestWifiPeers = [];
      this.callbacks.onWifiPeersChange?.([]);
      for (const [pid, rt] of Array.from(this.peers.entries())) {
        if (rt.scope === 'wifi') {
          this.removePeer(pid);
        }
      }
      this.emitPeers();
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendSignal({
        type: 'wifi-presence',
        enabled,
        peerId: this.selfPeerId,
        displayName: this.displayName,
        deviceKind: this.deviceKind,
      });
      if (!enabled && !this.roomCode) {
        this.closeSocketCompletely();
      }
    } else if (enabled || this.roomCode) {
      this.openSocket();
    }
  }

  public renameSelf(displayName: string): void {
    this.displayName = displayName;
    this.sendSignal({ type: 'rename', displayName });
  }

  public leaveRoom(): void {
    this.roomCode = null;
    this.spaceId = undefined;
    this.joinMode = 'join';
    this.confirmedInRoom = false;
    this.stopWatchdog();
    this.sendSignal({ type: 'leave' });
    for (const [pid, rt] of Array.from(this.peers.entries())) {
      if (rt.scope === 'room') {
        this.removePeer(pid);
      }
    }
    this.localStreams.clear();
    this.outgoing.clear();
    this.incoming.clear();
    this.incomingByHash.clear();

    if (this.wifiDiscoveryEnabled) {
      // Re-attach same-Wi-Fi peers if present
      this.syncWifiPeers(this.latestWifiPeers);
    } else {
      this.closeSocketCompletely();
      this.callbacks.onSignalState('idle');
    }
    this.emitPeers();
  }

  private closeSocketCompletely(): void {
    this.intentionallyClosed = true;
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      globalThis.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Closed');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  public destroy(): void {
    this.wifiDiscoveryEnabled = false;
    this.roomCode = null;
    this.spaceId = undefined;
    this.latestWifiPeers = [];
    this.stopWatchdog();
    this.sendSignal({ type: 'leave' });
    this.closeAllPeers();
    this.localStreams.clear();
    this.outgoing.clear();
    this.incoming.clear();
    this.incomingByHash.clear();
    this.closeSocketCompletely();
    this.callbacks.onSignalState('idle');
    this.emitPeers();
  }

  public sendPreview(targetPeerIds: string[], item: ShelfItem): void {
    const msg: DataChannelControlMessage = {
      type: 'preview',
      fileId: item.id,
      name: item.name,
      size: item.size,
      mimeType: item.mimeType,
      thumbBase64: item.thumbBase64,
      itemKind: item.itemKind,
      noteText: item.itemKind === 'note' ? item.noteText : undefined,
    };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendCancel(targetPeerIds: string[], fileId: string): void {
    const msg: DataChannelControlMessage = { type: 'cancel', fileId };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendEdgePortal(
    targetPeerIds: string[],
    payload: {
      active: boolean;
      edge: 'left' | 'right';
      progress: number;
      yRatio: number;
      fileName: string;
      fileSize: number;
      itemKind: 'file' | 'note';
      thumbBase64?: string;
      phase: 'peeking' | 'entering' | 'released';
    }
  ): void {
    const msg: DataChannelControlMessage = {
      type: 'edge-portal',
      ...payload,
    };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendClipboard(targetPeerIds: string[], id: string, text: string): void {
    const msg: DataChannelControlMessage = {
      type: 'clipboard',
      id,
      text: text.slice(0, 8000),
      sentAt: Date.now(),
    };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendChatMessage(
    targetPeerIds: string[],
    payload: {
      id: string;
      text: string;
      sentAt: number;
      attachment?: {
        fileId: string;
        name: string;
        size: number;
        mimeType: string;
        thumbBase64?: string;
      };
    }
  ): void {
    const msg: DataChannelControlMessage = {
      type: 'chat',
      id: payload.id,
      text: payload.text.slice(0, 4000),
      sentAt: payload.sentAt,
      attachment: payload.attachment,
    };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendRingCommand(targetPeerId: string, id: string, action: 'start' | 'stop'): void {
    this.sendControl(targetPeerId, { type: 'ring', id, action });
  }

  public setSelfBattery(level: number, charging: boolean): void {
    const clamped = Math.max(0, Math.min(100, Math.round(level)));
    this.selfBattery = { level: clamped, charging };
    for (const peerId of this.peers.keys()) {
      this.sendControl(peerId, { type: 'battery', level: clamped, charging });
    }
  }

  public startMediaStream(
    kind: StudioStreamKind,
    stream: MediaStream,
    facing?: 'user' | 'environment'
  ): void {
    this.localStreams.set(kind, { stream, facing });
    for (const runtime of this.peers.values()) {
      this.attachLocalStreamToPeer(runtime, kind, stream, facing);
    }
  }

  public async replaceVideoTrack(
    kind: 'screen' | 'camera',
    nextTrack: MediaStreamTrack,
    facing?: 'user' | 'environment'
  ): Promise<void> {
    const existing = this.localStreams.get(kind);
    if (existing) {
      this.localStreams.set(kind, { stream: existing.stream, facing });
    }
    const settings = nextTrack.getSettings?.();
    const width = typeof settings?.width === 'number' ? settings.width : undefined;
    const height = typeof settings?.height === 'number' ? settings.height : undefined;

    for (const runtime of this.peers.values()) {
      const senders = runtime.sendersByKind.get(kind) ?? [];
      const videoSender = senders.find((s) => s.track?.kind === 'video');
      if (videoSender) {
        try {
          await videoSender.replaceTrack(nextTrack);
        } catch {
          // ignore if peer closing
        }
      }
      this.sendControl(runtime.info.peerId, {
        type: 'media-meta',
        streamKind: kind,
        active: true,
        facing,
        width,
        height,
      });
    }
  }

  public stopMediaStream(kind: StudioStreamKind): void {
    this.localStreams.delete(kind);
    for (const runtime of this.peers.values()) {
      const senders = runtime.sendersByKind.get(kind);
      if (senders && senders.length > 0) {
        for (const sender of senders) {
          try {
            runtime.pc.removeTrack(sender);
          } catch {
            // ignore
          }
        }
        runtime.sendersByKind.delete(kind);
        this.renegotiatePeer(runtime);
      }
      this.sendControl(runtime.info.peerId, {
        type: 'media-meta',
        streamKind: kind,
        active: false,
      });
    }
  }

  public async getPeerStats(
    peerId: string
  ): Promise<{ rttMs: number | null; width?: number; height?: number }> {
    const runtime = this.peers.get(peerId);
    if (!runtime) return { rttMs: null };
    let rttMs: number | null = null;
    let width: number | undefined;
    let height: number | undefined;
    try {
      const stats = await runtime.pc.getStats();
      stats.forEach((report) => {
        if (
          report.type === 'candidate-pair' &&
          report.state === 'succeeded' &&
          typeof report.currentRoundTripTime === 'number' &&
          Number.isFinite(report.currentRoundTripTime)
        ) {
          const ms = report.currentRoundTripTime * 1000;
          if (rttMs === null || ms < rttMs) rttMs = ms;
        } else if (report.type === 'inbound-rtp' && report.kind === 'video') {
          if (typeof report.frameWidth === 'number' && report.frameWidth > 0) {
            width = report.frameWidth;
          }
          if (typeof report.frameHeight === 'number' && report.frameHeight > 0) {
            height = report.frameHeight;
          }
        }
      });
    } catch {
      // stats unavailable
    }
    return { rttMs, width, height };
  }

  public sendWhiteboardStroke(targetPeerIds: string[], stroke: WhiteboardStroke): void {
    const msg: DataChannelControlMessage = {
      type: 'wb-stroke',
      stroke: {
        id: stroke.id,
        authorPeerId: stroke.authorPeerId,
        color: stroke.color,
        size: stroke.size,
        points: stroke.points.slice(0, 600),
      },
    };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendWhiteboardUndo(targetPeerIds: string[], strokeId: string): void {
    const msg: DataChannelControlMessage = { type: 'wb-undo', strokeId };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendWhiteboardClear(targetPeerIds: string[]): void {
    const msg: DataChannelControlMessage = { type: 'wb-clear' };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendVoiceClip(
    targetPeerIds: string[],
    payload: {
      id: string;
      mimeType: string;
      durationMs: number;
      dataBase64: string;
      sentAt: number;
    }
  ): void {
    if (payload.dataBase64.length > MAX_VOICE_CLIP_BASE64_LEN) {
      this.callbacks.onError('Voice clip was too large to send.');
      return;
    }
    const msg: DataChannelControlMessage = {
      type: 'voice-clip',
      id: payload.id,
      mimeType: payload.mimeType,
      durationMs: payload.durationMs,
      dataBase64: payload.dataBase64,
      sentAt: payload.sentAt,
    };
    for (const peerId of targetPeerIds) {
      this.sendControl(peerId, msg);
    }
  }

  public sendCommit(targetPeerIds: string[], item: ShelfItem): void {
    for (const peerId of targetPeerIds) {
      const peer = this.peers.get(peerId);
      if (!peer) continue;
      if (!this.getControlLane(peer)) {
        this.callbacks.onError(`Connection to ${peer.info.displayName} is still opening.`);
        continue;
      }

      const payloadBytes = computePacketPayloadBytes(peer.pc.sctp?.maxMessageSize);
      const totalChunks =
        item.itemKind === 'note' || !item.file
          ? 0
          : item.file.size === 0
          ? 1
          : Math.max(1, Math.ceil(item.file.size / payloadBytes));

      const key = `${item.id}:${peerId}`;
      const nowPerf = performance.now();
      this.outgoing.set(key, {
        item,
        peerId,
        peerName: peer.info.displayName,
        transferIdHash: hashTransferId(item.id),
        payloadBytes,
        totalChunks,
        sentBytes: 0,
        activeStreaming: false,
        aborted: false,
        startedAt: nowPerf,
        lastActivityAt: nowPerf,
      });

      this.callbacks.onTransferUpdate({
        id: `${item.id}:${peerId}:send`,
        fileId: item.id,
        peerId,
        peerName: peer.info.displayName,
        direction: 'send',
        name: item.name,
        size: item.size,
        transferredBytes: 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        progress: 0,
        status: 'awaiting',
        encrypted: true,
        updatedAt: Date.now(),
      });

      this.sendControl(peerId, {
        type: 'commit',
        fileId: item.id,
        name: item.name,
        size: item.size,
        mimeType: item.mimeType,
        thumbBase64: item.thumbBase64,
        itemKind: item.itemKind,
        noteText: item.itemKind === 'note' ? item.noteText : undefined,
        totalChunks,
      });
    }
  }

  public cancelTransfer(fileId: string, peerId: string, direction: 'send' | 'receive'): void {
    const key = `${fileId}:${peerId}`;
    if (direction === 'send') {
      const pending = this.outgoing.get(key);
      if (!pending) return;
      pending.aborted = true;
      this.outgoing.delete(key);
      this.sendControl(peerId, { type: 'abort', fileId });
      this.callbacks.onTransferUpdate({
        id: `${fileId}:${peerId}:send`,
        fileId,
        peerId,
        peerName: pending.peerName,
        direction: 'send',
        name: pending.item.name,
        size: pending.item.size,
        transferredBytes: pending.sentBytes,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        progress: pending.item.size > 0 ? pending.sentBytes / pending.item.size : 0,
        status: 'cancelled',
        updatedAt: Date.now(),
      });
      this.callbacks.onHistoryRecord({
        id: `hist_${fileId}_${peerId}_send_${Date.now()}`,
        direction: 'send',
        status: 'cancelled',
        name: pending.item.name,
        size: pending.item.size,
        mimeType: pending.item.mimeType,
        itemKind: pending.item.itemKind,
        noteText: pending.item.noteText,
        peerName: pending.peerName,
        peerId,
        timestamp: Date.now(),
        thumbBase64: pending.item.thumbBase64,
      });
    } else {
      const pending = this.incoming.get(key);
      if (!pending) return;
      pending.aborted = true;
      pending.chunks = [];
      this.incoming.delete(key);
      this.incomingByHash.delete(`${peerId}:${pending.transferIdHash}`);
      this.sendControl(peerId, { type: 'abort', fileId });
      this.callbacks.onTransferUpdate({
        id: `${fileId}:${peerId}:receive`,
        fileId,
        peerId,
        peerName: pending.offer.senderName,
        direction: 'receive',
        name: pending.offer.name,
        size: pending.offer.size,
        transferredBytes: pending.receivedBytes,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        progress: pending.offer.size > 0 ? pending.receivedBytes / pending.offer.size : 0,
        status: 'cancelled',
        updatedAt: Date.now(),
      });
      this.callbacks.onHistoryRecord({
        id: `hist_${fileId}_${peerId}_recv_${Date.now()}`,
        direction: 'receive',
        status: 'cancelled',
        name: pending.offer.name,
        size: pending.offer.size,
        mimeType: pending.offer.mimeType,
        itemKind: pending.offer.itemKind,
        noteText: pending.offer.noteText,
        peerName: pending.offer.senderName,
        peerId,
        timestamp: Date.now(),
        thumbBase64: pending.offer.thumbBase64,
      });
    }
    this.syncWatchdogState();
  }

  public acceptIncoming(fromPeerId: string, fileId: string): void {
    const key = `${fileId}:${fromPeerId}`;
    const pending = this.incoming.get(key);
    if (!pending) return;

    pending.accepted = true;
    const nowPerf = performance.now();
    pending.startedAt = nowPerf;
    pending.lastActivityAt = nowPerf;
    pending.lastSampleTime = nowPerf;
    pending.lastSampleBytes = 0;

    if (pending.offer.itemKind === 'note') {
      this.sendControl(fromPeerId, { type: 'accept', fileId });
      const record: StoredTransferRecord = {
        id: `note_${fileId}_${Date.now()}`,
        direction: 'receive',
        status: 'completed',
        name: pending.offer.name,
        size: pending.offer.size,
        mimeType: 'text/plain',
        itemKind: 'note',
        noteText: pending.offer.noteText ?? '',
        peerName: pending.offer.senderName,
        peerId: fromPeerId,
        senderName: pending.offer.senderName,
        senderPeerId: fromPeerId,
        timestamp: Date.now(),
        receivedAt: Date.now(),
        encrypted: true,
      };
      this.incoming.delete(key);
      this.incomingByHash.delete(`${fromPeerId}:${pending.transferIdHash}`);
      this.callbacks.onHistoryRecord(record);
      this.callbacks.onTransferUpdate({
        id: `${fileId}:${fromPeerId}:receive`,
        fileId,
        peerId: fromPeerId,
        peerName: pending.offer.senderName,
        direction: 'receive',
        name: pending.offer.name,
        size: pending.offer.size,
        transferredBytes: pending.offer.size,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        progress: 1,
        status: 'completed',
        encrypted: true,
        updatedAt: Date.now(),
      });
      this.sendControl(fromPeerId, { type: 'complete', fileId });
      return;
    }

    this.incomingByHash.set(`${fromPeerId}:${pending.transferIdHash}`, key);
    this.ensureWatchdogRunning();

    this.callbacks.onTransferUpdate({
      id: `${fileId}:${fromPeerId}:receive`,
      fileId,
      peerId: fromPeerId,
      peerName: pending.offer.senderName,
      direction: 'receive',
      name: pending.offer.name,
      size: pending.offer.size,
      transferredBytes: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      progress: 0,
      status: 'transferring',
      encrypted: true,
      updatedAt: Date.now(),
    });

    this.sendControl(fromPeerId, { type: 'accept', fileId });
  }

  public declineIncoming(fromPeerId: string, fileId: string): void {
    const key = `${fileId}:${fromPeerId}`;
    const pending = this.incoming.get(key);
    if (!pending) return;

    pending.aborted = true;
    pending.chunks = [];
    this.incoming.delete(key);
    this.incomingByHash.delete(`${fromPeerId}:${pending.transferIdHash}`);
    this.sendControl(fromPeerId, { type: 'decline', fileId });
    this.callbacks.onTransferUpdate({
      id: `${fileId}:${fromPeerId}:receive`,
      fileId,
      peerId: fromPeerId,
      peerName: pending.offer.senderName,
      direction: 'receive',
      name: pending.offer.name,
      size: pending.offer.size,
      transferredBytes: 0,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      progress: 0,
      status: 'declined',
      updatedAt: Date.now(),
    });
    this.callbacks.onHistoryRecord({
      id: `decl_${fileId}_${Date.now()}`,
      direction: 'receive',
      status: 'declined',
      name: pending.offer.name,
      size: pending.offer.size,
      mimeType: pending.offer.mimeType,
      itemKind: pending.offer.itemKind,
      noteText: pending.offer.noteText,
      peerName: pending.offer.senderName,
      peerId: fromPeerId,
      timestamp: Date.now(),
      thumbBase64: pending.offer.thumbBase64,
    });
    this.syncWatchdogState();
  }

  private openSocket(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.callbacks.onSignalState(this.reconnectTimer ? 'reconnecting' : 'connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      if (!this.roomCode && !this.wifiDiscoveryEnabled) return;
      this.callbacks.onSignalState('open');

      if (this.wifiDiscoveryEnabled) {
        this.sendSignal({
          type: 'wifi-presence',
          enabled: true,
          peerId: this.selfPeerId,
          displayName: this.displayName,
          deviceKind: this.deviceKind,
        });
      }

      if (this.roomCode) {
        this.sendSignal({
          type: 'join',
          mode: this.joinMode,
          roomCode: this.roomCode,
          spaceId: this.spaceId,
          peerId: this.selfPeerId,
          displayName: this.displayName,
          deviceKind: this.deviceKind,
        });
      }

      if (this.heartbeatTimer !== null) globalThis.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = globalThis.setInterval(() => {
        this.sendSignal({ type: 'ping' });
      }, 20000);
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      let msg: ServerSignalingMessage;
      try {
        msg = JSON.parse(event.data) as ServerSignalingMessage;
      } catch {
        return;
      }
      this.handleSignalMessage(msg);
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.callbacks.onSignalState('error');
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.heartbeatTimer !== null) {
        globalThis.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (!this.intentionallyClosed && (this.roomCode || this.wifiDiscoveryEnabled)) {
        this.callbacks.onSignalState('reconnecting');
        this.reconnectTimer = globalThis.setTimeout(() => {
          this.reconnectTimer = null;
          this.openSocket();
        }, 1600);
      }
    };
  }

  private sendSignal(msg: ClientSignalingMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private getControlLane(runtime: PeerRuntime): RTCDataChannel | null {
    const primary = runtime.lanes.get(LANE_LABELS[0]);
    if (primary && primary.readyState === 'open') return primary;
    for (const lane of runtime.lanes.values()) {
      if (lane.readyState === 'open') return lane;
    }
    return null;
  }

  private getOpenLanes(runtime: PeerRuntime): RTCDataChannel[] {
    const open: RTCDataChannel[] = [];
    for (const label of LANE_LABELS) {
      const ch = runtime.lanes.get(label);
      if (ch && ch.readyState === 'open') open.push(ch);
    }
    if (open.length === 0) {
      for (const ch of runtime.lanes.values()) {
        if (ch.readyState === 'open') open.push(ch);
      }
    }
    return open;
  }

  private sendControl(peerId: string, msg: DataChannelControlMessage): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    const lane = this.getControlLane(peer);
    if (!lane) {
      if (msg.type === 'edge-portal') {
        // Never backlog live drag frames before a channel is open
        return;
      }
      peer.pendingControl.push(msg);
      return;
    }
    let payloadToSend: DataChannelControlMessage = msg;
    let serialized = JSON.stringify(payloadToSend);
    if (
      payloadToSend.type === 'edge-portal' &&
      serialized.length > 14_000 &&
      payloadToSend.thumbBase64
    ) {
      payloadToSend = { ...payloadToSend, thumbBase64: undefined };
      serialized = JSON.stringify(payloadToSend);
    }
    if (payloadToSend.type === 'edge-portal' && lane.bufferedAmount > 256 * 1024 && payloadToSend.phase === 'peeking') {
      return;
    }
    try {
      lane.send(serialized);
    } catch {
      // ignore send race on disconnect
    }
  }

  private syncWifiPeers(wifiPeers: PeerInfo[]): void {
    this.latestWifiPeers = wifiPeers;
    this.callbacks.onWifiPeersChange?.(wifiPeers);
    // Only connect Wi-Fi peers automatically when not inside a private 6-digit room / Saved Space
    if (this.roomCode || !this.wifiDiscoveryEnabled) return;

    const activeIds = new Set(wifiPeers.map((p) => p.peerId));
    for (const [existingId, rt] of Array.from(this.peers.entries())) {
      if (rt.scope === 'wifi' && !activeIds.has(existingId)) {
        this.removePeer(existingId);
      }
    }
    for (const peerInfo of wifiPeers) {
      this.ensurePeerConnection(peerInfo, 'wifi');
    }
    this.emitPeers();
  }

  private handleSignalMessage(msg: ServerSignalingMessage): void {
    switch (msg.type) {
      case 'joined': {
        this.spaceId = msg.spaceId;
        this.roomCode = msg.roomCode;
        this.joinMode = 'reconnect';
        this.confirmedInRoom = true;
        this.callbacks.onJoinedSpace?.(msg.spaceId, msg.roomCode, Boolean(msg.locked), msg.peers.length);
        const activeIds = new Set(msg.peers.map((p) => p.peerId));
        for (const [existingId, rt] of Array.from(this.peers.entries())) {
          if (rt.scope === 'room' && !activeIds.has(existingId)) {
            this.removePeer(existingId);
          }
        }
        for (const peerInfo of msg.peers) {
          this.ensurePeerConnection(peerInfo, 'room');
        }
        this.emitPeers();
        break;
      }
      case 'room-lock-changed': {
        this.callbacks.onRoomLockChange?.(Boolean(msg.locked));
        break;
      }
      case 'wifi-peers': {
        this.syncWifiPeers(msg.peers);
        break;
      }
      case 'peer-joined': {
        this.ensurePeerConnection(msg.peer, 'room');
        this.emitPeers();
        break;
      }
      case 'peer-updated': {
        const existing = this.peers.get(msg.peer.peerId);
        if (existing) {
          existing.info = msg.peer;
          this.emitPeers();
        }
        break;
      }
      case 'peer-left': {
        this.removePeer(msg.peerId);
        this.emitPeers();
        break;
      }
      case 'offer': {
        void this.handleOffer(msg.fromPeerId, msg.sdp, msg.scope);
        break;
      }
      case 'answer': {
        void this.handleAnswer(msg.fromPeerId, msg.sdp);
        break;
      }
      case 'ice-candidate': {
        void this.handleIceCandidate(msg.fromPeerId, msg.candidate);
        break;
      }
      case 'error': {
        if (!this.confirmedInRoom && this.roomCode) {
          this.roomCode = null;
          this.spaceId = undefined;
          this.joinMode = 'join';
          this.callbacks.onJoinError?.(msg.code, msg.message);
          if (!this.wifiDiscoveryEnabled) {
            this.closeSocketCompletely();
            this.callbacks.onSignalState('idle');
          }
          break;
        }
        this.callbacks.onError(msg.message);
        break;
      }
      case 'pong':
        break;
    }
  }

  private shouldInitiate(remotePeerId: string): boolean {
    return this.selfPeerId.localeCompare(remotePeerId) < 0;
  }

  private ensurePeerConnection(peerInfo: PeerInfo, scope: 'room' | 'wifi' = 'room'): PeerRuntime {
    const existing = this.peers.get(peerInfo.peerId);
    if (existing) {
      existing.info = peerInfo;
      return existing;
    }

    const pc = new RTCPeerConnection(ICE_CONFIG);
    const runtime: PeerRuntime = {
      info: peerInfo,
      scope,
      pc,
      lanes: new Map(),
      connectionState: 'connecting',
      dataChannelOpen: false,
      channelOpenEmitted: false,
      iceQueue: [],
      e2eeReady: false,
      isSpeaking: false,
      sendersByKind: new Map(),
      remoteStreamsById: new Map(),
      activeRemoteMeta: new Map(),
      lastAnnouncedVideoKind: null,
      needsRenegotiation: false,
      pendingControl: [],
    };

    this.peers.set(peerInfo.peerId, runtime);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({
          type: 'ice-candidate',
          targetPeerId: peerInfo.peerId,
          candidate: event.candidate.toJSON(),
          scope: runtime.scope,
        });
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        runtime.connectionState = 'connected';
        void this.refreshDtlsCode(runtime);
      } else if (state === 'failed') {
        runtime.connectionState = 'failed';
        runtime.dataChannelOpen = false;
        this.abortTransfersForPeer(peerInfo.peerId, INTERRUPTED_MESSAGE);
      } else if (state === 'disconnected' || state === 'closed') {
        runtime.connectionState = 'disconnected';
        runtime.dataChannelOpen = false;
        this.abortTransfersForPeer(peerInfo.peerId, INTERRUPTED_MESSAGE);
      } else {
        runtime.connectionState = 'connecting';
      }
      this.emitPeers();
    };

    pc.ondatachannel = (event) => {
      this.attachDataChannel(runtime, event.channel);
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      const hasVideo = stream.getVideoTracks().length > 0 || event.track.kind === 'video';
      let kind: StudioStreamKind;
      if (!hasVideo && event.track.kind === 'audio') {
        kind = 'walkie';
      } else {
        const existing = runtime.remoteStreamsById.get(stream.id);
        if (existing) {
          kind = existing.kind;
        } else if (
          runtime.lastAnnouncedVideoKind &&
          runtime.activeRemoteMeta.get(runtime.lastAnnouncedVideoKind)?.active
        ) {
          kind = runtime.lastAnnouncedVideoKind;
        } else if (runtime.activeRemoteMeta.get('screen')?.active) {
          kind = 'screen';
        } else {
          kind = 'camera';
        }
      }

      runtime.remoteStreamsById.set(stream.id, { stream, kind });
      if (kind === 'walkie') {
        runtime.isSpeaking = true;
        this.emitPeers();
      }

      const meta = runtime.activeRemoteMeta.get(kind);
      const settings = event.track.getSettings?.();
      this.callbacks.onRemoteStream?.({
        id: stream.id,
        peerId: runtime.info.peerId,
        peerName: runtime.info.displayName,
        kind,
        stream,
        facing: meta?.facing,
        width: meta?.width ?? (typeof settings?.width === 'number' ? settings.width : undefined),
        height: meta?.height ?? (typeof settings?.height === 'number' ? settings.height : undefined),
      });

      const handleTrackStop = () => {
        const tracked = runtime.remoteStreamsById.get(stream.id);
        if (!tracked) return;
        const stillLive = tracked.stream
          .getTracks()
          .some((t) => t.readyState === 'live');
        if (!stillLive) {
          runtime.remoteStreamsById.delete(stream.id);
          if (tracked.kind === 'walkie') {
            runtime.isSpeaking = false;
            this.emitPeers();
          }
          this.callbacks.onRemoteStreamEnded?.(runtime.info.peerId, tracked.kind, stream.id);
        }
      };

      event.track.addEventListener('ended', handleTrackStop);
      event.track.addEventListener('mute', () => {
        if (kind === 'walkie') {
          runtime.isSpeaking = false;
          this.emitPeers();
        }
      });
      event.track.addEventListener('unmute', () => {
        if (kind === 'walkie') {
          runtime.isSpeaking = true;
          this.emitPeers();
        }
      });
    };

    if (this.shouldInitiate(peerInfo.peerId)) {
      // Single ordered binary RTCDataChannel with <= 16 KB packets prevents SCTP buffer overflow crashes
      const dc = pc.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });
      this.attachDataChannel(runtime, dc);
      void this.createAndSendOffer(runtime);
    }

    return runtime;
  }

  private attachDataChannel(runtime: PeerRuntime, dc: RTCDataChannel): void {
    runtime.lanes.set(dc.label, dc);
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = DATA_CHANNEL_LOW_THRESHOLD;

    dc.onbufferedamountlow = () => {
      const nowPerf = performance.now();
      for (const pending of this.outgoing.values()) {
        if (pending.peerId === runtime.info.peerId && pending.activeStreaming && !pending.aborted) {
          pending.lastActivityAt = nowPerf;
        }
      }
    };

    dc.onopen = () => {
      const hasOpenLane = this.getOpenLanes(runtime).length > 0;
      runtime.dataChannelOpen = hasOpenLane;
      runtime.connectionState = 'connected';
      void this.refreshDtlsCode(runtime);
      this.emitPeers();

      const queued = runtime.pendingControl.splice(0, runtime.pendingControl.length);
      for (const item of queued) {
        this.sendControl(runtime.info.peerId, item);
      }
      if (this.selfBattery) {
        this.sendControl(runtime.info.peerId, {
          type: 'battery',
          level: this.selfBattery.level,
          charging: this.selfBattery.charging,
        });
      }
      for (const [kind, entry] of this.localStreams.entries()) {
        if (!runtime.sendersByKind.has(kind)) {
          this.attachLocalStreamToPeer(runtime, kind, entry.stream, entry.facing);
        }
      }
      if (hasOpenLane && !runtime.channelOpenEmitted && this.getControlLane(runtime)) {
        runtime.channelOpenEmitted = true;
        this.callbacks.onPeerChannelOpen?.(runtime.info.peerId, runtime.info.displayName);
      }
    };

    dc.onclose = () => {
      const openCount = this.getOpenLanes(runtime).length;
      runtime.dataChannelOpen = openCount > 0;
      if (dc.label === DATA_CHANNEL_LABEL || openCount === 0) {
        runtime.channelOpenEmitted = false;
        runtime.e2eeReady = false;
        runtime.verificationCode = undefined;
        this.abortTransfersForPeer(runtime.info.peerId, INTERRUPTED_MESSAGE);
      }
      this.emitPeers();
    };

    dc.onerror = () => {
      const openCount = this.getOpenLanes(runtime).length;
      runtime.dataChannelOpen = openCount > 0;
      if (dc.label === DATA_CHANNEL_LABEL || openCount === 0) {
        this.abortTransfersForPeer(runtime.info.peerId, INTERRUPTED_MESSAGE);
      }
      this.emitPeers();
    };

    dc.onmessage = (event) => {
      if (typeof event.data === 'string') {
        this.handleWireStringMessage(runtime, event.data);
      } else if (event.data instanceof ArrayBuffer) {
        this.handleBinaryChunk(runtime, event.data);
      } else if (event.data instanceof Blob) {
        void (event.data as Blob)
          .arrayBuffer()
          .then((buf: ArrayBuffer) => this.handleBinaryChunk(runtime, buf))
          .catch(() => undefined);
      }
    };
  }

  private async refreshDtlsCode(runtime: PeerRuntime): Promise<void> {
    try {
      const code = await deriveDtlsVerificationCode(
        runtime.pc.localDescription?.sdp,
        runtime.pc.remoteDescription?.sdp
      );
      if (code) {
        const changed = runtime.verificationCode !== code || !runtime.e2eeReady;
        runtime.verificationCode = code;
        runtime.e2eeReady = true;
        if (changed) this.emitPeers();
      }
    } catch {
      // DTLS fingerprint unavailable in stubbed environments
    }
  }

  private handleWireStringMessage(runtime: PeerRuntime, raw: string): void {
    let msg: DataChannelControlMessage;
    try {
      msg = JSON.parse(raw) as DataChannelControlMessage;
    } catch {
      return;
    }
    this.handleControlMessage(runtime, msg);
  }

  private async createAndSendOffer(runtime: PeerRuntime): Promise<void> {
    try {
      const offer = await runtime.pc.createOffer();
      await runtime.pc.setLocalDescription(offer);
      this.sendSignal({
        type: 'offer',
        targetPeerId: runtime.info.peerId,
        sdp: runtime.pc.localDescription ?? offer,
        scope: runtime.scope,
      });
    } catch {
      runtime.connectionState = 'failed';
      this.emitPeers();
    }
  }

  private async handleOffer(
    fromPeerId: string,
    sdp: RTCSessionDescriptionInit,
    scope?: 'room' | 'wifi'
  ): Promise<void> {
    let runtime = this.peers.get(fromPeerId);
    if (!runtime && scope === 'wifi') {
      const wifiInfo = this.latestWifiPeers.find((p) => p.peerId === fromPeerId);
      if (wifiInfo) {
        runtime = this.ensurePeerConnection(wifiInfo, 'wifi');
      }
    }
    if (!runtime) return;

    try {
      if (runtime.pc.signalingState !== 'stable') {
        if (this.shouldInitiate(fromPeerId)) return;
        await runtime.pc.setLocalDescription({ type: 'rollback' });
      }
      await runtime.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushIceQueue(runtime);
      const answer = await runtime.pc.createAnswer();
      await runtime.pc.setLocalDescription(answer);
      void this.refreshDtlsCode(runtime);
      this.sendSignal({
        type: 'answer',
        targetPeerId: fromPeerId,
        sdp: runtime.pc.localDescription ?? answer,
        scope: runtime.scope,
      });
      if (runtime.needsRenegotiation && runtime.pc.signalingState === 'stable') {
        runtime.needsRenegotiation = false;
        void this.createAndSendOffer(runtime);
      }
    } catch {
      runtime.connectionState = 'failed';
      this.emitPeers();
    }
  }

  private async handleAnswer(fromPeerId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const runtime = this.peers.get(fromPeerId);
    if (!runtime) return;
    try {
      await runtime.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushIceQueue(runtime);
      void this.refreshDtlsCode(runtime);
      if (runtime.needsRenegotiation && runtime.pc.signalingState === 'stable') {
        runtime.needsRenegotiation = false;
        void this.createAndSendOffer(runtime);
      }
    } catch {
      // ignore late answer races
    }
  }

  private attachLocalStreamToPeer(
    runtime: PeerRuntime,
    kind: StudioStreamKind,
    stream: MediaStream,
    facing?: 'user' | 'environment'
  ): void {
    const existing = runtime.sendersByKind.get(kind);
    if (existing && existing.length > 0) {
      for (const sender of existing) {
        try {
          runtime.pc.removeTrack(sender);
        } catch {
          // ignore
        }
      }
    }

    const videoTrack = stream.getVideoTracks()[0];
    const settings = videoTrack?.getSettings?.();
    const width = typeof settings?.width === 'number' ? settings.width : undefined;
    const height = typeof settings?.height === 'number' ? settings.height : undefined;

    this.sendControl(runtime.info.peerId, {
      type: 'media-meta',
      streamKind: kind,
      active: true,
      facing,
      width,
      height,
    });

    const senders: RTCRtpSender[] = [];
    for (const track of stream.getTracks()) {
      try {
        senders.push(runtime.pc.addTrack(track, stream));
      } catch {
        // ignore closed pc
      }
    }
    runtime.sendersByKind.set(kind, senders);
    this.renegotiatePeer(runtime);
  }

  private renegotiatePeer(runtime: PeerRuntime): void {
    if (runtime.pc.signalingState === 'stable') {
      runtime.needsRenegotiation = false;
      void this.createAndSendOffer(runtime);
    } else {
      runtime.needsRenegotiation = true;
    }
  }

  private async handleIceCandidate(
    fromPeerId: string,
    candidate: RTCIceCandidateInit
  ): Promise<void> {
    const runtime = this.peers.get(fromPeerId);
    if (!runtime) return;
    if (!runtime.pc.remoteDescription) {
      runtime.iceQueue.push(candidate);
      return;
    }
    try {
      await runtime.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore stale ICE candidate
    }
  }

  private async flushIceQueue(runtime: PeerRuntime): Promise<void> {
    while (runtime.iceQueue.length > 0) {
      const next = runtime.iceQueue.shift();
      if (!next) continue;
      try {
        await runtime.pc.addIceCandidate(new RTCIceCandidate(next));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }

  private handleControlMessage(runtime: PeerRuntime, msg: DataChannelControlMessage): void {
    const fromPeerId = runtime.info.peerId;
    const senderName = runtime.info.displayName;

    switch (msg.type) {
      case 'preview': {
        this.callbacks.onIncomingPreview({
          fileId: msg.fileId,
          fromPeerId,
          senderName,
          name: sanitizeFileName(msg.name),
          size: msg.size,
          mimeType: msg.mimeType,
          thumbBase64: msg.thumbBase64,
          itemKind: msg.itemKind,
          noteText: msg.noteText,
        });
        break;
      }
      case 'cancel': {
        this.callbacks.onIncomingPreviewCancel(fromPeerId, msg.fileId);
        break;
      }
      case 'edge-portal': {
        this.callbacks.onEdgePortal?.({
          fromPeerId,
          senderName,
          active: msg.active,
          edge: msg.edge,
          progress: msg.progress,
          yRatio: msg.yRatio,
          fileName: sanitizeFileName(msg.fileName),
          fileSize: msg.fileSize,
          itemKind: msg.itemKind,
          thumbBase64: msg.thumbBase64,
          phase: msg.phase,
        });
        break;
      }
      case 'commit': {
        this.callbacks.onIncomingPreviewCancel(fromPeerId, msg.fileId);
        const offer: IncomingOffer = {
          fileId: msg.fileId,
          fromPeerId,
          senderName,
          senderDeviceKind: runtime.info.deviceKind,
          name: sanitizeFileName(msg.name),
          size: msg.size,
          mimeType: msg.mimeType || 'application/octet-stream',
          thumbBase64: msg.thumbBase64,
          itemKind: msg.itemKind,
          noteText: msg.noteText,
          totalChunks: Math.max(1, msg.totalChunks || 1),
          encrypted: true,
          verificationCode: runtime.verificationCode,
        };
        const key = `${msg.fileId}:${fromPeerId}`;
        const transferIdHash = hashTransferId(msg.fileId);
        const nowPerf = performance.now();
        this.incoming.set(key, {
          offer,
          transferIdHash,
          chunks: new Array<Uint8Array<ArrayBuffer> | undefined>(
            msg.itemKind === 'note' ? 0 : offer.totalChunks
          ),
          receivedChunks: 0,
          receivedBytes: 0,
          accepted: false,
          aborted: false,
          startedAt: nowPerf,
          lastActivityAt: nowPerf,
          lastProgressEmit: 0,
          emaSpeed: 0,
          lastSampleTime: nowPerf,
          lastSampleBytes: 0,
        });

        if (this.callbacks.getAutoAccept() || this.callbacks.isPeerTrusted(fromPeerId)) {
          this.acceptIncoming(fromPeerId, msg.fileId);
        } else {
          this.callbacks.onIncomingOffer(offer);
        }
        break;
      }
      case 'accept': {
        const key = `${msg.fileId}:${fromPeerId}`;
        const pending = this.outgoing.get(key);
        if (!pending) return;
        if (pending.item.itemKind === 'note') {
          this.callbacks.onTransferUpdate({
            id: `${msg.fileId}:${fromPeerId}:send`,
            fileId: msg.fileId,
            peerId: fromPeerId,
            peerName: senderName,
            direction: 'send',
            name: pending.item.name,
            size: pending.item.size,
            transferredBytes: pending.item.size,
            speedBytesPerSec: 0,
            etaSeconds: 0,
            progress: 1,
            status: 'completed',
            encrypted: true,
            updatedAt: Date.now(),
          });
          this.callbacks.onHistoryRecord({
            id: `sent_${msg.fileId}_${Date.now()}`,
            direction: 'send',
            status: 'completed',
            name: pending.item.name,
            size: pending.item.size,
            mimeType: 'text/plain',
            itemKind: 'note',
            noteText: pending.item.noteText,
            peerName: senderName,
            peerId: fromPeerId,
            timestamp: Date.now(),
            encrypted: true,
          });
          this.outgoing.delete(key);
          this.syncWatchdogState();
          this.callbacks.onTransferConfirmed?.(fromPeerId, msg.fileId, 'send');
          return;
        }
        void this.streamFileChunks(runtime, pending);
        break;
      }
      case 'decline': {
        const key = `${msg.fileId}:${fromPeerId}`;
        const pending = this.outgoing.get(key);
        if (!pending) return;
        pending.aborted = true;
        this.outgoing.delete(key);
        this.syncWatchdogState();
        this.callbacks.onTransferUpdate({
          id: `${msg.fileId}:${fromPeerId}:send`,
          fileId: msg.fileId,
          peerId: fromPeerId,
          peerName: senderName,
          direction: 'send',
          name: pending.item.name,
          size: pending.item.size,
          transferredBytes: 0,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          progress: 0,
          status: 'declined',
          updatedAt: Date.now(),
        });
        this.callbacks.onHistoryRecord({
          id: `sent_decl_${msg.fileId}_${Date.now()}`,
          direction: 'send',
          status: 'declined',
          name: pending.item.name,
          size: pending.item.size,
          mimeType: pending.item.mimeType,
          itemKind: pending.item.itemKind,
          peerName: senderName,
          peerId: fromPeerId,
          timestamp: Date.now(),
          thumbBase64: pending.item.thumbBase64,
        });
        break;
      }
      case 'complete': {
        const key = `${msg.fileId}:${fromPeerId}`;
        const pending = this.outgoing.get(key);
        this.callbacks.onTransferConfirmed?.(fromPeerId, msg.fileId, 'send');
        if (!pending) return;
        const durationMs = Math.max(1, performance.now() - pending.startedAt);
        const avgSpeed = (pending.item.size / durationMs) * 1000;
        this.outgoing.delete(key);
        this.syncWatchdogState();
        this.callbacks.onTransferUpdate({
          id: `${msg.fileId}:${fromPeerId}:send`,
          fileId: msg.fileId,
          peerId: fromPeerId,
          peerName: senderName,
          direction: 'send',
          name: pending.item.name,
          size: pending.item.size,
          transferredBytes: pending.item.size,
          speedBytesPerSec: avgSpeed,
          etaSeconds: 0,
          progress: 1,
          status: 'completed',
          encrypted: true,
          updatedAt: Date.now(),
        });
        break;
      }
      case 'abort': {
        const incomingKey = `${msg.fileId}:${fromPeerId}`;
        const incPending = this.incoming.get(incomingKey);
        if (incPending) {
          incPending.aborted = true;
          incPending.chunks = [];
          this.incoming.delete(incomingKey);
          this.incomingByHash.delete(`${fromPeerId}:${incPending.transferIdHash}`);
          this.callbacks.onTransferUpdate({
            id: `${msg.fileId}:${fromPeerId}:receive`,
            fileId: msg.fileId,
            peerId: fromPeerId,
            peerName: senderName,
            direction: 'receive',
            name: incPending.offer.name,
            size: incPending.offer.size,
            transferredBytes: incPending.receivedBytes,
            speedBytesPerSec: 0,
            etaSeconds: 0,
            progress: incPending.offer.size > 0 ? incPending.receivedBytes / incPending.offer.size : 0,
            status: 'cancelled',
            errorMessage: 'Sender cancelled transfer.',
            updatedAt: Date.now(),
          });
        }
        const outPending = this.outgoing.get(incomingKey);
        if (outPending) {
          outPending.aborted = true;
          this.outgoing.delete(incomingKey);
          this.callbacks.onTransferUpdate({
            id: `${msg.fileId}:${fromPeerId}:send`,
            fileId: msg.fileId,
            peerId: fromPeerId,
            peerName: senderName,
            direction: 'send',
            name: outPending.item.name,
            size: outPending.item.size,
            transferredBytes: outPending.sentBytes,
            speedBytesPerSec: 0,
            etaSeconds: 0,
            progress: outPending.item.size > 0 ? outPending.sentBytes / outPending.item.size : 0,
            status: 'cancelled',
            errorMessage: 'Receiver cancelled transfer.',
            updatedAt: Date.now(),
          });
        }
        this.syncWatchdogState();
        break;
      }
      case 'clipboard': {
        if (typeof msg.text !== 'string' || !msg.text.trim()) break;
        this.callbacks.onClipboardReceived?.({
          id: msg.id,
          fromPeerId,
          senderName,
          text: msg.text.slice(0, 8000),
          receivedAt: Date.now(),
        });
        break;
      }
      case 'chat': {
        this.callbacks.onChatMessage?.({
          id: msg.id,
          fromPeerId,
          senderName,
          text: typeof msg.text === 'string' ? msg.text.slice(0, 4000) : '',
          sentAt: typeof msg.sentAt === 'number' ? msg.sentAt : Date.now(),
          attachment: msg.attachment,
        });
        break;
      }
      case 'ring': {
        this.callbacks.onRingCommand?.({
          id: msg.id,
          fromPeerId,
          senderName,
          action: msg.action === 'stop' ? 'stop' : 'start',
        });
        break;
      }
      case 'battery': {
        if (typeof msg.level === 'number' && Number.isFinite(msg.level)) {
          runtime.batteryLevel = Math.max(0, Math.min(100, Math.round(msg.level)));
          runtime.batteryCharging = Boolean(msg.charging);
          this.emitPeers();
        }
        break;
      }
      case 'media-meta': {
        const kind = msg.streamKind;
        if (msg.active) {
          runtime.activeRemoteMeta.set(kind, {
            active: true,
            facing: msg.facing,
            width: msg.width,
            height: msg.height,
          });
          if (kind === 'screen' || kind === 'camera') {
            runtime.lastAnnouncedVideoKind = kind;
          }
          if (kind === 'walkie') {
            runtime.isSpeaking = true;
            this.emitPeers();
          }
          for (const [streamId, entry] of runtime.remoteStreamsById.entries()) {
            const hasVideo = entry.stream.getVideoTracks().length > 0;
            if ((kind === 'walkie' && !hasVideo) || ((kind === 'screen' || kind === 'camera') && hasVideo && entry.kind === kind)) {
              this.callbacks.onRemoteStream?.({
                id: streamId,
                peerId: fromPeerId,
                peerName: senderName,
                kind,
                stream: entry.stream,
                facing: msg.facing,
                width: msg.width,
                height: msg.height,
              });
            }
          }
        } else {
          runtime.activeRemoteMeta.delete(kind);
          if (kind === 'walkie') {
            runtime.isSpeaking = false;
            this.emitPeers();
          }
          for (const [streamId, entry] of Array.from(runtime.remoteStreamsById.entries())) {
            if (entry.kind === kind) {
              runtime.remoteStreamsById.delete(streamId);
              this.callbacks.onRemoteStreamEnded?.(fromPeerId, kind, streamId);
            }
          }
          this.callbacks.onRemoteStreamEnded?.(fromPeerId, kind);
        }
        break;
      }
      case 'wb-stroke': {
        if (msg.stroke && Array.isArray(msg.stroke.points)) {
          this.callbacks.onWhiteboardStroke?.({
            id: msg.stroke.id,
            authorPeerId: msg.stroke.authorPeerId || fromPeerId,
            color: msg.stroke.color,
            size: Math.max(1.5, Math.min(32, Number(msg.stroke.size) || 4)),
            points: msg.stroke.points.slice(0, 600),
          });
        }
        break;
      }
      case 'wb-undo': {
        if (typeof msg.strokeId === 'string') {
          this.callbacks.onWhiteboardUndo?.(msg.strokeId);
        }
        break;
      }
      case 'wb-clear': {
        this.callbacks.onWhiteboardClear?.();
        break;
      }
      case 'voice-clip': {
        if (
          typeof msg.dataBase64 === 'string' &&
          msg.dataBase64.length > 0 &&
          msg.dataBase64.length <= MAX_VOICE_CLIP_BASE64_LEN
        ) {
          this.callbacks.onVoiceClipReceived?.({
            id: msg.id,
            fromPeerId,
            senderName,
            mimeType: typeof msg.mimeType === 'string' ? msg.mimeType : 'audio/webm',
            durationMs: Math.max(100, Number(msg.durationMs) || 800),
            dataBase64: msg.dataBase64,
            sentAt: typeof msg.sentAt === 'number' ? msg.sentAt : Date.now(),
          });
        }
        break;
      }
    }
  }

  private waitForBufferedLowOrTick(
    dc: RTCDataChannel,
    pollMs: number,
    onBufferedLowEvent?: () => void
  ): Promise<void> {
    if (dc.readyState !== 'open' || dc.bufferedAmount < DATA_CHANNEL_HIGH_WATERMARK) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      let timerId: ReturnType<typeof globalThis.setTimeout> | null = null;

      const cleanup = () => {
        if (timerId !== null) {
          globalThis.clearTimeout(timerId);
          timerId = null;
        }
        dc.removeEventListener('bufferedamountlow', handleLow);
        dc.removeEventListener('close', handleDone);
        dc.removeEventListener('error', handleDone);
      };

      const finish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };

      const handleLow = () => {
        onBufferedLowEvent?.();
        finish();
      };

      const handleDone = () => {
        finish();
      };

      dc.addEventListener('bufferedamountlow', handleLow);
      dc.addEventListener('close', handleDone);
      dc.addEventListener('error', handleDone);
      timerId = globalThis.setTimeout(finish, pollMs);
    });
  }

  private async ensureSendBackpressure(
    dc: RTCDataChannel,
    pending: OutgoingPending
  ): Promise<void> {
    while (dc.bufferedAmount >= DATA_CHANNEL_HIGH_WATERMARK) {
      if (pending.aborted) throw new Error('Transfer aborted.');
      if (dc.readyState !== 'open') throw new Error('Connection closed.');
      const beforeDrain = dc.bufferedAmount;
      let lowEventFired = false;
      await this.waitForBufferedLowOrTick(dc, BACKPRESSURE_POLL_MS, () => {
        lowEventFired = true;
      });
      if (pending.aborted) throw new Error('Transfer aborted.');
      if (dc.readyState !== 'open') throw new Error('Connection closed.');
      if (lowEventFired || dc.bufferedAmount < beforeDrain) {
        pending.lastActivityAt = performance.now();
      }
    }
  }

  private async sendPacketWithBackpressure(
    dc: RTCDataChannel,
    packet: Uint8Array<ArrayBuffer>,
    pending: OutgoingPending
  ): Promise<void> {
    await this.ensureSendBackpressure(dc, pending);
    try {
      dc.send(packet);
    } catch (err) {
      if (pending.aborted || dc.readyState !== 'open') {
        throw err;
      }
      // Transient SCTP buffer pressure — yield briefly and retry once
      await this.waitForBufferedLowOrTick(dc, BACKPRESSURE_POLL_MS);
      if (pending.aborted || dc.readyState !== 'open') {
        throw err;
      }
      dc.send(packet);
    }
  }

  private async streamFileChunks(runtime: PeerRuntime, pending: OutgoingPending): Promise<void> {
    const { item, peerId, peerName, transferIdHash } = pending;
    const key = `${item.id}:${peerId}`;
    const dc = this.getControlLane(runtime);
    if (!item.file || !dc || dc.readyState !== 'open') {
      this.outgoing.delete(key);
      this.syncWatchdogState();
      return;
    }

    const totalSize = item.file.size;
    const payloadBytes =
      pending.payloadBytes > 0
        ? pending.payloadBytes
        : computePacketPayloadBytes(runtime.pc.sctp?.maxMessageSize);
    const startPerf = performance.now();

    pending.startedAt = startPerf;
    pending.lastActivityAt = startPerf;
    pending.activeStreaming = true;
    this.ensureWatchdogRunning();

    let lastEmitPerf = startPerf;
    let lastSamplePerf = startPerf;
    let lastSampleBytes = 0;
    let emaSpeed = 0;
    let chunkIndex = 0;
    let sentBytes = 0;

    this.callbacks.onTransferUpdate({
      id: `${item.id}:${peerId}:send`,
      fileId: item.id,
      peerId,
      peerName,
      direction: 'send',
      name: item.name,
      size: totalSize,
      transferredBytes: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      progress: 0,
      status: 'transferring',
      encrypted: true,
      updatedAt: Date.now(),
    });

    try {
      if (totalSize === 0) {
        if (dc.readyState !== 'open') throw new Error('Connection closed.');
        const emptyPacket = packChunkPacket(transferIdHash, 0, new Uint8Array(0));
        await this.sendPacketWithBackpressure(dc, emptyPacket as Uint8Array<ArrayBuffer>, pending);
        pending.lastActivityAt = performance.now();
      } else {
        // Align each ~4 MB RAM block read to an exact multiple of payloadBytes so chunk boundaries never split mid-file
        const blockStride = Math.max(
          payloadBytes,
          Math.floor(READ_AHEAD_BLOCK_BYTES / payloadBytes) * payloadBytes
        );
        for (let blockStart = 0; blockStart < totalSize; blockStart += blockStride) {
          if (pending.aborted) throw new Error('Transfer aborted.');
          const blockEnd = Math.min(totalSize, blockStart + blockStride);
          const blockBuffer = await item.file.slice(blockStart, blockEnd).arrayBuffer();
          const blockView = new Uint8Array(blockBuffer);

          for (let localOffset = 0; localOffset < blockView.byteLength; localOffset += payloadBytes) {
            if (pending.aborted) throw new Error('Transfer aborted.');
            if (dc.readyState !== 'open') throw new Error('Connection closed.');

            const sliceEnd = Math.min(blockView.byteLength, localOffset + payloadBytes);
            const payloadSlice = blockView.subarray(localOffset, sliceEnd);
            const packet = packChunkPacket(transferIdHash, chunkIndex, payloadSlice);

            await this.sendPacketWithBackpressure(
              dc,
              packet as Uint8Array<ArrayBuffer>,
              pending
            );

            chunkIndex += 1;
            sentBytes += payloadSlice.byteLength;
            pending.sentBytes = sentBytes;
            const nowPerf = performance.now();
            pending.lastActivityAt = nowPerf;

            if (nowPerf - lastEmitPerf >= UI_PROGRESS_THROTTLE_MS || sentBytes === totalSize) {
              const dt = Math.max(0.001, (nowPerf - lastSamplePerf) / 1000);
              const instantSpeed = (sentBytes - lastSampleBytes) / dt;
              emaSpeed = emaSpeed === 0 ? instantSpeed : emaSpeed * 0.65 + instantSpeed * 0.35;
              lastSamplePerf = nowPerf;
              lastSampleBytes = sentBytes;
              lastEmitPerf = nowPerf;

              this.callbacks.onTransferUpdate({
                id: `${item.id}:${peerId}:send`,
                fileId: item.id,
                peerId,
                peerName,
                direction: 'send',
                name: item.name,
                size: totalSize,
                transferredBytes: sentBytes,
                speedBytesPerSec: emaSpeed,
                etaSeconds: computeTransferEtaSeconds(totalSize - sentBytes, emaSpeed),
                progress: totalSize > 0 ? sentBytes / totalSize : 1,
                status: 'transferring',
                encrypted: true,
                updatedAt: Date.now(),
              });
            }
          }
        }
      }

      const durationMs = Math.max(1, performance.now() - startPerf);
      const avgSpeed = (totalSize / durationMs) * 1000;

      this.outgoing.delete(key);
      this.syncWatchdogState();

      this.callbacks.onTransferUpdate({
        id: `${item.id}:${peerId}:send`,
        fileId: item.id,
        peerId,
        peerName,
        direction: 'send',
        name: item.name,
        size: totalSize,
        transferredBytes: totalSize,
        speedBytesPerSec: avgSpeed,
        etaSeconds: 0,
        progress: 1,
        status: 'completed',
        encrypted: true,
        updatedAt: Date.now(),
      });

      this.callbacks.onHistoryRecord({
        id: `sent_${item.id}_${peerId}_${Date.now()}`,
        direction: 'send',
        status: 'completed',
        name: item.name,
        size: totalSize,
        mimeType: item.mimeType,
        itemKind: 'file',
        peerName,
        peerId,
        timestamp: Date.now(),
        speedBytesPerSec: avgSpeed,
        durationMs,
        encrypted: true,
        thumbBase64: item.thumbBase64,
      });
    } catch {
      const wasAborted = pending.aborted;
      this.outgoing.delete(key);
      this.syncWatchdogState();
      if (!wasAborted) {
        this.callbacks.onTransferInterrupted?.(peerId, [item.id], INTERRUPTED_MESSAGE);
      }
    }
  }

  private handleBinaryChunk(runtime: PeerRuntime, wireBuffer: ArrayBuffer): void {
    const packet = unpackChunkPacket(wireBuffer);
    if (!packet) return;

    const fromPeerId = runtime.info.peerId;
    const hashKey = `${fromPeerId}:${packet.transferIdHash}`;
    const incomingKey = this.incomingByHash.get(hashKey);
    if (!incomingKey) return;

    const pending = this.incoming.get(incomingKey);
    if (!pending || !pending.accepted || pending.aborted) return;

    const nowPerf = performance.now();
    pending.lastActivityAt = nowPerf;

    const { chunkIndex, payload } = packet;
    if (pending.chunks[chunkIndex] === undefined) {
      pending.chunks[chunkIndex] = payload as Uint8Array<ArrayBuffer>;
      pending.receivedChunks += 1;
      pending.receivedBytes += payload.byteLength;
    }

    const { offer } = pending;
    const isComplete =
      offer.size === 0
        ? pending.receivedChunks >= 1
        : pending.receivedBytes >= offer.size && pending.receivedChunks >= offer.totalChunks;

    if (isComplete) {
      this.incoming.delete(incomingKey);
      this.incomingByHash.delete(hashKey);
      this.syncWatchdogState();

      const durationMs = Math.max(1, nowPerf - pending.startedAt);
      const avgSpeed = (offer.size / durationMs) * 1000;

      const orderedParts: BlobPart[] = [];
      for (let i = 0; i < pending.chunks.length; i++) {
        const part = pending.chunks[i];
        if (part) orderedParts.push(part);
      }
      pending.chunks = [];

      const blob = new Blob(orderedParts, {
        type: offer.mimeType || 'application/octet-stream',
      });

      const record: StoredTransferRecord = {
        id: `recv_${offer.fileId}_${Date.now()}`,
        direction: 'receive',
        status: 'completed',
        name: offer.name,
        size: offer.size,
        mimeType: offer.mimeType || 'application/octet-stream',
        itemKind: 'file',
        peerName: offer.senderName,
        peerId: fromPeerId,
        senderName: offer.senderName,
        senderPeerId: fromPeerId,
        timestamp: Date.now(),
        receivedAt: Date.now(),
        speedBytesPerSec: avgSpeed,
        durationMs,
        encrypted: true,
        thumbBase64: offer.thumbBase64,
        blob,
      };

      this.callbacks.onHistoryRecord(record);
      this.callbacks.onTransferUpdate({
        id: `${offer.fileId}:${fromPeerId}:receive`,
        fileId: offer.fileId,
        peerId: fromPeerId,
        peerName: offer.senderName,
        direction: 'receive',
        name: offer.name,
        size: offer.size,
        transferredBytes: offer.size,
        speedBytesPerSec: avgSpeed,
        etaSeconds: 0,
        progress: 1,
        status: 'completed',
        encrypted: true,
        updatedAt: Date.now(),
      });
      this.sendControl(fromPeerId, { type: 'complete', fileId: offer.fileId });
    } else if (nowPerf - pending.lastProgressEmit >= UI_PROGRESS_THROTTLE_MS) {
      const dt = Math.max(0.001, (nowPerf - pending.lastSampleTime) / 1000);
      const instantSpeed = (pending.receivedBytes - pending.lastSampleBytes) / dt;
      pending.emaSpeed =
        pending.emaSpeed === 0 ? instantSpeed : pending.emaSpeed * 0.65 + instantSpeed * 0.35;
      pending.lastSampleTime = nowPerf;
      pending.lastSampleBytes = pending.receivedBytes;
      pending.lastProgressEmit = nowPerf;

      const progress = offer.size > 0 ? Math.min(1, pending.receivedBytes / offer.size) : 1;
      this.callbacks.onTransferUpdate({
        id: `${offer.fileId}:${fromPeerId}:receive`,
        fileId: offer.fileId,
        peerId: fromPeerId,
        peerName: offer.senderName,
        direction: 'receive',
        name: offer.name,
        size: offer.size,
        transferredBytes: pending.receivedBytes,
        speedBytesPerSec: pending.emaSpeed,
        etaSeconds: computeTransferEtaSeconds(offer.size - pending.receivedBytes, pending.emaSpeed),
        progress,
        status: 'transferring',
        encrypted: true,
        updatedAt: Date.now(),
      });
    }
  }

  private ensureWatchdogRunning(): void {
    if (this.watchdogTimer !== null) return;
    this.watchdogTimer = globalThis.setInterval(() => {
      const now = performance.now();
      const stalledByPeer = new Map<string, string[]>();

      for (const [key, pending] of this.outgoing.entries()) {
        if (!pending.activeStreaming || pending.aborted) continue;
        if (now - pending.lastActivityAt > WATCHDOG_TIMEOUT_MS) {
          pending.aborted = true;
          this.outgoing.delete(key);
          const list = stalledByPeer.get(pending.peerId) ?? [];
          list.push(pending.item.id);
          stalledByPeer.set(pending.peerId, list);
        }
      }

      for (const [key, pending] of this.incoming.entries()) {
        if (!pending.accepted || pending.aborted) continue;
        if (now - pending.lastActivityAt > WATCHDOG_TIMEOUT_MS) {
          pending.aborted = true;
          pending.chunks = [];
          this.incoming.delete(key);
          this.incomingByHash.delete(`${pending.offer.fromPeerId}:${pending.transferIdHash}`);
          const list = stalledByPeer.get(pending.offer.fromPeerId) ?? [];
          list.push(pending.offer.fileId);
          stalledByPeer.set(pending.offer.fromPeerId, list);
        }
      }

      for (const [peerId, fileIds] of stalledByPeer.entries()) {
        this.callbacks.onTransferInterrupted?.(peerId, fileIds, INTERRUPTED_MESSAGE);
      }

      this.syncWatchdogState();
    }, 1000);
  }

  private syncWatchdogState(): void {
    const hasActiveOutgoing = Array.from(this.outgoing.values()).some(
      (p) => p.activeStreaming && !p.aborted
    );
    const hasActiveIncoming = Array.from(this.incoming.values()).some(
      (p) => p.accepted && !p.aborted
    );
    if (!hasActiveOutgoing && !hasActiveIncoming) {
      this.stopWatchdog();
    }
  }

  private stopWatchdog(): void {
    if (this.watchdogTimer !== null) {
      globalThis.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private abortTransfersForPeer(peerId: string, message: string): void {
    const interruptedFileIds: string[] = [];

    for (const [key, pending] of this.outgoing.entries()) {
      if (pending.peerId === peerId) {
        pending.aborted = true;
        this.outgoing.delete(key);
        interruptedFileIds.push(pending.item.id);
      }
    }

    for (const [key, pending] of this.incoming.entries()) {
      if (pending.offer.fromPeerId === peerId) {
        pending.aborted = true;
        pending.chunks = [];
        this.incoming.delete(key);
        this.incomingByHash.delete(`${peerId}:${pending.transferIdHash}`);
        interruptedFileIds.push(pending.offer.fileId);
      }
    }

    this.syncWatchdogState();

    if (interruptedFileIds.length > 0) {
      this.callbacks.onTransferInterrupted?.(peerId, interruptedFileIds, message);
    }
  }

  private removePeer(peerId: string): void {
    const runtime = this.peers.get(peerId);
    this.abortTransfersForPeer(peerId, INTERRUPTED_MESSAGE);
    if (!runtime) return;
    for (const lane of runtime.lanes.values()) {
      try {
        lane.close();
      } catch {
        // ignore
      }
    }
    for (const [streamId, entry] of runtime.remoteStreamsById.entries()) {
      this.callbacks.onRemoteStreamEnded?.(peerId, entry.kind, streamId);
    }
    runtime.remoteStreamsById.clear();
    runtime.sendersByKind.clear();
    runtime.activeRemoteMeta.clear();
    runtime.lanes.clear();
    try {
      runtime.pc.close();
    } catch {
      // ignore
    }
    this.peers.delete(peerId);
    this.callbacks.onIncomingPreviewCancel(peerId, '*');
  }

  private closeAllPeers(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
  }

  private emitPeers(): void {
    const list: ConnectedPeer[] = [];
    for (const runtime of this.peers.values()) {
      list.push({
        ...runtime.info,
        connectionState: runtime.connectionState,
        dataChannelOpen: runtime.dataChannelOpen,
        e2eeReady: runtime.e2eeReady,
        verificationCode: runtime.verificationCode,
        batteryLevel: runtime.batteryLevel,
        batteryCharging: runtime.batteryCharging,
        isSpeaking: runtime.isSpeaking,
        isSameWifi: runtime.scope === 'wifi',
      });
    }
    list.sort((a, b) => a.joinedAt - b.joinedAt);
    this.callbacks.onPeersChange(list);
  }
}
