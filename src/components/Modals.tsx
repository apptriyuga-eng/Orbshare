import {
  Bell,
  Camera,
  Check,
  Copy,
  Link2,
  LogOut,
  Moon,
  Sun,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import type { SavedSpace } from '../lib/savedSpaces';
import { formatRoomCode, parseRoomCodeFromInput } from '../shared/protocol';
import type { TrustedPeer } from '../types/app';
import { DeviceIcon } from './DeviceIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface ShareRoomModalProps {
  open: boolean;
  roomCode: string;
  onClose: () => void;
}

export function ShareRoomModal({ open, roomCode, onClose }: ShareRoomModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  const shareUrl = `${window.location.origin}/?room=${roomCode}`;

  useEffect(() => {
    if (!open || !roomCode) return;
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, roomCode, shareUrl]);

  if (!open) return null;

  const copyText = async (value: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Share room"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm animate-sheet-up rounded-3xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Invite Devices
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite dialog"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex justify-center py-3">
          <div className="p-3 rounded-2xl bg-white border border-slate-200">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code for room ${roomCode}`}
                className="w-48 h-48 block"
              />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                Generating QR...
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 text-center">
          <p className="text-xs text-slate-500 dark:text-slate-400">6-digit room code</p>
          <p className="mt-1 font-mono text-3xl font-semibold tracking-wider text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {formatRoomCode(roomCode)}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => void copyText(roomCode, 'code')}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium bg-[#1D5BFF] hover:bg-[#1448D6] dark:bg-[#38BDF8] dark:hover:bg-[#22D3EE] text-white dark:text-[#082F49] transition-colors cursor-pointer"
          >
            {copiedField === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedField === 'code' ? 'Code copied' : 'Copy room code'}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyText(shareUrl, 'link')}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {copiedField === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedField === 'link' ? 'Link copied' : 'Copy shareable link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface QRScannerModalProps {
  open: boolean;
  onClose: () => void;
  onRoomDetected: (roomCode: string) => void;
}

export function QRScannerModal({ open, onClose, onRoomDetected }: QRScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      setError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Camera access is not available in this browser. Enter the 6-digit code instead.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const scan = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2) {
            const width = v.videoWidth;
            const height = v.videoHeight;
            if (width > 0 && height > 0) {
              c.width = width;
              c.height = height;
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, width, height);
                const imgData = ctx.getImageData(0, 0, width, height);
                const result = jsQR(imgData.data, width, height);
                if (result?.data) {
                  const code = parseRoomCodeFromInput(result.data);
                  if (code) {
                    onRoomDetected(code);
                    onClose();
                    return;
                  }
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(scan);
        };
        rafId = window.requestAnimationFrame(scan);
      } catch {
        setError('Camera permission was declined. Enter the 6-digit room code directly.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [open, onClose, onRoomDetected]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Scan QR code"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm animate-sheet-up rounded-3xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Scan Room QR
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-slate-900 flex items-center justify-center">
          {error ? (
            <div className="p-6 text-center">
              <Camera className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm text-slate-200">{error}</p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/80" />
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full min-h-[44px] rounded-xl text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

interface SettingsDrawerProps {
  open: boolean;
  displayName: string;
  autoAccept: boolean;
  keepPaired: boolean;
  visibleOnWifi: boolean;
  notificationsEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  savedSpaces: SavedSpace[];
  activeSpaceId: string | null;
  isDark: boolean;
  inRoom: boolean;
  isDemoMode: boolean;
  trustedPeers: TrustedPeer[];
  onClose: () => void;
  onChangeDisplayName: (name: string) => void;
  onToggleAutoAccept: () => void;
  onToggleKeepPaired: () => void;
  onToggleVisibleOnWifi: () => void;
  onToggleNotifications: () => void;
  onReconnectSpace: (space: SavedSpace) => void;
  onForgetSpace: (spaceId: string) => void;
  onRevokeTrustedPeer: (peerId: string) => void;
  onToggleTheme: () => void;
  onLeaveRoom: () => void;
}

export function SettingsDrawer({
  open,
  displayName,
  autoAccept,
  keepPaired,
  visibleOnWifi,
  notificationsEnabled,
  notificationPermission,
  savedSpaces,
  activeSpaceId,
  isDark,
  inRoom,
  isDemoMode,
  trustedPeers,
  onClose,
  onChangeDisplayName,
  onToggleAutoAccept,
  onToggleKeepPaired,
  onToggleVisibleOnWifi,
  onToggleNotifications,
  onReconnectSpace,
  onForgetSpace,
  onRevokeTrustedPeer,
  onToggleTheme,
  onLeaveRoom,
}: SettingsDrawerProps) {
  const [nameInput, setNameInput] = useState(displayName);

  useEffect(() => {
    setNameInput(displayName);
  }, [displayName, open]);

  if (!open) return null;

  const handleSaveName = () => {
    const trimmed = nameInput.trim();
    if (trimmed) onChangeDisplayName(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[86vh] overflow-y-auto animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131D31] border-t sm:border border-slate-200 dark:border-slate-800 p-6 shadow-2xl pb-safe"
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-4" />
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Settings
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5">
          <div>
            <label
              htmlFor="settings-device-name"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"
            >
              Device display name
            </label>
            <div className="flex gap-2">
              <input
                id="settings-device-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={handleSaveName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveName();
                }}
                maxLength={32}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#1D5BFF] dark:focus:ring-[#38BDF8]"
              />
              <button
                type="button"
                onClick={handleSaveName}
                className="min-h-[44px] px-4 rounded-xl text-sm font-medium bg-[#1D5BFF] dark:bg-[#38BDF8] text-white dark:text-[#082F49] cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 border-y border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Auto-Accept All Files
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Accept incoming files from any device without asking
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoAccept}
              aria-label="Auto-Accept Files"
              onClick={onToggleAutoAccept}
              className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                autoAccept ? 'bg-[#1D5BFF] dark:bg-[#38BDF8]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  autoAccept ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="space-y-3.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#1D5BFF] dark:text-[#38BDF8]" />
                  <span>Keep Paired</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Auto-reconnect to your Saved Space on future visits
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={keepPaired}
                aria-label="Keep Paired"
                onClick={onToggleKeepPaired}
                className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                  keepPaired ? 'bg-[#1D5BFF] dark:bg-[#38BDF8]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    keepPaired ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-[#1D5BFF] dark:text-[#38BDF8]" />
                  <span>Visible on Same Wi-Fi</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Auto-discover nearby devices on your home router
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={visibleOnWifi}
                aria-label="Visible on Same Wi-Fi"
                onClick={onToggleVisibleOnWifi}
                className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                  visibleOnWifi ? 'bg-[#1D5BFF] dark:bg-[#38BDF8]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    visibleOnWifi ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#1D5BFF] dark:text-[#38BDF8]" />
                  <span>Enable Notifications</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {notificationPermission === 'denied'
                    ? 'Blocked in browser site settings'
                    : notificationPermission === 'unsupported'
                    ? 'Background alerts unavailable in this browser'
                    : 'Alert when files, messages, or rings arrive in background'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notificationsEnabled && notificationPermission === 'granted'}
                aria-label="Enable Notifications"
                disabled={notificationPermission === 'unsupported'}
                onClick={onToggleNotifications}
                className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
                  notificationsEnabled && notificationPermission === 'granted'
                    ? 'bg-[#1D5BFF] dark:bg-[#38BDF8]'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    notificationsEnabled && notificationPermission === 'granted'
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Saved Spaces */}
          <div>
            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] mb-2">
              Saved Spaces
            </p>
            {savedSpaces.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No Saved Spaces yet. Join or create a room with &ldquo;Keep Paired&rdquo; enabled for zero-code reconnection.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/70 dark:border-slate-800 px-3">
                {savedSpaces.map((space) => {
                  const isActive = space.spaceId === activeSpaceId && inRoom && !isDemoMode;
                  return (
                    <div key={space.spaceId} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                          {formatRoomCode(space.roomCode)}
                          {isActive && (
                            <span className="ml-2 font-sans text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              Active
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {space.peers.length === 0
                            ? 'Waiting for paired devices'
                            : space.peers.map((p) => p.displayName).join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onReconnectSpace(space);
                              onClose();
                            }}
                            className="min-h-[30px] px-2.5 rounded-lg text-xs font-medium bg-[#1D5BFF]/10 dark:bg-[#38BDF8]/15 text-[#1D5BFF] dark:text-[#38BDF8] cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onForgetSpace(space.spaceId)}
                          aria-label={`Forget space ${formatRoomCode(space.roomCode)}`}
                          className="min-h-[30px] px-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Trusted Devices list */}
          <div>
            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] mb-2">
              Trusted Devices
            </p>
            {trustedPeers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No trusted devices yet. Choose &ldquo;Always&rdquo; when accepting a file from a peer to trust them.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/70 dark:border-slate-800 px-3">
                {trustedPeers.map((peer) => (
                  <div key={peer.peerId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-white dark:bg-[#162238] text-[#1D5BFF] dark:text-[#38BDF8] shrink-0">
                        <DeviceIcon kind={peer.deviceKind} className="w-4 h-4" />
                      </span>
                      <span className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">
                        {peer.displayName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeTrustedPeer(peer.peerId)}
                      className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Appearance
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isDark ? 'Midnight Glass' : 'Minimal Frost'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-xl text-sm font-medium bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>

          <div className="pt-1">
            <PWAInstallButton />
          </div>

          {inRoom && (
            <button
              type="button"
              data-testid="settings-leave-forget-btn"
              onClick={() => {
                onLeaveRoom();
                onClose();
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{isDemoMode ? 'Exit Preview Demo' : 'Leave / Forget Space'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
