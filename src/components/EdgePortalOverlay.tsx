import {
  ArrowLeft,
  ArrowRight,
  File as FileIcon,
  FileText,
  Film,
  Image as ImageIcon,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  clampUnit,
  computePortalCardOffsetPx,
  getFileFormatBadge,
  type EdgeMotionStyle,
  type EdgePortalState,
} from '../lib/edgePortal';
import { formatBytes } from '../shared/protocol';

interface EdgePortalOverlayProps {
  portal: EdgePortalState | null;
  styleMode?: EdgeMotionStyle;
  /** Optional z-index class override for the fixed overlay container */
  zIndexClass?: string;
}

interface EdgePortalSenderSlitProps {
  slit: { edge: 'left' | 'right'; progress: number; yRatio: number } | null;
  styleMode?: EdgeMotionStyle;
  zIndexClass?: string;
}

const EDGE_CARD_WIDTH = 204;

function EdgeClassicSlit({
  edge,
  topPercent,
  progress,
  opacity,
  entering,
  testId,
}: {
  edge: 'left' | 'right';
  topPercent: number;
  progress: number;
  opacity: number;
  entering?: boolean;
  testId?: string;
}) {
  const isLeft = edge === 'left';
  const scaleY = Math.max(0.24, 0.28 + clampUnit(progress) * 0.72);
  return (
    <div
      data-testid={testId}
      style={
        entering
          ? { top: `${topPercent}%`, [isLeft ? 'left' : 'right']: '0px' }
          : {
              top: `${topPercent}%`,
              [isLeft ? 'left' : 'right']: '0px',
              opacity,
              transform: `translate3d(0, -50%, 0) scaleY(${scaleY})`,
            }
      }
      className={`pointer-events-none absolute w-[68px] h-[300px] will-change-[transform,opacity] ${
        entering ? 'animate-edge-slit-in' : ''
      }`}
      aria-hidden="true"
    >
      {/* Pure CSS vertical light seam */}
      <div
        className={`absolute inset-y-0 w-[3px] rounded-full bg-gradient-to-b from-transparent via-[#000000] dark:via-[#FFFFFF] to-transparent ${
          isLeft ? 'left-0' : 'right-0'
        }`}
      />
      {/* Pure CSS monochrome edge bloom */}
      <div
        style={{
          background: isLeft
            ? 'linear-gradient(to right, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 45%, transparent 100%)'
            : 'linear-gradient(to left, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 45%, transparent 100%)',
        }}
        className={`absolute inset-y-4 w-full opacity-0 dark:opacity-100 ${
          isLeft ? 'left-0' : 'right-0'
        }`}
      />
      <div
        style={{
          background: isLeft
            ? 'linear-gradient(to right, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.04) 45%, transparent 100%)'
            : 'linear-gradient(to left, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.04) 45%, transparent 100%)',
        }}
        className={`absolute inset-y-4 w-full opacity-100 dark:opacity-0 ${
          isLeft ? 'left-0' : 'right-0'
        }`}
      />
    </div>
  );
}

/**
 * Pure CSS sculpted liquid-glass edge meniscus (zero SVG, zero blur, GPU transform + opacity only).
 */
