import { describe, expect, it, vi } from 'vitest';
import type { BrainSkill } from '../src/index.js';
import {
  brainSkillTools,
  brainSkillToolsAnthropic,
  brainSkillToolDefs,
  executeBrainSkillTool,
} from '../src/tools.js';

describe('tool definitions', () => {
  it('exposes the two v0.3 tools across all formats', () => {
    const expected = ['ingest', 'list_sources'].sort();
    expect(brainSkillToolDefs.map((t) => t.name).sort()).toEqual(expected);
    expect(brainSkillTools.map((t) => t.function.name).sort()).toEqual(expected);
    expect(brainSkillToolsAnthropic.map((t) => t.name).sort()).toEqual(expected);
  });

  it("ingest tool requires `source`", () => {
    const def = brainSkillToolDefs.find((t) => t.name === 'ingest')!;
    expect(def.parameters).toMatchObject({ required: ['source'] });
  });
});

function makeBrain() {
  const ingest = vi.fn(async () => ({
    dir: '/tmp/x',
    slug: '2026-01-01-x',
    files: [],
    chunksWritten: 1,
    source: { type: 'text', ref: '<text>', fetchedAt: '2026-01-01T00:00:00Z' },
  }));
  const list = vi.fn(async () => []);
  const brain = {
    config: {} as BrainSkill['config'],
    ingest,
    list,
  } as unknown as BrainSkill;
  return { brain, ingest, list };
}

describe('executeBrainSkillTool', () => {
  it('routes ingest with optional outputDir forwarded', async () => {
    const { brain, ingest } = makeBrain();
    await executeBrainSkillTool(
      { name: 'ingest', args: { source: 'hello', outputDir: '/tmp/k' } },
      brain,
    );
    expect(ingest).toHaveBeenCalledWith('hello', { outputDir: '/tmp/k' });
  });

  it('routes ingest without outputDir', async () => {
    const { brain, ingest } = makeBrain();
    await executeBrainSkillTool({ name: 'ingest', args: { source: 'hello' } }, brain);
    expect(ingest).toHaveBeenCalledWith('hello', {});
  });

  it('routes list_sources, forwarding outputDir when provided', async () => {
    const { brain, list } = makeBrain();
    await executeBrainSkillTool({ name: 'list_sources', args: {} }, brain);
    expect(list).toHaveBeenCalledWith(undefined);
    await executeBrainSkillTool({ name: 'list_sources', args: { outputDir: '/k' } }, brain);
    expect(list).toHaveBeenLastCalledWith('/k');
  });

  it('throws on unknown tool', async () => {
    const { brain } = makeBrain();
    await expect(executeBrainSkillTool({ name: 'nope', args: {} }, brain)).rejects.toThrow();
  });
});
