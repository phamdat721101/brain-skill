/**
 * Universal source loaders.
 *
 * Resolves any user-supplied input into a `LoadedSource` carrying plain text
 * plus minimal metadata. Heavy parsers (PDF, YouTube, OCR) are dynamically
 * imported only when their input is actually used, so they don't bloat the
 * brain-skill bundle for users who never need them.
 */
import { SourceUnsupportedError } from '../errors.js';

export interface LoadedSource {
  /** UTF-8 text extracted from the source. */
  text: string;
  /** Coarse classification used by metadata + chunker. */
  type: 'url' | 'html' | 'file' | 'text' | 'pdf' | 'youtube' | 'sitemap' | 'image';
  /** Reference (URL, path, or sentinel) for traceability. */
  ref: string;
  /** Optional title extracted from the source. */
  title?: string;
}

export type SourceInput = string | URL | Uint8Array | Blob;

const URL_RE = /^https?:\/\//i;
const HTML_RE = /^\s*<(?:!doctype|html|body|head|div|p|h[1-6]|article|main|section)\b/i;
const YOUTUBE_RE = /^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//i;
const SITEMAP_RE = /sitemap[^/]*\.xml(?:\?|$)/i;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|bmp|tiff?)$/i;

export async function loadSource(input: SourceInput): Promise<LoadedSource> {
  if (input instanceof URL) return dispatchUrl(input.toString());
  if (input instanceof Uint8Array) {
    return { text: new TextDecoder().decode(input), type: 'file', ref: '<bytes>' };
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    const ref = (input as Blob & { name?: string }).name ?? '<blob>';
    return { text: await input.text(), type: 'file', ref };
  }
  if (typeof input === 'string') {
    if (URL_RE.test(input)) return dispatchUrl(input);
    if (HTML_RE.test(input)) return loadHtml(input);
    if (await isFile(input)) return dispatchFile(input);
    return { text: input, type: 'text', ref: '<text>' };
  }
  throw new SourceUnsupportedError(input);
}

// ──────────────────────────── dispatchers ────────────────────────────

function dispatchUrl(url: string): Promise<LoadedSource> {
  if (YOUTUBE_RE.test(url)) return loadYoutube(url);
  if (SITEMAP_RE.test(url)) return loadSitemap(url);
  return loadUrl(url);
}

function dispatchFile(path: string): Promise<LoadedSource> {
  if (path.toLowerCase().endsWith('.pdf')) return loadPdf(path);
  if (IMAGE_EXT_RE.test(path)) return loadImage(path);
  return loadFile(path);
}

// ──────────────────────────── helpers ────────────────────────────

async function isFile(s: string): Promise<boolean> {
  if (typeof process === 'undefined' || !process.versions?.node) return false;
  if (s.length > 1024) return false;
  if (/[\n\r]/.test(s)) return false;
  try {
    const fs = await import('node:fs/promises');
    await fs.access(s);
    return true;
  } catch {
    return false;
  }
}

// ──────────────────────────── core loaders ────────────────────────────

async function loadFile(path: string): Promise<LoadedSource> {
  const fs = await import('node:fs/promises');
  const text = await fs.readFile(path, 'utf8');
  return { text, type: 'file', ref: path };
}

async function loadUrl(url: string): Promise<LoadedSource> {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new SourceUnsupportedError(`URL ${url} → ${res.status}`);
  const ct = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (ct.includes('html') || HTML_RE.test(body)) {
    const { text, title } = htmlToText(body);
    return title !== undefined
      ? { text, type: 'url', ref: url, title }
      : { text, type: 'url', ref: url };
  }
  return { text: body, type: 'url', ref: url };
}

function loadHtml(html: string): LoadedSource {
  const { text, title } = htmlToText(html);
  return title !== undefined
    ? { text, type: 'html', ref: '<html>', title }
    : { text, type: 'html', ref: '<html>' };
}

// ──────────────────────────── advanced loaders ────────────────────────────

async function loadPdf(path: string): Promise<LoadedSource> {
  const fs = await import('node:fs/promises');
  const buf = await fs.readFile(path);
  const { default: pdfParse } = await import('pdf-parse');
  const out = await pdfParse(buf);
  const title = out.info?.Title?.trim();
  return title
    ? { text: out.text, type: 'pdf', ref: path, title }
    : { text: out.text, type: 'pdf', ref: path };
}

async function loadYoutube(url: string): Promise<LoadedSource> {
  const yt = await import('youtube-transcript');
  const segments = (await yt.YoutubeTranscript.fetchTranscript(url)) as Array<{ text: string }>;
  const text = segments.map((s) => s.text).join(' ');
  return { text, type: 'youtube', ref: url };
}

async function loadSitemap(url: string): Promise<LoadedSource> {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new SourceUnsupportedError(`sitemap ${url} → ${res.status}`);
  const xml = await res.text();
  const urls = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/gi), (m) => m[1]).filter(
    (u): u is string => typeof u === 'string' && u.length > 0,
  );
  // v1 returns the URL list as plain text — the ingest pipeline can fan-out.
  return { text: urls.join('\n'), type: 'sitemap', ref: url };
}

async function loadImage(path: string): Promise<LoadedSource> {
  const fs = await import('node:fs/promises');
  const buf = await fs.readFile(path);
  let recognize: typeof import('tesseract.js').recognize;
  try {
    ({ recognize } = await import('tesseract.js'));
  } catch {
    throw new SourceUnsupportedError(
      'Image OCR requires the `tesseract.js` peer dep. Install with: npm install tesseract.js',
    );
  }
  const result = await recognize(buf, 'eng');
  return { text: result.data.text, type: 'image', ref: path };
}

// ──────────────────────────── HTML → text ────────────────────────────

function htmlToText(html: string): { text: string; title?: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1] ? decodeEntities(titleMatch[1]).trim() : undefined;

  let s = html.replace(
    /<(script|style|nav|header|footer|aside|noscript|svg|iframe|title)[\s\S]*?<\/\1>/gi,
    ' ',
  );
  s = s.replace(/<\/(p|div|li|h[1-6]|tr|article|section)>/gi, '\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  s = s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  return title !== undefined ? { text: s, title } : { text: s };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}
