#!/usr/bin/env node
/**
 * brain-skill setup — gstack-style installer (v0.3, file-output).
 *
 * Detects installed AI coding agents, builds brain-skill on first run, and
 * symlinks `templates/SKILL.md` into each agent's known skills directory.
 * Also creates a `<repo>/bin/brain-skill` shell wrapper so agents can
 * invoke the CLI by a short stable path.
 *
 * No MCP wiring in v0.3 — the skill instructs agents to use their built-in
 * filesystem tools to read the markdown output.
 *
 * Pure ES Node (no build step needed).
 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOME = homedir();
const STABLE = join(HOME, '.brain-skill');
const REPO_GIT = 'https://github.com/phamdat721101/brain-skill.git';

const c = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  ok: (s) => `\x1b[32m${s}\x1b[0m`,
  warn: (s) => `\x1b[33m${s}\x1b[0m`,
  err: (s) => `\x1b[31m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

// ──────────────────────────── per-agent conventions ────────────────────────────
//
// v0.3 drops claude-desktop (no skill convention without MCP). All remaining
// agents read SKILL.md (or GEMINI.md for Gemini) as static context.

const HOSTS = {
  'claude-code': {
    detect: join(HOME, '.claude'),
    skillDir: join(HOME, '.claude', 'skills', 'brain-skill'),
  },
  cursor: {
    detect: join(HOME, '.cursor'),
    skillDir: join(HOME, '.cursor', 'skills', 'brain-skill'),
  },
  gemini: {
    detect: join(HOME, '.gemini'),
    skillDir: join(HOME, '.gemini', 'extensions', 'brain-skill'),
    extension: true,
  },
  codex: {
    detect: join(HOME, '.codex'),
    skillDir: join(HOME, '.codex', 'skills', 'brain-skill'),
  },
  opencode: {
    detect: join(HOME, '.config', 'opencode'),
    skillDir: join(HOME, '.config', 'opencode', 'skills', 'brain-skill'),
  },
  kiro: {
    detect: join(HOME, '.kiro'),
    skillDir: join(HOME, '.kiro', 'skills', 'brain-skill'),
  },
  hermes: {
    detect: join(HOME, '.hermes'),
    skillDir: join(HOME, '.hermes', 'skills', 'brain-skill'),
  },
  factory: {
    detect: join(HOME, '.factory'),
    skillDir: join(HOME, '.factory', 'skills', 'brain-skill'),
  },
};

// ──────────────────────────── helpers ────────────────────────────

const SKILL_TEMPLATE = join(REPO, 'templates', 'SKILL.md');
const CLI_BIN = join(REPO, 'packages', 'cli', 'dist', 'bin.js');

function symlinkOrCopy(target, link) {
  try {
    if (existsSync(link) || lstatSync(link).isSymbolicLink()) unlinkSync(link);
  } catch {
    /* ENOENT is fine */
  }
  try {
    symlinkSync(target, link);
  } catch {
    writeFileSync(link, readFileSync(target, 'utf8'));
  }
}

function writeJson(path, obj) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(obj, null, 2)}\n`);
}

// ──────────────────────────── lifecycle ────────────────────────────

function maybeRehome() {
  if (!REPO.includes('_npx') && !REPO.includes('npm-cache')) return;
  console.log(c.dim('npx run detected — bootstrapping stable clone at ~/.brain-skill'));
  if (existsSync(STABLE)) {
    spawnSync('git', ['-C', STABLE, 'pull', '--ff-only'], { stdio: 'inherit' });
  } else {
    spawnSync('git', ['clone', '--depth', '1', REPO_GIT, STABLE], { stdio: 'inherit' });
  }
  const child = spawnSync(join(STABLE, 'setup'), process.argv.slice(2), { stdio: 'inherit' });
  process.exit(child.status ?? 0);
}

function ensureBuilt(rebuild) {
  if (!rebuild && existsSync(CLI_BIN)) {
    console.log(c.dim(`build: skipped (${CLI_BIN} exists; pass --rebuild to force)`));
    return;
  }
  console.log('build: installing deps…');
  let r = spawnSync('npm', ['install'], { cwd: REPO, stdio: 'inherit' });
  if (r.status !== 0) throw new Error('npm install failed');
  console.log('build: compiling…');
  r = spawnSync('npm', ['run', 'build'], { cwd: REPO, stdio: 'inherit' });
  if (r.status !== 0) throw new Error('npm run build failed');
}

function ensureWrapper() {
  const binDir = join(REPO, 'bin');
  const wrapper = join(binDir, 'brain-skill');
  mkdirSync(binDir, { recursive: true });
  const content = `#!/usr/bin/env sh\nexec node "$(cd "$(dirname "$0")" && pwd)/../packages/cli/dist/bin.js" "$@"\n`;
  writeFileSync(wrapper, content);
  chmodSync(wrapper, 0o755);
  console.log(c.dim(`wrapper: ${wrapper}`));
}

