import type { DeviceKind, PeerInfo } from '../shared/protocol';

export interface ShelfItem {
  id: string;
  itemKind: 'file' | 'note';
  name: string;
  size: number;
  mimeType: string;
  file?: File;
  noteText?: string;
  previewUrl?: string;
  thumbBase64?: string;
  createdAt: number;
  isDemoSample?: boolean;
}

export type PeerConnectionState = 'connecting' | 'connected' | 'disconnected' | 'failed';

export interface ConnectedPeer extends PeerInfo {
  connectionState: PeerConnectionState;
  dataChannelOpen: boolean;
  e2eeReady: boolean;
  verificationCode?: string;
  isDemo?: boolean;
  batteryLevel?: number; // 0..100 integer
  batteryCharging?: boolean;
  isSpeaking?: boolean;
  isOfflineSaved?: boolean;
  isSameWifi?: boolean;
}

export interface TrustedPeer {
  peerId: string;
  displayName: string;
  deviceKind: DeviceKind;
  trustedAt: number;
}

export interface IncomingPreview {
  fileId: string;
  fromPeerId: string;
  senderName: string;
  name: string;
  size: number;
  mimeType: string;
  thumbBase64?: string;
  itemKind: 'file' | 'note';
  noteText?: string;
}

export interface IncomingOffer {
  fileId: string;
  fromPeerId: string;
  senderName: string;
  senderDeviceKind: DeviceKind;
  name: string;
  size: number;
  mimeType: string;
  thumbBase64?: string;
  itemKind: 'file' | 'note';
  noteText?: string;
  totalChunks: number;
  encrypted: boolean;
  verificationCode?: string;
}

export type TransferStatus = 'awaiting' | 'transferring' | 'completed' | 'declined' | 'cancelled' | 'failed';

export interface ActiveTransfer {
  id: string; // `${fileId}:${peerId}:${direction}`
  fileId: string;
  peerId: string;
  peerName: string;
  direction: 'send' | 'receive';
  name: string;
  size: number;
  transferredBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  progress: number; // 0..1
  status: TransferStatus;
  encrypted?: boolean;
  errorMessage?: string;
  updatedAt: number;
}

export interface SessionState {
  roomCode: string;
  spaceId?: string;
  peerId: string;
  displayName: string;
  deviceKind: DeviceKind;
}

export interface IncomingClipboardItem {
  id: string;
  fromPeerId: string;
  senderName: string;
  text: string;
  receivedAt: number;
}

export interface RoomChatAttachment {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
  thumbBase64?: string;
  blob?: Blob;
  previewUrl?: string;
}

export interface RoomChatVoiceClip {
  id: string;
  url: string;
  mimeType: string;
  durationMs: number;
  ownedObjectUrl?: boolean;
}

export interface RoomChatMessage {
  id: string;
  fromPeerId: string;
  senderName: string;
  isSelf: boolean;
  text: string;
  sentAt: number;
  attachment?: RoomChatAttachment;
  voiceClip?: RoomChatVoiceClip;
}

export interface IncomingRingAlert {
  id: string;
  fromPeerId: string;
  senderName: string;
}

export interface PreviewTarget {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  itemKind: 'file' | 'note';
  blob?: Blob;
  url?: string;
  noteText?: string;
  peerName?: string;
}

export type StudioStreamKind = 'screen' | 'camera' | 'walkie';

export interface RemoteMediaStream {
  id: string;
  peerId: string;
  peerName: string;
  kind: StudioStreamKind;
  stream: MediaStream;
  facing?: 'user' | 'environment';
  width?: number;
  height?: number;
}
