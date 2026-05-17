import { describe, expect, it, vi } from 'vitest';
import type { BrainSkill } from '../src/index.js';
import {
  brainSkillTools,
  brainSkillToolsAnthropic,
  brainSkillToolDefs,
  executeBrainSkillTool,
} from '../src/tools.js';

describe('tool definitions', () => {
  it('exposes the four canonical tools across all formats', () => {
    const expected = ['ingest', 'query', 'list_brains', 'ensure_ready'].sort();
    expect(brainSkillToolDefs.map((t) => t.name).sort()).toEqual(expected);
    expect(brainSkillTools.map((t) => t.function.name).sort()).toEqual(expected);
    expect(brainSkillToolsAnthropic.map((t) => t.name).sort()).toEqual(expected);
  });

  it('OpenAI tools wrap parameters under `function`; Anthropic uses `input_schema`', () => {
    const ingest = brainSkillTools.find((t) => t.function.name === 'ingest')!;
    expect(ingest.type).toBe('function');
    expect(ingest.function.parameters).toMatchObject({ type: 'object' });
    const ingestA = brainSkillToolsAnthropic.find((t) => t.name === 'ingest')!;
    expect(ingestA.input_schema).toMatchObject({ type: 'object' });
  });

  it("ingest tool requires `source`", () => {
    const def = brainSkillToolDefs.find((t) => t.name === 'ingest')!;
    expect(def.parameters).toMatchObject({ required: ['source'] });
  });
});

function makeBrain(): { brain: BrainSkill; mocks: Record<string, ReturnType<typeof vi.fn>> } {
  const mocks = {
    ingest: vi.fn(async () => ({ brainId: 1, chunksUploaded: 1, chunksDeduped: 0, source: { type: 'text', ref: '<text>', fetchedAt: '' } })),
    query: vi.fn(async () => ({ response: 'hi', stored: false, sources: [] })),
    listMyBrains: vi.fn(async () => []),
    ensureReady: vi.fn(async () => undefined),
  };
  const brain = {
    config: {} as BrainSkill['config'],
    ingest: mocks.ingest,
    query: mocks.query,
    listMyBrains: mocks.listMyBrains,
    ensureReady: mocks.ensureReady,
  } as unknown as BrainSkill;
  return { brain, mocks };
}

describe('executeBrainSkillTool', () => {
  it('routes ingest with all optional args forwarded', async () => {
    const { brain, mocks } = makeBrain();
    await executeBrainSkillTool(
      { name: 'ingest', args: { source: 'hello', brainId: 7, encrypted: true } },
      brain,
    );
    expect(mocks.ingest).toHaveBeenCalledWith('hello', { brainId: 7, encrypted: true });
  });

  it('routes query and forwards brainId only when provided', async () => {
    const { brain, mocks } = makeBrain();
    await executeBrainSkillTool({ name: 'query', args: { message: 'q' } }, brain);
    expect(mocks.query).toHaveBeenCalledWith('q', {});
    await executeBrainSkillTool({ name: 'query', args: { message: 'q', brainId: 7 } }, brain);
    expect(mocks.query).toHaveBeenLastCalledWith('q', { brainId: 7 });
  });

  it('list_brains and ensure_ready return their natural results', async () => {
    const { brain } = makeBrain();
    const list = await executeBrainSkillTool({ name: 'list_brains', args: {} }, brain);
    expect(list).toEqual([]);
    const ok = await executeBrainSkillTool({ name: 'ensure_ready', args: {} }, brain);
    expect(ok).toEqual({ ok: true });
  });

  it('throws on unknown tool', async () => {
    const { brain } = makeBrain();
    await expect(executeBrainSkillTool({ name: 'nope', args: {} }, brain)).rejects.toThrow();
  });
});
