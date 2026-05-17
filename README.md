# brain-skill

**Ingest anything into a local markdown knowledge folder. Your AI agent reads from there.**

URL? File? PDF? YouTube transcript? Sitemap? OCR'd screenshot? Pipe it through `brain-skill ingest` and you get a tidy tree of markdown files under `./knowledge/`. Claude Code, Cursor, Gemini CLI, Codex CLI, OpenCode, Kiro, Hermes, and Factory Droid all read those files via their built-in `Read` / `Glob` / `Grep` tools — no MCP server, no API keys, no cloud.

```ts
import { createBrainSkill } from 'brain-skill';
const brain = createBrainSkill();
await brain.ingest('https://example.com/post');
const sources = await brain.list();
```

---

## Install — 30 seconds

```bash
git clone https://github.com/phamdat721101/brain-skill.git ~/.brain-skill
cd ~/.brain-skill && ./setup
```

`./setup` auto-detects which AI agents you have installed and drops a `SKILL.md` into each. The first run takes ~60s (`npm install` + build); subsequent runs are instant.

That's it. No wallet, no env vars required. Restart your AI agent and ask it: _"save https://example.com to my knowledge"_ or _"what did I save about X?"_.

### Alternative: npx-from-GitHub

```bash
npx github:phamdat721101/brain-skill setup
```

`npx` clones into its temp cache; setup detects this and bootstraps a stable clone at `~/.brain-skill`.

---

## What gets installed where

| Agent           | Skill file                                            |
| --------------- | ----------------------------------------------------- |
| Claude Code     | `~/.claude/skills/brain-skill/SKILL.md`               |
| Cursor          | `~/.cursor/skills/brain-skill/SKILL.md`               |
| Gemini CLI      | `~/.gemini/extensions/brain-skill/{gemini-extension.json, GEMINI.md}` |
| Codex CLI       | `~/.codex/skills/brain-skill/SKILL.md`                |
| OpenCode        | `~/.config/opencode/skills/brain-skill/SKILL.md`      |
| Kiro            | `~/.kiro/skills/brain-skill/SKILL.md`                 |
| Hermes          | `~/.hermes/skills/brain-skill/SKILL.md`               |
| Factory Droid   | `~/.factory/skills/brain-skill/SKILL.md`              |

`SKILL.md` is symlinked from `templates/SKILL.md` in the repo, so `git pull` propagates updates automatically. Setup also creates a `~/.brain-skill/bin/brain-skill` shell wrapper that the skill instructs agents to invoke.

---

## What gets ingested where

```
./knowledge/                              ← outputDir (configurable)
├── INDEX.md                              top-level table of all sources
└── 2026-05-17-example-com-post/          per-source slug: <date>-<title-or-host>
    ├── README.md                         per-source frontmatter + chunk links
    ├── chunk-001.md                      per-chunk file, YAML frontmatter + body
    ├── chunk-002.md
    └── chunk-003.md
```

Each `chunk-NNN.md` carries provenance (`source`, `chunk`, `total_chunks`, `heading_path`, `content_hash`, `ingested_at`) so your agent can reason about where a passage came from without re-fetching.

The output dir is configurable via `BRAIN_OUTPUT_DIR=…`, the `--out <dir>` CLI flag, or `createBrainSkill({ outputDir })`.

---

## CLI

```bash
~/.brain-skill/bin/brain-skill ingest <source>      # ingest URL/file/text/pdf/youtube/sitemap/image
~/.brain-skill/bin/brain-skill list                  # list ingested sources
~/.brain-skill/bin/brain-skill init                  # write a .env.brain template

~/.brain-skill/bin/brain-skill ingest <source> --out /path/to/dir
```

Add `~/.brain-skill/bin` to your `PATH` if you want the shorter `brain-skill ingest …`.

---

## Targeting a single agent

