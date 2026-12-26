// Application-level End-to-End Encryption using Web Crypto API
// ECDH (P-256) key exchange -> AES-GCM (256-bit) per-peer session key
// Every encrypted payload uses a fresh random 12-byte IV: [12 bytes IV][ciphertext + 16-byte tag]

export const E2EE_IV_BYTES = 12;
export const E2EE_TAG_BYTES = 16;
export const E2EE_OVERHEAD_BYTES = E2EE_IV_BYTES + E2EE_TAG_BYTES;
export const E2EE_CONTROL_PREFIX = 'e2ee:';

export interface PeerE2EESession {
  sharedKey: CryptoKey;
  verificationCode: string; // Matching 4-digit code shown on both devices
}

export async function generateEcdhKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
}

export async function exportPublicKeyJwk(publicKey: CryptoKey): Promise<JsonWebKey> {
  return crypto.subtle.exportKey('jwk', publicKey);
}

export async function importPeerPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

async function computeRawPublicBytes(key: CryptoKey): Promise<Uint8Array> {
  const raw = await crypto.subtle.exportKey('raw', key);
  return new Uint8Array(raw);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function compareByteArrays(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

export async function deriveVerificationCode(
  localPublicKey: CryptoKey,
  remotePublicKey: CryptoKey
): Promise<string> {
  const [rawA, rawB] = await Promise.all([
    computeRawPublicBytes(localPublicKey),
    computeRawPublicBytes(remotePublicKey),
  ]);
  const [first, second] = compareByteArrays(rawA, rawB) <= 0 ? [rawA, rawB] : [rawB, rawA];
  const combined = new Uint8Array(first.length + second.length);
  combined.set(first, 0);
  combined.set(second, first.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', combined));
  const value = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
  return String(value % 10000).padStart(4, '0');
}

export async function derivePeerSession(
  localKeyPair: CryptoKeyPair,
  remotePublicKeyJwk: JsonWebKey
): Promise<PeerE2EESession> {
  const remotePublicKey = await importPeerPublicKey(remotePublicKeyJwk);
  const [sharedKey, verificationCode] = await Promise.all([
    crypto.subtle.deriveKey(
      { name: 'ECDH', public: remotePublicKey },
      localKeyPair.privateKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    ),
    deriveVerificationCode(localKeyPair.publicKey, remotePublicKey),
  ]);
  return { sharedKey, verificationCode };
}

export async function encryptBytes(
  key: CryptoKey,
  plaintext: ArrayBuffer | Uint8Array
): Promise<ArrayBuffer> {
  const iv = crypto.getRandomValues(new Uint8Array(E2EE_IV_BYTES));
  const plainBuf =
    plaintext instanceof Uint8Array
      ? plaintext.buffer.slice(plaintext.byteOffset, plaintext.byteOffset + plaintext.byteLength) as ArrayBuffer
      : plaintext;
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBuf)
  );
  const packet = new Uint8Array(E2EE_IV_BYTES + ciphertext.byteLength);
  packet.set(iv, 0);
  packet.set(ciphertext, E2EE_IV_BYTES);
  return packet.buffer;
}

export async function decryptBytes(
  key: CryptoKey,
  packet: ArrayBuffer
): Promise<ArrayBuffer> {
  if (packet.byteLength < E2EE_OVERHEAD_BYTES) {
    throw new Error('Encrypted packet too short.');
  }
  const view = new Uint8Array(packet);
  const iv = view.subarray(0, E2EE_IV_BYTES);
  const ciphertext = view.subarray(E2EE_IV_BYTES);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export async function encryptControlJson(key: CryptoKey, payload: unknown): Promise<string> {
  const plain = textEncoder.encode(JSON.stringify(payload));
  const encrypted = await encryptBytes(key, plain);
  return `${E2EE_CONTROL_PREFIX}${bytesToBase64(new Uint8Array(encrypted))}`;
}

export async function decryptControlJson<T>(key: CryptoKey, wire: string): Promise<T> {
  if (!wire.startsWith(E2EE_CONTROL_PREFIX)) {
    throw new Error('Unencrypted control frame.');
  }
  const rawBytes = base64ToBytes(wire.slice(E2EE_CONTROL_PREFIX.length));
  const plainBuf = rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength) as ArrayBuffer;
  const plain = await decryptBytes(key, plainBuf);
  return JSON.parse(textDecoder.decode(plain)) as T;
}
