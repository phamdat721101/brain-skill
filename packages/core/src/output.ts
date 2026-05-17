/**
 * Markdown output for ingested sources.
 *
 * Layout (per user choice B=c — per-chunk files + per-source index):
 *
 *   <outputDir>/
 *     INDEX.md                          top-level table of all sources
 *     <slug>/
 *       README.md                       per-source frontmatter + chunk links
 *       chunk-001.md                    per-chunk frontmatter + content
 *       chunk-002.md
 *
 * `slug` is derived from the source's title or ref, prefixed with the ingest
 * date for chronological browsing. Re-ingesting the same source overwrites
 * files in the same `<slug>/` directory.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { RagChunk, RagDocument } from './rag/index.js';

export interface IngestedSource {
  slug: string;
  source: string;
  type: string;
  title?: string;
  ingestedAt: string;
  chunks: number;
  totalChars: number;
}

export interface WriteResult {
  /** Absolute path to the source's directory. */
  dir: string;
  /** Slug used for the source's directory name. */
  slug: string;
  /** Absolute paths of every file written (chunks + README). */
  files: string[];
}

// ──────────────────────────── public API ────────────────────────────

/**
 * Write a {@link RagDocument} to disk under `outputDir`. Re-renders the
 * top-level INDEX.md after writing the source so the index always reflects
 * filesystem truth.
 */
export async function writeKnowledgeFiles(
  doc: RagDocument,
  outputDir: string,
): Promise<WriteResult> {
  const out = resolve(outputDir);
  const slug = sourceSlug(doc);
  const dir = join(out, slug);
  await mkdir(dir, { recursive: true });

  const files: string[] = [];
  for (const chunk of doc.chunks) {
    const path = join(dir, chunkFilename(chunk.index, doc.totalChunks));
    await writeFile(path, renderChunkMarkdown(doc, chunk), 'utf8');
    files.push(path);
  }

  const readme = join(dir, 'README.md');
  await writeFile(readme, renderSourceReadme(doc, slug), 'utf8');
  files.push(readme);

  const sources = await listSources(out);
  await writeFile(join(out, 'INDEX.md'), renderTopIndex(sources), 'utf8');

  return { dir, slug, files };
}

/** List all ingested sources by reading each subdir's README.md frontmatter. */
export async function listSources(outputDir: string): Promise<IngestedSource[]> {
  const out = resolve(outputDir);
  let entries: string[];
  try {
    entries = await readdir(out);
  } catch {
    return [];
  }

  const sources: IngestedSource[] = [];
  for (const entry of entries) {
    const readmePath = join(out, entry, 'README.md');
    let content: string;
    try {
      content = await readFile(readmePath, 'utf8');
    } catch {
      continue;
    }
    const fm = parseFrontmatter(content);
    if (!fm.source || !fm.type || !fm.ingested_at) continue;
    const src: IngestedSource = {
      slug: entry,
      source: fm.source,
      type: fm.type,
      ingestedAt: fm.ingested_at,
      chunks: parseInt(fm.chunks ?? '0', 10),
      totalChars: parseInt(fm.total_chars ?? '0', 10),
    };
    if (fm.title) src.title = fm.title;
    sources.push(src);
  }

  sources.sort((a, b) => b.ingestedAt.localeCompare(a.ingestedAt));
  return sources;
}

// ──────────────────────────── renderers ────────────────────────────

export function renderChunkMarkdown(doc: RagDocument, chunk: RagChunk): string {
  const lines = [
    '---',
    `source: ${esc(doc.source.ref)}`,
    `type: ${doc.source.type}`,
  ];
  if (doc.source.title) lines.push(`title: ${esc(doc.source.title)}`);
  lines.push(
    `chunk: ${chunk.index + 1}`,
    `total_chunks: ${doc.totalChunks}`,
    `heading_path: ${JSON.stringify(chunk.headingPath)}`,
    `content_hash: ${chunk.contentHash}`,
    `ingested_at: ${doc.source.fetchedAt}`,
    '---',
  );
  const heading = chunk.headingPath.length
    ? `# ${chunk.headingPath.join(' › ')}\n\n`
    : '';
  return `${lines.join('\n')}\n\n${heading}${chunk.content}\n`;
}

