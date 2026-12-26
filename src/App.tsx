import {
  ArrowRight,
  Camera,
  File as FileIcon,
  FileText,
  Link2,
  Lock,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { ClipboardSendModal } from './components/ClipboardBanner';
import { DeviceNameModal } from './components/DeviceNameModal';
import { DynamicIsland } from './components/DynamicIsland';
import { FloatingTopBar } from './components/FloatingTopBar';
import { HistoryDrawer } from './components/HistoryDrawer';
import { LiquidBottomDock } from './components/LiquidBottomDock';
import { LiquidGlassFilters } from './components/LiquidGlassFilters';
import { LiveMediaViewer } from './components/LiveMediaViewer';
import { MediaPreviewModal } from './components/MediaPreviewModal';
import {
  QRScannerModal,
  SettingsDrawer,
  ShareRoomModal,
} from './components/Modals';
import { OrbitalStage, SEND_ALL_TARGET_ID } from './components/OrbitalStage';
import { QuickShelfDrawer } from './components/QuickShelfDrawer';
import { RingAlertOverlay } from './components/RingAlertOverlay';
import { RoomChatSheet } from './components/RoomChatSheet';
import { StudioLiveDrawer } from './components/StudioLiveDrawer';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  DEFAULT_APP_TITLE,
  NOTIFICATION_BANNER_DISMISSED_KEY,
  NOTIFICATIONS_ENABLED_KEY,
  ScreenWakeLockManager,
  buildNotificationPayload,
  dispatchOsNotification,
  formatUnreadTabTitle,
  updatePwaAppBadge,
} from './lib/backgroundAlerts';
import type { BackgroundAlertEvent } from './lib/backgroundAlerts';
import { detectDetailedDeviceInfo, parseFallbackDeviceInfo } from './lib/deviceDetect';
import type { CompletedDropAlert } from './lib/dynamicIsland';
import {
  clearOutboxForPeer,
  clearOutboxForSpace,
  clearTransferHistory,
  deleteOutboxItem,
  deleteTransferRecord,
  enqueueOutboxItem,
  listOutboxItems,
  listTransferHistory,
  saveTransferRecord,
} from './lib/indexedDb';
import type { OutboxQueueItem, StoredTransferRecord } from './lib/indexedDb';
import { clampBatteryPercent } from './lib/mediaPreview';
import { playSoftNotificationChime, ringChime } from './lib/ringChime';
import {
  ACTIVE_SPACE_ID_STORAGE_KEY,
  KEEP_PAIRED_STORAGE_KEY,
  PERSISTENT_PEER_ID_STORAGE_KEY,
  VISIBLE_ON_WIFI_STORAGE_KEY,
  computeOfflineSpacePeers,
  createSpaceId,
  forgetSavedSpace,
  isValidSpaceId,
  loadSavedSpaces,
  mergeSpacePeers,
  saveSpacesToStorage,
  upsertSavedSpace,
} from './lib/savedSpaces';
import type { SavedSpace } from './lib/savedSpaces';
import {
  MAX_VOICE_CLIP_BASE64_LEN,
  applyWhiteboardUndo,
  isVoiceClipTap,
  type WhiteboardStroke,
} from './lib/studioHelpers';
import {
  createImageThumbnail,
  generateDemoPhotoDataUrl,
  triggerHaptic,
} from './lib/thumbnails';
import { OrbitDropMesh } from './lib/webrtcMesh';
import {
  computeCardTilt,
  computeTransferEtaSeconds,
  createItemId,
  createPeerId,
  formatBytes,
  formatRoomCode,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  pickClosestBubbleTarget,
  sanitizeDisplayName,
} from './shared/protocol';
import type { DeviceKind } from './shared/protocol';
import type {
  ActiveTransfer,
  ConnectedPeer,
  IncomingClipboardItem,
  IncomingOffer,
  IncomingPreview,
  IncomingRingAlert,
  PreviewTarget,
  RemoteMediaStream,
  RoomChatMessage,
  SessionState,
  ShelfItem,
  TrustedPeer,
} from './types/app';

const SESSION_KEY = 'orbitdrop_session_v1';
const THEME_KEY = 'orbitdrop_theme';
const AUTO_ACCEPT_KEY = 'orbitdrop_auto_accept';
const DEVICE_NAME_KEY = 'orbitdrop_device_name_v1';
const DEVICE_KIND_KEY = 'orbitdrop_device_kind_v1';
const DEVICE_ONBOARDED_KEY = 'orbitdrop_device_onboarded_v1';
const TRUSTED_PEERS_KEY = 'orbitdrop_trusted_peers_v1';

interface DragState {
  item: ShelfItem;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  tilt: number;
  hoveredTargetId: string | null;
  active: boolean;
}

const DEMO_PEERS: ConnectedPeer[] = [
  {
    peerId: 'demo_macbook',
    displayName: 'MacBook Pro',
    deviceKind: 'laptop',
    joinedAt: 1,
    connectionState: 'connected',
    dataChannelOpen: true,
    e2eeReady: true,
    verificationCode: '4829',
    isDemo: true,
    batteryLevel: 86,
    batteryCharging: true,
  },
  {
    peerId: 'demo_pixel',
    displayName: 'Pixel 9',
    deviceKind: 'phone',
    joinedAt: 2,
    connectionState: 'connected',
    dataChannelOpen: true,
    e2eeReady: true,
    verificationCode: '7103',
    isDemo: true,
    batteryLevel: 42,
    batteryCharging: false,
  },
];

function createDemoChatMessages(): RoomChatMessage[] {
  const samplePhoto = generateDemoPhotoDataUrl('cobalt');
  return [
    {
      id: 'demo_chat_1',
      fromPeerId: 'demo_macbook',
      senderName: 'MacBook Pro',
      isSelf: false,
      text: 'Shared the design link here: https://orbitdrop.local/design-specs',
      sentAt: Date.now() - 120000,
    },
    {
      id: 'demo_chat_2',
      fromPeerId: 'demo_pixel',
      senderName: 'Pixel 9',
      isSelf: false,
      text: 'Uploaded the hero preview too!',
      sentAt: Date.now() - 45000,
      attachment: {
        fileId: 'demo_photo_1',
        name: 'Sunset Horizon.jpg',
        size: 2480120,
        mimeType: 'image/jpeg',
        thumbBase64: samplePhoto,
        previewUrl: samplePhoto,
      },
    },
  ];
}

function createDemoWhiteboardStrokes(): WhiteboardStroke[] {
  return [
    {
      id: 'demo_wb_1',
      authorPeerId: 'demo_macbook',
      color: '#38bdf8',
      size: 5,
      points: [
        { x: 0.14, y: 0.62 },
        { x: 0.24, y: 0.34 },
        { x: 0.36, y: 0.56 },
        { x: 0.48, y: 0.3 },
        { x: 0.62, y: 0.54 },
        { x: 0.76, y: 0.36 },
        { x: 0.86, y: 0.48 },
      ],
    },
  ];
}

function createSynthesizedVoiceClipBlob(durationMs = 600): Blob {
  const sampleRate = 8000;
  const numSamples = Math.max(800, Math.round((durationMs / 1000) * sampleRate));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.sin((Math.PI * i) / numSamples);
    const freq = i < numSamples / 2 ? 523.25 : 659.25;
    const sample = Math.sin(2 * Math.PI * freq * t) * env * 0.25;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function isValidDeviceKind(value: unknown): value is DeviceKind {
  return value === 'phone' || value === 'tablet' || value === 'laptop' || value === 'desktop';
}

function getOrCreatePersistentPeerId(fallbackSessionPeerId?: string): string {
  try {
    const saved = localStorage.getItem(PERSISTENT_PEER_ID_STORAGE_KEY);
    if (saved && saved.length >= 6) return saved;
  } catch {
    // ignore storage errors
  }
  const chosen =
    fallbackSessionPeerId && fallbackSessionPeerId.length >= 6
      ? fallbackSessionPeerId
      : createPeerId();
  try {
    localStorage.setItem(PERSISTENT_PEER_ID_STORAGE_KEY, chosen);
  } catch {
    // ignore
  }
  return chosen;
}

function readNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

function loadInitialSession(): SessionState {
  const detected = parseFallbackDeviceInfo(
    typeof navigator !== 'undefined' ? navigator.userAgent : ''
  );

  let savedName = '';
  let savedKind: DeviceKind | null = null;
  let keepPaired = true;
  let activeSpaceId: string | null = null;
  try {
    savedName = localStorage.getItem(DEVICE_NAME_KEY) || '';
    const rawKind = localStorage.getItem(DEVICE_KIND_KEY);
    if (isValidDeviceKind(rawKind)) savedKind = rawKind;
    keepPaired = localStorage.getItem(KEEP_PAIRED_STORAGE_KEY) !== 'false';
    activeSpaceId = localStorage.getItem(ACTIVE_SPACE_ID_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }

  let parsedSession: Partial<SessionState> | null = null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      parsedSession = JSON.parse(raw) as Partial<SessionState>;
    }
  } catch {
    // ignore storage errors
  }

  const peerId = getOrCreatePersistentPeerId(parsedSession?.peerId);
  const displayName = savedName.trim()
    ? sanitizeDisplayName(savedName)
    : typeof parsedSession?.displayName === 'string' && parsedSession.displayName.trim()
    ? sanitizeDisplayName(parsedSession.displayName)
    : detected.displayName;
  const deviceKind =
    savedKind ??
    (isValidDeviceKind(parsedSession?.deviceKind) ? parsedSession.deviceKind : detected.deviceKind);

  const savedSpaces = loadSavedSpaces();

  // Check active sessionStorage room first
  if (parsedSession && typeof parsedSession.roomCode === 'string' && isValidRoomCode(parsedSession.roomCode)) {
    const sessionSpaceId = isValidSpaceId(parsedSession.spaceId)
      ? parsedSession.spaceId
      : savedSpaces.find((s) => s.roomCode === parsedSession?.roomCode)?.spaceId;
    return {
      roomCode: parsedSession.roomCode,
      spaceId: sessionSpaceId,
      peerId,
      displayName,
      deviceKind,
    };
  }

  // Auto-reconnect into Saved Space across browser closes/reloads
  if (keepPaired && savedSpaces.length > 0) {
    const targetSpace =
      (activeSpaceId ? savedSpaces.find((s) => s.spaceId === activeSpaceId) : null) ??
      (activeSpaceId ? null : savedSpaces[0]);
    if (targetSpace) {
      return {
        roomCode: targetSpace.roomCode,
        spaceId: targetSpace.spaceId,
        peerId,
        displayName,
        deviceKind,
      };
    }
  }

  return {
    roomCode: '',
    spaceId: undefined,
    peerId,
    displayName,
    deviceKind,
  };
}

