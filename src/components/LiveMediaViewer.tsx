import {
  Camera,
  Maximize2,
  Minimize2,
  Monitor,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatLatencyBadge, formatResolutionBadge } from '../lib/studioHelpers';
import type { RemoteMediaStream } from '../types/app';

interface LiveMediaViewerProps {
  streams: RemoteMediaStream[];
  streamStats: Record<string, { rttMs: number | null; width?: number; height?: number }>;
  localScreenActive: boolean;
  localCameraActive: boolean;
  localCameraFacing: 'user' | 'environment';
  onStopLocalScreen: () => void;
  onStopLocalCamera: () => void;
  onDismissStream: (streamId: string) => void;
}

function RemoteVideoCard({
  remote,
  stats,
  onDismiss,
}: {
  remote: RemoteMediaStream;
  stats?: { rttMs: number | null; width?: number; height?: number };
  onDismiss: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoDims, setVideoDims] = useState<{ width?: number; height?: number }>({});

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== remote.stream) {
      el.srcObject = remote.stream;
    }
    el.play().catch(() => undefined);
  }, [remote.stream]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      return;
    }
    containerRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const width = stats?.width ?? videoDims.width ?? remote.width;
  const height = stats?.height ?? videoDims.height ?? remote.height;
  const resBadge = formatResolutionBadge(width, height);
  const latencyBadge = formatLatencyBadge(stats?.rttMs);

  return (
    <div
      ref={containerRef}
      data-testid={`remote-stream-card-${remote.id}`}
      className="relative w-full max-w-md rounded-[26px] overflow-hidden border border-white/20 bg-[rgba(10,14,26,0.92)] backdrop-blur-2xl shadow-[0_24px_64px_-12px_rgba(0,0,0,0.8)] animate-sheet-up"
    >
      <div className="absolute top-0 inset-x-0 z-10 px-3 py-2.5 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-sky-400/20 text-sky-300 shrink-0">
            {remote.kind === 'screen' ? (
              <Monitor className="w-3.5 h-3.5" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate leading-tight">
              {remote.peerName}
            </p>
            <p className="text-[10px] text-slate-300 leading-tight tabular-nums flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              <span>{remote.kind === 'screen' ? 'Screen Cast' : 'Live Camera'}</span>
              <span className="opacity-50">·</span>
              <span>{latencyBadge}</span>
              <span className="opacity-50">·</span>
              <span>{resBadge}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMuted((prev) => !prev)}
            aria-label={muted ? 'Unmute live stream' : 'Mute live stream'}
            className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen live stream'}
            className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close live viewer"
            className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth > 0 && v.videoHeight > 0) {
            setVideoDims({ width: v.videoWidth, height: v.videoHeight });
          }
        }}
        className={`w-full bg-black object-contain ${
          isFullscreen ? 'h-full' : 'max-h-[42vh] aspect-video'
        }`}
      />
    </div>
  );
}

function RemoteAudioPlayer({ stream }: { stream: MediaStream }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => undefined);
  }, [stream]);
  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export function LiveMediaViewer({
  streams,
  streamStats,
  localScreenActive,
  localCameraActive,
  localCameraFacing,
  onStopLocalScreen,
  onStopLocalCamera,
  onDismissStream,
}: LiveMediaViewerProps) {
  const videoStreams = streams.filter((s) => s.kind === 'screen' || s.kind === 'camera');
  const walkieStreams = streams.filter((s) => s.kind === 'walkie');

  return (
    <>
      {walkieStreams.map((ws) => (
        <RemoteAudioPlayer key={ws.id} stream={ws.stream} />
      ))}

      {videoStreams.length > 0 && (
        <div
          data-testid="live-media-viewer"
          className="fixed bottom-[94px] inset-x-3 sm:left-auto sm:right-5 sm:w-[400px] z-[64] flex flex-col items-center sm:items-end gap-2.5 pointer-events-none"
        >
          {videoStreams.slice(0, 2).map((remote) => (
            <div key={remote.id} className="pointer-events-auto w-full">
              <RemoteVideoCard
                remote={remote}
                stats={streamStats[remote.peerId]}
                onDismiss={() => onDismissStream(remote.id)}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