function EdgeLiquidPinch({
  edge,
  topPercent,
  progress,
  opacity,
  entering,
  pulse,
  testId,
}: {
  edge: 'left' | 'right';
  topPercent: number;
  progress: number;
  opacity: number;
  entering?: boolean;
  pulse?: boolean;
  testId?: string;
}) {
  const isLeft = edge === 'left';
  const clamped = clampUnit(progress);
  const scaleX = Math.max(0.22, 0.28 + clamped * 0.72);
  const scaleY = 0.76 + clamped * 0.24;

  return (
    <div
      data-testid={testId}
      style={
        entering
          ? { top: `${topPercent}%`, [isLeft ? 'left' : 'right']: '0px' }
          : {
              top: `${topPercent}%`,
              [isLeft ? 'left' : 'right']: '0px',
              opacity,
              transform: `translate3d(0, -50%, 0) scaleX(${isLeft ? scaleX : -scaleX}) scaleY(${scaleY})`,
              transformOrigin: isLeft ? 'left center' : 'right center',
            }
      }
      className={`pointer-events-none absolute w-[74px] h-[300px] will-change-[transform,opacity] ${
        entering ? (isLeft ? 'animate-edge-pinch-in-l' : 'animate-edge-pinch-in-r') : ''
      }`}
      aria-hidden="true"
    >
      {/* Curved pure CSS arch dome */}
      <div
        style={{
          borderRadius: '0 100% 100% 0 / 0 50% 50% 0',
          background:
            'radial-gradient(ellipse at 0% 50%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.12) 48%, rgba(255,255,255,0.02) 78%, transparent 100%)',
        }}
        className="absolute inset-0 border-r-[1.5px] border-white/80 opacity-0 dark:opacity-100"
      />
      <div
        style={{
          borderRadius: '0 100% 100% 0 / 0 50% 50% 0',
          background:
            'radial-gradient(ellipse at 0% 50%, rgba(0,0,0,0.2) 0%, rgba(0,0,0,0.06) 48%, rgba(0,0,0,0.01) 78%, transparent 100%)',
        }}
        className="absolute inset-0 border-r-[1.5px] border-black/55 opacity-100 dark:opacity-0"
      />
      {/* Secondary inner rim */}
      <div
        style={{
          borderRadius: '0 100% 100% 0 / 0 50% 50% 0',
        }}
        className="absolute inset-y-10 left-0 right-3 border-r border-black/25 dark:border-white/40"
      />

      {pulse && (
        <div
          style={{
            left: '26px',
            top: '50%',
            width: '220px',
            height: '220px',
            background:
              'radial-gradient(circle, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 45%, rgba(255,255,255,0) 72%)',
          }}
          className="absolute rounded-full animate-liquid-pulse opacity-0 dark:opacity-100 will-change-[transform,opacity]"
        />
      )}
      {pulse && (
        <div
          style={{
            left: '26px',
            top: '50%',
            width: '220px',
            height: '220px',
            background:
              'radial-gradient(circle, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.06) 45%, rgba(0,0,0,0) 72%)',
          }}
          className="absolute rounded-full animate-liquid-pulse opacity-100 dark:opacity-0 will-change-[transform,opacity]"
        />
      )}
    </div>
  );
}

function WaterRipple({
  edge,
  topPercent,
  activePulse,
  progress,
}: {
  edge: 'left' | 'right';
  topPercent: number;
  activePulse: boolean;
  progress: number;
}) {
  const isLeft = edge === 'left';
  return (
    <div
      style={{
        top: `${topPercent}%`,
        [isLeft ? 'left' : 'right']: '0px',
      }}
      className="pointer-events-none absolute w-0 h-0"
      aria-hidden="true"
    >
      <div
        style={{
          width: '14px',
          height: '14px',
          transform: `translate3d(-50%, -50%, 0) scale(${0.65 + clampUnit(progress) * 0.55})`,
          opacity: 0.45 + clampUnit(progress) * 0.5,
        }}
        className="absolute left-0 top-0 rounded-full bg-[#000000] dark:bg-[#FFFFFF]"
      />
      {activePulse ? (
        <div
          key={`ripple-${edge}`}
          style={{
            width: '220px',
            height: '220px',
          }}
          className="absolute left-0 top-0 rounded-full border-[1.5px] border-black/55 dark:border-white/75 animate-water-ripple will-change-[transform,opacity]"
        />
      ) : (
        <div
          style={{
            width: '160px',
            height: '160px',
            transform: `translate3d(-50%, -50%, 0) scale(${0.45 + clampUnit(progress) * 0.75})`,
            opacity: 0.25 + clampUnit(progress) * 0.35,
          }}
          className="absolute left-0 top-0 rounded-full border border-black/40 dark:border-white/55"
        />
      )}
    </div>
  );
}

