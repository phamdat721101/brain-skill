/**
 * Universal AES-256-GCM via the Web Crypto API.
 *
 * Available in Node 20+, browsers, Cloudflare Workers, and Deno without any
 * extra deps. Wire format matches the `@fhe-ai-context/sdk` Node implementation
 * so encrypted blobs round-trip with the existing platform: `[IV(12) || tag(16) || ciphertext]`.
 */

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HALF_BYTES = 16;

/**
 * Cast Uint8Array → BufferSource for `crypto.subtle.*`.
 *
 * Newer DOM types narrow `BufferSource` to `Uint8Array<ArrayBuffer>`, but we
 * accept any Uint8Array (callers may pass slices whose buffer type is
 * `ArrayBufferLike`). The runtime accepts either; the cast is type-only and
 * never observably loses information for our non-shared-memory usage.
 */
const toBuf = (u: Uint8Array): BufferSource => u as unknown as BufferSource;

/** Encrypt UTF-8 text with a freshly generated random 256-bit key. */
export async function encryptContent(
  text: string,
): Promise<{ encrypted: Uint8Array; key: Uint8Array }> {
  const key = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cryptoKey = await crypto.subtle.importKey('raw', toBuf(key), 'AES-GCM', false, ['encrypt']);

  // Web Crypto returns `ciphertext || tag` concatenated; we re-pack to match
  // the fhe-ai-context wire format: `IV || tag || ciphertext`.
  const ctTag = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toBuf(iv) },
      cryptoKey,
      new TextEncoder().encode(text),
    ),
  );
  const tag = ctTag.slice(ctTag.length - TAG_BYTES);
  const ct = ctTag.slice(0, ctTag.length - TAG_BYTES);

  const out = new Uint8Array(IV_BYTES + TAG_BYTES + ct.length);
  out.set(iv, 0);
  out.set(tag, IV_BYTES);
  out.set(ct, IV_BYTES + TAG_BYTES);
  return { encrypted: out, key };
}

/** Decrypt content produced by {@link encryptContent} (or by the SDK's Node implementation). */
export async function decryptContent(encrypted: Uint8Array, key: Uint8Array): Promise<string> {
  if (encrypted.length < IV_BYTES + TAG_BYTES) throw new Error('encrypted payload too short');
  const iv = encrypted.slice(0, IV_BYTES);
  const tag = encrypted.slice(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ct = encrypted.slice(IV_BYTES + TAG_BYTES);
  const cryptoKey = await crypto.subtle.importKey('raw', toBuf(key), 'AES-GCM', false, ['decrypt']);
  const ctTag = new Uint8Array(ct.length + tag.length);
  ctTag.set(ct, 0);
  ctTag.set(tag, ct.length);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBuf(iv) }, cryptoKey, ctTag),
  );
  return new TextDecoder().decode(plain);
}

/** Split a 32-byte AES key into two 16-byte halves for FHE `euint128` storage. */
export function splitKey(key: Uint8Array): { high: Uint8Array; low: Uint8Array } {
  if (key.length !== KEY_BYTES) throw new Error(`expected ${KEY_BYTES}-byte key, got ${key.length}`);
  return { high: key.slice(0, HALF_BYTES), low: key.slice(HALF_BYTES, KEY_BYTES) };
}

/** Reconstruct a 32-byte AES key from two 16-byte halves. */
export function joinKey(high: Uint8Array, low: Uint8Array): Uint8Array {
  if (high.length !== HALF_BYTES || low.length !== HALF_BYTES) {
    throw new Error('expected two 16-byte halves');
  }
  const out = new Uint8Array(KEY_BYTES);
  out.set(high, 0);
  out.set(low, HALF_BYTES);
  return out;
}

/** Hex-encode a Uint8Array (universal — no `Buffer`). */
export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i]!.toString(16).padStart(2, '0');
  return s;
}