export function renderSourceReadme(doc: RagDocument, slug: string): string {
  const lines = [
    '---',
    `slug: ${slug}`,
    `source: ${esc(doc.source.ref)}`,
    `type: ${doc.source.type}`,
  ];
  if (doc.source.title) lines.push(`title: ${esc(doc.source.title)}`);
  lines.push(
    `ingested_at: ${doc.source.fetchedAt}`,
    `chunks: ${doc.totalChunks}`,
    `total_chars: ${doc.totalChars}`,
    '---',
  );

  const title = doc.source.title ?? doc.source.ref;
  const chunkLinks = doc.chunks
    .map((c) => {
      const file = chunkFilename(c.index, doc.totalChunks);
      const path = c.headingPath.length ? c.headingPath.join(' › ') : '_no heading_';
      return `- [${file}](./${file}) — ${path}`;
    })
    .join('\n');

  return (
    `${lines.join('\n')}\n\n` +
    `# ${title}\n\n` +
    `> Source: ${doc.source.ref}\n` +
    `> Ingested: ${doc.source.fetchedAt}\n` +
    `> Chunks: ${doc.totalChunks}\n` +
    `> Total chars: ${doc.totalChars}\n\n` +
    `## Chunks\n\n${chunkLinks}\n`
  );
}

export function renderTopIndex(sources: IngestedSource[]): string {
  const header =
    '# Knowledge\n\nGenerated by [brain-skill](https://github.com/phamdat721101/brain-skill).\n';
  if (sources.length === 0) {
    return `${header}\n_No sources ingested yet. Run \`brain-skill ingest <source>\`._\n`;
  }
  const rows = sources
    .map((s) => {
      const date = s.ingestedAt.slice(0, 10);
      const title = s.title ?? s.source;
      return `| ${date} | ${s.type} | [${esc(title)}](./${s.slug}/README.md) | ${s.chunks} | ${s.source} |`;
    })
    .join('\n');
  return (
    `${header}\n## Sources\n\n` +
    `| Date | Type | Title | Chunks | Source |\n|------|------|-------|--------|--------|\n` +
    `${rows}\n`
  );
}

// ──────────────────────────── helpers ────────────────────────────

export function sourceSlug(doc: RagDocument): string {
  const date = doc.source.fetchedAt.slice(0, 10);
  const seed = doc.source.title ?? refSeed(doc.source.ref);
  return `${date}-${slugify(seed)}`;
}

function refSeed(ref: string): string {
  const path = ref
    .replace(/^https?:\/\//i, '')
    .split(/[?#]/)[0]!
    .replace(/\/$/, '');
  const segments = path.split('/').filter(Boolean);
  if (segments.length === 0) return 'source';
  if (segments.length === 1) return segments[0]!;
  return `${segments[0]}-${segments[segments.length - 1]}`;
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'source'
  );
}

function chunkFilename(index: number, total: number): string {
  const width = Math.max(3, String(total).length);
  return `chunk-${String(index + 1).padStart(width, '0')}.md`;
}

function esc(s: string): string {
  // YAML plain scalars are fine with `://` (colon without trailing space).
  // Strip newlines (which break frontmatter) and trim.
  return s.replace(/[\n\r]/g, ' ').trim();
}

function parseFrontmatter(content: string): Record<string, string> {
  const match = /^---\n([\s\S]*?)\n---/.exec(content);
  if (!match) return {};
  const obj: Record<string, string> = {};
  for (const line of match[1]!.split('\n')) {
    const m = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
    if (m && m[1]) {
      obj[m[1]] = (m[2] ?? '').replace(/^["']|["']$/g, '');
    }
  }
  return obj;
}