function PortraitThumbnailCard({
  portal,
  isLeft,
  centered,
}: {
  portal: EdgePortalState;
  isLeft: boolean;
  centered: boolean;
}) {
  const progress = clampUnit(portal.progress);
  const isEntering = portal.phase === 'entering';
  const formatBadge = getFileFormatBadge(portal.fileName, portal.itemKind);
  const isVideo = /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(portal.fileName);
  const isImage =
    Boolean(portal.thumbBase64) ||
    /\.(jpg|jpeg|png|webp|heic|heif|gif)$/i.test(portal.fileName);

  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden">
      {portal.thumbBase64 ? (
        <img
          src={portal.thumbBase64}
          alt={portal.fileName}
          draggable={false}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center relative bg-gradient-to-br from-[#F7F7F7] via-[#ECECEC] to-[#DFDFDF] dark:from-[#1B1B1B] dark:via-[#111111] dark:to-[#070707] text-[#000000] dark:text-[#FFFFFF]">
          <div className="w-16 h-16 rounded-2xl bg-black/[0.06] dark:bg-white/[0.09] border border-black/[0.10] dark:border-white/[0.16] flex items-center justify-center">
            {portal.itemKind === 'note' ? (
              <FileText className="w-8 h-8" strokeWidth={1.6} />
            ) : isVideo ? (
              <Film className="w-8 h-8" strokeWidth={1.6} />
            ) : isImage ? (
              <ImageIcon className="w-8 h-8" strokeWidth={1.6} />
            ) : (
              <FileIcon className="w-8 h-8" strokeWidth={1.6} />
            )}
          </div>
          <span className="mt-3.5 text-[11px] font-semibold tracking-[0.18em] text-[#555555] dark:text-[#A0A0A0]">
            {formatBadge}
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/10 dark:ring-white/25" />

      {isEntering && (
        <div
          key={`${portal.fileName}-${portal.edge}-sheen`}
          className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-portal-sheen"
        />
      )}

      <div
        className={`absolute top-3 left-3 right-3 flex items-center ${
          centered ? 'justify-center' : isLeft ? 'justify-start' : 'justify-end'
        }`}
      >
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-[0.03em] bg-black/72 text-white border border-white/15 max-w-full">
          {centered ? (
            <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
          ) : isLeft ? (
            <ArrowRight className="w-2.5 h-2.5 shrink-0" />
          ) : (
            <ArrowLeft className="w-2.5 h-2.5 shrink-0" />
          )}
          <span className="truncate">
            {centered
              ? isEntering
                ? `From ${portal.senderName}`
                : `${portal.senderName} is sending…`
              : portal.senderName}
          </span>
        </span>
      </div>

      <div
        className={`absolute inset-x-0 bottom-0 pt-12 pb-3.5 px-3.5 ${
          portal.thumbBase64
            ? 'bg-gradient-to-t from-black/90 via-black/52 to-transparent text-white'
            : 'bg-gradient-to-t from-black/[0.08] dark:from-black/72 via-transparent to-transparent text-[#000000] dark:text-[#FFFFFF]'
        }`}
      >
        <p
          className={`text-[12.5px] font-semibold leading-snug line-clamp-2 break-words ${
            centered ? 'text-center' : ''
          }`}
        >
          {portal.fileName}
        </p>
        <p
          className={`text-[10.5px] tabular-nums mt-0.5 ${
            centered ? 'text-center' : ''
          } ${
            portal.thumbBase64
              ? 'text-white/75'
              : 'text-[#666666] dark:text-[#9A9A9A]'
          }`}
        >
          {portal.itemKind === 'note' ? 'Quick note' : formatBytes(portal.fileSize)}
        </p>

        {!centered && (
          <div
            className={`mt-2.5 h-[2px] w-full rounded-full overflow-hidden ${
              portal.thumbBase64 ? 'bg-white/25' : 'bg-black/15 dark:bg-white/20'
            }`}
          >
            <div
              className={`h-full w-full rounded-full origin-left ${
                portal.thumbBase64 ? 'bg-white' : 'bg-[#000000] dark:bg-[#FFFFFF]'
              }`}
              style={{
                transform: `scaleX(${isEntering ? 1 : Math.max(0.1, progress)})`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Pure CSS sender-side border cue matching the randomized active edge style.
 */
export function EdgePortalSenderSlit({
  slit,
  styleMode = 'edge-slit',
  zIndexClass = 'z-[89]',
}: EdgePortalSenderSlitProps) {
  if (!slit || typeof document === 'undefined') return null;

  const progress = clampUnit(slit.progress);
  const topPercent = Math.round(slit.yRatio * 100);

  return createPortal(
    <div
      data-testid="edge-portal-sender-slit"
      data-edge={slit.edge}
      data-style={styleMode}
      className={`pointer-events-none fixed inset-0 ${zIndexClass} overflow-hidden`}
      aria-hidden="true"
    >
      {styleMode === 'edge-slit' && (
        <EdgeClassicSlit
          edge={slit.edge}
          topPercent={topPercent}
          progress={progress}
          opacity={0.48 + progress * 0.52}
        />
      )}
      {styleMode === 'edge-pinch' && (
        <EdgeLiquidPinch
          edge={slit.edge}
          topPercent={topPercent}
          progress={progress}
          opacity={0.42 + progress * 0.58}
        />
      )}
      {styleMode === 'ripple' && (
        <WaterRipple
          edge={slit.edge}
          topPercent={topPercent}
          activePulse={false}
          progress={progress}
        />
      )}
      {styleMode === 'wave-sweep' && (
        <div
          style={{
            opacity: 0.14 + progress * 0.34,
            background:
              slit.edge === 'left'
                ? 'linear-gradient(to right, rgba(255,255,255,0.45), transparent)'
                : 'linear-gradient(to left, rgba(255,255,255,0.45), transparent)',
          }}
          className={`absolute inset-y-0 w-36 ${slit.edge === 'left' ? 'left-0' : 'right-0'}`}
        />
      )}
      {styleMode === 'horizon-beam' && (
        <div
          style={{
            top: `${topPercent}%`,
            transform: `translate3d(0, -50%, 0) scaleX(${Math.max(0.2, progress)})`,
            transformOrigin: slit.edge === 'left' ? 'left center' : 'right center',
            opacity: 0.35 + progress * 0.65,
            background:
              slit.edge === 'left'
                ? 'linear-gradient(to right, rgba(255,255,255,0.95), rgba(255,255,255,0.18) 70%, transparent)'
                : 'linear-gradient(to left, rgba(255,255,255,0.95), rgba(255,255,255,0.18) 70%, transparent)',
          }}
          className={`absolute h-[2px] w-[42vw] max-w-[260px] ${
            slit.edge === 'left' ? 'left-0' : 'right-0'
          }`}
        />
      )}
    </div>,
    document.body
  );
}

/**
 * Pure CSS receiving overlay supporting all 5 randomized edge animations:
 * - 'edge-slit': clean vertical light seam along the entry edge
 * - 'edge-pinch': pure CSS curved liquid glass meniscus + pulse
 * - 'ripple': single concentric water-drop ripple from the entry edge
 * - 'wave-sweep': translucent light wave washing across to unveil the card
 * - 'horizon-beam': crisp horizontal hairline sweeping from the entry edge
 */
export function EdgePortalOverlay({
  portal,
  styleMode = 'edge-slit',
  zIndexClass = 'z-[90]',
}: EdgePortalOverlayProps) {
  if (!portal || !portal.active || typeof document === 'undefined') return null;

  const isLeft = portal.edge === 'left';
  const progress = clampUnit(portal.progress);
  const topPercent = Math.round(portal.yRatio * 100);
  const isEntering = portal.phase === 'entering';
  const isReleased = portal.phase === 'released';
  const isPeeking = portal.phase === 'peeking';
  const isSweepingCentered = styleMode === 'wave-sweep' || styleMode === 'horizon-beam';

  if (isSweepingCentered) {
    const cardScale = isReleased ? 0.92 : 0.78 + progress * 0.14;
    const cardOpacity = isReleased ? 0 : Math.min(0.88, 0.4 + progress * 0.48);
    const driftX = isLeft ? -36 * (1 - progress) : 36 * (1 - progress);
    const cardAnimClass = isEntering
      ? isLeft
        ? 'animate-edge-center-glide-l'
        : 'animate-edge-center-glide-r'
      : isReleased
      ? isLeft
        ? 'animate-edge-center-out-l'
        : 'animate-edge-center-out-r'
      : '';

    return createPortal(
      <div
        data-testid="edge-portal-overlay"
        data-edge={portal.edge}
        data-phase={portal.phase}
        data-style={styleMode}
        className={`pointer-events-none fixed inset-0 ${zIndexClass} flex items-center justify-center overflow-hidden`}
        aria-hidden="true"
      >
        <div
          style={{
            opacity: isPeeking ? 0.24 : undefined,
            background:
              'radial-gradient(circle at center, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.42) 55%, rgba(0,0,0,0.22) 100%)',
          }}
          className={`absolute inset-0 ${
            isEntering ? 'animate-edge-fade-in' : isReleased ? 'animate-edge-fade-out' : ''
          }`}
        />

        {styleMode === 'wave-sweep' && isEntering && (
          <div
            key={`wave-${portal.edge}-${portal.fileName}`}
            style={{
              background: isLeft
                ? 'linear-gradient(to right, transparent 0%, rgba(255,255,255,0.28) 45%, rgba(255,255,255,0.06) 75%, transparent 100%)'
                : 'linear-gradient(to left, transparent 0%, rgba(255,255,255,0.28) 45%, rgba(255,255,255,0.06) 75%, transparent 100%)',
            }}
            className={`absolute inset-y-0 w-[85%] will-change-[transform,opacity] ${
              isLeft ? 'left-0 animate-glass-wave-l' : 'right-0 animate-glass-wave-r'
            }`}
          />
        )}

        {styleMode === 'horizon-beam' && (
          <>
            <div
              key={`beam-${portal.edge}-${portal.fileName}-${portal.phase}`}
              style={{
                top: `${topPercent}%`,
                background: isLeft
                  ? 'linear-gradient(to right, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.45) 55%, transparent 100%)'
                  : 'linear-gradient(to left, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.45) 55%, transparent 100%)',
                transform: isEntering
                  ? undefined
                  : `translate3d(0, -50%, 0) scaleX(${Math.max(0.12, progress * 0.72)})`,
                transformOrigin: isLeft ? 'left center' : 'right center',
                opacity: isReleased ? 0 : isEntering ? undefined : 0.45 + progress * 0.4,
              }}
              className={`absolute inset-x-0 h-[1.5px] will-change-[transform,opacity] ${
                isEntering ? (isLeft ? 'animate-horizon-beam-l' : 'animate-horizon-beam-r') : ''
              }`}
            />
            {isEntering && (
              <div
                key={`beam-glow-${portal.edge}-${portal.fileName}`}
                style={{
                  top: `${topPercent}%`,
                  height: '96px',
                  background: isLeft
                    ? 'linear-gradient(to right, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 45%, transparent 100%)'
                    : 'linear-gradient(to left, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 45%, transparent 100%)',
                }}
                className={`absolute inset-x-0 will-change-[transform,opacity] ${
                  isLeft ? 'animate-horizon-beam-l' : 'animate-horizon-beam-r'
                }`}
              />
            )}
          </>
        )}

        <div
          key={`${styleMode}-${portal.phase}-${portal.fileName}`}
          data-testid="edge-portal-card"
          style={
            isPeeking
              ? {
                  opacity: cardOpacity,
                  transform: `translate3d(${driftX}px, 0, 0) scale(${cardScale})`,
                }
              : undefined
          }
          className={`relative w-[220px] sm:w-[240px] max-w-[74vw] rounded-[30px] overflow-hidden shadow-[0_32px_80px_-18px_rgba(0,0,0,0.82)] ring-1 ring-black/15 dark:ring-white/30 bg-[#F5F5F5] dark:bg-[#0E0E0E] will-change-[transform,opacity] ${cardAnimClass}`}
        >
          <PortraitThumbnailCard portal={portal} isLeft={isLeft} centered />
        </div>
      </div>,
      document.body
    );
  }

  // Edge-anchored pure CSS modes: 'edge-slit', 'edge-pinch', and 'ripple'
  const rawOffsetX = computePortalCardOffsetPx(
    portal.edge,
    progress,
    portal.phase,
    EDGE_CARD_WIDTH
  );
  const edgeGutter = isPeeking ? Math.round(6 + progress * 16) : 0;
  const tx = isLeft ? rawOffsetX + edgeGutter : rawOffsetX - edgeGutter;
  const scale = isPeeking ? 0.92 + progress * 0.08 : 1;
  const cardOpacity = isPeeking ? Math.min(1, 0.48 + progress * 0.56) : undefined;
  const cardAnimClass = isEntering
    ? isLeft
      ? 'animate-edge-card-in-l'
      : 'animate-edge-card-in-r'
    : isReleased
    ? isLeft
      ? 'animate-edge-card-out-l'
      : 'animate-edge-card-out-r'
    : '';

  return createPortal(
    <div
      data-testid="edge-portal-overlay"
      data-edge={portal.edge}
      data-phase={portal.phase}
      data-style={styleMode}
      className={`pointer-events-none fixed inset-0 ${zIndexClass} overflow-hidden`}
      aria-hidden="true"
    >
      <div
        style={{
          opacity: isPeeking ? progress * 0.2 : undefined,
          background: isLeft
            ? 'linear-gradient(to right, rgba(0,0,0,0.52), transparent 48%)'
            : 'linear-gradient(to left, rgba(0,0,0,0.52), transparent 48%)',
        }}
        className={`absolute inset-0 ${
          isEntering ? 'animate-edge-fade-in' : isReleased ? 'animate-edge-fade-out' : ''
        }`}
      />

      {styleMode === 'edge-slit' ? (
        <EdgeClassicSlit
          key={`slit-${portal.edge}-${portal.phase}`}
          edge={portal.edge}
          topPercent={topPercent}
          progress={isEntering ? 1 : isReleased ? 0.1 : progress}
          opacity={isEntering ? 1 : isReleased ? 0 : 0.42 + progress * 0.58}
          entering={isEntering}
          testId="edge-portal-slit"
        />
      ) : styleMode === 'edge-pinch' ? (
        <EdgeLiquidPinch
          key={`pinch-${portal.edge}-${portal.phase}`}
          edge={portal.edge}
          topPercent={topPercent}
          progress={isEntering ? 1 : isReleased ? 0.1 : progress}
          opacity={isEntering ? 1 : isReleased ? 0 : 0.35 + progress * 0.65}
          entering={isEntering}
          pulse={isEntering}
          testId="edge-portal-slit"
        />
      ) : (
        <WaterRipple
          edge={portal.edge}
          topPercent={topPercent}
          activePulse={isEntering}
          progress={progress}
        />
      )}

      <div
        key={`${styleMode}-${portal.edge}-${portal.phase}-${portal.fileName}`}
        data-testid="edge-portal-card"
        style={
          isPeeking
            ? {
                top: `${topPercent}%`,
                width: `${EDGE_CARD_WIDTH}px`,
                opacity: cardOpacity,
                transform: `translate3d(${tx}px, -50%, 0) scale(${scale})`,
                transformOrigin: isLeft ? 'left center' : 'right center',
              }
            : {
                top: `${topPercent}%`,
                width: `${EDGE_CARD_WIDTH}px`,
                transformOrigin: isLeft ? 'left center' : 'right center',
              }
        }
        className={`absolute max-w-[60vw] rounded-[28px] overflow-hidden shadow-[0_24px_56px_-14px_rgba(0,0,0,0.72)] ring-1 ring-black/15 dark:ring-white/28 bg-[#F5F5F5] dark:bg-[#0E0E0E] will-change-[transform,opacity] ${
          isLeft ? 'left-0' : 'right-0'
        } ${cardAnimClass}`}
      >
        <PortraitThumbnailCard portal={portal} isLeft={isLeft} centered={false} />
      </div>
    </div>,
    document.body
  );
}
