export const BINARY_HEADER_BYTES = 8;
export const DEFAULT_CHUNK_PAYLOAD_BYTES = 65536 - BINARY_HEADER_BYTES;
export const READ_AHEAD_BLOCK_BYTES = 4 * 1024 * 1024;
export const LANE_COUNT = 4;
export const LANE_BUFFER_LOW_THRESHOLD = 2 * 1024 * 1024;
export const LANE_BUFFER_HIGH_WATERMARK = 4 * 1024 * 1024;
export const SINGLE_LANE_HIGH_WATERMARK = 6 * 1024 * 1024;
export const WATCHDOG_TIMEOUT_MS = 4000;
export const UI_PROGRESS_THROTTLE_MS = 150;

export const LANE_LABELS: readonly string[] = [
  'lane-0',
  'lane-1',
  'lane-2',
  'lane-3',
];

export interface UnpackedChunkPacket {
  transferIdHash: number;
  chunkIndex: number;
  payload: Uint8Array;
}

export function hashTransferId(fileId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < fileId.length; i++) {
    hash ^= fileId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computePacketPayloadBytes(sctpMaxMessageSize?: number | null): number {
  const maxWireBytes =
    typeof sctpMaxMessageSize === 'number' &&
    Number.isFinite(sctpMaxMessageSize) &&
    sctpMaxMessageSize > BINARY_HEADER_BYTES + 1024
      ? Math.min(65536, Math.floor(sctpMaxMessageSize))
      : 65536;
  return Math.max(1024, maxWireBytes - BINARY_HEADER_BYTES);
}

export function packChunkPacket(
  transferIdHash: number,
  chunkIndex: number,
  payload: Uint8Array,
): Uint8Array {
  const packet = new Uint8Array(BINARY_HEADER_BYTES + payload.byteLength);
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  view.setUint32(0, transferIdHash >>> 0, false);
  view.setUint32(4, chunkIndex >>> 0, false);
  if (payload.byteLength > 0) {
    packet.set(payload, BINARY_HEADER_BYTES);
  }
  return packet;
}

export function unpackChunkPacket(buffer: ArrayBuffer): UnpackedChunkPacket | null {
  if (buffer.byteLength < BINARY_HEADER_BYTES) return null;
  const view = new DataView(buffer);
  return {
    transferIdHash: view.getUint32(0, false),
    chunkIndex: view.getUint32(4, false),
    payload: new Uint8Array(buffer, BINARY_HEADER_BYTES),
  };
}

export function extractDtlsFingerprintFromSdp(sdp?: string | null): string | null {
  if (!sdp || typeof sdp !== 'string') return null;
  const match = sdp.match(/a=fingerprint:sha-256\s+([0-9a-fA-F:]+)/i);
  if (!match || !match[1]) return null;
  const normalized = match[1].replace(/:/g, '').trim().toUpperCase();
  return normalized.length >= 32 ? normalized : null;
}

export async function deriveDtlsVerificationCode(
  localSdp?: string | null,
  remoteSdp?: string | null,
): Promise<string | null> {
  const localFp = extractDtlsFingerprintFromSdp(localSdp);
  const remoteFp = extractDtlsFingerprintFromSdp(remoteSdp);
  if (!localFp || !remoteFp) return null;
  const sorted = [localFp, remoteFp].sort();
  const material = new TextEncoder().encode(`orbitdrop-dtls-v1|${sorted[0]}|${sorted[1]}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', material);
  const view = new DataView(digest);
  const codeNum = view.getUint32(0, false) % 10000;
  return String(codeNum).padStart(4, '0');
}

export function selectReadyLaneIndex(
  bufferedAmounts: readonly number[],
  preferredIndex: number,
  highWatermark: number,
): number {
  const count = bufferedAmounts.length;
  if (count === 0) return -1;
  const start = ((preferredIndex % count) + count) % count;
  for (let i = 0; i < count; i++) {
    const idx = (start + i) % count;
    if (bufferedAmounts[idx] < highWatermark) return idx;
  }
  return -1;
}

export function computeBeamDurationSeconds(bytesPerSecond: number): number {
  const mbps = Math.max(0, bytesPerSecond) / (1024 * 1024);
  const raw = 2.0 / (1 + mbps * 0.14);
  return Math.max(0.38, Math.min(2.0, Number(raw.toFixed(2))));
}
