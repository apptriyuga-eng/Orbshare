import {
  ArrowRight,
  Bell,
  Camera,
  Check,
  Copy,
  ImageUp,
  Link2,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import type { SavedSpace } from '../lib/savedSpaces';
import { safeCopyToClipboard } from '../lib/thumbnails';
import {
  formatRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  parseRoomCodeFromInput,
} from '../shared/protocol';
import type { TrustedPeer } from '../types/app';
import { DeviceIcon } from './DeviceIcon';
import { ModalPortal } from './ModalPortal';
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
      color: { dark: '#000000', light: '#FFFFFF' },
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
    const ok = await safeCopyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1600);
    }
  };

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      ariaLabel="Share room"
      zIndexClass="z-[80]"
      align="center"
      testId="share-room-modal"
      backdropClassName="bg-black/62 backdrop-blur-md"
      contentClassName="w-full max-w-sm animate-sheet-up rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border border-black/[0.10] dark:border-white/[0.16] p-6 shadow-2xl"
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
          Invite Devices
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close invite dialog"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex justify-center py-3">
        <div className="p-3 rounded-2xl bg-[#FFFFFF] border border-black/[0.10]">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code for room ${roomCode}`}
              className="w-48 h-48 block"
            />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center text-xs text-[#666666]">
              Generating QR...
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 text-center">
        <p className="text-xs text-[#666666] dark:text-[#8A8A8A]">6-digit room code</p>
        <p className="mt-1 font-mono text-3xl font-semibold tracking-wider text-[#000000] dark:text-[#FFFFFF] tabular-nums">
          {formatRoomCode(roomCode)}
        </p>
      </div>

      <div className="mt-5 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => void copyText(roomCode, 'code')}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold bg-[#000000] hover:bg-neutral-800 dark:bg-[#FFFFFF] dark:hover:bg-neutral-200 text-[#FFFFFF] dark:text-[#000000] transition-colors cursor-pointer"
        >
          {copiedField === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copiedField === 'code' ? 'Code copied' : 'Copy room code'}</span>
        </button>
        <button
          type="button"
          onClick={() => void copyText(shareUrl, 'link')}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full text-sm font-medium bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] hover:bg-black/[0.10] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
        >
          {copiedField === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copiedField === 'link' ? 'Link copied' : 'Copy shareable link'}</span>
        </button>
      </div>
    </ModalPortal>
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    setUploadError(null);
    setManualError(null);
    setManualCode('');
  }, [open]);

  useEffect(() => {
    if (!open) return;

    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      setError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Camera access is not available on this browser or device.');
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
        setError('Camera permission is blocked or unavailable.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [open, onClose, onRoomDetected, retryKey]);

  const handleUploadQrImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError(null);

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setUploadError('Could not read that image. Try another screenshot.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(imgData.data, canvas.width, canvas.height);
        const code = result?.data ? parseRoomCodeFromInput(result.data) : null;
        if (!code) {
          setUploadError('No valid room QR code found in that image.');
          return;
        }
        onRoomDetected(code);
        onClose();
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setUploadError('Could not open that image. Please try a PNG or JPG screenshot.');
    };
    img.src = objectUrl;
  };

  const handleManualJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRoomCode(manualCode);
    if (!isValidRoomCode(clean)) {
      setManualError('Enter a valid 6-digit room code.');
      return;
    }
    setManualError(null);
    onRoomDetected(clean);
    onClose();
  };

  if (!open) return null;

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      ariaLabel="Scan QR code"
      zIndexClass="z-[80]"
      align="bottom-sm-center"
      testId="qr-scanner-modal"
      backdropClassName="bg-black/65 backdrop-blur-md"
      contentClassName="w-full sm:max-w-sm max-h-[90vh] overflow-y-auto animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.10] dark:border-white/[0.16] p-5 sm:p-6 shadow-2xl pb-safe"
    >
      <div className="sm:hidden w-10 h-1 rounded-full bg-black/20 dark:bg-white/25 mx-auto mb-3" />

      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
          Scan Room QR
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close scanner"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="relative aspect-square w-full max-h-[260px] overflow-hidden rounded-2xl bg-[#000000] flex items-center justify-center border border-black/[0.10] dark:border-white/[0.14]">
        {error ? (
          <div className="p-5 text-center space-y-2.5">
            <Camera className="w-8 h-8 text-[#8A8A8A] mx-auto" />
            <p className="text-sm font-medium text-[#FFFFFF]">{error}</p>
            <p className="text-xs text-[#A3A3A3] leading-relaxed">
              1. Open your browser&apos;s site or lock icon settings.<br />
              2. Allow Camera access for this page.<br />
              3. Tap Retry below, or enter the code manually.
            </p>
            <button
              type="button"
              data-testid="qr-retry-camera-btn"
              onClick={() => setRetryKey((k) => k + 1)}
              className="liquid-press min-h-[44px] px-4 rounded-full text-xs font-semibold bg-[#FFFFFF] text-[#000000] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Camera</span>
            </button>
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
            <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-white/80" />
          </>
        )}
      </div>

      {/* Upload QR Image fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadQrImage}
      />
      <button
        type="button"
        data-testid="qr-upload-image-btn"
        onClick={() => fileInputRef.current?.click()}
        className="mt-3.5 w-full min-h-[44px] px-4 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/[0.10] dark:hover:bg-white/[0.14] text-[#000000] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <ImageUp className="w-4 h-4" />
        <span>Upload QR Image</span>
      </button>
      {uploadError && (
        <p role="alert" className="mt-2 text-center text-xs font-medium text-[#000000] dark:text-[#FFFFFF]">
          {uploadError}
        </p>
      )}

      {/* Manual 6-digit code fallback */}
      <form
        onSubmit={handleManualJoin}
        className="mt-4 pt-4 border-t border-black/[0.08] dark:border-white/[0.12] space-y-2.5"
      >
        <label
          htmlFor="qr-manual-room-code"
          className="block text-xs font-medium text-[#666666] dark:text-[#8A8A8A]"
        >
          Or enter the 6-digit room code
        </label>
        <div className="flex gap-2">
          <input
            id="qr-manual-room-code"
            data-testid="qr-manual-code-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000 000"
            value={formatRoomCode(manualCode)}
            onChange={(e) => {
              setManualCode(normalizeRoomCode(e.target.value));
              if (manualError) setManualError(null);
            }}
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#F5F5F5] dark:bg-[#000000] border border-black/[0.12] dark:border-white/[0.16] font-mono text-base font-semibold tracking-[0.16em] text-center text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#666666]/55 dark:placeholder:text-[#8A8A8A]/55 focus:outline-none focus:ring-2 focus:ring-black/25 dark:focus:ring-white/30 tabular-nums"
          />
          <button
            type="submit"
            data-testid="qr-manual-join-btn"
            disabled={manualCode.length !== 6}
            className="liquid-press min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer shrink-0"
          >
            <span>Join</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
        {manualError && (
          <p role="alert" className="text-xs font-medium text-[#000000] dark:text-[#FFFFFF]">
            {manualError}
          </p>
        )}
      </form>

      <button
        type="button"
        onClick={onClose}
        className="mt-3 w-full min-h-[44px] rounded-full text-sm font-medium bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
      >
        Cancel
      </button>
    </ModalPortal>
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
    <ModalPortal
      open={open}
      onClose={onClose}
      ariaLabel="Settings"
      zIndexClass="z-[80]"
      align="bottom-sm-center"
      testId="settings-drawer"
      backdropClassName="bg-black/62 backdrop-blur-md"
      contentClassName="w-full sm:max-w-md max-h-[86vh] overflow-y-auto animate-sheet-up rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#0A0A0A] border-t sm:border border-black/[0.10] dark:border-white/[0.16] p-6 shadow-2xl pb-safe"
    >
        <div className="sm:hidden w-10 h-1 rounded-full bg-black/20 dark:bg-white/25 mx-auto mb-4" />
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-semibold text-[#000000] dark:text-[#FFFFFF]">
            Settings
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#666666] dark:text-[#8A8A8A] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5">
          <div>
            <label
              htmlFor="settings-device-name"
              className="block text-sm font-medium text-[#000000] dark:text-[#FFFFFF] mb-2"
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
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#F5F5F5] dark:bg-[#000000] border border-black/[0.10] dark:border-white/[0.16] text-sm text-[#000000] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-black/30 dark:focus:ring-white/35"
              />
              <button
                type="button"
                onClick={handleSaveName}
                className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 border-y border-black/[0.08] dark:border-white/[0.10]">
            <div>
              <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF]">
                Auto-Accept All Files
              </p>
              <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-0.5">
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
                autoAccept ? 'bg-[#000000] dark:bg-[#FFFFFF]' : 'bg-black/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full shadow transition-transform ${
                  autoAccept
                    ? 'translate-x-5 bg-[#FFFFFF] dark:bg-[#000000]'
                    : 'translate-x-0 bg-[#FFFFFF]'
                }`}
              />
            </button>
          </div>

          <div className="space-y-3.5 pb-3 border-b border-black/[0.08] dark:border-white/[0.10]">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#000000] dark:text-[#FFFFFF]" />
                  <span>Keep Paired</span>
                </p>
                <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-0.5">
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
                  keepPaired ? 'bg-[#000000] dark:bg-[#FFFFFF]' : 'bg-black/20 dark:bg-white/20'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full shadow transition-transform ${
                    keepPaired
                      ? 'translate-x-5 bg-[#FFFFFF] dark:bg-[#000000]'
                      : 'translate-x-0 bg-[#FFFFFF]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-[#000000] dark:text-[#FFFFFF]" />
                  <span>Visible on Same Wi-Fi</span>
                </p>
                <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-0.5">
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
                  visibleOnWifi ? 'bg-[#000000] dark:bg-[#FFFFFF]' : 'bg-black/20 dark:bg-white/20'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full shadow transition-transform ${
                    visibleOnWifi
                      ? 'translate-x-5 bg-[#FFFFFF] dark:bg-[#000000]'
                      : 'translate-x-0 bg-[#FFFFFF]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#000000] dark:text-[#FFFFFF]" />
                  <span>Enable Notifications</span>
                </p>
                <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-0.5">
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
                    ? 'bg-[#000000] dark:bg-[#FFFFFF]'
                    : 'bg-black/20 dark:bg-white/20'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full shadow transition-transform ${
                    notificationsEnabled && notificationPermission === 'granted'
                      ? 'translate-x-5 bg-[#FFFFFF] dark:bg-[#000000]'
                      : 'translate-x-0 bg-[#FFFFFF]'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Saved Spaces */}
          <div>
            <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] mb-2">
              Saved Spaces
            </p>
            {savedSpaces.length === 0 ? (
              <p className="text-xs text-[#666666] dark:text-[#8A8A8A]">
                No Saved Spaces yet. Join or create a room with &ldquo;Keep Paired&rdquo; on to reconnect automatically next time.
              </p>
            ) : (
              <div className="divide-y divide-black/[0.08] dark:divide-white/[0.10] rounded-2xl bg-[#F5F5F5] dark:bg-[#000000] border border-black/[0.10] dark:border-white/[0.14] px-3">
                {savedSpaces.map((space) => {
                  const isActive = space.spaceId === activeSpaceId && inRoom;
                  return (
                    <div key={space.spaceId} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold text-[#000000] dark:text-[#FFFFFF] tabular-nums">
                          {formatRoomCode(space.roomCode)}
                          {isActive && (
                            <span className="ml-2 font-sans text-[10px] font-medium text-[#666666] dark:text-[#8A8A8A]">
                              Active
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#666666] dark:text-[#8A8A8A] truncate">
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
                            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onForgetSpace(space.spaceId)}
                          aria-label={`Forget space ${formatRoomCode(space.roomCode)}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-xs font-medium text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer"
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
            <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] mb-2">
              Trusted Devices
            </p>
            {trustedPeers.length === 0 ? (
              <p className="text-xs text-[#666666] dark:text-[#8A8A8A]">
                No trusted devices yet. Choose &ldquo;Always&rdquo; when accepting a file from a device to trust it.
              </p>
            ) : (
              <div className="divide-y divide-black/[0.08] dark:divide-white/[0.10] rounded-2xl bg-[#F5F5F5] dark:bg-[#000000] border border-black/[0.10] dark:border-white/[0.14] px-3">
                {trustedPeers.map((peer) => (
                  <div key={peer.peerId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#FFFFFF] dark:bg-[#0A0A0A] border border-black/[0.08] dark:border-white/[0.12] text-[#000000] dark:text-[#FFFFFF] shrink-0">
                        <DeviceIcon kind={peer.deviceKind} className="w-4 h-4" />
                      </span>
                      <span className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF] truncate">
                        {peer.displayName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeTrustedPeer(peer.peerId)}
                      className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-[#666666] dark:text-[#8A8A8A] hover:text-[#000000] dark:hover:text-[#FFFFFF] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] transition-colors cursor-pointer shrink-0"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 pt-1 border-t border-black/[0.08] dark:border-white/[0.10]">
            <div>
              <p className="text-sm font-medium text-[#000000] dark:text-[#FFFFFF]">
                Appearance
              </p>
              <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-0.5">
                {isDark ? 'True AMOLED Dark' : 'Pure Light'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-full text-sm font-medium bg-black/[0.06] dark:bg-white/[0.08] text-[#000000] dark:text-[#FFFFFF] cursor-pointer"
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
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold text-[#000000] dark:text-[#FFFFFF] bg-black/[0.06] dark:bg-white/[0.08] hover:bg-black/[0.10] dark:hover:bg-white/[0.14] border border-black/[0.10] dark:border-white/[0.14] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Leave / Forget Space</span>
            </button>
          )}

          <div className="pt-3 border-t border-black/[0.08] dark:border-white/[0.10] text-center">
            <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-[#666666] dark:text-[#8A8A8A]">
              TRIYUGA SHARE · Made by Ayush
            </p>
          </div>
        </div>
    </ModalPortal>
  );
}
