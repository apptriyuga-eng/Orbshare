import {
  Check,
  Copy,
  Download,
  ExternalLink,
  File as FileIcon,
  FileText,
  Music,
  Pause,
  Play,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  classifyPreviewKind,
  formatExtensionBadge,
  formatMediaDuration,
} from '../lib/mediaPreview';
import { triggerBlobDownload } from '../lib/thumbnails';
import { formatBytes, sanitizeFileName } from '../shared/protocol';
import type { PreviewTarget } from '../types/app';

interface MediaPreviewModalProps {
  target: PreviewTarget | null;
  onClose: () => void;
}

const AUDIO_BAR_COUNT = 22;

export function MediaPreviewModal({ target, onClose }: MediaPreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useState(1);

  // Custom audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const kind = useMemo(() => {
    if (!target) return 'binary';
    if (target.itemKind === 'note') return 'text';
    return classifyPreviewKind(target.name, target.mimeType);
  }, [target]);

  const badge = useMemo(
    () => (target ? formatExtensionBadge(target.name, target.mimeType) : 'FILE'),
    [target]
  );

  // Always allocate & revoke Blob URLs cleanly on open/close/target change
  useEffect(() => {
    setZoom(1);
    setCopied(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);

    if (!target || !target.blob) {
      setObjectUrl(null);
      return;
    }

    const createdUrl = URL.createObjectURL(target.blob);
    setObjectUrl(createdUrl);

    return () => {
      URL.revokeObjectURL(createdUrl);
    };
  }, [target]);

  // Read text/code payload when previewing text or notes
  useEffect(() => {
    if (!target || kind !== 'text') {
      setTextContent(null);
      setTextLoading(false);
      return;
    }

    if (target.itemKind === 'note') {
      setTextContent(target.noteText ?? '');
      setTextLoading(false);
      return;
    }

    if (!target.blob) {
      setTextContent(null);
      setTextLoading(false);
      return;
    }

    let active = true;
    setTextLoading(true);
    const maxPreviewBytes = 512 * 1024; // 512 KB cap keeps viewer snappy
    const slice = target.blob.size > maxPreviewBytes ? target.blob.slice(0, maxPreviewBytes) : target.blob;
    slice
      .text()
      .then((text) => {
        if (!active) return;
        const suffix =
          target.blob && target.blob.size > maxPreviewBytes
            ? '\n\n… (truncated preview — download to view full file)'
            : '';
        setTextContent(text + suffix);
      })
      .catch(() => {
        if (active) setTextContent('Unable to read text content for preview.');
      })
      .finally(() => {
        if (active) setTextLoading(false);
      });

    return () => {
      active = false;
    };
  }, [target, kind]);

  // Escape key closes modal
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const mediaUrl = objectUrl ?? target.url ?? null;
  const canDownload = Boolean(target.blob || target.itemKind === 'note');

  const handleDownload = () => {
    if (target.itemKind === 'note') {
      triggerBlobDownload(
        new Blob([target.noteText ?? ''], { type: 'text/plain;charset=utf-8' }),
        sanitizeFileName(`${target.name}.txt`)
      );
      return;
    }
    if (!target.blob) return;
    triggerBlobDownload(target.blob, sanitizeFileName(target.name));
  };

  const handleCopyText = async () => {
    if (textContent === null) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const toggleAudioPlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  };

  return (
    <div
      data-testid="media-preview-backdrop"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/72 backdrop-blur-xl animate-pill-morph"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${target.name}`}
        data-testid="media-preview-modal"
        data-preview-kind={kind}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-[30px] overflow-hidden border border-white/18 bg-[rgba(12,17,30,0.92)] shadow-[0_30px_90px_-15px_rgba(0,0,0,0.88),inset_0_1px_1px_rgba(255,255,255,0.28)]"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider bg-sky-400/20 text-sky-300 border border-sky-400/25 shrink-0">
                {badge}
              </span>
              <h2 className="text-sm sm:text-[15px] font-semibold text-white truncate">
                {target.name}
              </h2>
            </div>
            <p className="text-[11px] text-slate-400 tabular-nums mt-0.5 truncate">
              {target.itemKind === 'note' ? 'Text / Link note' : formatBytes(target.size)}
              {target.peerName ? ` · ${target.peerName}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {kind === 'text' && textContent !== null && (
              <button
                type="button"
                onClick={() => void handleCopyText()}
                aria-label="Copy text"
                className="liquid-press h-9 px-3 rounded-full text-xs font-semibold bg-white/10 hover:bg-white/16 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
            {canDownload && (
              <button
                type="button"
                onClick={handleDownload}
                aria-label={`Download ${target.name}`}
                className="liquid-press h-9 px-3 rounded-full text-xs font-semibold bg-sky-400 hover:bg-sky-300 text-slate-950 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="liquid-press h-9 w-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/18 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center p-4 sm:p-6">
          {kind === 'video' && mediaUrl ? (
            <video
              src={mediaUrl}
              controls
              playsInline
              className="w-full max-h-[68dvh] rounded-2xl bg-black shadow-2xl outline-none"
            />
          ) : kind === 'audio' && mediaUrl ? (
            <div className="w-full max-w-md rounded-3xl border border-white/14 bg-white/[0.05] backdrop-blur-xl p-6 flex flex-col items-center gap-5">
              <audio
                ref={audioRef}
                src={mediaUrl}
                preload="metadata"
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              />

              <div className="relative w-20 h-20 rounded-full liquid-orb flex items-center justify-center text-sky-300">
                <Music className="w-8 h-8" strokeWidth={1.75} />
              </div>

              {/* Animated Equalizer Bars */}
              <div className="flex items-end justify-center gap-1 h-12 w-full px-2" aria-hidden="true">
                {Array.from({ length: AUDIO_BAR_COUNT }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-1.5 rounded-full bg-gradient-to-t from-sky-400 to-cyan-200 transition-all ${
                      isPlaying ? 'animate-audio-bar' : 'opacity-35'
                    }`}
                    style={{
                      height: `${35 + ((i * 29) % 65)}%`,
                      animationDelay: `${(i * 75) % 650}ms`,
                      animationDuration: `${0.68 + (i % 4) * 0.14}s`,
                    }}
                  />
                ))}
              </div>

              {/* Timeline Scrubber */}
              <div className="w-full space-y-1.5">
                <input
                  type="range"
                  aria-label="Audio timeline"
                  min={0}
                  max={duration > 0 ? duration : 1}
                  step={0.1}
                  value={Math.min(currentTime, duration > 0 ? duration : 1)}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setCurrentTime(next);
                    if (audioRef.current) audioRef.current.currentTime = next;
                  }}
                  className="w-full accent-sky-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                  <span>{formatMediaDuration(currentTime)}</span>
                  <span>{formatMediaDuration(duration)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={toggleAudioPlay}
                aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                className="liquid-press w-14 h-14 rounded-full bg-sky-400 hover:bg-sky-300 text-slate-950 flex items-center justify-center shadow-[0_0_28px_rgba(56,189,248,0.45)] cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6" fill="currentColor" />
                ) : (
                  <Play className="w-6 h-6 translate-x-0.5" fill="currentColor" />
                )}
              </button>
            </div>
          ) : kind === 'image' && mediaUrl ? (
            <div className="w-full flex flex-col items-center gap-3">
              <div className="w-full max-h-[64dvh] overflow-auto rounded-2xl flex items-center justify-center bg-black/35 p-2">
                <img
                  src={mediaUrl}
                  alt={target.name}
                  referrerPolicy="no-referrer"
                  onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'center center',
                    transition: 'transform 180ms cubic-bezier(0.22, 1.25, 0.36, 1)',
                  }}
                  className="max-h-[60dvh] w-auto object-contain rounded-xl select-none cursor-zoom-in"
                />
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/8 border border-white/12">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(1))))}
                  aria-label="Zoom out"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/12 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-white tabular-nums min-w-[44px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
                  aria-label="Zoom in"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/12 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                {zoom !== 1 && (
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label="Reset zoom"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-sky-300 hover:bg-white/12 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : kind === 'pdf' && mediaUrl ? (
            <div className="w-full flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/12">
                <span className="text-xs text-slate-300">
                  Mobile browsers may open PDFs best in a dedicated tab.
                </span>
                <a
                  href={mediaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-press h-8 px-3.5 rounded-full text-xs font-semibold bg-sky-400 hover:bg-sky-300 text-slate-950 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open PDF in New Tab</span>
                </a>
              </div>
              <iframe
                src={mediaUrl}
                title={target.name}
                className="w-full h-[62dvh] rounded-2xl bg-white border border-white/15"
              />
            </div>
          ) : kind === 'text' ? (
            <div className="w-full max-h-[66dvh] rounded-2xl border border-white/12 bg-black/45 overflow-auto p-4 sm:p-5">
              {textLoading ? (
                <p className="text-xs text-slate-400 text-center py-8">Loading preview…</p>
              ) : textContent !== null ? (
                <pre className="text-xs sm:text-[13px] font-mono text-slate-100 leading-relaxed whitespace-pre-wrap break-words select-text">
                  {textContent}
                </pre>
              ) : (
                <div className="py-10 text-center space-y-2">
                  <FileText className="w-8 h-8 text-sky-300 mx-auto opacity-80" />
                  <p className="text-sm text-slate-300">
                    Raw file bytes aren&apos;t stored on this device.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full max-w-sm rounded-3xl border border-white/14 bg-white/[0.05] p-8 flex flex-col items-center text-center gap-4">
              <div className="w-20 h-20 rounded-3xl bg-sky-400/15 border border-sky-400/25 flex flex-col items-center justify-center text-sky-300 gap-1">
                <FileIcon className="w-7 h-7" strokeWidth={1.75} />
                <span className="text-[10px] font-bold tracking-wider">{badge}</span>
              </div>
              <div>
                <p className="text-base font-semibold text-white break-all">{target.name}</p>
                <p className="text-xs text-slate-400 mt-1 tabular-nums">
                  {formatBytes(target.size)} · {target.mimeType || 'Binary file'}
                </p>
              </div>
              {canDownload ? (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="liquid-press min-h-[44px] px-6 rounded-full text-sm font-semibold bg-sky-400 hover:bg-sky-300 text-slate-950 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download File</span>
                </button>
              ) : (
                <p className="text-xs text-slate-400">
                  Sent history stores metadata only. Preview is available on the receiving device.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
