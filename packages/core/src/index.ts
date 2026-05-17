/**
 * brain-skill — local-first knowledge generator.
 *
 * Ingest any source (URL, file, raw text, PDF, YouTube, sitemap, image)
 * into a tree of markdown files under `./knowledge/<slug>/`. AI coding agents
 * (Claude Code, Cursor, Gemini CLI, Codex CLI, OpenCode, Kiro, Hermes,
 * Factory Droid, …) read those files via their built-in `Read`/`Grep`/`Glob`
 * tools — no MCP server required.
 *
 * ```ts
 * import { createBrainSkill } from 'brain-skill';
 * const brain = createBrainSkill();
 * await brain.ingest('https://example.com/post');
 * const sources = await brain.list();
 * ```
 *
 * The cloud-sync code (`RestClient`, `ensureReady`, `encryptContent`) stays
 * exported but dormant — set `BRAIN_API_URL` + `BRAIN_WALLET_ADDRESS` to
 * re-activate in a future release.
 */
import { resolveConfig, type BrainSkillConfig, type ResolvedBrainSkillConfig } from './config.js';
import { chunkSource } from './rag/index.js';
import {
  listSources,
  writeKnowledgeFiles,
  type IngestedSource,
  type WriteResult,
} from './output.js';
import { loadSource, type SourceInput } from './sources/index.js';
import type { RagDocument } from './rag/index.js';

export interface IngestOptions {
  /** Override the output directory for this call. */
  outputDir?: string;
}

export interface IngestResult extends WriteResult {
  chunksWritten: number;
  source: RagDocument['source'];
}

export interface BrainSkill {
  readonly config: ResolvedBrainSkillConfig;
  /** Ingest a source into the local knowledge folder. */
  ingest(source: SourceInput, options?: IngestOptions): Promise<IngestResult>;
  /** List previously ingested sources. */
  list(outputDir?: string): Promise<IngestedSource[]>;
}

export function createBrainSkill(input: BrainSkillConfig = {}): BrainSkill {
  const config = resolveConfig(input);

  return {
    config,
    async ingest(source, options = {}) {
      const outputDir = options.outputDir ?? config.outputDir;
      const loaded = await loadSource(source);
      const doc = await chunkSource(loaded);
      const result = await writeKnowledgeFiles(doc, outputDir);
      return {
        ...result,
        chunksWritten: doc.totalChunks,
        source: doc.source,
      };
    },
    list(outputDir) {
      return listSources(outputDir ?? config.outputDir);
    },
  };
}

// ──────────────────────────── re-exports ────────────────────────────
export { resolveConfig, type BrainSkillConfig, type ResolvedBrainSkillConfig } from './config.js';
export {
  RestClient,
  type Brain,
  type ChatResponse,
  type PermitStatus,
  type RestClientState,
  type SubscribeResult,
  type UploadResult,
} from './client.js';
export { ensureReady } from './lifecycle.js';
export {
  encryptContent,
  decryptContent,
  splitKey,
  joinKey,
  toHex,
} from './encryption.js';
export {
  loadSource,
  type LoadedSource,
  type SourceInput,
} from './sources/index.js';
export {
  chunkSource,
  dedupChunks,
  rememberChunks,
  type ChunkOptions,
  type RagChunk,
  type RagDocument,
} from './rag/index.js';
export {
  listSources,
  writeKnowledgeFiles,
  renderChunkMarkdown,
  renderSourceReadme,
  renderTopIndex,
  sourceSlug,
  type IngestedSource,
  type WriteResult,
} from './output.js';
export {
  brainSkillTools,
  brainSkillToolsAnthropic,
  brainSkillToolDefs,
  executeBrainSkillTool,
  type ToolCall,
  type ToolResult,
} from './tools.js';
export * from './errors.js';

export const VERSION = '0.3.0';