```bash
./setup --host claude-code        # one agent
./setup --all                     # every supported agent (whether detected or not)
./setup --dry-run                 # show what would happen, change nothing
```

---

## Update

```bash
cd ~/.brain-skill && git pull && ./setup
```

---

## Uninstall

```bash
cd ~/.brain-skill && ./setup --uninstall
```

Removes `brain-skill/SKILL.md` (or `gemini-extension.json` + `GEMINI.md` for Gemini) from every agent's skills dir. The `./knowledge/` folders you created stay where they are.

---

## How agents use it (typical conversation)

1. **You ask** the agent _"save https://blog.cloudflare.com/something to my knowledge"_.
2. **The agent runs** `~/.brain-skill/bin/brain-skill ingest https://blog.cloudflare.com/something` via its Bash tool.
3. **brain-skill writes** `./knowledge/2026-05-17-blog-cloudflare-something/{README.md, chunk-001.md, …}` and prints the file paths.
4. **Later, you ask** _"what did I save about Cloudflare?"_.
5. **The agent runs** `Grep('Cloudflare', './knowledge/')` (or reads `./knowledge/INDEX.md`), finds the relevant chunks, opens them with its `Read` tool, and answers grounded in your saved content.

No MCP server. No special SDKs. Just shell + filesystem.

---

## Direct API (for embedding into your own code)

If you want brain-skill inside a Node script (rather than as a skill in an existing agent host), import it from the local clone:

```ts
// Add to your project's package.json (no npm publish needed):
//   "dependencies": { "brain-skill": "file:/Users/you/.brain-skill/packages/core" }

import { createBrainSkill } from 'brain-skill';
const brain = createBrainSkill({ outputDir: './my-knowledge' });
const result = await brain.ingest('https://example.com/post');
console.log(result.dir, result.files);
```

For OpenAI / Anthropic function-calling agents:

```ts
import { brainSkillTools, executeBrainSkillTool, createBrainSkill } from 'brain-skill';

const brain = createBrainSkill();
const completion = await openai.chat.completions.create({
  model: 'gpt-4o-mini',
  messages,
  tools: brainSkillTools,                    // 2 tools: ingest, list_sources
});

for (const call of completion.choices[0]!.message.tool_calls ?? []) {
  await executeBrainSkillTool(
    { name: call.function.name, args: JSON.parse(call.function.arguments) },
    brain,
  );
}
```

For Claude, swap `brainSkillTools` for `brainSkillToolsAnthropic`.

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
  ├─ loadSource(input)       detect → fetch/read/decode → normalized text + metadata
  ├─ chunkSource(loaded)     recursive heading-aware chunker → RagChunk[] with SHA-256 hashes
  └─ writeKnowledgeFiles     <outputDir>/<slug>/{README.md, chunk-NNN.md} + regenerated INDEX.md
```

The chunker walks markdown headings → paragraphs → sentences and emits chunks with token-budget windows (~1500 chars target, 2000 hard max), preserving heading-path metadata for retrieval ergonomics.

---

## Configuration

| Field            | Env var                   | Default          |
| ---------------- | ------------------------- | ---------------- |
| `outputDir`      | `BRAIN_OUTPUT_DIR`        | `./knowledge`    |

The cloud-sync configuration (`apiUrl`, `walletAddress`, `privateKey`) is dormant in v0.3 — the corresponding code (`RestClient`, `ensureReady`, etc.) is still exported so a future opt-in flag can re-activate it. v0.3 is local-first by design.

---

## Repo layout

```
brain-skill/
├── setup                      bash entry — auto-detect agents, install
├── scripts/setup.mjs          installer orchestrator
├── templates/SKILL.md         canonical skill manifest (symlinked into agents)
├── packages/
│   ├── core/                  brain-skill         — universal library
│   └── cli/                   @brain-skill/cli    — `brain-skill` CLI
└── README.md
```

```bash
npm install
npm run build
npm test
```

---

## License

MIT
