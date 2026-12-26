import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptBytes,
  decryptControlJson,
  derivePeerSession,
  encryptBytes,
  encryptControlJson,
  exportPublicKeyJwk,
  generateEcdhKeyPair,
} from './e2ee';

test('ECDH + AES-GCM derives matching keys and 4-digit verification code on both peers', async () => {
  const alicePair = await generateEcdhKeyPair();
  const bobPair = await generateEcdhKeyPair();

  const alicePubJwk = await exportPublicKeyJwk(alicePair.publicKey);
  const bobPubJwk = await exportPublicKeyJwk(bobPair.publicKey);

  const aliceSession = await derivePeerSession(alicePair, bobPubJwk);
  const bobSession = await derivePeerSession(bobPair, alicePubJwk);

  assert.equal(aliceSession.verificationCode, bobSession.verificationCode);
  assert.match(aliceSession.verificationCode, /^\d{4}$/);

  // Round-trip binary chunk
  const raw = new Uint8Array([1, 2, 3, 4, 42, 255, 0, 128]).buffer;
  const encrypted = await encryptBytes(aliceSession.sharedKey, raw);
  assert.notDeepEqual(new Uint8Array(encrypted), new Uint8Array(raw));
  const decrypted = await decryptBytes(bobSession.sharedKey, encrypted);
  assert.deepEqual(new Uint8Array(decrypted), new Uint8Array(raw));

  // Round-trip encrypted control JSON
  const payload = { type: 'commit', fileId: 'f_1', name: 'secret.pdf', size: 1024 };
  const wire = await encryptControlJson(aliceSession.sharedKey, payload);
  assert.equal(wire.startsWith('e2ee:'), true);
  assert.equal(wire.includes('secret.pdf'), false);
  const decoded = await decryptControlJson<typeof payload>(bobSession.sharedKey, wire);
  assert.deepEqual(decoded, payload);
});
