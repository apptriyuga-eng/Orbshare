import type {
  ActiveTransfer,
  ConnectedPeer,
  IncomingClipboardItem,
  IncomingOffer,
  IncomingPreview,
} from '../types/app';

export type DynamicIslandMode =
  | 'idle'
  | 'room-card'
  | 'transfer-compact'
  | 'transfer-expanded'
  | 'preview'
  | 'offer'
  | 'clipboard'
  | 'completed-drop'
  | 'media-walkie'
  | 'media-live'
  | 'toast';

export interface CompletedDropAlert {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  itemKind: 'file' | 'note';
  senderName: string;
  thumbBase64?: string;
  blob?: Blob;
  noteText?: string;
  encrypted?: boolean;
  timestamp: number;
}

export interface IslandToastState {
  kind: 'info' | 'error';
  text: string;
}

export interface DeriveIslandInput {
  inRoom: boolean;
  isDemoMode: boolean;
  isWifiMode: boolean;
  roomCode: string;
  isOnline: boolean;
  roomCardOpen: boolean;
  transferExpanded: boolean;
  offers: IncomingOffer[];
  clipboard: IncomingClipboardItem | null;
  completedDrop: CompletedDropAlert | null;
  preview: IncomingPreview | null;
  transfers: ActiveTransfer[];
  localScreenActive: boolean;
  localCameraActive: boolean;
  localWalkieActive: boolean;
  speakingPeerName: string | null;
  toast: IslandToastState | null;
  showNotifPrompt: boolean;
}

export interface IslandSideDot {
  visible: boolean;
  tone: 'emerald' | 'sky' | 'rose' | 'amber';
  kind: 'lock' | 'toast' | 'live' | 'walkie';
}

export interface IslandGeometry {
  widthPx: number;
  minHeightPx: number;
  borderRadiusPx: number;
  expanded: boolean;
}

export interface PeerSafetyCode {
  peerId: string;
  displayName: string;
  code: string;
}

export function deriveIslandMode(input: DeriveIslandInput): DynamicIslandMode {
  if (input.offers.length > 0) return 'offer';
  if (input.clipboard) return 'clipboard';
  if (input.completedDrop) return 'completed-drop';
  if (input.preview) return 'preview';

  if (input.localWalkieActive || input.speakingPeerName) {
    return 'media-walkie';
  }
  if (input.localScreenActive || input.localCameraActive) {
    return 'media-live';
  }

  const hasActiveTransfer = input.transfers.some(
    (t) => t.status === 'transferring' || t.status === 'awaiting'
  );
  if (hasActiveTransfer) {
    return input.transferExpanded ? 'transfer-expanded' : 'transfer-compact';
  }

  if (input.toast || !input.isOnline || input.showNotifPrompt) {
    return 'toast';
  }

  if (input.roomCardOpen) {
    return 'room-card';
  }

  return 'idle';
}

export function deriveIslandSideDot(
  mode: DynamicIslandMode,
  toast: IslandToastState | null,
  hasE2EE: boolean
): IslandSideDot {
  if (mode === 'transfer-compact') {
    return {
      visible: true,
      tone: hasE2EE ? 'emerald' : 'sky',
      kind: 'lock',
    };
  }
  if (mode === 'toast' && toast) {
    return {
      visible: true,
      tone: toast.kind === 'error' ? 'rose' : 'sky',
      kind: 'toast',
    };
  }
  if (mode === 'media-live') {
    return {
      visible: true,
      tone: 'rose',
      kind: 'live',
    };
  }
  if (mode === 'media-walkie') {
    return {
      visible: true,
      tone: 'emerald',
      kind: 'walkie',
    };
  }
  return {
    visible: false,
    tone: 'sky',
    kind: 'lock',
  };
}

export function getIslandGeometry(
  mode: DynamicIslandMode,
  hasRoomCode: boolean
): IslandGeometry {
  switch (mode) {
    case 'idle':
      return {
        widthPx: hasRoomCode ? 168 : 164,
        minHeightPx: 38,
        borderRadiusPx: 999,
        expanded: false,
      };
    case 'transfer-compact':
      return {
        widthPx: 268,
        minHeightPx: 42,
        borderRadiusPx: 999,
        expanded: false,
      };
    case 'media-walkie':
      return {
        widthPx: 236,
        minHeightPx: 40,
        borderRadiusPx: 999,
        expanded: false,
      };
    case 'media-live':
      return {
        widthPx: 254,
        minHeightPx: 40,
        borderRadiusPx: 999,
        expanded: false,
      };
    case 'preview':
      return {
        widthPx: 312,
        minHeightPx: 62,
        borderRadiusPx: 26,
        expanded: true,
      };
    case 'toast':
      return {
        widthPx: 316,
        minHeightPx: 42,
        borderRadiusPx: 24,
        expanded: false,
      };
    case 'transfer-expanded':
    case 'offer':
    case 'clipboard':
    case 'completed-drop':
    case 'room-card':
      return {
        widthPx: 356,
        minHeightPx: 112,
        borderRadiusPx: 28,
        expanded: true,
      };
  }
}

export function collectRoomSafetyCodes(peers: ConnectedPeer[]): PeerSafetyCode[] {
  return peers
    .filter((p) => !p.isOfflineSaved && typeof p.verificationCode === 'string' && p.verificationCode.length > 0)
    .map((p) => ({
      peerId: p.peerId,
      displayName: p.displayName,
      code: p.verificationCode as string,
    }));
}

export function countOnlinePeers(peers: ConnectedPeer[]): number {
  return peers.filter((p) => !p.isOfflineSaved).length;
}