function ensureStableSymlink() {
  if (existsSync(STABLE) || REPO === STABLE) return;
  try {
    symlinkSync(REPO, STABLE);
    console.log(c.dim(`linked: ${STABLE} → ${REPO}`));
  } catch (e) {
    console.log(c.warn(`note: could not create ${STABLE} symlink (${e.message}). ` +
      `Agents using ~/.brain-skill in SKILL.md may need the absolute path: ${REPO}`));
  }
}

function detectHosts() {
  return Object.entries(HOSTS).filter(([, cfg]) => existsSync(cfg.detect)).map(([n]) => n);
}

// ──────────────────────────── install / uninstall ────────────────────────────

function installHost(name, dryRun) {
  const cfg = HOSTS[name];
  if (!cfg) throw new Error(`unknown host: ${name}`);
  console.log(c.ok(`▶ ${name}`));
  const log = (s) => console.log(`  ${s}`);

  if (!dryRun) mkdirSync(cfg.skillDir, { recursive: true });
  if (cfg.extension) {
    const ext = join(cfg.skillDir, 'gemini-extension.json');
    const ctx = join(cfg.skillDir, 'GEMINI.md');
    if (!dryRun) {
      writeJson(ext, { name: 'brain-skill', version: '0.3.0', contextFileName: 'GEMINI.md' });
      symlinkOrCopy(SKILL_TEMPLATE, ctx);
    }
    log(`gemini-extension.json → ${ext}`);
    log(`GEMINI.md             → ${ctx}`);
  } else {
    const dest = join(cfg.skillDir, 'SKILL.md');
    if (!dryRun) symlinkOrCopy(SKILL_TEMPLATE, dest);
    log(`SKILL.md              → ${dest}`);
  }
}

function uninstallHost(name, dryRun) {
  const cfg = HOSTS[name];
  if (!cfg) throw new Error(`unknown host: ${name}`);
  console.log(c.warn(`▶ ${name} (uninstall)`));
  const log = (s) => console.log(`  ${s}`);
  const files = cfg.extension ? ['gemini-extension.json', 'GEMINI.md'] : ['SKILL.md'];
  for (const f of files) {
    const p = join(cfg.skillDir, f);
    let exists = false;
    try { exists = existsSync(p) || lstatSync(p).isSymbolicLink(); } catch { /* ignore */ }
    if (exists) {
      if (!dryRun) unlinkSync(p);
      log(`removed ${p}`);
    }
  }
}

// ──────────────────────────── CLI ────────────────────────────

function parseArgs(argv) {
  const args = { hosts: [], all: false, uninstall: false, dryRun: false, rebuild: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--host') args.hosts.push(argv[++i]);
    else if (a === '--all') args.all = true;
    else if (a === '--uninstall') args.uninstall = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--rebuild') args.rebuild = true;
    else if (a === '--help' || a === '-h') { printHelp(); process.exit(0); }
    else { console.error(c.err(`unknown flag: ${a}`)); printHelp(); process.exit(2); }
  }
  return args;
}

function printHelp() {
  console.log(`brain-skill setup — gstack-style installer (v0.3)

Usage: ./setup [options]

  --host <name>     Install for specific agent (repeatable). Default: auto-detect.
                    Names: ${Object.keys(HOSTS).join(' | ')}
  --all             Install for every supported agent.
  --uninstall       Remove brain-skill from selected agents.
  --dry-run         Show what would happen, make no changes.
  --rebuild         Force rebuild of packages/* even if dist/ exists.
  -h, --help        This help.
`);
}

function main() {
  const args = parseArgs(process.argv);
  maybeRehome();

  const targets = args.hosts.length > 0
    ? args.hosts
    : args.all
      ? Object.keys(HOSTS)
      : detectHosts();

  if (targets.length === 0) {
    console.log(c.warn('No supported AI agents detected. Pass --all or --host <name>.'));
    return;
  }

  console.log(c.bold('brain-skill setup (v0.3)'));
  console.log(`repo:    ${c.dim(REPO)}`);
  console.log(`targets: ${targets.join(', ')}${args.dryRun ? c.warn(' (dry run)') : ''}`);
  console.log();

  if (!args.uninstall && !args.dryRun) {
    ensureBuilt(args.rebuild);
    ensureWrapper();
    ensureStableSymlink();
  }

  for (const t of targets) {
    try {
      if (args.uninstall) uninstallHost(t, args.dryRun);
      else installHost(t, args.dryRun);
    } catch (e) {
      console.error(c.err(`✗ ${t}: ${e.message}`));
    }
  }

  console.log();
  console.log(args.uninstall ? c.warn('Uninstall complete.') : c.ok('Setup complete.'));
  if (!args.uninstall && !args.dryRun) {
    console.log(c.dim('Try it: ~/.brain-skill/bin/brain-skill ingest "https://example.com"'));
  }
}

main();
