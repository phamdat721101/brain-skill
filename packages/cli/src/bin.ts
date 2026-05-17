#!/usr/bin/env node
/**
 * brain-skill CLI (v0.3 — local-first markdown output).
 *
 *   brain-skill init              write a `.env.brain` template
 *   brain-skill ingest <source>   write markdown files to ./knowledge/<slug>/
 *   brain-skill list              list ingested sources
 */
import { access, writeFile } from 'node:fs/promises';
import { Command } from 'commander';
import { createBrainSkill } from 'brain-skill';

const program = new Command();
program
  .name('brain-skill')
  .description('Ingest sources into a local markdown knowledge folder.')
  .version('0.3.0');

// ──────── init ────────
program
  .command('init')
  .description('Write a .env.brain template into the current directory.')
  .action(async () => {
    const path = '.env.brain';
    try {
      await access(path);
      console.log(`skip  ${path} (exists)`);
      return;
    } catch {
      /* fall through */
    }
    await writeFile(path, ENV_TEMPLATE, 'utf8');
    console.log(`wrote ${path}`);
  });

// ──────── ingest ────────
program
  .command('ingest <source>')
  .description('Ingest a URL, file path, raw text, or HTML into the local knowledge folder.')
  .option('-o, --out <dir>', 'Output directory (default: ./knowledge or $BRAIN_OUTPUT_DIR)')
  .action(async (source: string, options: { out?: string }) => {
    const brain = createBrainSkill();
    const result = await brain.ingest(source, options.out ? { outputDir: options.out } : {});
    console.log(`✓ ingested ${result.source.type} → ${result.dir}`);
    console.log(`  chunks: ${result.chunksWritten}`);
    for (const f of result.files) console.log(`  ${f}`);
  });

// ──────── list ────────
program
  .command('list')
  .description('List sources previously ingested into the knowledge folder.')
  .option('-o, --out <dir>', 'Output directory (default: ./knowledge or $BRAIN_OUTPUT_DIR)')
  .action(async (options: { out?: string }) => {
    const brain = createBrainSkill();
    const sources = await brain.list(options.out);
    if (sources.length === 0) {
      console.log('No sources ingested yet.');
      return;
    }
    for (const s of sources) {
      const date = s.ingestedAt.slice(0, 10);
      console.log(`${date}  ${s.type.padEnd(8)} ${s.title ?? s.source}`);
    }
  });

await program.parseAsync(process.argv).catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});

const ENV_TEMPLATE = `# brain-skill v0.3 — local-first
BRAIN_OUTPUT_DIR=./knowledge

# Optional cloud sync (dormant in v0.3 — uncomment + fill to use)
# BRAIN_API_URL=https://13-229-63-192.sslip.io
# BRAIN_WALLET_ADDRESS=0xYourWalletHere
# BRAIN_PRIVATE_KEY=0xYourPrivateKeyHere
`;
