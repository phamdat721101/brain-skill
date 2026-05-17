/**
 * RAG preprocessing — recursive semantic chunker + content-hash dedup cache.
 *
 * The chunker walks the loaded text by markdown headings (so each chunk
 * carries its `headingPath`), then by paragraphs, coalescing into windows
 * of ~1500 chars. Each chunk gets a SHA-256 hash of its normalized content,
 * which the dedup cache uses to skip already-uploaded text on re-ingest.
 */
import type { LoadedSource } from '../sources/index.js';

export interface RagChunk {
  index: number;
  content: string;
  contentHash: string;
  headingPath: string[];
  position: { start: number; end: number };
  tokenCountEstimate: number;
}

export interface RagDocument {
  source: { type: LoadedSource['type']; ref: string; title?: string; fetchedAt: string };
  chunks: RagChunk[];
  totalChunks: number;
  totalChars: number;
}

export interface ChunkOptions {
  /** Target chunk size in characters. Default 1500. */
  targetChars?: number;
  /** Hard maximum chunk size. Default 2000. */
  maxChars?: number;
  /** Below this size, adjacent chunks under the same heading get merged. Default 200. */
  minChars?: number;
}

// ──────────────────────────── chunker ────────────────────────────

export async function chunkSource(loaded: LoadedSource, opts: ChunkOptions = {}): Promise<RagDocument> {
  const max = opts.maxChars ?? 2000;
  const min = opts.minChars ?? 200;

  const segments = segmentByHeadings(loaded.text);
  const merged = coalesce(segments, max, min);

  const chunks: RagChunk[] = [];
  for (let i = 0; i < merged.length; i++) {
    const seg = merged[i]!;
    chunks.push({
      index: i,
      content: seg.content,
      contentHash: await sha256Hex(normalize(seg.content)),
      headingPath: seg.headingPath,
      position: { start: seg.start, end: seg.end },
      tokenCountEstimate: Math.ceil(seg.content.length / 4),
    });
  }

  const source: RagDocument['source'] = {
    type: loaded.type,
    ref: loaded.ref,
    fetchedAt: new Date().toISOString(),
  };
  if (loaded.title !== undefined) source.title = loaded.title;
  return { source, chunks, totalChunks: chunks.length, totalChars: loaded.text.length };
}

interface Segment {
  content: string;
  start: number;
  end: number;
  headingPath: string[];
}

function segmentByHeadings(text: string): Segment[] {
  const lines = text.split('\n');
  const out: Segment[] = [];
  const stack: string[] = [];
  let buf = '';
  let segStart = 0;
  let pos = 0;

  const flush = () => {
    const trimmed = buf.trim();
    if (trimmed.length > 0) {
      out.push({ content: trimmed, start: segStart, end: pos, headingPath: [...stack] });
    }
    buf = '';
    segStart = pos;
  };

  for (const line of lines) {
    const m = /^(#{1,6})\s+(.+)$/.exec(line);
    if (m) {
      flush();
      stack.length = m[1]!.length - 1;
      stack.push(m[2]!.trim());
    } else {
      buf += `${line}\n`;
    }
    pos += line.length + 1;
  }
  flush();
  return out;
}

function coalesce(segments: Segment[], max: number, min: number): Segment[] {
  const out: Segment[] = [];
  for (const seg of segments) {
    if (seg.content.length > max) {
      // Split oversized segment by paragraphs into chunks under `max`.
      const paragraphs = seg.content.split(/\n{2,}/);
      let buf = '';
      let bufStart = seg.start;
      for (const p of paragraphs) {
        if (buf.length > 0 && (buf.length + p.length + 2) > max) {
          out.push({ content: buf, start: bufStart, end: bufStart + buf.length, headingPath: seg.headingPath });
          bufStart = bufStart + buf.length;
          buf = p;
        } else {
          buf = buf ? `${buf}\n\n${p}` : p;
        }
      }
      if (buf) {
        out.push({ content: buf, start: bufStart, end: seg.end, headingPath: seg.headingPath });
      }
    } else {
      const prev = out[out.length - 1];
      if (prev && prev.content.length < min && samePath(prev.headingPath, seg.headingPath)) {
        prev.content = `${prev.content}\n\n${seg.content}`;
        prev.end = seg.end;
      } else {
        out.push(seg);
      }
    }
  }
  return out;
}

function samePath(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

async function sha256Hex(s: string): Promise<string> {
  const data = new TextEncoder().encode(s);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data as unknown as BufferSource));
  let hex = '';
  for (let i = 0; i < hash.length; i++) hex += hash[i]!.toString(16).padStart(2, '0');
  return hex;
}

// ──────────────────────────── dedup cache ────────────────────────────

const CACHE_KEY = 'brain-skill:dedup-cache';

/**
 * Filter chunks against a per-brain dedup cache. Returns kept chunks plus the
 * count skipped. The cache itself is NOT updated here — callers invoke
 * {@link rememberChunks} once an upload succeeds, so failed uploads can be
 * retried without losing chunks to the cache.
 */
export async function dedupChunks(
  brainId: number | string,
  chunks: RagChunk[],
): Promise<{ keep: RagChunk[]; skipped: number }> {
  const cache = await loadCache();
  const seen = new Set(cache[String(brainId)] ?? []);
  const keep: RagChunk[] = [];
  let skipped = 0;
  for (const c of chunks) {
    if (seen.has(c.contentHash)) skipped++;
    else keep.push(c);
  }
  return { keep, skipped };
}

export async function rememberChunks(brainId: number | string, hashes: string[]): Promise<void> {
  if (hashes.length === 0) return;
  const cache = await loadCache();
  const key = String(brainId);
  const existing = cache[key] ?? [];
  cache[key] = [...new Set([...existing, ...hashes])];
  await saveCache(cache);
}

interface CacheShape {
  [brainId: string]: string[];
}

async function loadCache(): Promise<CacheShape> {
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      return JSON.parse(globalThis.localStorage.getItem(CACHE_KEY) ?? '{}');
    } catch {
      return {};
    }
  }
  if (typeof process !== 'undefined' && process.versions?.node) {
    try {
      const fs = await import('node:fs/promises');
      return JSON.parse(await fs.readFile(await getCachePath(), 'utf8'));
    } catch {
      return {};
    }
  }
  return {};
}

async function saveCache(cache: CacheShape): Promise<void> {
  if (typeof globalThis.localStorage !== 'undefined') {
    try {
      globalThis.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch {
      /* swallow quota errors */
    }
    return;
  }
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const os = await import('node:os');
    const dir = path.join(os.homedir(), '.brain-skill');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'cache.json'), JSON.stringify(cache, null, 2));
  }
}

async function getCachePath(): Promise<string> {
  const path = await import('node:path');
  const os = await import('node:os');
  return path.join(os.homedir(), '.brain-skill', 'cache.json');
}
