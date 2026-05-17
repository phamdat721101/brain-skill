import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  listSources,
  renderChunkMarkdown,
  renderSourceReadme,
  renderTopIndex,
  sourceSlug,
  writeKnowledgeFiles,
} from '../src/output.js';
import type { RagDocument } from '../src/rag/index.js';

const FETCHED_AT = '2026-05-17T20:00:00.000Z';

function makeDoc(overrides: Partial<RagDocument> = {}): RagDocument {
  const base: RagDocument = {
    source: { type: 'url', ref: 'https://example.com/post', title: 'Example Post', fetchedAt: FETCHED_AT },
    chunks: [
      {
        index: 0,
        content: 'first chunk body',
        contentHash: 'a'.repeat(64),
        headingPath: ['Intro'],
        position: { start: 0, end: 16 },
        tokenCountEstimate: 4,
      },
      {
        index: 1,
        content: 'second chunk body',
        contentHash: 'b'.repeat(64),
        headingPath: ['Intro', 'Details'],
        position: { start: 16, end: 33 },
        tokenCountEstimate: 4,
      },
    ],
    totalChunks: 2,
    totalChars: 33,
  };
  return { ...base, ...overrides, source: { ...base.source, ...overrides.source } };
}

describe('sourceSlug', () => {
  it('combines ingest date and slugified title', () => {
    const slug = sourceSlug(makeDoc());
    expect(slug).toBe('2026-05-17-example-post');
  });

  it('falls back to ref segments when title is missing', () => {
    const doc: RagDocument = {
      source: { type: 'url', ref: 'https://example.com/a/b/c?x=1', fetchedAt: FETCHED_AT },
      chunks: [],
      totalChunks: 0,
      totalChars: 0,
    };
    const slug = sourceSlug(doc);
    expect(slug).toMatch(/^2026-05-17-/);
    expect(slug).toContain('example-com');
  });
});

describe('renderers', () => {
  it('chunk markdown has YAML frontmatter and heading-path heading', () => {
    const doc = makeDoc();
    const md = renderChunkMarkdown(doc, doc.chunks[0]!);
    expect(md.startsWith('---\n')).toBe(true);
    expect(md).toContain('source: https://example.com/post');
    expect(md).toContain('chunk: 1');
    expect(md).toContain('total_chunks: 2');
    expect(md).toContain('heading_path: ["Intro"]');
    expect(md).toContain('content_hash: ' + 'a'.repeat(64));
    expect(md).toContain('# Intro\n');
    expect(md).toContain('first chunk body');
  });

  it('source README has frontmatter + chunk links', () => {
    const doc = makeDoc();
    const md = renderSourceReadme(doc, '2026-05-17-example-post');
    expect(md).toContain('slug: 2026-05-17-example-post');
    expect(md).toContain('chunks: 2');
    expect(md).toContain('[chunk-001.md](./chunk-001.md)');
    expect(md).toContain('[chunk-002.md](./chunk-002.md)');
  });

  it('top index is empty-friendly + populated table', () => {
    expect(renderTopIndex([])).toContain('No sources ingested yet');
    const md = renderTopIndex([
      { slug: 'x', source: 'https://example.com', type: 'url', title: 'Example', ingestedAt: FETCHED_AT, chunks: 2, totalChars: 100 },
    ]);
    expect(md).toContain('| Date | Type | Title | Chunks | Source |');
    expect(md).toContain('Example');
  });
});

describe('writeKnowledgeFiles + listSources', () => {
  let outDir: string;
  beforeEach(async () => {
    outDir = await mkdtemp(join(tmpdir(), 'brain-output-'));
  });
  afterEach(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  it('writes per-chunk files, per-source README, and top INDEX', async () => {
    const result = await writeKnowledgeFiles(makeDoc(), outDir);
    expect(result.slug).toBe('2026-05-17-example-post');
    expect(result.files).toHaveLength(3); // 2 chunks + 1 README
    const readme = await readFile(join(result.dir, 'README.md'), 'utf8');
    expect(readme).toContain('# Example Post');
    const chunk = await readFile(join(result.dir, 'chunk-001.md'), 'utf8');
    expect(chunk).toContain('first chunk body');
    const index = await readFile(join(outDir, 'INDEX.md'), 'utf8');
    expect(index).toContain(result.slug);
  });

  it('listSources reads frontmatter from each subdir', async () => {
    await writeKnowledgeFiles(makeDoc(), outDir);
    const sources = await listSources(outDir);
    expect(sources).toHaveLength(1);
    expect(sources[0]!.title).toBe('Example Post');
    expect(sources[0]!.chunks).toBe(2);
  });

  it('returns empty list for missing or empty directory', async () => {
    expect(await listSources('/nonexistent/path/xyz')).toEqual([]);
    expect(await listSources(outDir)).toEqual([]);
  });
});
