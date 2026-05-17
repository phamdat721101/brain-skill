import { createDecipheriv } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptContent,
  encryptContent,
  joinKey,
  splitKey,
  toHex,
} from '../src/encryption.js';

describe('AES-256-GCM round trip', () => {
  it('decrypts what it encrypted', async () => {
    const original = 'Hello, brain. The quick brown fox jumps over the lazy dog. 🧠';
    const { encrypted, key } = await encryptContent(original);
    expect(encrypted.length).toBeGreaterThan(28);
    expect(key.length).toBe(32);
    expect(await decryptContent(encrypted, key)).toBe(original);
  });

  it('produces wire format [IV(12) || tag(16) || ciphertext] decryptable by the Node SDK', async () => {
    // Cross-compat with the existing fhe-ai-context Node implementation. The
    // server-side decrypt uses createDecipheriv exactly like below.
    const original = 'cross-compatibility check';
    const { encrypted, key } = await encryptContent(original);
    const iv = encrypted.slice(0, 12);
    const tag = encrypted.slice(12, 28);
    const ct = encrypted.slice(28);
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key), Buffer.from(iv));
    decipher.setAuthTag(Buffer.from(tag));
    const out = Buffer.concat([decipher.update(Buffer.from(ct)), decipher.final()]).toString('utf8');
    expect(out).toBe(original);
  });

  it('rejects truncated ciphertext', async () => {
    const key = new Uint8Array(32);
    await expect(decryptContent(new Uint8Array(10), key)).rejects.toThrow();
  });
});

describe('key split/join', () => {
  it('round-trips through split + join', async () => {
    const { key } = await encryptContent('whatever');
    const { high, low } = splitKey(key);
    expect(high.length).toBe(16);
    expect(low.length).toBe(16);
    expect(joinKey(high, low)).toEqual(key);
  });

  it('rejects wrong key length', () => {
    expect(() => splitKey(new Uint8Array(16))).toThrow();
    expect(() => joinKey(new Uint8Array(8), new Uint8Array(16))).toThrow();
  });
});

describe('toHex', () => {
  it('matches Buffer.toString("hex")', () => {
    const bytes = new Uint8Array([0, 1, 15, 16, 254, 255]);
    expect(toHex(bytes)).toBe(Buffer.from(bytes).toString('hex'));
  });
});
