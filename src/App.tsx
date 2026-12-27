import {
  ArrowRight,
  Camera,
  File as FileIcon,
  FileText,
  Pencil,
  Plus,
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
import { ConfirmModal } from './components/ConfirmModal';
import { DeviceIcon } from './components/DeviceIcon';
import { DeviceNameModal } from './components/DeviceNameModal';
import { DynamicIsland } from './components/DynamicIsland';
import { EdgePortalOverlay, EdgePortalSenderSlit } from './components/EdgePortalOverlay';
import { FloatingTopBar } from './components/FloatingTopBar';
import { HistoryDrawer } from './components/HistoryDrawer';
import { IncomingOfferModal } from './components/IncomingOfferModal';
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
import { SplashScreen } from './components/SplashScreen';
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
  EDGE_PORTAL_COMMIT_THRESHOLD,
  clampYRatio,
  computeEdgeDragState,
  computeOrbEdgeSide,
  getFileFormatBadge,
  oppositeEdge,
  sanitizeEdgePortalThumb,
  shouldThrottleEdgeUpdate,
  type EdgePortalSide,
  type EdgePortalState,
} from './lib/edgePortal';
import {
  buildLeaveSpaceMessage,
  buildRoomHash,
  formatJoinFeedback,
  parseRoomCodeFromLocation,
} from './lib/roomRouting';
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
  consumePendingShareTarget,
  isShareTargetUrl,
  stripShareTargetParam,
} from './lib/shareTarget';
import {
  clearStoredShelf,
  deleteStoredShelfItem,
  deleteStoredShelfItems,
  loadStoredShelf,
  saveShelfItems,
} from './lib/shelfStore';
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
  isScreenCastSupported,
  isVoiceClipTap,
  type WhiteboardStroke,
} from './lib/studioHelpers';
import { shouldShowSplash } from './lib/splash';
import {
  createImageThumbnail,
  getSafeSessionStorage,
  triggerHaptic,
} from './lib/thumbnails';
import { OrbitDropMesh } from './lib/webrtcMesh';
import {
  computeCardTilt,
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
  if (typeof window === 'undefined' || !('Notification' in window) || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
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

  // If landing via an explicit ?room=XXXXXX invite link or #room-XXXXXX hash, validate that code strictly rather than restoring an older space
  if (typeof window !== 'undefined') {
    const urlRoom = parseRoomCodeFromLocation(window.location.search, window.location.hash);
    if (urlRoom) {
      return {
        roomCode: '',
        spaceId: undefined,
        peerId,
        displayName,
        deviceKind,
      };
    }
  }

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

export default function App() {
  const isOnline = useOnlineStatus();

  const [showSplash, setShowSplash] = useState<boolean>(() =>
    shouldShowSplash(getSafeSessionStorage())
  );
  const [session, setSession] = useState<SessionState>(() => loadInitialSession());
  const [joinInput, setJoinInput] = useState('');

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
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);
  const [roomLocked, setRoomLocked] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [incomingEdgePortal, setIncomingEdgePortal] = useState<EdgePortalState | null>(null);
  const [senderEdgeSlit, setSenderEdgeSlit] = useState<{
    edge: EdgePortalSide;
    progress: number;
    yRatio: number;
  } | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [screenCastSupported] = useState<boolean>(() => isScreenCastSupported());
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('environment');
  const [localWalkieActive, setLocalWalkieActive] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<RemoteMediaStream[]>([]);
  const [dismissedStreamIds, setDismissedStreamIds] = useState<Set<string>>(new Set());
  const [streamStats, setStreamStats] = useState<
    Record<string, { rttMs: number | null; width?: number; height?: number }>
  >({});
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);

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
  const isJoiningRoomRef = useRef(isJoiningRoom);
  const unreadBgCountRef = useRef(0);
  const titleFlashTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<ScreenWakeLockManager | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const downloadRevokeTimersRef = useRef<number[]>([]);
  const isMountedRef = useRef(true);
  const previewTimerRef = useRef<number | null>(null);
  const edgePortalClearTimerRef = useRef<number | null>(null);
  const lastEdgeSentAtRef = useRef(0);
  const lastEdgeActiveRef = useRef<{
    edge: EdgePortalSide;
    yRatio: number;
    progress: number;
    targetIds: string[];
    fromEdge?: boolean;
  } | null>(null);
  const lastEdgeThumbSentRef = useRef<string | null>(null);
  const activeIncomingFileRef = useRef<string | null>(null);
  const senderSlitClearTimerRef = useRef<number | null>(null);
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
    isJoiningRoomRef.current = isJoiningRoom;
    if (!isJoiningRoom) return;
    const timer = window.setTimeout(() => {
      setIsJoiningRoom(false);
      setJoinError((prev) => prev ?? 'Could not connect right now. Please try again.');
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [isJoiningRoom]);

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
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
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
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      for (const t of downloadRevokeTimersRef.current) window.clearTimeout(t);
      downloadRevokeTimersRef.current = [];
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
      if (edgePortalClearTimerRef.current !== null) {
        window.clearTimeout(edgePortalClearTimerRef.current);
      }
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
  }, [remoteStreams, dismissedStreamIds]);

  // Share live battery percentage over Direct Transfer where supported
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
      typeof window !== 'undefined' &&
      'Notification' in window &&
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
      hasActiveTransfer ||
      Boolean(localScreenStream) ||
      Boolean(localCameraStream) ||
      remoteStreams.some((s) => s.kind === 'screen' || s.kind === 'camera'),
    [hasActiveTransfer, localCameraStream, localScreenStream, remoteStreams]
  );

  useEffect(() => {
    if (!wakeLockRef.current) {
      wakeLockRef.current = new ScreenWakeLockManager();
    }
    void wakeLockRef.current.setActive(wakeLockNeeded);
  }, [wakeLockNeeded]);

  useEffect(() => {
    if (!hasActiveTransfer) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasActiveTransfer]);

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

  // Persistent connection controller for room + Same Wi-Fi auto-discovery
  useEffect(() => {
    const mesh = new OrbitDropMesh(
      session.peerId,
      displayNameRef.current,
      session.deviceKind,
      {
        onSignalState: (state) => {
          setSignalState(state);
          if (state === 'error' && isJoiningRoomRef.current) {
            setIsJoiningRoom(false);
            setJoinError((prev) => prev ?? 'Could not connect right now. Please try again.');
          }
        },
        onError: (message) => showToast(message, 'error'),
        onJoinError: (_code, message) => {
          setIsJoiningRoom(false);
          setRoomLocked(false);
          setJoinError(message);
          setSession((prev) =>
            prev.roomCode ? { ...prev, roomCode: '', spaceId: undefined } : prev
          );
        },
        onJoinedSpace: (spaceId, roomCode, locked, peerCount) => {
          const wasAlreadyInThisRoom = roomCodeRef.current === roomCode;
          setIsJoiningRoom(false);
          setJoinError(null);
          setJoinInput('');
          setRoomLocked(Boolean(locked));
          setSession((prev) =>
            prev.roomCode === roomCode && prev.spaceId === spaceId
              ? prev
              : { ...prev, roomCode, spaceId }
          );
          if (keepPairedRef.current) {
            setSavedSpaces((prev) => upsertSavedSpace(prev, { spaceId, roomCode }));
            setActiveSpaceId(spaceId);
          }
          if (typeof window !== 'undefined') {
            const targetHash = buildRoomHash(roomCode);
            if (window.location.hash !== targetHash) {
              const baseUrl = `${window.location.pathname}${window.location.search}${targetHash}`;
              window.history.pushState({ triyugaRoom: roomCode }, '', baseUrl);
            }
          }
          if (!wasAlreadyInThisRoom) {
            showToast(formatJoinFeedback(roomCode, peerCount));
          }
        },
        onRoomLockChange: (locked) => {
          setRoomLocked(Boolean(locked));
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
            `${peerName} reconnected — sending ${pendingForPeer.length} waiting ${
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
        onEdgePortal: (payload) => {
          if (edgePortalClearTimerRef.current !== null) {
            window.clearTimeout(edgePortalClearTimerRef.current);
            edgePortalClearTimerRef.current = null;
          }
          if (!payload.active) {
            activeIncomingFileRef.current = null;
            setIncomingEdgePortal((prev) =>
              prev ? { ...prev, active: true, phase: 'released' } : null
            );
            edgePortalClearTimerRef.current = window.setTimeout(() => {
              setIncomingEdgePortal(null);
            }, 340);
            return;
          }
          if (activeIncomingFileRef.current !== payload.fileName) {
            activeIncomingFileRef.current = payload.fileName;
          }
          setIncomingEdgePortal((prev) => ({
            active: true,
            edge: oppositeEdge(payload.edge),
            progress: payload.progress,
            yRatio: payload.yRatio,
            fileName: payload.fileName,
            fileSize: payload.fileSize,
            itemKind: payload.itemKind,
            senderName: payload.senderName,
            thumbBase64:
              payload.thumbBase64 ??
              (prev && prev.fileName === payload.fileName ? prev.thumbBase64 : undefined),
            phase: payload.phase,
          }));
          if (payload.phase === 'entering') {
            edgePortalClearTimerRef.current = window.setTimeout(() => {
              activeIncomingFileRef.current = null;
              setIncomingEdgePortal((prev) =>
                prev ? { ...prev, active: true, phase: 'released' } : null
              );
              edgePortalClearTimerRef.current = window.setTimeout(() => {
                setIncomingEdgePortal(null);
              }, 340);
            }, 1150);
          } else if (payload.phase === 'released') {
            activeIncomingFileRef.current = null;
            edgePortalClearTimerRef.current = window.setTimeout(() => {
              setIncomingEdgePortal(null);
            }, 340);
          }
        },
        getAutoAccept: () => autoAcceptRef.current,
        isPeerTrusted: (peerId) => trustedPeersRef.current.some((t) => t.peerId === peerId),
      }
    );

    meshRef.current = mesh;
    mesh.setWifiDiscovery(visibleOnWifiRef.current, displayNameRef.current, session.deviceKind);
    if (roomCodeRef.current) {
      mesh.joinRoom(
        roomCodeRef.current,
        displayNameRef.current,
        session.deviceKind,
        spaceIdRef.current,
        spaceIdRef.current ? 'reconnect' : 'join'
      );
    }

    return () => {
      mesh.destroy();
      if (meshRef.current === mesh) {
        meshRef.current = null;
      }
    };
  }, [session.peerId, session.deviceKind, showToast, upsertTransfer, recordHistory, notifyBackgroundEvent]);

  useEffect(() => {
    if (!meshRef.current) return;
    meshRef.current.setWifiDiscovery(visibleOnWifi, displayNameRef.current, session.deviceKind);
  }, [visibleOnWifi, session.deviceKind]);

  useEffect(() => {
    const roomFromUrl = parseRoomCodeFromLocation(window.location.search, window.location.hash);
    if (roomFromUrl) {
      const params = new URLSearchParams(window.location.search);
      if (params.has('room')) {
        params.delete('room');
        const nextUrl = `${window.location.pathname}${
          params.toString() ? `?${params.toString()}` : ''
        }${buildRoomHash(roomFromUrl)}`;
        window.history.replaceState({ triyugaRoom: roomFromUrl }, '', nextUrl);
      }
      setJoinInput(roomFromUrl);
      setJoinError(null);
      setIsJoiningRoom(true);
      meshRef.current?.joinRoom(
        roomFromUrl,
        displayNameRef.current,
        session.deviceKind,
        undefined,
        'join'
      );
    }
  }, [session.deviceKind]);

  const activeSpace = useMemo(
    () =>
      savedSpaces.find((s) => s.spaceId === (activeSpaceId || session.spaceId)) ?? null,
    [savedSpaces, activeSpaceId, session.spaceId]
  );

  const visiblePeers = useMemo(() => {
    if (!session.roomCode) return peers;
    const offlineSaved = computeOfflineSpacePeers(activeSpace, peers, session.peerId);
    return [...peers, ...offlineSaved];
  }, [session.roomCode, session.peerId, peers, activeSpace]);

  const isWifiSession = !session.roomCode && peers.some((p) => p.isSameWifi);
  const inRoom = Boolean(session.roomCode) || isWifiSession;

  const currentOutboxItems = useMemo(() => {
    const targetSpaceId = activeSpaceId || session.spaceId;
    return targetSpaceId
      ? outboxItems.filter((item) => item.spaceId === targetSpaceId)
      : outboxItems;
  }, [activeSpaceId, session.spaceId, outboxItems]);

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
      showToast('Cancelled offline send');
    },
    [showToast]
  );

  const sendItemToTarget = useCallback(
    (item: ShelfItem, targetId: string, opts?: { skipEdgePortal?: boolean }) => {
      const targetPeerIds = resolveTargetPeerIds(targetId);
      if (targetPeerIds.length === 0) return;

      triggerHaptic(12);

      const onlineIds: string[] = [];
      const readyOnlineIds: string[] = [];
      const offlinePeers: ConnectedPeer[] = [];
      for (const pid of targetPeerIds) {
        const peerObj = visiblePeers.find((p) => p.peerId === pid);
        if (peerObj?.isOfflineSaved) {
          offlinePeers.push(peerObj);
        } else {
          onlineIds.push(pid);
          if (peerObj?.dataChannelOpen) {
            readyOnlineIds.push(pid);
          }
        }
      }

      if (onlineIds.length > 0) {
        if (!opts?.skipEdgePortal && readyOnlineIds.length > 0) {
          const orbRect = bubbleRefs.current.get(targetId)?.getBoundingClientRect();
          const exitEdge =
            orbRect && typeof window !== 'undefined'
              ? computeOrbEdgeSide(orbRect.left + orbRect.width / 2, window.innerWidth)
              : Math.random() < 0.5
              ? 'right'
              : 'left';
          setSenderEdgeSlit({ edge: exitEdge, progress: 1, yRatio: 0.5 });
          if (senderSlitClearTimerRef.current !== null) {
            window.clearTimeout(senderSlitClearTimerRef.current);
          }
          senderSlitClearTimerRef.current = window.setTimeout(() => {
            setSenderEdgeSlit(null);
            senderSlitClearTimerRef.current = null;
          }, 540);
          meshRef.current?.sendEdgePortal(readyOnlineIds, {
            active: true,
            edge: exitEdge,
            progress: 1,
            yRatio: 0.5,
            fileName: item.name,
            fileSize: item.size,
            itemKind: item.itemKind,
            thumbBase64: sanitizeEdgePortalThumb(item.thumbBase64),
            phase: 'entering',
          });
        }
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
          showToast(`Will send ${item.name} to ${peerObj.displayName} when online (kept for 24 hours)`);
        }
      }
    },
    [resolveTargetPeerIds, showToast, visiblePeers]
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
      meshRef.current?.cancelTransfer(transfer.fileId, transfer.peerId, transfer.direction);
      showToast(`Cancelled ${transfer.name}`);
    },
    [showToast]
  );

  const emitHoverPreview = useCallback(
    (item: ShelfItem, targetId: string) => {
      const targetPeerIds = resolveTargetPeerIds(targetId);
      if (targetPeerIds.length === 0) return;

      triggerHaptic(12);
      meshRef.current?.sendPreview(targetPeerIds, item);
    },
    [resolveTargetPeerIds]
  );

  const emitHoverCancel = useCallback(
    (item: ShelfItem, targetId: string) => {
      const targetPeerIds = resolveTargetPeerIds(targetId);
      if (targetPeerIds.length === 0) return;
      meshRef.current?.sendCancel(targetPeerIds, item.id);
    },
    [resolveTargetPeerIds]
  );

  const handleStartCardDrag = useCallback(
    (item: ShelfItem, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-drag="true"]')) return;

      const isTouchLike = e.pointerType === 'touch' || e.pointerType === 'pen';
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
      let latestEvent: { clientX: number; clientY: number } | null = null;
      let cancelledForScroll = false;
      let touchDragArmed = !isTouchLike;
      let holdTimer: number | null = null;

      const cleanupListeners = () => {
        if (holdTimer !== null) {
          window.clearTimeout(holdTimer);
          holdTimer = null;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        window.removeEventListener('touchmove', onTouchMove);
      };

      const processMove = () => {
        rafPending = false;
        const moveEvent = latestEvent;
        const curr = dragRef.current;
        if (!moveEvent || !curr || cancelledForScroll) return;

        const dx = moveEvent.clientX - curr.startX;
        const dy = moveEvent.clientY - curr.startY;
        const dist = Math.hypot(dx, dy);

        if (!touchDragArmed) {
          if (dist > 8) {
            // User is scrolling the Shelf — release drag completely so native momentum scroll runs
            cancelledForScroll = true;
            dragRef.current = null;
            cleanupListeners();
          }
          return;
        }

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
          84
        );

        if (nextHovered !== curr.hoveredTargetId) {
          if (curr.hoveredTargetId) {
            emitHoverCancel(curr.item, curr.hoveredTargetId);
            const prevTargetIds = resolveTargetPeerIds(curr.hoveredTargetId);
            if (prevTargetIds.length > 0) {
              meshRef.current?.sendEdgePortal(prevTargetIds, {
                active: false,
                edge: 'right',
                progress: 0,
                yRatio: 0.5,
                fileName: curr.item.name,
                fileSize: curr.item.size,
                itemKind: curr.item.itemKind,
                phase: 'released',
              });
            }
          }
          if (nextHovered) {
            emitHoverPreview(curr.item, nextHovered);
            triggerHaptic(12);
          }
        }

        const onlineIds = nextHovered ? resolveTargetPeerIds(nextHovered) : [];
        const onlinePeers = visiblePeers.filter((p) => !p.isOfflineSaved);
        let edgeState: {
          edge: EdgePortalSide;
          progress: number;
          yRatio: number;
          targetIds: string[];
          fromEdge?: boolean;
        } | null = null;
        if (nextHovered && onlineIds.length > 0) {
          const orbRect = bubbleRefs.current.get(nextHovered)?.getBoundingClientRect();
          const orbCenterX = orbRect ? orbRect.left + orbRect.width / 2 : moveEvent.clientX;
          edgeState = {
            edge: computeOrbEdgeSide(orbCenterX, window.innerWidth),
            progress: 0.85,
            yRatio: clampYRatio(moveEvent.clientY, window.innerHeight),
            targetIds: onlineIds,
            fromEdge: false,
          };
        } else if (onlinePeers.length === 1) {
          const draggedEdge = computeEdgeDragState(
            moveEvent.clientX,
            moveEvent.clientY,
            window.innerWidth,
            window.innerHeight
          );
          if (draggedEdge) {
            edgeState = {
              edge: draggedEdge.edge,
              progress: draggedEdge.progress,
              yRatio: draggedEdge.yRatio,
              targetIds: [onlinePeers[0].peerId],
              fromEdge: true,
            };
          }
        }
        if (edgeState) {
          const enteringZone = !lastEdgeActiveRef.current;
          if (enteringZone && senderSlitClearTimerRef.current !== null) {
            window.clearTimeout(senderSlitClearTimerRef.current);
            senderSlitClearTimerRef.current = null;
          }
          setSenderEdgeSlit({
            edge: edgeState.edge,
            progress: edgeState.progress,
            yRatio: edgeState.yRatio,
          });
          const nowMs = Date.now();
          if (enteringZone || !shouldThrottleEdgeUpdate(lastEdgeSentAtRef.current, nowMs)) {
            lastEdgeSentAtRef.current = nowMs;
            lastEdgeActiveRef.current = edgeState;
            const shouldAttachThumb = lastEdgeThumbSentRef.current !== curr.item.id;
            if (shouldAttachThumb) {
              lastEdgeThumbSentRef.current = curr.item.id;
            }
            meshRef.current?.sendEdgePortal(edgeState.targetIds, {
              active: true,
              edge: edgeState.edge,
              progress: edgeState.progress,
              yRatio: edgeState.yRatio,
              fileName: curr.item.name,
              fileSize: curr.item.size,
              itemKind: curr.item.itemKind,
              thumbBase64: shouldAttachThumb
                ? sanitizeEdgePortalThumb(curr.item.thumbBase64)
                : undefined,
              phase: 'peeking',
            });
          }
        } else if (lastEdgeActiveRef.current) {
          const prevActive = lastEdgeActiveRef.current;
          lastEdgeActiveRef.current = null;
          setSenderEdgeSlit(null);
          if (prevActive.fromEdge && prevActive.targetIds.length > 0) {
            meshRef.current?.sendEdgePortal(prevActive.targetIds, {
              active: false,
              edge: prevActive.edge,
              progress: 0,
              yRatio: prevActive.yRatio,
              fileName: curr.item.name,
              fileSize: curr.item.size,
              itemKind: curr.item.itemKind,
              phase: 'released',
            });
          }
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
        latestEvent = { clientX: moveEvent.clientX, clientY: moveEvent.clientY };
        if (!touchDragArmed) {
          if (Math.hypot(moveEvent.clientX - initial.startX, moveEvent.clientY - initial.startY) > 8) {
            cancelledForScroll = true;
            dragRef.current = null;
            cleanupListeners();
          }
          return;
        }
        if (!rafPending) {
          rafPending = true;
          window.requestAnimationFrame(processMove);
        }
      };

      const onTouchMove = (touchEvent: TouchEvent) => {
        if (!touchDragArmed) return;
        if (touchEvent.touches.length === 0) return;
        // Once long-press drag is armed on touch, prevent page/drawer scroll while dragging to an orb
        touchEvent.preventDefault();
        const t = touchEvent.touches[0];
        latestEvent = { clientX: t.clientX, clientY: t.clientY };
        if (!rafPending) {
          rafPending = true;
          window.requestAnimationFrame(processMove);
        }
      };

      const onUp = () => {
        cleanupListeners();

        const finished = dragRef.current;
        dragRef.current = null;
        setDragState(null);

        const prevEdge = lastEdgeActiveRef.current;
        const alreadySentThumb =
          Boolean(finished) && lastEdgeThumbSentRef.current === finished?.item.id;
        lastEdgeActiveRef.current = null;
        lastEdgeThumbSentRef.current = null;

        if (!finished || !finished.active) {
          setSenderEdgeSlit(null);
          return;
        }

        lastDragEndedAtRef.current = Date.now();
        if (finished.hoveredTargetId) {
          const onlineIds = resolveTargetPeerIds(finished.hoveredTargetId);
          const readyOnlineIds = onlineIds.filter((pid) =>
            visiblePeers.some((p) => p.peerId === pid && !p.isOfflineSaved && p.dataChannelOpen)
          );
          const commitEdge = prevEdge?.edge ?? 'right';
          if (readyOnlineIds.length > 0) {
            setSenderEdgeSlit({ edge: commitEdge, progress: 1, yRatio: 0.5 });
            if (senderSlitClearTimerRef.current !== null) {
              window.clearTimeout(senderSlitClearTimerRef.current);
            }
            senderSlitClearTimerRef.current = window.setTimeout(() => {
              setSenderEdgeSlit(null);
              senderSlitClearTimerRef.current = null;
            }, 540);
            meshRef.current?.sendEdgePortal(readyOnlineIds, {
              active: true,
              edge: commitEdge,
              progress: 1,
              yRatio: 0.5,
              fileName: finished.item.name,
              fileSize: finished.item.size,
              itemKind: finished.item.itemKind,
              thumbBase64: !alreadySentThumb
                ? sanitizeEdgePortalThumb(finished.item.thumbBase64)
                : undefined,
              phase: 'entering',
            });
          } else {
            setSenderEdgeSlit(null);
          }
          if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
          setIncomingPreview(null);
          sendItemToTarget(finished.item, finished.hoveredTargetId, {
            skipEdgePortal: readyOnlineIds.length > 0,
          });
        } else if (
          prevEdge?.fromEdge &&
          prevEdge.progress >= EDGE_PORTAL_COMMIT_THRESHOLD &&
          prevEdge.targetIds.length === 1
        ) {
          const targetPeerId = prevEdge.targetIds[0];
          const isTargetReady = visiblePeers.some(
            (p) => p.peerId === targetPeerId && !p.isOfflineSaved && p.dataChannelOpen
          );
          if (isTargetReady) {
            setSenderEdgeSlit({ edge: prevEdge.edge, progress: 1, yRatio: prevEdge.yRatio });
            if (senderSlitClearTimerRef.current !== null) {
              window.clearTimeout(senderSlitClearTimerRef.current);
            }
            senderSlitClearTimerRef.current = window.setTimeout(() => {
              setSenderEdgeSlit(null);
              senderSlitClearTimerRef.current = null;
            }, 540);
            meshRef.current?.sendEdgePortal([targetPeerId], {
              active: true,
              edge: prevEdge.edge,
              progress: 1,
              yRatio: prevEdge.yRatio,
              fileName: finished.item.name,
              fileSize: finished.item.size,
              itemKind: finished.item.itemKind,
              thumbBase64: !alreadySentThumb
                ? sanitizeEdgePortalThumb(finished.item.thumbBase64)
                : undefined,
              phase: 'entering',
            });
          } else {
            setSenderEdgeSlit(null);
          }
          if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
          setIncomingPreview(null);
          sendItemToTarget(finished.item, targetPeerId, { skipEdgePortal: isTargetReady });
        } else {
          setSenderEdgeSlit(null);
          if (prevEdge?.fromEdge && prevEdge.targetIds.length > 0) {
            meshRef.current?.sendEdgePortal(prevEdge.targetIds, {
              active: false,
              edge: prevEdge.edge,
              progress: 0,
              yRatio: prevEdge.yRatio,
              fileName: finished.item.name,
              fileSize: finished.item.size,
              itemKind: finished.item.itemKind,
              phase: 'released',
            });
          }
        }
      };

      if (isTouchLike) {
        holdTimer = window.setTimeout(() => {
          holdTimer = null;
          if (cancelledForScroll || !dragRef.current) return;
          touchDragArmed = true;
          triggerHaptic(18);
          setSelectedForSendId(null);
          const activated: DragState = { ...dragRef.current, active: true };
          dragRef.current = activated;
          setDragState(activated);
          window.addEventListener('touchmove', onTouchMove, { passive: false });
        }, 220);
      }

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [emitHoverCancel, emitHoverPreview, resolveTargetPeerIds, sendItemToTarget, visiblePeers]
  );

  const resetTransientRoomState = useCallback(() => {
    stopAllStudioStreams();
    revokeOwnedVoiceUrls();
    setWhiteboardStrokes([]);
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
    if (edgePortalClearTimerRef.current !== null) {
      window.clearTimeout(edgePortalClearTimerRef.current);
      edgePortalClearTimerRef.current = null;
    }
    setIncomingEdgePortal(null);
    setSenderEdgeSlit(null);
    lastEdgeActiveRef.current = null;
    lastEdgeThumbSentRef.current = null;
  }, [revokeOwnedVoiceUrls, stopAllStudioStreams]);

  const handleCreateRoom = () => {
    triggerHaptic(12);
    const code = generateRoomCode();
    const nextSpaceId = keepPaired ? createSpaceId() : undefined;
    resetTransientRoomState();
    setJoinError(null);
    setRoomLocked(false);
    setIsJoiningRoom(true);
    meshRef.current?.joinRoom(
      code,
      displayNameRef.current,
      session.deviceKind,
      nextSpaceId,
      'create'
    );
  };

  const handleJoinRoom = (rawCode: string) => {
    const normalized = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(normalized)) {
      setJoinError('Enter a valid 6-digit room code.');
      return;
    }
    triggerHaptic(12);
    resetTransientRoomState();
    setJoinError(null);
    setIsJoiningRoom(true);
    meshRef.current?.joinRoom(
      normalized,
      displayNameRef.current,
      session.deviceKind,
      undefined,
      'join'
    );
  };

  const handleReconnectSpace = (space: SavedSpace) => {
    triggerHaptic(12);
    resetTransientRoomState();
    setJoinError(null);
    setIsJoiningRoom(true);
    setActiveSpaceId(space.spaceId);
    meshRef.current?.joinRoom(
      space.roomCode,
      displayNameRef.current,
      session.deviceKind,
      space.spaceId,
      'reconnect'
    );
  };

  const handleForgetSpace = async (spaceId: string) => {
    setSavedSpaces((prev) => forgetSavedSpace(prev, spaceId));
    setOutboxItems((prev) => prev.filter((item) => item.spaceId !== spaceId));
    await clearOutboxForSpace(spaceId);
    if (activeSpaceId === spaceId || session.spaceId === spaceId) {
      setActiveSpaceId(null);
      setRoomLocked(false);
      if (session.roomCode) {
        meshRef.current?.leaveRoom();
        setSession((prev) => ({ ...prev, roomCode: '', spaceId: undefined }));
      }
    }
    showToast('Saved Space removed');
  };

  const handleToggleNotifications = async (forceEnable?: boolean) => {
    if (typeof window === 'undefined' || !('Notification' in window) || typeof Notification === 'undefined') {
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
      showToast('Allow notifications in your browser settings to get background alerts.', 'error');
      return;
    }
    setNotificationsEnabled((prev) => (typeof forceEnable === 'boolean' ? forceEnable : !prev));
  };

  const handleLeaveRoom = useCallback((opts?: { skipHistoryReset?: boolean }) => {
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
    setLeaveConfirmOpen(false);
    setActiveSpaceId(null);
    setRoomLocked(false);
    setIsJoiningRoom(false);
    setJoinError(null);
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

    if (!opts?.skipHistoryReset && typeof window !== 'undefined' && window.location.hash.startsWith('#room-')) {
      const cleanUrl = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, [activeSpaceId, isWifiSession, revokeOwnedVoiceUrls, session.roomCode, session.spaceId, showToast, stopAllStudioStreams]);

  const handleRequestLeaveRoom = () => {
    if (isWifiSession && !session.roomCode) {
      handleLeaveRoom();
      return;
    }
    setLeaveConfirmOpen(true);
  };

  // Browser Back / Android swipe-back leaves the active room cleanly instead of exiting the app
  useEffect(() => {
    const onPopState = () => {
      const hashRoom = parseRoomCodeFromLocation('', window.location.hash);
      if (!hashRoom && roomCodeRef.current) {
        handleLeaveRoom({ skipHistoryReset: true });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [handleLeaveRoom]);

  const handleRenameDevice = (nextRaw: string) => {
    const clean = sanitizeDisplayName(nextRaw);
    setSession((prev) => ({ ...prev, displayName: clean }));
    try {
      localStorage.setItem(DEVICE_NAME_KEY, clean);
      localStorage.setItem(DEVICE_KIND_KEY, session.deviceKind);
    } catch {
      // ignore
    }
    meshRef.current?.renameSelf(clean);
  };

  const handleAddFilesToShelf = async (fileList: FileList | File[]) => {
    const added = await buildShelfItemsFromFiles(fileList);
    if (added.length > 0) {
      setShelfItems((prev) => [...added, ...prev]);
      void saveShelfItems(added);
    }
  };

  const handleAddNote = useCallback((text: string) => {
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
    void saveShelfItems([item]);
  }, []);

  const shelfHydratedRef = useRef(false);
  const shareTargetCheckedRef = useRef(false);
  const pendingShareShelfOpenRef = useRef(false);

  // Restore persisted Shelf items from IndexedDB so refreshing never wipes them
  useEffect(() => {
    if (shelfHydratedRef.current) return;
    shelfHydratedRef.current = true;
    void (async () => {
      const saved = await loadStoredShelf();
      if (saved.length === 0) return;
      setShelfItems((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        const uniqueSaved = saved.filter((i) => !existingIds.has(i.id));
        if (uniqueSaved.length === 0) return prev;
        return [...prev, ...uniqueSaved].sort((a, b) => b.createdAt - a.createdAt);
      });
    })();
  }, []);

  useEffect(() => {
    if (shareTargetCheckedRef.current) return;
    shareTargetCheckedRef.current = true;
    const fromShareUrl = isShareTargetUrl(window.location.search);
    if (fromShareUrl) {
      try {
        window.history.replaceState(null, '', stripShareTargetParam(window.location.href));
      } catch {
        // ignore history error
      }
    }
    void (async () => {
      const payload = await consumePendingShareTarget();
      if (!payload) return;
      if (payload.files.length > 0) {
        const added = await buildShelfItemsFromFiles(payload.files);
        if (added.length === 0) return;
        setShelfItems((prev) => [...added, ...prev]);
        void saveShelfItems(added);
        pendingShareShelfOpenRef.current = true;
        setShelfOpen(true);
        showToast(
          added.length === 1
            ? `Ready to send ${added[0].name}`
            : `Ready to send ${added.length} shared items`
        );
      } else if (payload.noteText) {
        handleAddNote(payload.noteText);
        pendingShareShelfOpenRef.current = true;
        setShelfOpen(true);
        showToast('Added shared link to Shelf');
      }
    })();
  }, [buildShelfItemsFromFiles, handleAddNote, showToast]);

  useEffect(() => {
    if (inRoom && pendingShareShelfOpenRef.current && shelfItems.length > 0) {
      pendingShareShelfOpenRef.current = false;
      setShelfOpen(true);
    }
  }, [inRoom, shelfItems.length]);

  const handleRemoveShelfItem = (id: string) => {
    setShelfItems((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found?.previewUrl && found.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(found.previewUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
    void deleteStoredShelfItem(id);
    if (selectedForSendId === id) setSelectedForSendId(null);
  };

  const handleRemoveShelfItems = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setShelfItems((prev) => {
      for (const item of prev) {
        if (idSet.has(item.id) && item.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      return prev.filter((i) => !idSet.has(i.id));
    });
    void deleteStoredShelfItems(ids);
    if (selectedForSendId && idSet.has(selectedForSendId)) setSelectedForSendId(null);
    showToast(ids.length === 1 ? 'Removed 1 item' : `Removed ${ids.length} items`);
  };

  const handleClearShelf = () => {
    pendingShareShelfOpenRef.current = false;
    setShelfItems((prev) => {
      for (const item of prev) {
        if (item.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      return [];
    });
    void clearStoredShelf();
    setSelectedForSendId(null);
    showToast('Shelf cleared');
  };

  const handleSendBatchToTarget = useCallback(
    (batch: ShelfItem[], targetId: string) => {
      if (batch.length === 0) return;
      batch.forEach((item, index) => {
        sendItemToTarget(item, targetId, { skipEdgePortal: index > 0 });
      });
      if (batch.length > 1) {
        showToast(`Sending ${batch.length} items`);
      }
    },
    [sendItemToTarget, showToast]
  );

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
    meshRef.current?.sendClipboard(targetPeerIds, id, text);
    showToast('Clipboard snippet sent');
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
    const peerIds = peers.map((p) => p.peerId);
    meshRef.current?.sendChatMessage(peerIds, { id: msgId, text, sentAt });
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
    if (!isScreenCastSupported()) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      localScreenStreamRef.current = stream;
      setLocalScreenStream(stream);
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          handleStopScreenCast();
        };
      }
      meshRef.current?.startMediaStream('screen', stream);
      showToast('Casting screen live');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        setMediaError('Allow screen sharing access in your browser to cast your screen.');
      } else {
        setMediaError('Could not share your screen right now.');
      }
    }
  }, [handleStopScreenCast, showToast]);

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
        setMediaError('Camera access is unavailable in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: nextFacing } },
          audio: false,
        });
        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localCameraStreamRef.current = stream;
        setLocalCameraStream(stream);
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            handleStopCameraCast();
          };
        }
        meshRef.current?.startMediaStream('camera', stream, nextFacing);
        showToast(`Streaming ${nextFacing === 'environment' ? 'back' : 'front'} camera`);
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          setMediaError('Allow camera access in your browser to stream video.');
        } else {
          setMediaError('Could not open your camera right now.');
        }
      }
    },
    [cameraFacing, handleStopCameraCast, showToast]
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
      if (!isMountedRef.current || !localCameraStreamRef.current) {
        nextStream.getTracks().forEach((t) => t.stop());
        return;
      }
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
      await meshRef.current?.replaceVideoTrack('camera', nextTrack, nextFacing);
      showToast(`Switched to ${nextFacing === 'environment' ? 'back' : 'front'} camera`);
    } catch {
      setMediaError('Could not switch camera right now.');
    }
  }, [cameraFacing, handleStopCameraCast, showToast]);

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

      if (peers.length > 0) {
        try {
          const dataBase64 = await blobToBase64(blob);
          if (dataBase64.length <= MAX_VOICE_CLIP_BASE64_LEN) {
            meshRef.current?.sendVoiceClip(
              peers.map((p) => p.peerId),
              { id: clipId, mimeType, durationMs, dataBase64, sentAt }
            );
          } else {
            showToast('Voice clip kept on this device (too long to send)', 'error');
          }
        } catch {
          // ignore
        }
      }
    },
    [peers, session.displayName, session.peerId, showToast]
  );

  const handleTalkPressStart = useCallback(async () => {
    setMediaError(null);
    voicePressActiveRef.current = true;
    setLocalWalkieActive(true);
    triggerHaptic(12);

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setMediaError('Microphone access is unavailable in this browser.');
      setLocalWalkieActive(false);
      voicePressActiveRef.current = false;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (!isMountedRef.current || !voicePressActiveRef.current) {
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
      setMediaError('Allow microphone access in your browser to use Walkie-Talkie.');
      setLocalWalkieActive(false);
      voicePressActiveRef.current = false;
    }
  }, []);

  const handleTalkPressEnd = useCallback(
    (durationMs: number) => {
      voicePressActiveRef.current = false;
      setLocalWalkieActive(false);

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
    [appendLocalVoiceClip]
  );

  const handleCommitStroke = useCallback(
    (stroke: WhiteboardStroke) => {
      setWhiteboardStrokes((prev) => [...prev, stroke]);
      if (peers.length > 0) {
        meshRef.current?.sendWhiteboardStroke(
          peers.map((p) => p.peerId),
          stroke
        );
      }
    },
    [peers]
  );

  const handleUndoStroke = useCallback(() => {
    setWhiteboardStrokes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (peers.length > 0) {
        meshRef.current?.sendWhiteboardUndo(
          peers.map((p) => p.peerId),
          last.id
        );
      }
      return prev.slice(0, -1);
    });
  }, [peers]);

  const handleClearBoard = useCallback(() => {
    setWhiteboardStrokes([]);
    if (peers.length > 0) {
      meshRef.current?.sendWhiteboardClear(peers.map((p) => p.peerId));
    }
  }, [peers]);

  return (
    <div className="relative min-h-[100dvh] text-[#000000] dark:text-[#FFFFFF] flex flex-col overflow-x-hidden">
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
            const timer = window.setTimeout(() => URL.revokeObjectURL(url), 1500);
            downloadRevokeTimersRef.current.push(timer);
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
        onLeaveRoom={handleRequestLeaveRoom}
        onCreateRoom={handleCreateRoom}
        onOpenScanner={() => setScannerModalOpen(true)}
        onCopiedRoomCode={() => showToast('Room code copied')}
        roomLocked={roomLocked}
        onToggleRoomLock={(nextLocked) => meshRef.current?.setRoomLocked(nextLocked)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main
        className={`relative z-10 flex-1 flex flex-col w-full ${
          inRoom
            ? 'pt-[calc(env(safe-area-inset-top)+60px)] pb-[96px]'
            : 'pt-[calc(env(safe-area-inset-top)+68px)] pb-[106px] px-5 sm:px-6 justify-between'
        }`}
      >
        {!inRoom ? (
          <>
            <div className="flex-1 flex flex-col items-center justify-center w-full max-w-[360px] mx-auto gap-6">
              {/* Editable Device Name Pill */}
              <button
                type="button"
                data-testid="home-device-pill"
                onClick={() => setRenameModalOpen(true)}
                aria-label={`Device name: ${session.displayName}. Tap to rename`}
                className="liquid-glass liquid-press inline-flex items-center gap-2.5 min-h-[44px] px-4 rounded-full text-xs font-medium text-[#000000] dark:text-[#FFFFFF] cursor-pointer max-w-full"
              >
                <DeviceIcon kind={session.deviceKind} className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-[200px]">{session.displayName}</span>
                <Pencil className="w-3.5 h-3.5 text-[#666666] dark:text-[#8A8A8A] shrink-0" />
              </button>

              {shelfItems.length > 0 && (
                <div
                  data-testid="shared-ready-banner"
                  className="liquid-glass w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl"
                >
                  {shelfItems[0].previewUrl ? (
                    <img
                      src={shelfItems[0].previewUrl}
                      alt={shelfItems[0].name}
                      className="w-10 h-10 rounded-xl object-cover shrink-0 border border-black/10 dark:border-white/15"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-black/[0.06] dark:bg-white/[0.10] shrink-0 text-[#000000] dark:text-[#FFFFFF]">
                      {shelfItems[0].itemKind === 'note' ? (
                        <FileText className="w-4 h-4" />
                      ) : (
                        <FileIcon className="w-4 h-4" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#000000] dark:text-[#FFFFFF] truncate">
                      {shelfItems.length === 1
                        ? shelfItems[0].name
                        : `${shelfItems.length} shared items ready`}
                    </p>
                    <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] truncate">
                      Create or join a room to send
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Clear shared items"
                    onClick={() => {
                      pendingShareShelfOpenRef.current = false;
                      setShelfItems((prev) => {
                        for (const item of prev) {
                          if (item.previewUrl?.startsWith('blob:')) {
                            URL.revokeObjectURL(item.previewUrl);
                          }
                        }
                        return [];
                      });
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer shrink-0 text-sm leading-none"
                  >
                    ×
                  </button>
                </div>
              )}

              {/* Primary Create Room CTA */}
              <button
                type="button"
                data-testid="home-create-room"
                disabled={isJoiningRoom}
                onClick={handleCreateRoom}
                className="liquid-press w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-6 rounded-full text-sm font-semibold bg-[#000000] hover:bg-[#1A1A1A] dark:bg-[#FFFFFF] dark:hover:bg-[#E5E5E5] text-[#FFFFFF] dark:text-[#000000] whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={2.4} />
                <span>Create Room</span>
              </button>

              {/* Minimal 6-digit Join Room Form + QR Orb */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleJoinRoom(joinInput);
                }}
                className="w-full space-y-2.5"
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
                  onChange={(e) => {
                    setJoinInput(normalizeRoomCode(e.target.value));
                    if (joinError) setJoinError(null);
                  }}
                  aria-invalid={Boolean(joinError)}
                  className="liquid-input w-full min-h-[54px] px-4 rounded-2xl text-center font-mono text-2xl font-semibold tracking-[0.22em] text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#666666]/55 dark:placeholder:text-[#8A8A8A]/55 focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30 tabular-nums"
                />

                <div className="flex gap-2">
                  <button
                    type="submit"
                    data-testid="home-join-room-btn"
                    disabled={joinInput.length !== 6 || isJoiningRoom}
                    className="liquid-glass liquid-press flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold text-[#000000] dark:text-[#FFFFFF] disabled:opacity-35 cursor-pointer"
                  >
                    <span>{isJoiningRoom ? 'Checking…' : 'Join Room'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannerModalOpen(true)}
                    aria-label="Scan QR code with camera"
                    className="liquid-orb liquid-press w-[46px] h-[46px] flex items-center justify-center text-[#000000] dark:text-[#FFFFFF] shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>

                {joinError && (
                  <p
                    role="alert"
                    data-testid="join-room-error"
                    className="liquid-glass rounded-2xl px-3.5 py-2.5 text-center text-xs font-medium text-[#000000] dark:text-[#FFFFFF] leading-snug"
                  >
                    {joinError}
                  </p>
                )}
              </form>
            </div>

            <p className="text-center text-[11px] font-medium tracking-[0.14em] uppercase text-[#666666]/80 dark:text-[#8A8A8A]/80 select-none pt-3">
              Made by Ayush
            </p>
          </>
        ) : (
          <OrbitalStage
            peers={visiblePeers}
            hoveredTargetId={dragState?.hoveredTargetId ?? null}
            draggingItemId={dragState?.active ? dragState.item.id : null}
            transfers={transfers}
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
          onRemoveItems={handleRemoveShelfItems}
          onClearAll={handleClearShelf}
          onStartCardDrag={handleStartCardDrag}
          onSelectForSend={setSelectedForSendId}
          onSendItemToTarget={sendItemToTarget}
          onSendBatchToTarget={handleSendBatchToTarget}
          onPreviewItem={handlePreviewShelfItem}
          onCopiedNote={() => showToast('Copied to clipboard')}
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
          localScreenStream={localScreenStream}
          localCameraStream={localCameraStream}
          screenCastSupported={screenCastSupported}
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

      {dragState && dragState.active && (() => {
        const lockedEl = dragState.hoveredTargetId
          ? bubbleRefs.current.get(dragState.hoveredTargetId)
          : null;
        const lockedRect = lockedEl?.getBoundingClientRect() ?? null;
        const drawX = lockedRect
          ? dragState.currentX * 0.25 + (lockedRect.left + lockedRect.width / 2) * 0.75
          : dragState.currentX;
        const drawY = lockedRect
          ? dragState.currentY * 0.25 + (lockedRect.top + lockedRect.height / 2) * 0.75
          : dragState.currentY;
        return (
        <div
          className="pointer-events-none fixed top-0 left-0 z-[60] w-[156px] rounded-[24px] overflow-hidden will-change-transform shadow-[0_24px_56px_-14px_rgba(0,0,0,0.68)] ring-1 ring-black/15 dark:ring-white/25 bg-[#F5F5F5] dark:bg-[#0E0E0E]"
          style={{
            transform: `translate3d(${drawX - 78}px, ${
              drawY - 96
            }px, 0) rotate(${dragState.hoveredTargetId ? 0 : dragState.tilt}deg) scale(${
              dragState.hoveredTargetId ? 0.66 : 1.04
            })`,
            opacity: dragState.hoveredTargetId ? 0.92 : 1,
            transition: dragState.hoveredTargetId
              ? 'transform 160ms cubic-bezier(0.22, 1.35, 0.36, 1), opacity 120ms ease'
              : 'none',
          }}
        >
          <div className="relative aspect-[4/5] w-full overflow-hidden">
            {dragState.item.previewUrl ? (
              <img
                src={dragState.item.previewUrl}
                alt={dragState.item.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F7F7F7] via-[#ECECEC] to-[#DFDFDF] dark:from-[#1B1B1B] dark:via-[#111111] dark:to-[#070707] text-[#000000] dark:text-[#FFFFFF]">
                <div className="w-12 h-12 rounded-2xl bg-black/[0.06] dark:bg-white/[0.09] border border-black/[0.10] dark:border-white/[0.16] flex items-center justify-center">
                  {dragState.item.itemKind === 'note' ? (
                    <FileText className="w-6 h-6" strokeWidth={1.6} />
                  ) : (
                    <FileIcon className="w-6 h-6" strokeWidth={1.6} />
                  )}
                </div>
                <span className="mt-2.5 text-[10px] font-semibold tracking-[0.16em] text-[#555555] dark:text-[#A0A0A0]">
                  {getFileFormatBadge(dragState.item.name, dragState.item.itemKind)}
                </span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 rounded-[24px] ring-1 ring-inset ring-black/10 dark:ring-white/25" />
            <div
              className={`absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3 ${
                dragState.item.previewUrl
                  ? 'bg-gradient-to-t from-black/88 via-black/48 to-transparent text-white'
                  : 'bg-gradient-to-t from-black/[0.08] dark:from-black/70 via-transparent to-transparent text-[#000000] dark:text-[#FFFFFF]'
              }`}
            >
              <p className="text-[11px] font-semibold leading-tight truncate">
                {dragState.item.name}
              </p>
              <p
                className={`text-[10px] tabular-nums mt-0.5 ${
                  dragState.item.previewUrl
                    ? 'text-white/70'
                    : 'text-[#666666] dark:text-[#9A9A9A]'
                }`}
              >
                {dragState.item.itemKind === 'note' ? 'Quick note' : formatBytes(dragState.item.size)}
              </p>
            </div>
          </div>
        </div>
        );
      })()}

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
        onAcceptOnce={handleAcceptOnce}
        onAlwaysAccept={handleAlwaysAccept}
        onDeclineOffer={handleDeclineOffer}
        onCancelTransfer={handleCancelTransfer}
        onCancelQueuedOutbox={(peerId) => void handleClearPeerOutbox(peerId)}
      />

      <DeviceNameModal
        open={renameModalOpen}
        detectedName={session.displayName}
        deviceKind={session.deviceKind}
        onConfirm={(name) => {
          handleRenameDevice(name);
          setRenameModalOpen(false);
        }}
        onClose={() => setRenameModalOpen(false)}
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
        onLeaveRoom={handleRequestLeaveRoom}
      />

      <IncomingOfferModal
        offers={incomingOffers}
        onAcceptOnce={handleAcceptOnce}
        onAlwaysAllow={handleAlwaysAccept}
        onDecline={handleDeclineOffer}
      />

      <ConfirmModal
        open={leaveConfirmOpen}
        title="Leave this space?"
        message={buildLeaveSpaceMessage(
          visiblePeers.filter((p) => !p.isOfflineSaved).length,
          shelfItems.length
        )}
        confirmLabel="Leave Space"
        cancelLabel="Stay"
        testId="leave-space-confirm-modal"
        onCancel={() => setLeaveConfirmOpen(false)}
        onConfirm={() => handleLeaveRoom()}
      />

      <EdgePortalSenderSlit slit={senderEdgeSlit} styleMode="edge-slit" />
      <EdgePortalOverlay portal={incomingEdgePortal} styleMode="edge-slit" />

      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
    </div>
  );
}
