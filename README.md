# brain-skill

**One-line agent skill: ingest anything into your blockchain second brain.**

```ts
import { createBrainSkill } from 'brain-skill';
const brain = createBrainSkill();
await brain.ingest('https://example.com/article');
const { response } = await brain.query('What did I save?');
```

That's it. The skill auto-handles the on-chain subscription + FHE permit on first call, detects the source type, chunks the content for RAG, deduplicates against an offline cache, and uploads to your [fhe-ai-context](https://github.com/phamdat721101/privacy-context) second brain on Arbitrum Sepolia.

Universal: works in Node 20+, browsers, and edge runtimes (Cloudflare Workers, Deno) with the same code.

---

## Setup

```bash
npm install brain-skill
```

Then point it at your wallet:

```bash
cat > .env.brain <<EOF
BRAIN_WALLET_ADDRESS=0xYourWalletHere
BRAIN_PRIVATE_KEY=0xYourPrivateKeyHere
EOF
```

Or pass them explicitly: `createBrainSkill({ walletAddress, privateKey })`.

---

## Four ways to use it

### 1. Function API (in any TS/JS code)

```ts
import { createBrainSkill } from 'brain-skill';

const brain = createBrainSkill();        // reads BRAIN_* env vars
await brain.ingest('https://example.com/post');
await brain.ingest('./notes.pdf');
await brain.ingest('a private journal entry', { encrypted: true });
const { response, sources } = await brain.query('What did I read about FHE?');
```

### 2. OpenAI / Anthropic function-calling

```ts
import OpenAI from 'openai';
import { createBrainSkill, brainSkillTools, executeBrainSkillTool } from 'brain-skill';

const openai = new OpenAI();
const brain = createBrainSkill();

const completion = await openai.chat.completions.create({
  model: 'gpt-4o-mini',
  messages,
  tools: brainSkillTools,                  // ready-made tool schemas
});

for (const call of completion.choices[0]!.message.tool_calls ?? []) {
  await executeBrainSkillTool(
    { name: call.function.name, args: JSON.parse(call.function.arguments) },
    brain,
  );
}
```

For Claude, swap `brainSkillTools` for `brainSkillToolsAnthropic`.

### 3. MCP server (Claude Desktop, Cursor, etc.)

```bash
npx -y @brain-skill/mcp
```

Or add it to your MCP client's config:

```json
{
  "mcpServers": {
    "brain-skill": {
      "command": "npx",
      "args": ["-y", "@brain-skill/mcp"],
      "env": {
        "BRAIN_WALLET_ADDRESS": "0xYourWallet",
        "BRAIN_PRIVATE_KEY": "0xYourKey"
      }
    }
  }
}
```

### 4. CLI

```bash
npx brain-skill init                                    # write .env.brain
npx brain-skill ingest https://example.com/article
npx brain-skill query "What did I save about FHE?"
npx brain-skill mcp                                     # run the MCP server
npx brain-skill add --target claude-code                # scaffold a skill into your agent
```

`brain-skill add` targets: `claude-code`, `cursor`, `openai`, `generic`.

---

## What it ingests

| Source                              | Detection                              |
| ----------------------------------- | -------------------------------------- |
| URLs                                | `https?://…`                           |
| Raw HTML strings                    | leading `<html>`, `<body>`, `<p>` etc. |
| Local file paths (Node)             | existing path on disk                  |
| Plain text                          | anything else                          |
| `Uint8Array` / `Blob` / `File`      | passed directly                        |
| PDFs (`*.pdf`)                      | via `pdf-parse`                        |
| YouTube videos                      | via `youtube-transcript`               |
| Sitemaps (`*sitemap*.xml`)          | inline XML parser                      |
| Images (`*.png`, `*.jpg`, …)        | via `tesseract.js` (optional peer dep) |

Auto-detected; you don't need to tell it which loader to use.

---

## How it works

```
ingest(source)
  ├─ ensureReady()          subscribe + import FHE permit (idempotent, once per process)
  ├─ loadSource(input)      detect → fetch/read/decode → normalized text + metadata
  ├─ chunkSource(loaded)    recursive heading-aware chunker → RagChunk[] with SHA-256 hashes
  ├─ dedupChunks(brainId)   filter against ~/.brain-skill/cache.json (or localStorage)
  ├─ upload  | uploadEncrypted     plaintext (default) or AES-256-GCM with FHE-bound key halves
  └─ rememberChunks         persist hashes so next ingest of the same source is a no-op
```

Encryption uses the Web Crypto API (`crypto.subtle`) so the same code runs in Node, the browser, and edge runtimes. The 32-byte AES key is split into two 16-byte halves and stored on Arbitrum Sepolia in `BrainKeyVault` as FHE-encrypted `euint128` values.

---

## API reference

```ts
createBrainSkill(config?: BrainSkillConfig): BrainSkill

interface BrainSkill {
  config: ResolvedBrainSkillConfig;
  ingest(source: SourceInput, options?: IngestOptions): Promise<IngestResult>;
  query(message: string, options?: QueryOptions):       Promise<ChatResponse>;
  ensureReady(): Promise<void>;
  listMyBrains(): Promise<Brain[]>;
}

type SourceInput = string | URL | Uint8Array | Blob;

interface IngestOptions { brainId?: number; encrypted?: boolean }
interface IngestResult  { brainId: number; chunksUploaded: number; chunksDeduped: number; source: {…} }
```

Tool exports for LLM integration:

```ts
brainSkillTools           // OpenAI format
brainSkillToolsAnthropic  // Claude format
brainSkillToolDefs        // raw {name, description, parameters} (MCP-friendly)
executeBrainSkillTool({ name, args }, brain): Promise<…>
```

---

## Configuration

Every option is read from a `BRAIN_*` env var (lowest precedence) or passed to `createBrainSkill({…})` (highest):

| Field            | Env var                   | Default                              |
| ---------------- | ------------------------- | ------------------------------------ |
| `apiUrl`         | `BRAIN_API_URL`           | `https://13-229-63-192.sslip.io`     |
| `chain`          | `BRAIN_CHAIN`             | `arbitrum-sepolia`                   |
| `walletAddress`  | `BRAIN_WALLET_ADDRESS`    | _(required)_                         |
| `privateKey`     | `BRAIN_PRIVATE_KEY`       | _(optional)_                         |
| `autoSetup`      | —                         | `true`                               |

---

## Monorepo

```
packages/
├── core/         brain-skill          — universal library (this is what you import)
├── mcp-server/   @brain-skill/mcp     — MCP stdio server
└── cli/          @brain-skill/cli     — `brain-skill` binary (init/ingest/query/mcp/add)
```

```bash
npm install
npm run build
npm test
```

---

## License

MIT
