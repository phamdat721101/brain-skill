import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

describe('createBrainSkill ingest/list (file-output)', () => {
  let outDir: string;
  beforeEach(async () => {
    outDir = await mkdtemp(join(tmpdir(), 'brain-skill-out-'));
  });
  afterEach(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  it('ingest writes per-chunk files + per-source README + INDEX', async () => {
    const brain = createBrainSkill({ outputDir: outDir });
    const result = await brain.ingest('# Title\n\nFirst paragraph.\n\n## Section\n\nSecond paragraph.');
    expect(result.chunksWritten).toBeGreaterThan(0);
    expect(result.dir).toContain(outDir);
    expect(result.files.some((f) => f.endsWith('README.md'))).toBe(true);
    expect(result.files.some((f) => /chunk-\d+\.md$/.test(f))).toBe(true);

    const indexPath = join(outDir, 'INDEX.md');
    const indexContent = await readFile(indexPath, 'utf8');
    expect(indexContent).toContain('# Knowledge');
    expect(indexContent).toContain(result.slug);

    const readmePath = join(result.dir, 'README.md');
    const readme = await readFile(readmePath, 'utf8');
    expect(readme).toMatch(/^---\n/);
    expect(readme).toContain(`slug: ${result.slug}`);
    expect(readme).toContain('## Chunks');
  });

  it('chunk files contain YAML frontmatter with content_hash and ingested_at', async () => {
    const brain = createBrainSkill({ outputDir: outDir });
    const result = await brain.ingest('hello world');
    const chunkPath = result.files.find((f) => /chunk-\d+\.md$/.test(f))!;
    const content = await readFile(chunkPath, 'utf8');
    expect(content).toMatch(/^---\n/);
    expect(content).toMatch(/content_hash: [0-9a-f]{64}/);
    expect(content).toMatch(/ingested_at: \d{4}-\d{2}-\d{2}T/);
    expect(content).toContain('hello world');
  });

  it('list returns previously ingested sources, newest first', async () => {
    const brain = createBrainSkill({ outputDir: outDir });
    await brain.ingest('<html><head><title>First Source</title></head><body>x</body></html>');
    await brain.ingest('<html><head><title>Second Source</title></head><body>y</body></html>');
    const sources = await brain.list();
    expect(sources.length).toBe(2);
    expect(sources[0]!.ingestedAt >= sources[1]!.ingestedAt).toBe(true);
  });

  it('--out option overrides config outputDir', async () => {
    const brain = createBrainSkill({ outputDir: '/should/not/be/used' });
    const otherOut = await mkdtemp(join(tmpdir(), 'brain-other-'));
    try {
      const result = await brain.ingest('hello', { outputDir: otherOut });
      expect(result.dir).toContain(otherOut);
    } finally {
      await rm(otherOut, { recursive: true, force: true });
    }
  });
});
