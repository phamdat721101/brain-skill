---
name: brain-skill
description: Ingest sources (URLs, files, PDFs, YouTube, sitemaps, images) into a local markdown knowledge folder, then read those files via your filesystem tools. Use when the user wants to save anything for later recall, or ask a question grounded in their saved knowledge.
---

# brain-skill

Save anything to a local knowledge folder. Then read the resulting markdown files with your built-in `Read` / `Glob` / `Grep` tools — no MCP server, no API keys, no cloud.

## When to use

- The user says "save this", "remember this", "ingest this URL/file/PDF", "add to my knowledge", or names a source they want indexed.
- The user asks a question that should be grounded in previously-saved content ("what did I save about X?", "from my notes…").

## How to ingest

Run via shell:

```bash
~/.brain-skill/bin/brain-skill ingest <source>
```

Where `<source>` is any URL, local file path, raw text, or HTML. The command writes markdown files into `./knowledge/<slug>/` (override with `--out <dir>` or `BRAIN_OUTPUT_DIR`) and prints the resulting paths.

## How to recall

Use your filesystem tools. The knowledge folder is laid out like:

```
./knowledge/
├── INDEX.md                              top-level table of all sources
└── 2026-05-17-example-com-post/          per-source subdirectory
    ├── README.md                         per-source metadata + chunk links
    ├── chunk-001.md                      per-chunk content with YAML frontmatter
    └── chunk-002.md
```

Concrete actions:

- `Read('./knowledge/INDEX.md')` — see all ingested sources at a glance
- `Glob('./knowledge/*/README.md')` — list source summaries
- `Grep('FHE', './knowledge/')` — find chunks mentioning FHE
- `Read('./knowledge/<slug>/chunk-003.md')` — open a specific chunk

Each `chunk-NNN.md` carries YAML frontmatter (`source`, `chunk`, `total_chunks`, `heading_path`, `content_hash`, `ingested_at`) so you can reason about provenance without re-fetching the source.

## Source types

URLs, raw HTML, local file paths, plain text, `Uint8Array`/`Blob`, PDFs (`*.pdf`), YouTube videos, sitemaps (`*sitemap*.xml`), images (`*.png`/`*.jpg`, optional `tesseract.js`).

## Configuration

| Variable             | Default        | Description                       |
| -------------------- | -------------- | --------------------------------- |
| `BRAIN_OUTPUT_DIR`   | `./knowledge`  | Where to write markdown files     |

## Example prompts

- "Save https://blog.cloudflare.com/post-name to my knowledge."
- "Ingest ~/papers/fhe.pdf."
- "What did I save about FHE?" → use `Grep('FHE', './knowledge/')`
- "List my ingested sources." → use `Read('./knowledge/INDEX.md')` or run `~/.brain-skill/bin/brain-skill list`
