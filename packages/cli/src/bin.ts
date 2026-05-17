#!/usr/bin/env node
/**
 * brain-skill — CLI entry.
 *
 *   brain-skill init                   write a `.env.brain` template
 *   brain-skill ingest <source> [-b N] [-e]
 *   brain-skill query "<question>" [-b N]
 *   brain-skill mcp                    run the MCP server (stdio)
 *   brain-skill add [-t target]        scaffold integration files
 */
import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Command } from 'commander';
import { createBrainSkill } from 'brain-skill';

const program = new Command();
program
  .name('brain-skill')
  .description('One-line agent skill: ingest any source into your fhe-ai-context second brain.')
  .version('0.1.0');

// ──────────────────────────── init ────────────────────────────
program
  .command('init')
  .description('Write a .env.brain template into the current directory.')
  .action(async () => {
    await writeIfMissing('.env.brain', ENV_TEMPLATE);
  });

// ──────────────────────────── ingest ────────────────────────────
program
  .command('ingest <source>')
  .description('Ingest a URL, file path, raw text, or HTML into your default brain.')
  .option('-b, --brain-id <id>', 'Target brain ID', (v) => Number.parseInt(v, 10))
  .option('-e, --encrypted', 'Encrypt content client-side before upload')
  .action(async (source: string, options: { brainId?: number; encrypted?: boolean }) => {
    const brain = createBrainSkill();
    const opts: { brainId?: number; encrypted?: boolean } = {};
    if (typeof options.brainId === 'number' && !Number.isNaN(options.brainId)) {
      opts.brainId = options.brainId;
    }
    if (options.encrypted) opts.encrypted = true;
    const result = await brain.ingest(source, opts);
    console.log(JSON.stringify(result, null, 2));
  });

// ──────────────────────────── query ────────────────────────────
program
  .command('query <message>')
  .description('Ask your second brain a question.')
  .option('-b, --brain-id <id>', 'Target brain ID', (v) => Number.parseInt(v, 10))
  .action(async (message: string, options: { brainId?: number }) => {
    const brain = createBrainSkill();
    const opts: { brainId?: number } = {};
    if (typeof options.brainId === 'number' && !Number.isNaN(options.brainId)) {
      opts.brainId = options.brainId;
    }
    const result = await brain.query(message, opts);
    console.log(result.response);
    if (result.sources?.length) console.error(`Sources: ${result.sources.join(', ')}`);
  });

// ──────────────────────────── mcp ────────────────────────────
program
  .command('mcp')
  .description('Run the brain-skill MCP server over stdio.')
  .action(async () => {
    // The MCP package's main runs on import (top-level main()).
    await import('@brain-skill/mcp');
  });

// ──────────────────────────── add ────────────────────────────
program
  .command('add')
  .description('Scaffold brain-skill integration files into your project.')
  .option('-t, --target <target>', `claude-code | cursor | openai | generic`, 'generic')
  .option('-f, --force', 'Overwrite existing files')
  .action(async (options: { target: string; force?: boolean }) => {
    const files = TEMPLATES[options.target as keyof typeof TEMPLATES];
    if (!files) {
      console.error(
        `Unknown target: ${options.target}. Choose: ${Object.keys(TEMPLATES).join(' | ')}`,
      );
      process.exit(1);
    }
    for (const [path, content] of Object.entries(files)) {
      await writeIfMissing(path, content, options.force ?? false);
    }
  });

await program.parseAsync(process.argv).catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});

// ──────────────────────────── helpers ────────────────────────────

async function writeIfMissing(path: string, content: string, force = false): Promise<void> {
  if (!force) {
    try {
      await access(path);
      console.log(`skip  ${path} (exists; use --force to overwrite)`);
      return;
    } catch {
      /* file doesn't exist — fall through to write */
    }
  }
  await mkdir(dirname(path) || '.', { recursive: true });
  await writeFile(path, content, 'utf8');
  console.log(`wrote ${path}`);
}

// ──────────────────────────── templates ────────────────────────────

const ENV_TEMPLATE = `# brain-skill configuration
BRAIN_API_URL=https://13-229-63-192.sslip.io
BRAIN_CHAIN=arbitrum-sepolia
BRAIN_WALLET_ADDRESS=0xYourWalletHere
BRAIN_PRIVATE_KEY=0xYourPrivateKeyHere
`;

const SKILL_MD = `---
name: brain-skill
description: Ingest URLs, files, text, PDFs, YouTube, sitemaps, or images into your fhe-ai-context blockchain second brain and query it.
---

# brain-skill

Save anything to your second brain and ask questions about it later.

## Setup

\`\`\`bash
npm install brain-skill
cp .env.brain.example .env.brain   # then fill in your wallet
\`\`\`

## Use

\`\`\`ts
import { createBrainSkill } from 'brain-skill';
const brain = createBrainSkill();
await brain.ingest('https://example.com/article');
const { response } = await brain.query('What did I save?');
\`\`\`
`;

const CURSOR_MCP_JSON = `{
  "mcpServers": {
    "brain-skill": {
      "command": "npx",
      "args": ["-y", "@brain-skill/mcp"],
      "env": {
        "BRAIN_WALLET_ADDRESS": "0xYourWalletHere",
        "BRAIN_PRIVATE_KEY": "0xYourPrivateKeyHere"
      }
    }
  }
}
`;

const OPENAI_EXAMPLE = `import OpenAI from 'openai';
import { brainSkillTools, createBrainSkill, executeBrainSkillTool } from 'brain-skill';

const openai = new OpenAI();
const brain = createBrainSkill();

const completion = await openai.chat.completions.create({
  model: 'gpt-4o-mini',
  messages: [{ role: 'user', content: process.argv[2] ?? 'list my brains' }],
  tools: brainSkillTools,
});

const msg = completion.choices[0]!.message;
for (const call of msg.tool_calls ?? []) {
  const result = await executeBrainSkillTool(
    { name: call.function.name, args: JSON.parse(call.function.arguments) },
    brain,
  );
  console.log(call.function.name, '→', result);
}
if (!msg.tool_calls) console.log(msg.content);
`;

const GENERIC_TS = `import { createBrainSkill } from 'brain-skill';
export const brain = createBrainSkill();

// Example:
// await brain.ingest('https://example.com/article');
// const { response } = await brain.query('What did I save?');
`;

const TEMPLATES = {
  'claude-code': {
    'SKILL.md': SKILL_MD,
    '.env.brain.example': ENV_TEMPLATE,
  },
  cursor: {
    '.cursor/mcp.json': CURSOR_MCP_JSON,
  },
  openai: {
    'brain-skill-example.ts': OPENAI_EXAMPLE,
    '.env.brain.example': ENV_TEMPLATE,
  },
  generic: {
    'brain-skill.ts': GENERIC_TS,
    '.env.brain.example': ENV_TEMPLATE,
  },
} as const;
