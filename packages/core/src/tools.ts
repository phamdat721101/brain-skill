/**
 * Tool schemas + normalized dispatcher for plugging brain-skill into LLM
 * function-calling APIs. v0.3 exposes two tools: `ingest` and `list_sources`.
 */
import type { BrainSkill, IngestResult } from './index.js';
import type { IngestedSource } from './output.js';

interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const brainSkillToolDefs: readonly ToolDef[] = [
  {
    name: 'ingest',
    description:
      'Ingest content from any source (URL, file path, raw text, HTML, PDF, YouTube, sitemap, image) into the local knowledge folder. Writes markdown files at <outputDir>/<slug>/ and returns the file paths.',
    parameters: {
      type: 'object',
      properties: {
        source: {
          type: 'string',
          description: 'URL, local file path, raw text, or HTML to ingest.',
        },
        outputDir: {
          type: 'string',
          description: 'Override the output directory. Default: ./knowledge',
        },
      },
      required: ['source'],
    },
  },
  {
    name: 'list_sources',
    description: 'List sources previously ingested into the knowledge folder, newest first.',
    parameters: {
      type: 'object',
      properties: {
        outputDir: {
          type: 'string',
          description: 'Override the output directory. Default: ./knowledge',
        },
      },
    },
  },
] as const;

export const brainSkillTools = brainSkillToolDefs.map((t) => ({
  type: 'function' as const,
  function: { name: t.name, description: t.description, parameters: t.parameters },
}));

export const brainSkillToolsAnthropic = brainSkillToolDefs.map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: t.parameters,
}));

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export type ToolResult = IngestResult | IngestedSource[];

export async function executeBrainSkillTool(call: ToolCall, brain: BrainSkill): Promise<ToolResult> {
  switch (call.name) {
    case 'ingest': {
      const opts: { outputDir?: string } = {};
      if (typeof call.args.outputDir === 'string') opts.outputDir = call.args.outputDir;
      return brain.ingest(call.args.source as string, opts);
    }
    case 'list_sources':
      return brain.list(typeof call.args.outputDir === 'string' ? call.args.outputDir : undefined);
    default:
      throw new Error(`Unknown brain-skill tool: ${call.name}`);
  }
}
