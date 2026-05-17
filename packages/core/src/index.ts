/**
 * brain-skill — one-line agent skill for the fhe-ai-context second brain.
 *
 * Universal (Node 20+, browser, edge), zero-ceremony ingest of any input
 * source into an FHE-encrypted, on-chain knowledge base.
 *
 * Typical agent integration:
 *
 * ```ts
 * import { createBrainSkill } from 'brain-skill';
 * const brain = createBrainSkill({ walletAddress, privateKey });
 * await brain.ingest('https://example.com/post');
 * const { response } = await brain.query('What did I save?');
 * ```
 */
import { RestClient, type Brain, type ChatResponse } from './client.js';
import { resolveConfig, type BrainSkillConfig, type ResolvedBrainSkillConfig } from './config.js';
import { encryptContent, splitKey, toHex } from './encryption.js';
import { ensureReady as runEnsureReady } from './lifecycle.js';
import {
  chunkSource,
  dedupChunks,
  rememberChunks,
  type RagChunk,
  type RagDocument,
} from './rag/index.js';
import { loadSource, type LoadedSource, type SourceInput } from './sources/index.js';

export interface IngestOptions {
  /** Target brain to write into. Defaults to the wallet's first brain ("My Brain", auto-created). */
  brainId?: number;
  /** Encrypt content client-side with AES-256-GCM before upload. Default: `false`. */
  encrypted?: boolean;
}

export interface IngestResult {
  brainId: number;
  chunksUploaded: number;
  chunksDeduped: number;
  source: RagDocument['source'];
}

export interface QueryOptions {
  brainId?: number | string;
}

/** The handle returned by {@link createBrainSkill}. */
export interface BrainSkill {
  readonly config: ResolvedBrainSkillConfig;
  /** Bring the brain into a usable state (auto-handled on first ingest if `autoSetup` is true). */
  ensureReady(): Promise<void>;
  /** Ingest any input source into a brain. */
  ingest(source: SourceInput, options?: IngestOptions): Promise<IngestResult>;
  /** Ask the brain a question. */
  query(message: string, options?: QueryOptions): Promise<ChatResponse>;
  /** List the wallet's own brains. */
  listMyBrains(): Promise<Brain[]>;
}

/** Construct a brain-skill handle. */
export function createBrainSkill(input: BrainSkillConfig = {}): BrainSkill {
  const config = resolveConfig(input);
  const client = new RestClient(config);

  async function ensureReady(): Promise<void> {
    if (config.autoSetup) await runEnsureReady(client);
  }

  async function getOrCreateDefaultBrain(): Promise<number> {
    if (client.state.defaultBrainId !== undefined) return client.state.defaultBrainId;
    const mine = await client.getMyBrains();
    const brain = mine[0] ?? (await client.createBrain('My Brain'));
    client.state.defaultBrainId = brain.id;
    return brain.id;
  }

  async function ingest(source: SourceInput, options: IngestOptions = {}): Promise<IngestResult> {
    await ensureReady();
    const loaded: LoadedSource = await loadSource(source);
    const doc = await chunkSource(loaded);
    const brainId = options.brainId ?? (await getOrCreateDefaultBrain());

    const { keep, skipped } = await dedupChunks(brainId, doc.chunks);
    if (keep.length === 0) {
      return { brainId, chunksUploaded: 0, chunksDeduped: skipped, source: doc.source };
    }

    const content = keep.map((c) => formatChunk(c)).join('\n\n');
    if (options.encrypted) {
      const { encrypted, key } = await encryptContent(content);
      const { high, low } = splitKey(key);
      const { nonce, payload } = toServerForm(encrypted);
      await client.uploadEncrypted(
        payload,
        { keyHigh: toHex(high), keyLow: toHex(low), nonce: toHex(nonce) },
        brainId,
      );
    } else {
      await client.upload(content, brainId);
    }

    await rememberChunks(brainId, keep.map((c) => c.contentHash));
    return { brainId, chunksUploaded: keep.length, chunksDeduped: skipped, source: doc.source };
  }

  async function query(message: string, options: QueryOptions = {}): Promise<ChatResponse> {
    await ensureReady();
    return client.chat(message, options.brainId, 'learn');
  }

  return {
    config,
    ensureReady,
    ingest,
    query,
    listMyBrains: () => client.getMyBrains(),
  };
}

/** Render a chunk to plain text including its heading path for retrieval ergonomics. */
function formatChunk(c: RagChunk): string {
  const head = c.headingPath.length ? `[${c.headingPath.join(' › ')}]\n` : '';
  return `${head}${c.content}`;
}

/**
 * Convert wire format `[IV(12) || tag(16) || ct]` (produced by `encryptContent`)
 * into the form the fhe-ai-context server expects:
 *   - `nonce` field: the 12-byte IV
 *   - `payload` (file body): `[ct || tag]` (server's `aesGcmDecrypt` peels the
 *     trailing 16 bytes as the auth tag).
 */
function toServerForm(wire: Uint8Array): { nonce: Uint8Array; payload: Uint8Array } {
  const iv = wire.slice(0, 12);
  const tag = wire.slice(12, 28);
  const ct = wire.slice(28);
  const payload = new Uint8Array(ct.length + tag.length);
  payload.set(ct, 0);
  payload.set(tag, ct.length);
  return { nonce: iv, payload };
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
  brainSkillTools,
  brainSkillToolsAnthropic,
  brainSkillToolDefs,
  executeBrainSkillTool,
  type ToolCall,
  type ToolResult,
} from './tools.js';
export * from './errors.js';

export const VERSION = '0.1.0';
