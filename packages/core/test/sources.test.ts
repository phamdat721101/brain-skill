import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SourceUnsupportedError } from '../src/errors.js';
import { loadSource } from '../src/sources/index.js';

describe('loadSource', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('treats plain strings as text', async () => {
    const out = await loadSource('hello world');
    expect(out).toEqual({ text: 'hello world', type: 'text', ref: '<text>' });
  });

  it('detects http(s) URLs and strips HTML to readable text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            '<html><head><title>Doc</title></head><body><script>nope</script><h1>Hi</h1><p>One.</p><p>Two.</p></body></html>',
            { status: 200, headers: { 'content-type': 'text/html' } },
          ),
      ),
    );
    const out = await loadSource('https://example.com/post');
    expect(out.type).toBe('url');
    expect(out.title).toBe('Doc');
    expect(out.text).toContain('Hi');
    expect(out.text).toContain('One.');
    expect(out.text).toContain('Two.');
    expect(out.text).not.toContain('<script');
    expect(out.text).not.toContain('nope');
  });

  it('detects raw HTML strings and extracts title + text', async () => {
    const out = await loadSource('<html><head><title>X</title></head><body><p>Hi &amp; Bye</p></body></html>');
    expect(out.type).toBe('html');
    expect(out.title).toBe('X');
    expect(out.text).toBe('Hi & Bye');
  });

  it('reads existing file paths in Node', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'brain-skill-'));
    const path = join(dir, 'note.txt');
    await writeFile(path, 'file content', 'utf8');
    try {
      const out = await loadSource(path);
      expect(out).toEqual({ text: 'file content', type: 'file', ref: path });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('decodes Uint8Array input as UTF-8', async () => {
    const bytes = new TextEncoder().encode('bytes here');
    const out = await loadSource(bytes);
    expect(out).toEqual({ text: 'bytes here', type: 'file', ref: '<bytes>' });
  });

  it('reads Blob input as text', async () => {
    const blob = new Blob(['from blob'], { type: 'text/plain' });
    const out = await loadSource(blob);
    expect(out.type).toBe('file');
    expect(out.text).toBe('from blob');
  });

  it('throws SourceUnsupportedError on a failed URL fetch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad', { status: 500 })));
    await expect(loadSource('https://oops.example')).rejects.toBeInstanceOf(SourceUnsupportedError);
  });

  it('detects sitemap URLs and returns the URL list as text', async () => {
    const xml =
      '<?xml version="1.0"?><urlset>' +
      '<url><loc>https://a.test/1</loc></url>' +
      '<url><loc>https://a.test/2</loc></url>' +
      '</urlset>';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } })),
    );
    const out = await loadSource('https://a.test/sitemap.xml');
    expect(out.type).toBe('sitemap');
    expect(out.text.split('\n')).toEqual(['https://a.test/1', 'https://a.test/2']);
  });

  it('routes YouTube URLs to the youtube loader', async () => {
    // We can't avoid the real network call here without mocking the dynamic import,
    // so verify routing by asserting that the URL loader is NOT called (no fetch stub triggered for HTML page).
    const fetchSpy = vi.fn(async () => new Response('<html><body>not used</body></html>'));
    vi.stubGlobal('fetch', fetchSpy);
    // youtube-transcript will fail (no network) — that's fine; we only care the youtube path was taken.
    await expect(loadSource('https://www.youtube.com/watch?v=abc')).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