function loadTrustedPeers(): TrustedPeer[] {
  try {
    const raw = localStorage.getItem(TRUSTED_PEERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TrustedPeer[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function createDemoShelfItems(): ShelfItem[] {
  const cobaltPhoto = generateDemoPhotoDataUrl('cobalt');
  const cyanPhoto = generateDemoPhotoDataUrl('cyan');
  return [
    {
      id: 'demo_photo_1',
      itemKind: 'file',
      name: 'Sunset Horizon.jpg',
      size: 2480120,
      mimeType: 'image/jpeg',
      previewUrl: cobaltPhoto,
      thumbBase64: cobaltPhoto,
      createdAt: Date.now() - 2000,
      isDemoSample: true,
    },
    {
      id: 'demo_photo_2',
      itemKind: 'file',
      name: 'Studio Orbit.jpg',
      size: 1310720,
      mimeType: 'image/jpeg',
      previewUrl: cyanPhoto,
      thumbBase64: cyanPhoto,
      createdAt: Date.now() - 1000,
      isDemoSample: true,
    },
    {
      id: 'demo_note_1',
      itemKind: 'note',
      name: 'Design Specs',
      size: 48,
      mimeType: 'text/plain',
      noteText: 'https://orbitdrop.local/design-specs',
      createdAt: Date.now(),
      isDemoSample: true,
    },
  ];
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [session, setSession] = useState<SessionState>(() => loadInitialSession());
  const [joinInput, setJoinInput] = useState('');
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [needsDeviceOnboarding, setNeedsDeviceOnboarding] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEVICE_ONBOARDED_KEY) !== 'true';
    } catch {
      return false;
    }
  });
  const [renameModalOpen, setRenameModalOpen] = useState(false);

  const [trustedPeers, setTrustedPeers] = useState<TrustedPeer[]>(() => loadTrustedPeers());
  const trustedPeersRef = useRef<TrustedPeer[]>(trustedPeers);

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true
  );
  const [autoAccept, setAutoAccept] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_ACCEPT_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [keepPaired, setKeepPaired] = useState<boolean>(() => {
    try {
      return localStorage.getItem(KEEP_PAIRED_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [visibleOnWifi, setVisibleOnWifi] = useState<boolean>(() => {
    try {
      return localStorage.getItem(VISIBLE_ON_WIFI_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NOTIFICATIONS_ENABLED_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => readNotificationPermission());
  const [notifBannerDismissed, setNotifBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NOTIFICATION_BANNER_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [savedSpaces, setSavedSpaces] = useState<SavedSpace[]>(() => loadSavedSpaces());
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(() => {
    if (session.spaceId) return session.spaceId;
    try {
      return localStorage.getItem(ACTIVE_SPACE_ID_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [outboxItems, setOutboxItems] = useState<OutboxQueueItem[]>([]);

  const [signalState, setSignalState] = useState<
    'idle' | 'connecting' | 'open' | 'reconnecting' | 'error'
  >('idle');
  const [peers, setPeers] = useState<ConnectedPeer[]>([]);
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([]);
  const [transfers, setTransfers] = useState<ActiveTransfer[]>([]);
  const [incomingPreview, setIncomingPreview] = useState<IncomingPreview | null>(null);
  const [incomingOffers, setIncomingOffers] = useState<IncomingOffer[]>([]);
  const [historyRecords, setHistoryRecords] = useState<StoredTransferRecord[]>([]);

  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [clipboardModalOpen, setClipboardModalOpen] = useState(false);
  const [clipboardTargetId, setClipboardTargetId] = useState<string | null>(null);
  const [incomingClipboard, setIncomingClipboard] = useState<IncomingClipboardItem | null>(null);
  const [recentCompletedDrop, setRecentCompletedDrop] = useState<CompletedDropAlert | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [incomingRing, setIncomingRing] = useState<IncomingRingAlert | null>(null);
  const [ringingPeerIds, setRingingPeerIds] = useState<Set<string>>(new Set());
  const [noteComposerRequested, setNoteComposerRequested] = useState(false);
  const [selectedForSendId, setSelectedForSendId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('environment');
  const [localWalkieActive, setLocalWalkieActive] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<RemoteMediaStream[]>([]);
  const [dismissedStreamIds, setDismissedStreamIds] = useState<Set<string>>(new Set());
  const [streamStats, setStreamStats] = useState<
    Record<string, { rttMs: number | null; width?: number; height?: number }>
  >({});
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);
  const [demoSpeakingPeerIds, setDemoSpeakingPeerIds] = useState<Set<string>>(new Set());

  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastDragEndedAtRef = useRef(0);
  const bubbleRefs = useRef<Map<string, HTMLElement>>(new Map());
  const meshRef = useRef<OrbitDropMesh | null>(null);
  const autoAcceptRef = useRef(autoAccept);
  const keepPairedRef = useRef(keepPaired);
  const visibleOnWifiRef = useRef(visibleOnWifi);
  const activeSpaceIdRef = useRef<string | null>(activeSpaceId);
  const notificationsEnabledRef = useRef(notificationsEnabled);
  const outboxItemsRef = useRef<OutboxQueueItem[]>(outboxItems);
  const flushedOutboxIdsRef = useRef<Set<string>>(new Set());
  const displayNameRef = useRef(session.displayName);
  const roomCodeRef = useRef(session.roomCode);
  const spaceIdRef = useRef(session.spaceId);
  const unreadBgCountRef = useRef(0);
  const titleFlashTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<ScreenWakeLockManager | null>(null);
  const demoTimersRef = useRef<Map<string, number[]>>(new Map());
  const previewTimerRef = useRef<number | null>(null);
  const shelfItemsRef = useRef<ShelfItem[]>(shelfItems);
  const chatOpenRef = useRef(chatOpen);
  const receivedBlobsRef = useRef<Map<string, Blob>>(new Map());
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const localCameraStreamRef = useRef<MediaStream | null>(null);
  const localWalkieStreamRef = useRef<MediaStream | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voicePressActiveRef = useRef(false);
  const ownedVoiceUrlsRef = useRef<string[]>([]);

  const directFileInputRef = useRef<HTMLInputElement | null>(null);
  const directTargetRef = useRef<string | null>(null);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setChatUnreadCount(0);
  }, [chatOpen]);

  useEffect(() => {
    autoAcceptRef.current = autoAccept;
    try {
      localStorage.setItem(AUTO_ACCEPT_KEY, String(autoAccept));
    } catch {
      // ignore
    }
  }, [autoAccept]);

  useEffect(() => {
    keepPairedRef.current = keepPaired;
    try {
      localStorage.setItem(KEEP_PAIRED_STORAGE_KEY, String(keepPaired));
    } catch {
      // ignore
    }
  }, [keepPaired]);

  useEffect(() => {
    visibleOnWifiRef.current = visibleOnWifi;
    try {
      localStorage.setItem(VISIBLE_ON_WIFI_STORAGE_KEY, String(visibleOnWifi));
    } catch {
      // ignore
    }
  }, [visibleOnWifi]);

  useEffect(() => {
    notificationsEnabledRef.current = notificationsEnabled;
    try {
      localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, String(notificationsEnabled));
    } catch {
      // ignore
    }
  }, [notificationsEnabled]);

  useEffect(() => {
    saveSpacesToStorage(savedSpaces);
  }, [savedSpaces]);

  useEffect(() => {
    activeSpaceIdRef.current = activeSpaceId;
    try {
      if (activeSpaceId) localStorage.setItem(ACTIVE_SPACE_ID_STORAGE_KEY, activeSpaceId);
      else localStorage.removeItem(ACTIVE_SPACE_ID_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [activeSpaceId]);

  useEffect(() => {
    outboxItemsRef.current = outboxItems;
  }, [outboxItems]);

  useEffect(() => {
    displayNameRef.current = session.displayName;
    roomCodeRef.current = session.roomCode;
    spaceIdRef.current = session.spaceId;
  }, [session.displayName, session.roomCode, session.spaceId]);

  useEffect(() => {
    trustedPeersRef.current = trustedPeers;
    try {
      localStorage.setItem(TRUSTED_PEERS_KEY, JSON.stringify(trustedPeers));
    } catch {
      // ignore
    }
  }, [trustedPeers]);

  useEffect(() => {
    shelfItemsRef.current = shelfItems;
  }, [shelfItems]);

  useEffect(() => {
    let active = true;
    let hasSavedName = false;
    try {
      hasSavedName = Boolean(localStorage.getItem(DEVICE_NAME_KEY));
    } catch {
      // ignore
    }
    if (hasSavedName) return;

    void detectDetailedDeviceInfo().then((info) => {
      if (!active) return;
      setSession((prev) => ({
        ...prev,
        displayName: info.displayName,
        deviceKind: info.deviceKind,
      }));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  useEffect(() => {
    let active = true;
    listTransferHistory().then((rows) => {
      if (active) setHistoryRecords(rows);
    });
    listOutboxItems().then((queued) => {
      if (active) setOutboxItems(queued);
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.text === text ? null : prev));
    }, 3200);
  }, []);

  const revokeOwnedVoiceUrls = useCallback(() => {
    for (const url of ownedVoiceUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    ownedVoiceUrlsRef.current = [];
  }, []);

  const stopAllStudioStreams = useCallback(() => {
    if (localScreenStreamRef.current) {
      for (const t of localScreenStreamRef.current.getTracks()) t.stop();
      localScreenStreamRef.current = null;
      meshRef.current?.stopMediaStream('screen');
    }
    if (localCameraStreamRef.current) {
      for (const t of localCameraStreamRef.current.getTracks()) t.stop();
      localCameraStreamRef.current = null;
      meshRef.current?.stopMediaStream('camera');
    }
    if (localWalkieStreamRef.current) {
      for (const t of localWalkieStreamRef.current.getTracks()) t.stop();
      localWalkieStreamRef.current = null;
      meshRef.current?.stopMediaStream('walkie');
    }
    if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
      try {
        voiceRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    voiceRecorderRef.current = null;
    voiceChunksRef.current = [];
    voicePressActiveRef.current = false;
    setLocalScreenStream(null);
    setLocalCameraStream(null);
    setLocalWalkieActive(false);
    setRemoteStreams([]);
    setDismissedStreamIds(new Set());
    setStreamStats({});
    setMediaError(null);
    setDemoSpeakingPeerIds(new Set());
  }, []);

  useEffect(() => {
    return () => {
      for (const timerList of demoTimersRef.current.values()) {
        for (const t of timerList) window.clearTimeout(t);
      }
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
      if (titleFlashTimerRef.current !== null) window.clearInterval(titleFlashTimerRef.current);
      document.title = DEFAULT_APP_TITLE;
      updatePwaAppBadge(0);
      void wakeLockRef.current?.release();
      for (const item of shelfItemsRef.current) {
        if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      revokeOwnedVoiceUrls();
      stopAllStudioStreams();
      ringChime.stop();
      meshRef.current?.destroy();
      meshRef.current = null;
    };
  }, [revokeOwnedVoiceUrls, stopAllStudioStreams]);

  useEffect(() => {
    if (isDemoMode) return;
    const videoPeerIds = Array.from(
      new Set(
        remoteStreams
          .filter((s) => (s.kind === 'screen' || s.kind === 'camera') && !dismissedStreamIds.has(s.id))
          .map((s) => s.peerId)
      )
    );
    if (videoPeerIds.length === 0) return;

    let active = true;
    const poll = () => {
      for (const peerId of videoPeerIds) {
        void meshRef.current?.getPeerStats(peerId).then((res) => {
          if (!active) return;
          setStreamStats((prev) => ({ ...prev, [peerId]: res }));
        });
      }
    };
    poll();
    const id = window.setInterval(poll, 2000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [remoteStreams, dismissedStreamIds, isDemoMode]);

  // Broadcast live battery percentage over WebRTC where supported (navigator.getBattery)
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (name: string, fn: () => void) => void;
        removeEventListener: (name: string, fn: () => void) => void;
      }>;
    };
    if (typeof nav.getBattery !== 'function') return;

    let batteryObj: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    let active = true;

    const pushBattery = () => {
      if (!active || !batteryObj) return;
      meshRef.current?.setSelfBattery(clampBatteryPercent(batteryObj.level), batteryObj.charging);
    };

    void nav
      .getBattery()
      .then((bat) => {
        if (!active) return;
        batteryObj = bat;
        pushBattery();
        bat.addEventListener('levelchange', pushBattery);
        bat.addEventListener('chargingchange', pushBattery);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', pushBattery);
        batteryObj.removeEventListener('chargingchange', pushBattery);
      }
    };
  }, [session.roomCode]);

  const hasActiveTransfer = useMemo(
    () => transfers.some((t) => t.status === 'transferring'),
    [transfers]
  );

  // Background notifications, tab title flash, PWA badge & Screen Wake Lock
  const clearBackgroundAlerts = useCallback(() => {
    unreadBgCountRef.current = 0;
    if (titleFlashTimerRef.current !== null) {
      window.clearInterval(titleFlashTimerRef.current);
      titleFlashTimerRef.current = null;
    }
    if (typeof document !== 'undefined') {
      document.title = DEFAULT_APP_TITLE;
    }
    updatePwaAppBadge(0);
  }, []);

  const notifyBackgroundEvent = useCallback((event: BackgroundAlertEvent) => {
    if (typeof document === 'undefined' || !document.hidden) return;
    unreadBgCountRef.current += 1;
    const count = unreadBgCountRef.current;
    const alertTitle = formatUnreadTabTitle(count, event.senderName);
    document.title = alertTitle;

    if (titleFlashTimerRef.current !== null) {
      window.clearInterval(titleFlashTimerRef.current);
    }
    let showAlertTitle = true;
    titleFlashTimerRef.current = window.setInterval(() => {
      if (!document.hidden) return;
      showAlertTitle = !showAlertTitle;
      document.title = showAlertTitle ? alertTitle : DEFAULT_APP_TITLE;
    }, 1200);

    updatePwaAppBadge(count);
    if (event.kind !== 'ring') {
      playSoftNotificationChime();
    }

    if (
      notificationsEnabledRef.current &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      void dispatchOsNotification(buildNotificationPayload(event));
    }
  }, []);

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (!document.hidden) {
        clearBackgroundAlerts();
        void wakeLockRef.current?.handleVisibilityReturn();
      }
      setNotificationPermission(readNotificationPermission());
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [clearBackgroundAlerts]);

  const wakeLockNeeded = useMemo(
    () =>
      !isDemoMode &&
      (hasActiveTransfer ||
        Boolean(localScreenStream) ||
        Boolean(localCameraStream) ||
        remoteStreams.some((s) => s.kind === 'screen' || s.kind === 'camera')),
    [hasActiveTransfer, isDemoMode, localCameraStream, localScreenStream, remoteStreams]
  );

  useEffect(() => {
    if (!wakeLockRef.current) {
      wakeLockRef.current = new ScreenWakeLockManager();
    }
    void wakeLockRef.current.setActive(wakeLockNeeded);
  }, [wakeLockNeeded]);

  useEffect(() => {
    if (!hasActiveTransfer || isDemoMode) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasActiveTransfer, isDemoMode]);

  const upsertTransfer = useCallback((next: ActiveTransfer) => {
    setTransfers((prev) => {
      const idx = prev.findIndex((t) => t.id === next.id);
      if (idx === -1) return [next, ...prev].slice(0, 12);
      const copy = [...prev];
      copy[idx] = next;
      return copy;
    });
  }, []);

  const recordHistory = useCallback(
    (record: StoredTransferRecord) => {
      setHistoryRecords((prev) => [record, ...prev]);
      void saveTransferRecord(record);
      if (record.direction === 'receive' && record.status === 'completed') {
        setRecentCompletedDrop({
          id: record.id,
          name: record.name,
          size: record.size,
          mimeType: record.mimeType,
          itemKind: record.itemKind,
          senderName: record.peerName,
          thumbBase64: record.thumbBase64,
          blob: record.blob,
          noteText: record.noteText,
          encrypted: record.encrypted,
          timestamp: record.timestamp,
        });
        notifyBackgroundEvent({
          kind: 'received',
          senderName: record.peerName,
          fileName: record.name,
          sizeLabel: record.itemKind === 'file' ? formatBytes(record.size) : undefined,
        });
        if (record.itemKind === 'file' && record.blob) {
          receivedBlobsRef.current.set(record.id, record.blob);
          setChatMessages((prev) => [
            ...prev,
            {
              id: `file_recv_${record.id}`,
              fromPeerId: record.peerId,
              senderName: record.peerName,
              isSelf: false,
              text: '',
              sentAt: record.timestamp,
              attachment: {
                fileId: record.id,
                name: record.name,
                size: record.size,
                mimeType: record.mimeType,
                thumbBase64: record.thumbBase64,
                blob: record.blob,
              },
            },
          ]);
          if (!chatOpenRef.current) setChatUnreadCount((c) => c + 1);
        }
      }
    },
    [notifyBackgroundEvent, showToast]
  );

  // Persistent mesh instance for room + Same Wi-Fi auto-discovery
  useEffect(() => {
    if (isDemoMode) {
      meshRef.current?.destroy();
      meshRef.current = null;
      return;
    }

    const mesh = new OrbitDropMesh(
      session.peerId,
      displayNameRef.current,
      session.deviceKind,
      {
        onSignalState: setSignalState,
        onError: (message) => showToast(message, 'error'),
        onJoinedSpace: (spaceId, roomCode) => {
          setSession((prev) =>
            prev.roomCode === roomCode && prev.spaceId === spaceId
              ? prev
              : { ...prev, roomCode, spaceId }
          );
          if (keepPairedRef.current) {
            setSavedSpaces((prev) => upsertSavedSpace(prev, { spaceId, roomCode }));
            setActiveSpaceId(spaceId);
          }
        },
        onTransferConfirmed: (_peerId, fileId, direction) => {
          if (direction === 'send') {
            flushedOutboxIdsRef.current.delete(fileId);
            void deleteOutboxItem(fileId);
            setOutboxItems((prev) => prev.filter((item) => item.id !== fileId));
          }
        },
        onPeerChannelOpen: (peerId, peerName) => {
          const currentSpaceId = activeSpaceIdRef.current || spaceIdRef.current;
          const pendingForPeer = outboxItemsRef.current.filter(
            (item) =>
              item.targetPeerId === peerId &&
              (!currentSpaceId || item.spaceId === currentSpaceId) &&
              !flushedOutboxIdsRef.current.has(item.id)
          );
          if (pendingForPeer.length === 0) return;

          showToast(
            `${peerName} reconnected — sending ${pendingForPeer.length} queued ${
              pendingForPeer.length === 1 ? 'item' : 'items'
            }`
          );
          for (const queued of pendingForPeer) {
            flushedOutboxIdsRef.current.add(queued.id);
            const fileObj =
              queued.blob instanceof File
                ? queued.blob
                : queued.blob
                ? new File([queued.blob], queued.name, { type: queued.mimeType })
                : undefined;
            const shelfItem: ShelfItem = {
              id: queued.id,
              itemKind: queued.itemKind,
              name: queued.name,
              size: queued.size,
              mimeType: queued.mimeType,
              file: fileObj,
              noteText: queued.noteText,
              thumbBase64: queued.thumbBase64,
              createdAt: queued.createdAt,
            };
            mesh.sendCommit([peerId], shelfItem);
          }
        },
        onTransferInterrupted: (peerId, fileIds, message) => {
          for (const fid of fileIds) {
            flushedOutboxIdsRef.current.delete(fid);
          }
          setTransfers((prev) =>
            prev.filter(
              (t) =>
                !(
                  t.peerId === peerId &&
                  (fileIds.includes(t.fileId) || t.status === 'transferring' || t.status === 'awaiting')
                )
            )
          );
          showToast(message, 'error');
        },
        onPeersChange: (nextPeers) => {
          setPeers(nextPeers);
          const spId = activeSpaceIdRef.current || spaceIdRef.current;
          const roomOnlyPeers = nextPeers.filter((p) => !p.isSameWifi && !p.isOfflineSaved);
          if (keepPairedRef.current && spId && roomCodeRef.current && roomOnlyPeers.length > 0) {
            setSavedSpaces((prev) =>
              mergeSpacePeers(
                prev,
                spId,
                roomOnlyPeers.map((p) => ({
                  peerId: p.peerId,
                  displayName: p.displayName,
                  deviceKind: p.deviceKind,
                })),
                session.peerId
              )
            );
          }
        },
        onIncomingPreview: (preview) => setIncomingPreview(preview),
        onIncomingPreviewCancel: (fromPeerId, fileId) => {
          setIncomingPreview((curr) => {
            if (!curr) return null;
            if (curr.fromPeerId !== fromPeerId) return curr;
            if (fileId === '*' || curr.fileId === fileId) return null;
            return curr;
          });
        },
        onIncomingOffer: (offer) => {
          setIncomingOffers((prev) => {
            if (prev.some((o) => o.fileId === offer.fileId && o.fromPeerId === offer.fromPeerId)) {
              return prev;
            }
            return [offer, ...prev];
          });
          notifyBackgroundEvent({
            kind: 'offer',
            senderName: offer.senderName,
            fileName: offer.name,
            sizeLabel: offer.itemKind === 'file' ? formatBytes(offer.size) : undefined,
          });
        },
        onTransferUpdate: upsertTransfer,
        onHistoryRecord: recordHistory,
        onClipboardReceived: (payload) => {
          triggerHaptic(18);
          setIncomingClipboard(payload);
          notifyBackgroundEvent({
            kind: 'clipboard',
            senderName: payload.senderName,
            text: payload.text,
          });
        },
        onChatMessage: (payload) => {
          setChatMessages((prev) => [
            ...prev,
            {
              id: payload.id,
              fromPeerId: payload.fromPeerId,
              senderName: payload.senderName,
              isSelf: false,
              text: payload.text,
              sentAt: payload.sentAt,
              attachment: payload.attachment,
            },
          ]);
          if (!chatOpenRef.current) {
            setChatUnreadCount((c) => c + 1);
            showToast(`${payload.senderName}: ${payload.text || payload.attachment?.name || 'New message'}`);
          }
          notifyBackgroundEvent({
            kind: 'chat',
            senderName: payload.senderName,
            text: payload.text || payload.attachment?.name || 'Attachment',
          });
        },
        onRingCommand: (payload) => {
          if (payload.action === 'stop') {
            ringChime.stop();
            setIncomingRing(null);
            return;
          }
          setIncomingRing({
            id: payload.id,
            fromPeerId: payload.fromPeerId,
            senderName: payload.senderName,
          });
          notifyBackgroundEvent({
            kind: 'ring',
            senderName: payload.senderName,
          });
          ringChime.start(() => {
            setIncomingRing((curr) => (curr?.id === payload.id ? null : curr));
          });
        },
        onRemoteStream: (remote) => {
          setDismissedStreamIds((prev) => {
            if (!prev.has(remote.id)) return prev;
            const next = new Set(prev);
            next.delete(remote.id);
            return next;
          });
          setRemoteStreams((prev) => {
            const idx = prev.findIndex((s) => s.id === remote.id);
            if (idx === -1) return [...prev, remote];
            const copy = [...prev];
            copy[idx] = remote;
            return copy;
          });
          if (remote.kind === 'screen' || remote.kind === 'camera') {
            showToast(
              `${remote.peerName} started ${remote.kind === 'screen' ? 'screen cast' : 'live camera'}`
            );
          }
        },
        onRemoteStreamEnded: (peerId, kind, streamId) => {
          setRemoteStreams((prev) =>
            prev.filter((s) => {
              if (s.peerId !== peerId) return true;
              if (streamId) return s.id !== streamId;
              return s.kind !== kind;
            })
          );
        },
        onWhiteboardStroke: (stroke) => {
          setWhiteboardStrokes((prev) => {
            if (prev.some((s) => s.id === stroke.id)) return prev;
            return [...prev, stroke];
          });
        },
        onWhiteboardUndo: (strokeId) => {
          setWhiteboardStrokes((prev) => applyWhiteboardUndo(prev, strokeId));
        },
        onWhiteboardClear: () => {
          setWhiteboardStrokes([]);
        },
        onVoiceClipReceived: (payload) => {
          try {
            const blob = base64ToBlob(payload.dataBase64, payload.mimeType);
            const url = URL.createObjectURL(blob);
            ownedVoiceUrlsRef.current.push(url);
            setChatMessages((prev) => [
              ...prev,
              {
                id: payload.id,
                fromPeerId: payload.fromPeerId,
                senderName: payload.senderName,
                isSelf: false,
                text: '',
                sentAt: payload.sentAt,
                voiceClip: {
                  id: payload.id,
                  url,
                  mimeType: payload.mimeType,
                  durationMs: payload.durationMs,
                  ownedObjectUrl: true,
                },
              },
            ]);
            if (!chatOpenRef.current) {
              setChatUnreadCount((c) => c + 1);
              showToast(`${payload.senderName}: Voice clip`);
            }
            notifyBackgroundEvent({
              kind: 'voice-clip',
              senderName: payload.senderName,
            });
          } catch {
            // ignore malformed clip
          }
        },
        getAutoAccept: () => autoAcceptRef.current,
        isPeerTrusted: (peerId) => trustedPeersRef.current.some((t) => t.peerId === peerId),
      }
    );

    meshRef.current = mesh;
    mesh.setWifiDiscovery(visibleOnWifiRef.current, displayNameRef.current, session.deviceKind);
    if (roomCodeRef.current) {
      mesh.joinRoom(roomCodeRef.current, displayNameRef.current, session.deviceKind, spaceIdRef.current);
    }

    return () => {
      mesh.destroy();
      if (meshRef.current === mesh) {
        meshRef.current = null;
      }
    };
  }, [session.peerId, session.deviceKind, isDemoMode, showToast, upsertTransfer, recordHistory, notifyBackgroundEvent]);

  // Sync roomCode & Same Wi-Fi visibility transitions onto the persistent mesh
  useEffect(() => {
    if (isDemoMode || !meshRef.current) return;
    if (session.roomCode) {
      meshRef.current.joinRoom(
        session.roomCode,
        displayNameRef.current,
        session.deviceKind,
        session.spaceId
      );
    } else {
      meshRef.current.leaveRoom();
    }
  }, [session.roomCode, session.spaceId, session.deviceKind, isDemoMode]);

  useEffect(() => {
    if (isDemoMode || !meshRef.current) return;
    meshRef.current.setWifiDiscovery(visibleOnWifi, displayNameRef.current, session.deviceKind);
  }, [visibleOnWifi, session.deviceKind, isDemoMode]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && isValidRoomCode(roomParam)) {
      setIsDemoMode(false);
      setSession((prev) => ({ ...prev, roomCode: roomParam.trim(), spaceId: undefined }));
      params.delete('room');
      const nextUrl = `${window.location.pathname}${
        params.toString() ? `?${params.toString()}` : ''
      }`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const activeSpace = useMemo(
    () =>
      savedSpaces.find((s) => s.spaceId === (activeSpaceId || session.spaceId)) ?? null,
    [savedSpaces, activeSpaceId, session.spaceId]
  );

  const visiblePeers = useMemo(() => {
    if (isDemoMode) {
      return DEMO_PEERS.map((p) =>
        demoSpeakingPeerIds.has(p.peerId) ? { ...p, isSpeaking: true } : p
      );
    }
    if (!session.roomCode) return peers;
    const offlineSaved = computeOfflineSpacePeers(activeSpace, peers, session.peerId);
    return [...peers, ...offlineSaved];
  }, [isDemoMode, demoSpeakingPeerIds, session.roomCode, session.peerId, peers, activeSpace]);

  const isWifiSession = !isDemoMode && !session.roomCode && peers.some((p) => p.isSameWifi);
  const inRoom = Boolean(session.roomCode) || isDemoMode || isWifiSession;

  const currentOutboxItems = useMemo(() => {
    if (isDemoMode) return [];
    const targetSpaceId = activeSpaceId || session.spaceId;
    return targetSpaceId
      ? outboxItems.filter((item) => item.spaceId === targetSpaceId)
      : outboxItems;
  }, [isDemoMode, activeSpaceId, session.spaceId, outboxItems]);

  const outboxCountsByPeerId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of currentOutboxItems) {
      map[item.targetPeerId] = (map[item.targetPeerId] ?? 0) + 1;
    }
    return map;
  }, [currentOutboxItems]);

  const queuedWaiting = useMemo(() => {
    const offlinePeerWithQueue = visiblePeers.find(
      (p) => p.isOfflineSaved && (outboxCountsByPeerId[p.peerId] ?? 0) > 0
    );
    if (!offlinePeerWithQueue) return null;
    const itemsForPeer = currentOutboxItems.filter(
      (item) => item.targetPeerId === offlinePeerWithQueue.peerId
    );
    if (itemsForPeer.length === 0) return null;
    return {
      peerId: offlinePeerWithQueue.peerId,
      peerName: offlinePeerWithQueue.displayName,
      count: itemsForPeer.length,
      latestName: itemsForPeer[itemsForPeer.length - 1].name,
    };
  }, [visiblePeers, outboxCountsByPeerId, currentOutboxItems]);

  const hasE2EE = visiblePeers.some((p) => p.e2eeReady && Boolean(p.verificationCode));
  const speakingPeerName = useMemo(
    () => visiblePeers.find((p) => p.isSpeaking)?.displayName ?? null,
    [visiblePeers]
  );
  const visibleRemoteStreams = useMemo(
    () => remoteStreams.filter((s) => !dismissedStreamIds.has(s.id)),
    [remoteStreams, dismissedStreamIds]
  );
  const isLiveActive =
    Boolean(localScreenStream) ||
    Boolean(localCameraStream) ||
    localWalkieActive ||
    visibleRemoteStreams.length > 0;

  const registerBubbleRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) bubbleRefs.current.set(id, el);
    else bubbleRefs.current.delete(id);
  }, []);

  const resolveTargetPeerIds = useCallback(
    (targetId: string): string[] => {
      if (targetId === SEND_ALL_TARGET_ID) {
        return visiblePeers.filter((p) => !p.isOfflineSaved).map((p) => p.peerId);
      }
      return visiblePeers.some((p) => p.peerId === targetId) ? [targetId] : [];
    },
    [visiblePeers]
  );

  const runDemoTransfer = useCallback(
    (item: ShelfItem, targetPeerIds: string[]) => {
      for (const peerId of targetPeerIds) {
        const peer = DEMO_PEERS.find((p) => p.peerId === peerId);
        if (!peer) continue;
        const transferId = `${item.id}:${peerId}:send`;
        const speedProfile = [
          18 * 1024 * 1024,
          31 * 1024 * 1024,
          44 * 1024 * 1024,
          52 * 1024 * 1024,
          46 * 1024 * 1024,
          48 * 1024 * 1024,
        ];

        const steps = [0.08, 0.24, 0.45, 0.68, 0.88, 1];
        const timers: number[] = [];
        steps.forEach((progress, idx) => {
          const timer = window.setTimeout(() => {
            const transferredBytes = Math.round(item.size * progress);
            const simulatedSpeed = speedProfile[idx] ?? 42 * 1024 * 1024;
            upsertTransfer({
              id: transferId,
              fileId: item.id,
              peerId,
              peerName: peer.displayName,
              direction: 'send',
              name: item.name,
              size: item.size,
              transferredBytes,
              speedBytesPerSec: simulatedSpeed,
              etaSeconds:
                progress >= 1
                  ? 0
                  : computeTransferEtaSeconds(item.size - transferredBytes, simulatedSpeed),
              progress,
              status: progress >= 1 ? 'completed' : 'transferring',
              encrypted: true,
              updatedAt: Date.now(),
            });
            if (progress >= 1 && idx === steps.length - 1) {
              demoTimersRef.current.delete(transferId);
              triggerHaptic(12);
              recordHistory({
                id: `demo_sent_${item.id}_${peerId}_${Date.now()}`,
                direction: 'send',
                status: 'completed',
                name: item.name,
                size: item.size,
                mimeType: item.mimeType,
                itemKind: item.itemKind,
                noteText: item.noteText,
                peerName: peer.displayName,
                peerId,
                timestamp: Date.now(),
                speedBytesPerSec: simulatedSpeed,
                encrypted: true,
                thumbBase64: item.thumbBase64,
              });
              showToast(`Dropped ${item.name} to ${peer.displayName}`);
            }
          }, idx * 460 + 40);
          timers.push(timer);
        });
        demoTimersRef.current.set(transferId, timers);
      }
    },
    [recordHistory, showToast, upsertTransfer]
  );

  const handleClearPeerOutbox = useCallback(
    async (peerId: string) => {
      const targetSpaceId = activeSpaceIdRef.current || spaceIdRef.current;
      setOutboxItems((prev) =>
        prev.filter(
          (item) => !(item.targetPeerId === peerId && (!targetSpaceId || item.spaceId === targetSpaceId))
        )
      );
      if (targetSpaceId) {
        await clearOutboxForPeer(targetSpaceId, peerId);
      }
      showToast('Queued delivery cancelled');
    },
    [showToast]
  );

  const sendItemToTarget = useCallback(
    (item: ShelfItem, targetId: string) => {
      const targetPeerIds = resolveTargetPeerIds(targetId);
      if (targetPeerIds.length === 0) return;

      triggerHaptic(12);
      if (isDemoMode) {
        setIncomingPreview(null);
        runDemoTransfer(item, targetPeerIds);
        return;
      }

      const onlineIds: string[] = [];
      const offlinePeers: ConnectedPeer[] = [];
      for (const pid of targetPeerIds) {
        const peerObj = visiblePeers.find((p) => p.peerId === pid);
        if (peerObj?.isOfflineSaved) {
          offlinePeers.push(peerObj);
        } else {
          onlineIds.push(pid);
        }
      }

      if (onlineIds.length > 0) {
        meshRef.current?.sendCommit(onlineIds, item);
      }

      if (offlinePeers.length > 0) {
        const spaceToken =
          activeSpaceIdRef.current ||
          spaceIdRef.current ||
          (roomCodeRef.current ? `room_${roomCodeRef.current}` : 'default');
        for (const peerObj of offlinePeers) {
          const queueId = offlinePeers.length === 1 ? item.id : createItemId(item.itemKind);
          const queued: OutboxQueueItem = {
            id: queueId,
            spaceId: spaceToken,
            targetPeerId: peerObj.peerId,
            targetPeerName: peerObj.displayName,
            itemKind: item.itemKind,
            name: item.name,
            size: item.size,
            mimeType: item.mimeType,
            blob: item.file,
            noteText: item.noteText,
            thumbBase64: item.thumbBase64,
            createdAt: Date.now(),
          };
          setOutboxItems((prev) => [...prev, queued]);
          void enqueueOutboxItem(queued);
          showToast(`Queued ${item.name} for ${peerObj.displayName}`);
        }
      }
    },
    [isDemoMode, resolveTargetPeerIds, runDemoTransfer, showToast, visiblePeers]
  );

  const buildShelfItemsFromFiles = useCallback(
    async (fileList: FileList | File[]): Promise<ShelfItem[]> => {
      const files = Array.from(fileList);
      const created: ShelfItem[] = [];
      for (const file of files) {
        const id = createItemId('file');
        const isImage = file.type.startsWith('image/');
        const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
        const thumbBase64 = isImage ? await createImageThumbnail(file) : undefined;
        created.push({
          id,
          itemKind: 'file',
          name: file.name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          file,
          previewUrl,
          thumbBase64,
          createdAt: Date.now(),
        });
      }
      return created;
    },
    []
  );

  const handleDirectPickForPeer = useCallback((targetId: string) => {
    triggerHaptic(12);
    directTargetRef.current = targetId;
    directFileInputRef.current?.click();
  }, []);

  const handleQuickSendFromDock = useCallback(() => {
    if (visiblePeers.length === 0) return;
    const targetId = visiblePeers.length === 1 ? visiblePeers[0].peerId : SEND_ALL_TARGET_ID;
    handleDirectPickForPeer(targetId);
  }, [handleDirectPickForPeer, visiblePeers]);

  const handleDirectFilesSelected = async (fileList: FileList) => {
    const targetId = directTargetRef.current;
    directTargetRef.current = null;
    if (!targetId || fileList.length === 0) return;
    const items = await buildShelfItemsFromFiles(fileList);
    for (const item of items) {
      sendItemToTarget(item, targetId);
    }
  };

  const handleDropOsFilesOnPeer = async (targetId: string, fileList: FileList) => {
    const items = await buildShelfItemsFromFiles(fileList);
    for (const item of items) {
      sendItemToTarget(item, targetId);
    }
  };

  const handleCancelTransfer = useCallback(
    (transfer: ActiveTransfer) => {
      if (isDemoMode) {
        const timers = demoTimersRef.current.get(transfer.id);
        if (timers) {
          for (const t of timers) window.clearTimeout(t);
          demoTimersRef.current.delete(transfer.id);
        }
        upsertTransfer({
          ...transfer,
          status: 'cancelled',
          speedBytesPerSec: 0,
          etaSeconds: 0,
          updatedAt: Date.now(),
        });
        showToast(`Cancelled ${transfer.name}`);
        return;
      }
      meshRef.current?.cancelTransfer(transfer.fileId, transfer.peerId, transfer.direction);
      showToast(`Cancelled ${transfer.name}`);
    },
    [isDemoMode, showToast, upsertTransfer]
  );

  const emitHoverPreview = useCallback(
    (item: ShelfItem, targetId: string) => {
      const targetPeerIds = resolveTargetPeerIds(targetId);
      if (targetPeerIds.length === 0) return;

      triggerHaptic(12);
      if (isDemoMode) {
        const targetLabel =
          targetId === SEND_ALL_TARGET_ID
            ? 'All devices'
            : DEMO_PEERS.find((p) => p.peerId === targetId)?.displayName ?? 'Device';
        setIncomingPreview({
          fileId: item.id,
          fromPeerId: 'demo_preview',
          senderName: `${session.displayName} → ${targetLabel}`,
          name: item.name,
          size: item.size,
          mimeType: item.mimeType,
          thumbBase64: item.thumbBase64,
          itemKind: item.itemKind,
          noteText: item.noteText,
        });
      } else {
        meshRef.current?.sendPreview(targetPeerIds, item);
      }
    },
    [isDemoMode, resolveTargetPeerIds, session.displayName]
  );

  const emitHoverCancel = useCallback(
    (item: ShelfItem, targetId: string) => {
      const targetPeerIds = resolveTargetPeerIds(targetId);
      if (targetPeerIds.length === 0) return;
      if (isDemoMode) setIncomingPreview(null);
      else meshRef.current?.sendCancel(targetPeerIds, item.id);
    },
    [isDemoMode, resolveTargetPeerIds]
  );

  const handleStartCardDrag = useCallback(
    (item: ShelfItem, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-drag="true"]')) return;

      const initial: DragState = {
        item,
        startX: e.clientX,
        startY: e.clientY,
        currentX: e.clientX,
        currentY: e.clientY,
        tilt: 0,
        hoveredTargetId: null,
        active: false,
      };
      dragRef.current = initial;

      let rafPending = false;
      let latestEvent: PointerEvent | null = null;

      const processMove = () => {
        rafPending = false;
        const moveEvent = latestEvent;
        const curr = dragRef.current;
        if (!moveEvent || !curr) return;

        const dx = moveEvent.clientX - curr.startX;
        const dy = moveEvent.clientY - curr.startY;
        const dist = Math.hypot(dx, dy);

        if (!curr.active && dist < 8) return;
        if (!curr.active) setSelectedForSendId(null);

        const bubbles: Array<{ id: string; rect: DOMRect }> = [];
        for (const [id, el] of bubbleRefs.current.entries()) {
          bubbles.push({ id, rect: el.getBoundingClientRect() });
        }

        const nextHovered = pickClosestBubbleTarget(
          moveEvent.clientX,
          moveEvent.clientY,
          bubbles,
          44
        );

        if (nextHovered !== curr.hoveredTargetId) {
          if (curr.hoveredTargetId) emitHoverCancel(curr.item, curr.hoveredTargetId);
          if (nextHovered) emitHoverPreview(curr.item, nextHovered);
        }

        const updated: DragState = {
          ...curr,
          active: true,
          currentX: moveEvent.clientX,
          currentY: moveEvent.clientY,
          tilt: computeCardTilt(dx),
          hoveredTargetId: nextHovered,
        };
        dragRef.current = updated;
        setDragState(updated);
      };

      const onMove = (moveEvent: PointerEvent) => {
        latestEvent = moveEvent;
        if (!rafPending) {
          rafPending = true;
          window.requestAnimationFrame(processMove);
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);

        const finished = dragRef.current;
        dragRef.current = null;
        setDragState(null);

        if (!finished || !finished.active) return;

        lastDragEndedAtRef.current = Date.now();
        if (finished.hoveredTargetId) {
          if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
          setIncomingPreview(null);
          sendItemToTarget(finished.item, finished.hoveredTargetId);
        } else if (isDemoMode) {
          setIncomingPreview(null);
        }
      };

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [emitHoverCancel, emitHoverPreview, isDemoMode, sendItemToTarget]
  );

  const handleCreateRoom = () => {
    triggerHaptic(12);
    const code = generateRoomCode();
    const nextSpaceId = keepPaired ? createSpaceId() : undefined;
    stopAllStudioStreams();
    revokeOwnedVoiceUrls();
    setWhiteboardStrokes([]);
    setIsDemoMode(false);
    setShelfOpen(false);
    setChatOpen(false);
    setStudioOpen(false);
    setChatMessages([]);
    setChatUnreadCount(0);
    setIncomingClipboard(null);
    setRecentCompletedDrop(null);
    setIncomingRing(null);
    setRingingPeerIds(new Set());
    ringChime.stop();
    setTransfers([]);
    setIncomingOffers([]);
    setIncomingPreview(null);
    if (nextSpaceId) {
      setSavedSpaces((prev) => upsertSavedSpace(prev, { spaceId: nextSpaceId, roomCode: code }));
      setActiveSpaceId(nextSpaceId);
    }
    setSession((prev) => ({ ...prev, roomCode: code, spaceId: nextSpaceId }));
  };

  const handleJoinRoom = (rawCode: string) => {
    const normalized = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(normalized)) {
      showToast('Enter a valid 6-digit room code.', 'error');
      return;
    }
    triggerHaptic(12);
    const existingSaved = savedSpaces.find((s) => s.roomCode === normalized);
    const nextSpaceId = existingSaved?.spaceId;
    stopAllStudioStreams();
    revokeOwnedVoiceUrls();
    setWhiteboardStrokes([]);
    setIsDemoMode(false);
    setShelfOpen(false);
    setChatOpen(false);
    setStudioOpen(false);
    setChatMessages([]);
    setChatUnreadCount(0);
    setIncomingClipboard(null);
    setRecentCompletedDrop(null);
    setIncomingRing(null);
    setRingingPeerIds(new Set());
    ringChime.stop();
    setTransfers([]);
    setIncomingOffers([]);
    setIncomingPreview(null);
    setJoinInput('');
    if (nextSpaceId) {
      setActiveSpaceId(nextSpaceId);
    }
    setSession((prev) => ({ ...prev, roomCode: normalized, spaceId: nextSpaceId }));
  };

  const handleReconnectSpace = (space: SavedSpace) => {
    triggerHaptic(12);
    stopAllStudioStreams();
    revokeOwnedVoiceUrls();
    setWhiteboardStrokes([]);
    setIsDemoMode(false);
    setShelfOpen(false);
    setChatOpen(false);
    setStudioOpen(false);
    setChatMessages([]);
    setChatUnreadCount(0);
    setIncomingClipboard(null);
    setRecentCompletedDrop(null);
    setIncomingRing(null);
    setRingingPeerIds(new Set());
    ringChime.stop();
    setTransfers([]);
    setIncomingOffers([]);
    setIncomingPreview(null);
    setActiveSpaceId(space.spaceId);
    setSavedSpaces((prev) =>
      upsertSavedSpace(prev, { spaceId: space.spaceId, roomCode: space.roomCode })
    );
    setSession((prev) => ({ ...prev, roomCode: space.roomCode, spaceId: space.spaceId }));
  };

  const handleForgetSpace = async (spaceId: string) => {
    setSavedSpaces((prev) => forgetSavedSpace(prev, spaceId));
    setOutboxItems((prev) => prev.filter((item) => item.spaceId !== spaceId));
    await clearOutboxForSpace(spaceId);
    if (activeSpaceId === spaceId || session.spaceId === spaceId) {
      setActiveSpaceId(null);
      if (session.roomCode) {
        meshRef.current?.leaveRoom();
        setSession((prev) => ({ ...prev, roomCode: '', spaceId: undefined }));
      }
    }
    showToast('Saved Space removed');
  };

  const handleToggleNotifications = async (forceEnable?: boolean) => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return;
    }
    if (Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotificationPermission(perm);
        if (perm === 'granted') {
          setNotificationsEnabled(true);
          setNotifBannerDismissed(true);
          try {
            localStorage.setItem(NOTIFICATION_BANNER_DISMISSED_KEY, 'true');
          } catch {
            // ignore
          }
          showToast('Background alerts enabled');
        }
      } catch {
        // ignore
      }
      return;
    }
    if (Notification.permission === 'denied') {
      showToast('Notifications blocked in browser settings', 'error');
      return;
    }
    setNotificationsEnabled((prev) => (typeof forceEnable === 'boolean' ? forceEnable : !prev));
  };

  const handleToggleDemo = () => {
    triggerHaptic(12);
    stopAllStudioStreams();
    revokeOwnedVoiceUrls();
    if (isDemoMode) {
      setIsDemoMode(false);
      setShelfOpen(false);
      setChatOpen(false);
      setStudioOpen(false);
      setChatMessages([]);
      setChatUnreadCount(0);
      setWhiteboardStrokes([]);
      setIncomingClipboard(null);
      setRecentCompletedDrop(null);
      setIncomingRing(null);
      setRingingPeerIds(new Set());
      ringChime.stop();
      setIncomingPreview(null);
      setTransfers([]);
      setShelfItems((prev) => prev.filter((item) => !item.isDemoSample));
    } else {
      meshRef.current?.leaveRoom();
      setSession((prev) => ({ ...prev, roomCode: '', spaceId: undefined }));
      setIsDemoMode(true);
      setShelfOpen(false);
      setChatOpen(false);
      setStudioOpen(false);
      setChatMessages(createDemoChatMessages());
      setChatUnreadCount(1);
      setWhiteboardStrokes(createDemoWhiteboardStrokes());
      setIncomingClipboard(null);
      setRecentCompletedDrop(null);
      setIncomingRing(null);
      setRingingPeerIds(new Set());
      setTransfers([]);
      setIncomingPreview(null);
      setShelfItems((prev) => {
        const nonDemo = prev.filter((item) => !item.isDemoSample);
        return nonDemo.length > 0 ? nonDemo : createDemoShelfItems();
      });
    }
  };

  const handleLeaveRoom = () => {
    if (isDemoMode) {
      handleToggleDemo();
      return;
    }
    if (isWifiSession && !session.roomCode) {
      setVisibleOnWifi(false);
      showToast('Paused Same Wi-Fi discovery');
      return;
    }
    const forgettingSpaceId = activeSpaceId || session.spaceId;
    if (forgettingSpaceId) {
      setSavedSpaces((prev) => forgetSavedSpace(prev, forgettingSpaceId));
      setOutboxItems((prev) => prev.filter((item) => item.spaceId !== forgettingSpaceId));
      void clearOutboxForSpace(forgettingSpaceId);
    }
    setActiveSpaceId(null);
    stopAllStudioStreams();
    revokeOwnedVoiceUrls();
    setWhiteboardStrokes([]);
    meshRef.current?.leaveRoom();
    setShelfOpen(false);
    setChatOpen(false);
    setStudioOpen(false);
    setChatMessages([]);
    setChatUnreadCount(0);
    setIncomingClipboard(null);
    setRecentCompletedDrop(null);
    setIncomingRing(null);
    setRingingPeerIds(new Set());
    ringChime.stop();
    receivedBlobsRef.current.clear();
    setSession((prev) => ({ ...prev, roomCode: '', spaceId: undefined }));
    setPeers((prev) => prev.filter((p) => p.isSameWifi));
    setTransfers([]);
    setIncomingPreview(null);
    setIncomingOffers([]);
  };

  const handleRenameDevice = (nextRaw: string) => {
    const clean = sanitizeDisplayName(nextRaw);
    setSession((prev) => ({ ...prev, displayName: clean }));
    try {
      localStorage.setItem(DEVICE_NAME_KEY, clean);
      localStorage.setItem(DEVICE_KIND_KEY, session.deviceKind);
      localStorage.setItem(DEVICE_ONBOARDED_KEY, 'true');
    } catch {
      // ignore
    }
    setNeedsDeviceOnboarding(false);
    meshRef.current?.renameSelf(clean);
  };

  const handleAddFilesToShelf = async (fileList: FileList | File[]) => {
    const added = await buildShelfItemsFromFiles(fileList);
    if (added.length > 0) setShelfItems((prev) => [...added, ...prev]);
  };

  const handleAddNote = (text: string) => {
    const item: ShelfItem = {
      id: createItemId('note'),
      itemKind: 'note',
      name: text.length > 36 ? `${text.slice(0, 36)}…` : text,
      size: new TextEncoder().encode(text).byteLength,
      mimeType: 'text/plain',
      noteText: text,
      createdAt: Date.now(),
    };
    setShelfItems((prev) => [item, ...prev]);
  };

  const handleRemoveShelfItem = (id: string) => {
    setShelfItems((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found?.previewUrl && found.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(found.previewUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
    if (selectedForSendId === id) setSelectedForSendId(null);
  };

  const handleAcceptOnce = (offer: IncomingOffer) => {
    triggerHaptic(12);
    setIncomingOffers((prev) =>
      prev.filter((o) => !(o.fileId === offer.fileId && o.fromPeerId === offer.fromPeerId))
    );
    meshRef.current?.acceptIncoming(offer.fromPeerId, offer.fileId);
  };

  const handleAlwaysAccept = (offer: IncomingOffer) => {
    triggerHaptic(12);
    setTrustedPeers((prev) => {
      const without = prev.filter((p) => p.peerId !== offer.fromPeerId);
      return [
        {
          peerId: offer.fromPeerId,
          displayName: offer.senderName,
          deviceKind: offer.senderDeviceKind,
          trustedAt: Date.now(),
        },
        ...without,
      ];
    });
    setIncomingOffers((prev) => {
      const fromSamePeer = prev.filter((o) => o.fromPeerId === offer.fromPeerId);
      for (const queued of fromSamePeer) {
        meshRef.current?.acceptIncoming(queued.fromPeerId, queued.fileId);
      }
      return prev.filter((o) => o.fromPeerId !== offer.fromPeerId);
    });
    showToast(`${offer.senderName} added to Trusted Devices`);
  };

  const handleDeclineOffer = (offer: IncomingOffer) => {
    setIncomingOffers((prev) =>
      prev.filter((o) => !(o.fileId === offer.fileId && o.fromPeerId === offer.fromPeerId))
    );
    meshRef.current?.declineIncoming(offer.fromPeerId, offer.fileId);
  };

  const handleRevokeTrustedPeer = (peerId: string) => {
    setTrustedPeers((prev) => prev.filter((p) => p.peerId !== peerId));
    showToast('Removed device from Trusted Devices');
  };

  const handleDeleteHistoryRecord = (id: string) => {
    setHistoryRecords((prev) => prev.filter((f) => f.id !== id));
    void deleteTransferRecord(id);
  };

  const handleClearHistory = () => {
    setHistoryRecords([]);
    void clearTransferHistory();
  };

  const handlePreviewShelfItem = (item: ShelfItem) => {
    if (Date.now() - lastDragEndedAtRef.current < 260) return;
    setPreviewTarget({
      id: item.id,
      name: item.name,
      size: item.size,
      mimeType: item.mimeType,
      itemKind: item.itemKind,
      blob: item.file,
      url: item.previewUrl,
      noteText: item.noteText,
    });
  };

  const handlePreviewHistoryRecord = (record: StoredTransferRecord) => {
    setPreviewTarget({
      id: record.id,
      name: record.name,
      size: record.size,
      mimeType: record.mimeType,
      itemKind: record.itemKind,
      blob: record.blob,
      url: record.thumbBase64,
      noteText: record.noteText,
      peerName: record.peerName,
    });
  };

  const handleSendClipboard = (text: string, targetId: string) => {
    const targetPeerIds = resolveTargetPeerIds(targetId);
    if (targetPeerIds.length === 0) return;
    const id = createItemId('clip');
    triggerHaptic(12);
    if (isDemoMode) {
      const targetName =
        targetId === SEND_ALL_TARGET_ID
          ? 'All devices'
          : DEMO_PEERS.find((p) => p.peerId === targetId)?.displayName ?? 'Device';
      showToast(`Sent clipboard snippet to ${targetName}`);
      // Also showcase the receiver banner smoothly in Demo mode
      window.setTimeout(() => {
        setIncomingClipboard({
          id,
          fromPeerId: 'demo_macbook',
          senderName: 'MacBook Pro (Demo)',
          text,
          receivedAt: Date.now(),
        });
      }, 320);
    } else {
      meshRef.current?.sendClipboard(targetPeerIds, id, text);
      showToast('Clipboard snippet sent');
    }
  };

  const handleSendChatMessage = (text: string) => {
    const msgId = createItemId('chat');
    const sentAt = Date.now();
    const localMsg: RoomChatMessage = {
      id: msgId,
      fromPeerId: session.peerId,
      senderName: session.displayName,
      isSelf: true,
      text,
      sentAt,
    };
    setChatMessages((prev) => [...prev, localMsg]);
    if (!isDemoMode) {
      const peerIds = peers.map((p) => p.peerId);
      meshRef.current?.sendChatMessage(peerIds, { id: msgId, text, sentAt });
    }
  };

  const handleToggleRingPeer = (peerId: string) => {
    const peer = visiblePeers.find((p) => p.peerId === peerId);
    if (!peer) return;
    const isCurrentlyRinging = ringingPeerIds.has(peerId);
    const nextAction = isCurrentlyRinging ? 'stop' : 'start';
    const cmdId = createItemId('ring');

    setRingingPeerIds((prev) => {
      const next = new Set(prev);
      if (isCurrentlyRinging) next.delete(peerId);
      else next.add(peerId);
      return next;
    });

    if (isDemoMode) {
      if (isCurrentlyRinging) {
        ringChime.stop();
        showToast(`Stopped ringing ${peer.displayName}`);
      } else {
        ringChime.start(() => {
          setRingingPeerIds((prev) => {
            const next = new Set(prev);
            next.delete(peerId);
            return next;
          });
        });
        showToast(`Ringing ${peer.displayName} (preview chime)`);
      }
      return;
    }

    meshRef.current?.sendRingCommand(peerId, cmdId, nextAction);
    showToast(isCurrentlyRinging ? `Stopped ringing ${peer.displayName}` : `Ringing ${peer.displayName}…`);
  };

  const handleStopIncomingRing = () => {
    ringChime.stop();
    if (incomingRing) {
      meshRef.current?.sendRingCommand(incomingRing.fromPeerId, incomingRing.id, 'stop');
    }
    setIncomingRing(null);
  };

  const handleStopScreenCast = useCallback(() => {
    if (localScreenStreamRef.current) {
      for (const t of localScreenStreamRef.current.getTracks()) t.stop();
      localScreenStreamRef.current = null;
    }
    setLocalScreenStream(null);
    meshRef.current?.stopMediaStream('screen');
  }, []);

  const handleStartScreenCast = useCallback(async () => {
    setMediaError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setMediaError('Screen casting is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      localScreenStreamRef.current = stream;
      setLocalScreenStream(stream);
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          handleStopScreenCast();
        };
      }
      if (!isDemoMode) {
        meshRef.current?.startMediaStream('screen', stream);
      }
      showToast('Casting screen live');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        setMediaError('Screen share permission was cancelled or denied.');
      } else {
        setMediaError('Could not start screen casting.');
      }
    }
  }, [handleStopScreenCast, isDemoMode, showToast]);

  const handleStopCameraCast = useCallback(() => {
    if (localCameraStreamRef.current) {
      for (const t of localCameraStreamRef.current.getTracks()) t.stop();
      localCameraStreamRef.current = null;
    }
    setLocalCameraStream(null);
    meshRef.current?.stopMediaStream('camera');
  }, []);

  const handleStartCameraCast = useCallback(
    async (facingOverride?: 'user' | 'environment') => {
      const nextFacing = facingOverride ?? cameraFacing;
      setMediaError(null);
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setMediaError('Camera access is not supported in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: nextFacing } },
          audio: false,
        });
        localCameraStreamRef.current = stream;
        setLocalCameraStream(stream);
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            handleStopCameraCast();
          };
        }
        if (!isDemoMode) {
          meshRef.current?.startMediaStream('camera', stream, nextFacing);
        }
        showToast(`Streaming ${nextFacing === 'environment' ? 'back' : 'front'} camera`);
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          setMediaError('Camera permission was denied.');
        } else {
          setMediaError('Could not open camera.');
        }
      }
    },
    [cameraFacing, handleStopCameraCast, isDemoMode, showToast]
  );

  const handleFlipCamera = useCallback(async () => {
    const nextFacing: 'user' | 'environment' =
      cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    if (!localCameraStreamRef.current) return;

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const nextTrack = nextStream.getVideoTracks()[0];
      if (!nextTrack) {
        nextStream.getTracks().forEach((t) => t.stop());
        return;
      }
      const prevStream = localCameraStreamRef.current;
      prevStream.getVideoTracks().forEach((t) => {
        t.stop();
        prevStream.removeTrack(t);
      });
      prevStream.addTrack(nextTrack);
      nextTrack.onended = () => handleStopCameraCast();
      setLocalCameraStream(new MediaStream(prevStream.getTracks()));
      if (!isDemoMode) {
        await meshRef.current?.replaceVideoTrack('camera', nextTrack, nextFacing);
      }
      showToast(`Switched to ${nextFacing === 'environment' ? 'back' : 'front'} camera`);
    } catch {
      setMediaError('Could not switch camera lens.');
    }
  }, [cameraFacing, handleStopCameraCast, isDemoMode, showToast]);

  const appendLocalVoiceClip = useCallback(
    async (blob: Blob, durationMs: number) => {
      const clipId = createItemId('voice');
      const sentAt = Date.now();
      const mimeType = blob.type || 'audio/wav';
      const url = URL.createObjectURL(blob);
      ownedVoiceUrlsRef.current.push(url);
      setChatMessages((prev) => [
        ...prev,
        {
          id: clipId,
          fromPeerId: session.peerId,
          senderName: session.displayName,
          isSelf: true,
          text: '',
          sentAt,
          voiceClip: {
            id: clipId,
            url,
            mimeType,
            durationMs,
            ownedObjectUrl: true,
          },
        },
      ]);
      if (!chatOpenRef.current) setChatUnreadCount((c) => c + 1);
      showToast('Voice clip dropped in Room Chat');

      if (!isDemoMode && peers.length > 0) {
        try {
          const dataBase64 = await blobToBase64(blob);
          if (dataBase64.length <= MAX_VOICE_CLIP_BASE64_LEN) {
            meshRef.current?.sendVoiceClip(
              peers.map((p) => p.peerId),
              { id: clipId, mimeType, durationMs, dataBase64, sentAt }
            );
          } else {
            showToast('Voice clip kept locally (too large to relay)', 'error');
          }
        } catch {
          // ignore
        }
      }
    },
    [isDemoMode, peers, session.displayName, session.peerId, showToast]
  );

  const handleTalkPressStart = useCallback(async () => {
    setMediaError(null);
    voicePressActiveRef.current = true;
    setLocalWalkieActive(true);
    triggerHaptic(12);

    if (isDemoMode) {
      setDemoSpeakingPeerIds(new Set(['demo_pixel']));
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setMediaError('Microphone is not supported in this browser.');
      setLocalWalkieActive(false);
      voicePressActiveRef.current = false;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (!voicePressActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      localWalkieStreamRef.current = stream;
      meshRef.current?.startMediaStream('walkie', stream);

      if (typeof MediaRecorder !== 'undefined') {
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
        try {
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
            : new MediaRecorder(stream);
          voiceChunksRef.current = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) voiceChunksRef.current.push(ev.data);
          };
          recorder.start();
          voiceRecorderRef.current = recorder;
        } catch {
          voiceRecorderRef.current = null;
        }
      }
    } catch {
      setMediaError('Microphone permission was denied.');
      setLocalWalkieActive(false);
      voicePressActiveRef.current = false;
    }
  }, [isDemoMode]);

  const handleTalkPressEnd = useCallback(
    (durationMs: number) => {
      voicePressActiveRef.current = false;
      setLocalWalkieActive(false);

      if (isDemoMode) {
        setDemoSpeakingPeerIds(new Set());
        if (isVoiceClipTap(durationMs)) {
          const wav = createSynthesizedVoiceClipBlob(Math.max(450, Math.min(800, durationMs + 300)));
          void appendLocalVoiceClip(wav, Math.max(500, durationMs));
        } else {
          showToast('Live audio preview ended');
        }
        return;
      }

      const recorder = voiceRecorderRef.current;
      voiceRecorderRef.current = null;
      const stream = localWalkieStreamRef.current;
      localWalkieStreamRef.current = null;
      const shouldDropClip = isVoiceClipTap(durationMs);

      const finishTracks = () => {
        if (stream) {
          stream.getTracks().forEach((t) => t.stop());
        }
        meshRef.current?.stopMediaStream('walkie');
      };

      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = () => {
          const chunks = voiceChunksRef.current;
          voiceChunksRef.current = [];
          finishTracks();
          if (shouldDropClip && chunks.length > 0) {
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
            void appendLocalVoiceClip(blob, Math.max(300, durationMs));
          }
        };
        try {
          recorder.stop();
          return;
        } catch {
          // fallback below
        }
      }
      finishTracks();
    },
    [appendLocalVoiceClip, isDemoMode, showToast]
  );

  const handleCommitStroke = useCallback(
    (stroke: WhiteboardStroke) => {
      setWhiteboardStrokes((prev) => [...prev, stroke]);
      if (!isDemoMode && peers.length > 0) {
        meshRef.current?.sendWhiteboardStroke(
          peers.map((p) => p.peerId),
          stroke
        );
      }
    },
    [isDemoMode, peers]
  );

  const handleUndoStroke = useCallback(() => {
    setWhiteboardStrokes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (!isDemoMode && peers.length > 0) {
        meshRef.current?.sendWhiteboardUndo(
          peers.map((p) => p.peerId),
          last.id
        );
      }
      return prev.slice(0, -1);
    });
  }, [isDemoMode, peers]);

  const handleClearBoard = useCallback(() => {
    setWhiteboardStrokes([]);
    if (!isDemoMode && peers.length > 0) {
      meshRef.current?.sendWhiteboardClear(peers.map((p) => p.peerId));
    }
  }, [isDemoMode, peers]);

  return (
    <div className="relative min-h-[100dvh] text-slate-900 dark:text-white flex flex-col overflow-x-hidden">
      <LiquidGlassFilters />
      <AmbientBackdrop />

      <input
        ref={directFileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleDirectFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <FloatingTopBar
        deviceName={session.displayName}
        deviceKind={session.deviceKind}
        onOpenRename={() => setRenameModalOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <DynamicIsland
        inRoom={inRoom}
        isDemoMode={isDemoMode}
        isWifiMode={isWifiSession}
        roomCode={session.roomCode}
        signalState={signalState}
        hasE2EE={hasE2EE}
        isOnline={isOnline}
        peers={visiblePeers}
        offers={incomingOffers}
        clipboard={incomingClipboard}
        completedDrop={recentCompletedDrop}
        preview={incomingPreview}
        transfers={transfers}
        localScreenActive={Boolean(localScreenStream)}
        localCameraActive={Boolean(localCameraStream)}
        localCameraFacing={cameraFacing}
        localWalkieActive={localWalkieActive}
        speakingPeerName={speakingPeerName}
        toast={toast}
        showNotifPrompt={
          inRoom &&
          !isDemoMode &&
          notificationPermission === 'default' &&
          !notifBannerDismissed
        }
        onAcceptOnce={handleAcceptOnce}
        onAlwaysAccept={handleAlwaysAccept}
        onDeclineOffer={handleDeclineOffer}
        onDismissClipboard={() => setIncomingClipboard(null)}
        onClipboardCopied={() => showToast('Copied to clipboard')}
        onDownloadCompletedDrop={(drop) => {
          const fileBlob =
            drop.blob ??
            receivedBlobsRef.current.get(drop.id) ??
            (drop.itemKind === 'note' && drop.noteText
              ? new Blob([drop.noteText], { type: 'text/plain;charset=utf-8' })
              : null);
          if (fileBlob) {
            const url = URL.createObjectURL(fileBlob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download =
              drop.itemKind === 'note' && !drop.name.includes('.')
                ? `${drop.name}.txt`
                : drop.name;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1500);
          }
          setRecentCompletedDrop(null);
          showToast(`Saved ${drop.name}`);
        }}
        onPreviewCompletedDrop={(drop) => {
          setPreviewTarget({
            id: drop.id,
            name: drop.name,
            size: drop.size,
            mimeType: drop.mimeType,
            itemKind: drop.itemKind,
            blob: drop.blob ?? receivedBlobsRef.current.get(drop.id),
            noteText: drop.noteText,
            peerName: drop.senderName,
          });
          setRecentCompletedDrop(null);
        }}
        onDismissCompletedDrop={() => setRecentCompletedDrop(null)}
        onCancelTransfer={handleCancelTransfer}
        onStopScreenCast={handleStopScreenCast}
        onStopCameraCast={handleStopCameraCast}
        onDismissToast={() => setToast(null)}
        onAllowNotifications={() => void handleToggleNotifications(true)}
        onDismissNotifPrompt={() => {
          setNotifBannerDismissed(true);
          try {
            localStorage.setItem(NOTIFICATION_BANNER_DISMISSED_KEY, 'true');
          } catch {
            // ignore
          }
        }}
        onLeaveRoom={handleLeaveRoom}
        onExitDemo={handleToggleDemo}
        onCreateRoom={handleCreateRoom}
        onOpenScanner={() => setScannerModalOpen(true)}
        onToggleDemo={handleToggleDemo}
        onCopiedRoomCode={() => showToast('Room code copied')}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main
        className={`relative z-10 flex-1 flex flex-col w-full ${
          inRoom
            ? 'pt-[calc(env(safe-area-inset-top)+60px)] pb-[96px]'
            : 'pt-[calc(env(safe-area-inset-top)+62px)] pb-[128px] px-4 sm:px-6 justify-start lg:justify-center'
        }`}
      >
        {!inRoom ? (
          <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-3 sm:space-y-5 text-center lg:text-left">
              <div className="space-y-2 sm:space-y-3">
                <h1 className="text-[clamp(1.85rem,5vw,3.35rem)] font-bold tracking-[-0.035em] leading-[1.06] text-slate-900 dark:text-white [text-wrap:balance]">
                  Drop files straight into nearby screens.
                </h1>
                <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-md mx-auto lg:mx-0">
                  Private 6-digit rooms powered by end-to-end encrypted WebRTC. Direct device-to-device speed with zero server storage.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleCreateRoom}
                  className="liquid-press inline-flex items-center justify-center gap-2 min-h-[46px] sm:min-h-[48px] px-6 rounded-full text-sm font-semibold bg-blue-600 hover:bg-blue-500 dark:bg-sky-400 dark:hover:bg-sky-300 text-white dark:text-slate-950 shadow-xl shadow-blue-600/25 dark:shadow-sky-400/20 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" strokeWidth={2.5} />
                  <span>Create Room</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleDemo}
                  className="liquid-glass liquid-press inline-flex items-center justify-center gap-2 min-h-[46px] sm:min-h-[48px] px-5 rounded-full text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-sky-300" />
                  <span>Preview Demo</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 w-full max-w-md mx-auto lg:max-w-none">
              <div className="liquid-glass rounded-[30px] p-4 sm:p-7">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
                  Join a room
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5 sm:mt-1">
                  Enter the 6-digit code from another screen or scan its QR code.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleJoinRoom(joinInput);
                  }}
                  className="mt-3.5 sm:mt-5 space-y-2.5 sm:space-y-3"
                >
                  <label htmlFor="join-room-input" className="sr-only">
                    6-digit room code
                  </label>
                  <input
                    id="join-room-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000 000"
                    value={formatRoomCode(joinInput)}
                    onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                    className="liquid-input w-full min-h-[50px] sm:min-h-[56px] px-4 rounded-2xl text-center font-mono text-2xl font-semibold tracking-[0.22em] text-slate-900 dark:text-white placeholder:text-slate-400/75 dark:placeholder:text-slate-500/80 focus:outline-none focus:ring-2 focus:ring-sky-400 tabular-nums"
                  />

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={joinInput.length !== 6}
                      className="liquid-press flex-1 min-h-[46px] sm:min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-950 disabled:opacity-35 cursor-pointer"
                    >
                      <span>Join Room</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setScannerModalOpen(true)}
                      aria-label="Scan QR code with camera"
                      className="liquid-orb liquid-press w-[46px] h-[46px] sm:w-[48px] sm:h-[48px] flex items-center justify-center text-slate-800 dark:text-white shrink-0 cursor-pointer"
                    >
                      <Camera className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.09] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 className="w-4 h-4 text-blue-600 dark:text-sky-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                          Keep Paired
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          Auto-reconnect on future visits
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={keepPaired}
                      aria-label="Keep Paired"
                      onClick={() => setKeepPaired((prev) => !prev)}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                        keepPaired ? 'bg-blue-600 dark:bg-sky-400' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          keepPaired ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </form>

                <div className="mt-3 pt-2.5 border-t border-slate-900/[0.08] dark:border-white/[0.09] flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>DTLS 1.3 · 4-Lane P2P</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">Up to 8 devices</span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">Direct WebRTC</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <OrbitalStage
            peers={visiblePeers}
            hoveredTargetId={dragState?.hoveredTargetId ?? null}
            draggingItemId={dragState?.active ? dragState.item.id : null}
            transfers={transfers}
            isDemoMode={isDemoMode}
            isWifiDiscovery={isWifiSession}
            roomCode={session.roomCode}
            shelfOpen={shelfOpen || chatOpen || studioOpen}
            ringingPeerIds={ringingPeerIds}
            outboxCountsByPeerId={outboxCountsByPeerId}
            registerBubbleRef={registerBubbleRef}
            onOpenShare={() => setShareModalOpen(true)}
            onDirectPickForPeer={handleDirectPickForPeer}
            onDropOsFilesOnPeer={(targetId, files) => void handleDropOsFilesOnPeer(targetId, files)}
            onSendClipboardToPeer={(peerId) => {
              setClipboardTargetId(peerId);
              setClipboardModalOpen(true);
            }}
            onToggleRingPeer={handleToggleRingPeer}
            onClearPeerOutbox={(peerId) => void handleClearPeerOutbox(peerId)}
          />
        )}
      </main>

      {inRoom && (
        <QuickShelfDrawer
          open={shelfOpen}
          items={shelfItems}
          peers={visiblePeers}
          transfers={transfers}
          draggingItemId={dragState?.active ? dragState.item.id : null}
          selectedForSendId={selectedForSendId}
          noteComposerRequested={noteComposerRequested}
          onConsumeNoteRequest={() => setNoteComposerRequested(false)}
          onClose={() => {
            setShelfOpen(false);
            setNoteComposerRequested(false);
          }}
          onAddFiles={(files) => void handleAddFilesToShelf(files)}
          onAddNote={handleAddNote}
          onRemoveItem={handleRemoveShelfItem}
          onStartCardDrag={handleStartCardDrag}
          onSelectForSend={setSelectedForSendId}
          onSendItemToTarget={sendItemToTarget}
          onPreviewItem={handlePreviewShelfItem}
        />
      )}

      {inRoom && (
        <RoomChatSheet
          open={chatOpen}
          messages={chatMessages}
          peerCount={visiblePeers.length}
          onClose={() => setChatOpen(false)}
          onSendMessage={handleSendChatMessage}
          onOpenClipboardSender={() => {
            setChatOpen(false);
            setClipboardTargetId(null);
            setClipboardModalOpen(true);
          }}
          onPreviewAttachment={(target) => setPreviewTarget(target)}
        />
      )}

      {inRoom && (
        <StudioLiveDrawer
          open={studioOpen}
          selfPeerId={session.peerId}
          peerCount={visiblePeers.length}
          isDemoMode={isDemoMode}
          localScreenStream={localScreenStream}
          localCameraStream={localCameraStream}
          cameraFacing={cameraFacing}
          localWalkieActive={localWalkieActive}
          remoteStreams={visibleRemoteStreams}
          mediaError={mediaError}
          strokes={whiteboardStrokes}
          onClose={() => setStudioOpen(false)}
          onStartScreenCast={() => void handleStartScreenCast()}
          onStopScreenCast={handleStopScreenCast}
          onStartCameraCast={() => void handleStartCameraCast()}
          onStopCameraCast={handleStopCameraCast}
          onFlipCamera={() => void handleFlipCamera()}
          onTalkPressStart={() => void handleTalkPressStart()}
          onTalkPressEnd={handleTalkPressEnd}
          onCommitStroke={handleCommitStroke}
          onUndoStroke={handleUndoStroke}
          onClearBoard={handleClearBoard}
          onClearMediaError={() => setMediaError(null)}
        />
      )}

      {dragState && dragState.active && (
        <div
          className="pointer-events-none fixed top-0 left-0 z-[60] w-[140px] rounded-3xl liquid-glass-strong overflow-hidden will-change-transform"
          style={{
            transform: `translate3d(${dragState.currentX - 70}px, ${
              dragState.currentY - 56
            }px, 0) rotate(${dragState.tilt}deg) scale(${
              dragState.hoveredTargetId ? 0.84 : 1.06
            })`,
            transition: 'scale 140ms cubic-bezier(0.22, 1.35, 0.36, 1)',
          }}
        >
          {dragState.item.previewUrl ? (
            <div className="aspect-square w-full overflow-hidden">
              <img
                src={dragState.item.previewUrl}
                alt={dragState.item.name}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="px-3.5 pt-3.5 pb-1 flex items-center gap-2 text-blue-600 dark:text-sky-300">
              {dragState.item.itemKind === 'note' ? (
                <FileText className="w-4 h-4" />
              ) : (
                <FileIcon className="w-4 h-4" />
              )}
              <span className="text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">
                {dragState.item.itemKind === 'note' ? 'Note' : formatBytes(dragState.item.size)}
              </span>
            </div>
          )}
          <div className="px-3 py-2">
            <p className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
              {dragState.item.name}
            </p>
          </div>
        </div>
      )}

      <LiquidBottomDock
        inRoom={inRoom}
        shelfOpen={shelfOpen}
        chatOpen={chatOpen}
        studioOpen={studioOpen}
        isLiveActive={isLiveActive}
        chatUnreadCount={chatUnreadCount}
        shelfCount={shelfItems.length}
        historyCount={historyRecords.length}
        preview={incomingPreview}
        offers={incomingOffers}
        transfers={transfers}
        queuedWaiting={queuedWaiting}
        hasPeers={visiblePeers.some((p) => !p.isOfflineSaved)}
        onRadarPress={() => {
          triggerHaptic(12);
          if (shelfOpen || chatOpen || studioOpen) {
            setShelfOpen(false);
            setChatOpen(false);
            setStudioOpen(false);
            setNoteComposerRequested(false);
          } else if (inRoom) {
            setHistoryOpen(false);
            setSettingsOpen(false);
          }
        }}
        onOpenHistory={() => {
          triggerHaptic(12);
          setHistoryOpen(true);
        }}
        onToggleShelf={() => {
          triggerHaptic(12);
          setChatOpen(false);
          setStudioOpen(false);
          setShelfOpen((prev) => !prev);
          setNoteComposerRequested(false);
        }}
        onToggleChat={() => {
          triggerHaptic(12);
          setShelfOpen(false);
          setStudioOpen(false);
          setChatOpen((prev) => !prev);
        }}
        onToggleStudio={() => {
          triggerHaptic(12);
          setShelfOpen(false);
          setChatOpen(false);
          setStudioOpen((prev) => !prev);
        }}
        onOpenClipboard={() => {
          triggerHaptic(12);
          setClipboardTargetId(null);
          setClipboardModalOpen(true);
        }}
        onQuickSendFile={handleQuickSendFromDock}
        onCreateRoom={handleCreateRoom}
        onOpenScanner={() => setScannerModalOpen(true)}
        onToggleDemo={handleToggleDemo}
        onAcceptOnce={handleAcceptOnce}
        onAlwaysAccept={handleAlwaysAccept}
        onDeclineOffer={handleDeclineOffer}
        onCancelTransfer={handleCancelTransfer}
        onCancelQueuedOutbox={(peerId) => void handleClearPeerOutbox(peerId)}
      />

      <DeviceNameModal
        open={needsDeviceOnboarding || renameModalOpen}
        detectedName={session.displayName}
        deviceKind={session.deviceKind}
        onConfirm={(name) => {
          handleRenameDevice(name);
          setRenameModalOpen(false);
        }}
        onClose={
          needsDeviceOnboarding ? undefined : () => setRenameModalOpen(false)
        }
      />

      <HistoryDrawer
        open={historyOpen}
        records={historyRecords}
        onClose={() => setHistoryOpen(false)}
        onDelete={handleDeleteHistoryRecord}
        onClearAll={handleClearHistory}
        onPreviewRecord={handlePreviewHistoryRecord}
      />

      <ClipboardSendModal
        open={clipboardModalOpen}
        peers={visiblePeers}
        initialTargetId={clipboardTargetId}
        onClose={() => setClipboardModalOpen(false)}
        onSend={handleSendClipboard}
      />

      <MediaPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />

      <RingAlertOverlay
        alert={incomingRing}
        onStop={handleStopIncomingRing}
      />

      {inRoom && (
        <LiveMediaViewer
          streams={visibleRemoteStreams}
          streamStats={streamStats}
          localScreenActive={Boolean(localScreenStream)}
          localCameraActive={Boolean(localCameraStream)}
          localCameraFacing={cameraFacing}
          onStopLocalScreen={handleStopScreenCast}
          onStopLocalCamera={handleStopCameraCast}
          onDismissStream={(streamId) =>
            setDismissedStreamIds((prev) => {
              const next = new Set(prev);
              next.add(streamId);
              return next;
            })
          }
        />
      )}

      <ShareRoomModal
        open={shareModalOpen}
        roomCode={session.roomCode}
        onClose={() => setShareModalOpen(false)}
      />

      <QRScannerModal
        open={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        onRoomDetected={handleJoinRoom}
      />

      <SettingsDrawer
        open={settingsOpen}
        displayName={session.displayName}
        autoAccept={autoAccept}
        keepPaired={keepPaired}
        visibleOnWifi={visibleOnWifi}
        notificationsEnabled={notificationsEnabled}
        notificationPermission={notificationPermission}
        savedSpaces={savedSpaces}
        activeSpaceId={activeSpaceId}
        isDark={isDark}
        inRoom={inRoom}
        isDemoMode={isDemoMode}
        trustedPeers={trustedPeers}
        onClose={() => setSettingsOpen(false)}
        onChangeDisplayName={handleRenameDevice}
        onToggleAutoAccept={() => setAutoAccept((prev) => !prev)}
        onToggleKeepPaired={() => setKeepPaired((prev) => !prev)}
        onToggleVisibleOnWifi={() => setVisibleOnWifi((prev) => !prev)}
        onToggleNotifications={() => void handleToggleNotifications()}
        onReconnectSpace={handleReconnectSpace}
        onForgetSpace={(spaceId) => void handleForgetSpace(spaceId)}
        onRevokeTrustedPeer={handleRevokeTrustedPeer}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onLeaveRoom={handleLeaveRoom}
      />
    </div>
  );
}
