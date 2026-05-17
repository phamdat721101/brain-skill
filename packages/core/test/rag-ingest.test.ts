import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBrainSkill } from '../src/index.js';
import { chunkSource } from '../src/rag/index.js';
import type { LoadedSource } from '../src/sources/index.js';

describe('chunkSource', () => {
  const baseSource: LoadedSource = { text: '', type: 'text', ref: '<text>' };

  it('produces one chunk for short plain text', async () => {
    const doc = await chunkSource({ ...baseSource, text: 'hello world' });
    expect(doc.chunks).toHaveLength(1);
    expect(doc.chunks[0]!.content).toBe('hello world');
    expect(doc.chunks[0]!.headingPath).toEqual([]);
    expect(doc.chunks[0]!.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('tracks heading path across markdown headings', async () => {
    const text = '# A\nintro\n## B\nbody one\n## C\nbody two';
    const doc = await chunkSource({ ...baseSource, text });
    const paths = doc.chunks.map((c) => c.headingPath);
    expect(paths).toEqual([['A'], ['A', 'B'], ['A', 'C']]);
  });

  it('splits oversized segments by paragraphs under maxChars', async () => {
    const para = 'x'.repeat(800);
    const text = [para, para, para].join('\n\n');
    const doc = await chunkSource({ ...baseSource, text }, { maxChars: 1000 });
    expect(doc.chunks.length).toBeGreaterThan(1);
    for (const c of doc.chunks) expect(c.content.length).toBeLessThanOrEqual(1000);
  });

  it('hashes are deterministic across calls', async () => {
    const a = await chunkSource({ ...baseSource, text: 'same content' });
    const b = await chunkSource({ ...baseSource, text: 'same content' });
    expect(a.chunks[0]!.contentHash).toBe(b.chunks[0]!.contentHash);
  });
});

describe('createBrainSkill ingest/query', () => {
  let homedir: string;
  const ORIGINAL = { home: process.env.HOME };

  beforeEach(async () => {
    homedir = await mkdtemp(join(tmpdir(), 'brain-skill-home-'));
    process.env.HOME = homedir;
  });
  afterEach(async () => {
    process.env.HOME = ORIGINAL.home;
    await rm(homedir, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  function stubFetch(routes: Record<string, (init: RequestInit) => Response | Promise<Response>>) {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        calls.push({ url, init });
        for (const [pattern, handler] of Object.entries(routes)) {
          if (url.includes(pattern)) return handler(init);
        }
        return new Response('not found', { status: 404 });
      }),
    );
    return calls;
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('end-to-end: auto-setup → upload (plaintext) → cache hashes', async () => {
    const calls = stubFetch({
      '/permit/import': () => json({ ok: true }),
      '/subscribe': () => json({ txHash: '0x', expiresAt: '', tier: 'week' }),
      '/brains/mine': () => json([]),
      '/brains/create': () => json({ id: 7, owner_address: '0xabc', title: 'My Brain', description: '', tags: [], published: false, created_at: '' }),
      '/upload': () => json({ brainId: 7, estimatedChunks: 1 }),
    });

    const brain = createBrainSkill({ walletAddress: '0xabc' });
    const result = await brain.ingest('hello world');
    expect(result.brainId).toBe(7);
    expect(result.chunksUploaded).toBe(1);
    expect(result.chunksDeduped).toBe(0);

    const paths = calls.map((c) => c.url);
    expect(paths.some((u) => u.endsWith('/permit/import'))).toBe(true);
    expect(paths.some((u) => u.endsWith('/subscribe'))).toBe(true);
    expect(paths.some((u) => u.endsWith('/brains/mine'))).toBe(true);
    expect(paths.some((u) => u.endsWith('/brains/create'))).toBe(true);
    expect(paths.some((u) => u.endsWith('/upload'))).toBe(true);
  });

  it('skips already-uploaded chunks on re-ingest of the same source', async () => {
    stubFetch({
      '/permit/import': () => json({ ok: true }),
      '/subscribe': () => json({ txHash: '0x', expiresAt: '', tier: 'week' }),
      '/brains/mine': () => json([{ id: 7, owner_address: '0xabc', title: 'My Brain', description: '', tags: [], published: false, created_at: '' }]),
      '/upload': () => json({ brainId: 7, estimatedChunks: 1 }),
    });

    const brain = createBrainSkill({ walletAddress: '0xabc' });
    await brain.ingest('the same content');
    const second = await brain.ingest('the same content');
    expect(second.chunksUploaded).toBe(0);
    expect(second.chunksDeduped).toBe(1);
  });

  it('encrypted ingest sends keyHigh/keyLow/nonce + encrypted=true', async () => {
    let uploadInit: RequestInit | undefined;
    stubFetch({
      '/permit/import': () => json({ ok: true }),
      '/subscribe': () => json({ txHash: '0x', expiresAt: '', tier: 'week' }),
      '/brains/mine': () => json([{ id: 7, owner_address: '0xabc', title: 'My Brain', description: '', tags: [], published: false, created_at: '' }]),
      '/upload': (init) => {
        uploadInit = init;
        return json({ brainId: 7, estimatedChunks: 1, encrypted: true });
      },
    });

    const brain = createBrainSkill({ walletAddress: '0xabc' });
    await brain.ingest('private content', { encrypted: true });
    const form = uploadInit?.body as FormData;
    expect(form.get('encrypted')).toBe('true');
    expect(form.get('keyHigh')).toMatch(/^[0-9a-f]{32}$/);
    expect(form.get('keyLow')).toMatch(/^[0-9a-f]{32}$/);
    expect(form.get('nonce')).toMatch(/^[0-9a-f]{24}$/);
  });

  it('query() routes to /chat with mode=learn', async () => {
    let chatInit: RequestInit | undefined;
    stubFetch({
      '/permit/import': () => json({ ok: true }),
      '/subscribe': () => json({ txHash: '0x', expiresAt: '', tier: 'week' }),
      '/chat': (init) => {
        chatInit = init;
        return json({ response: 'an answer', stored: false, sources: [] });
      },
    });

    const brain = createBrainSkill({ walletAddress: '0xabc' });
    const out = await brain.query('what?', { brainId: 7 });
    expect(out.response).toBe('an answer');
    const body = JSON.parse(chatInit?.body as string);
    expect(body).toEqual({ message: 'what?', brainId: 7, mode: 'learn' });
  });
});
