/**
 * Tool schemas + normalized dispatcher for plugging brain-skill into LLM
 * function-calling APIs (OpenAI, Anthropic) and into MCP servers.
 *
 * Three exports cover three integration shapes:
 *   - {@link brainSkillTools}            — OpenAI `tools: [{type:'function', function:{...}}]`
 *   - {@link brainSkillToolsAnthropic}   — Claude `tools: [{name, input_schema}]`
 *   - {@link brainSkillToolDefs}         — flat `{name, description, parameters}` (MCP-friendly)
 *
 * One dispatcher executes any of them: {@link executeBrainSkillTool}.
 */
import type { Brain, ChatResponse } from './client.js';
import type { BrainSkill, IngestResult } from './index.js';

interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** Single source of truth for the four tools. */
export const brainSkillToolDefs: readonly ToolDef[] = [
  {
    name: 'ingest',
    description:
      "Ingest content from any source (URL, file path, raw text, HTML, PDF, YouTube, sitemap, image) into the user's second brain. Returns counts of chunks uploaded vs deduplicated.",
    parameters: {
      type: 'object',
      properties: {
        source: {
          type: 'string',
          description: 'URL, local file path, raw text, or HTML to ingest.',
        },
        brainId: {
          type: 'number',
          description: "Optional target brain ID. Defaults to the wallet's first brain.",
        },
        encrypted: {
          type: 'boolean',
          description: 'Encrypt content client-side with AES-256-GCM before upload. Default false.',
        },
      },
      required: ['source'],
    },
  },
  {
    name: 'query',
    description:
      'Ask the second brain a question. Returns a natural-language answer grounded in stored chunks.',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'The question.' },
        brainId: { type: 'number', description: 'Optional brain to query.' },
      },
      required: ['message'],
    },
  },
  {
    name: 'list_brains',
    description: "List the wallet's own brains.",
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'ensure_ready',
    description:
      'Run subscribe + FHE permit import once for the wallet. Auto-handled by ingest/query when autoSetup is true.',
    parameters: { type: 'object', properties: {} },
  },
] as const;

/** OpenAI function-calling format. */
export const brainSkillTools = brainSkillToolDefs.map((t) => ({
  type: 'function' as const,
  function: { name: t.name, description: t.description, parameters: t.parameters },
}));

/** Anthropic Claude tool-use format. */
export const brainSkillToolsAnthropic = brainSkillToolDefs.map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: t.parameters,
}));

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export type ToolResult = IngestResult | ChatResponse | Brain[] | { ok: true };

/** Dispatch a normalized `{ name, args }` tool call to a brain handle. */
export async function executeBrainSkillTool(call: ToolCall, brain: BrainSkill): Promise<ToolResult> {
  switch (call.name) {
    case 'ingest': {
      const opts: { brainId?: number; encrypted?: boolean } = {};
      if (typeof call.args.brainId === 'number') opts.brainId = call.args.brainId;
      if (typeof call.args.encrypted === 'boolean') opts.encrypted = call.args.encrypted;
      return brain.ingest(call.args.source as string, opts);
    }
    case 'query': {
      const opts: { brainId?: number | string } = {};
      const id = call.args.brainId;
      if (typeof id === 'number' || typeof id === 'string') opts.brainId = id;
      return brain.query(call.args.message as string, opts);
    }
    case 'list_brains':
      return brain.listMyBrains();
    case 'ensure_ready':
      await brain.ensureReady();
      return { ok: true };
    default:
      throw new Error(`Unknown brain-skill tool: ${call.name}`);
  }
}
