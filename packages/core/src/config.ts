import { loadEnv } from './env.js';

const DEFAULT_API_URL = 'https://13-229-63-192.sslip.io';
const DEFAULT_CHAIN = 'arbitrum-sepolia';
const DEFAULT_OUTPUT_DIR = './knowledge';

/**
 * User-supplied config. Every field is optional; missing values fall back to
 * the matching `BRAIN_*` env var, then to a sensible default.
 *
 * `walletAddress` / `privateKey` / `apiUrl` are dormant in v0.3 (the file-
 * output flow does not need them). They stay in the schema so the optional
 * cloud-sync feature can be re-activated without an API change.
 */
export interface BrainSkillConfig {
  /** Where ingest writes markdown files. Default: `./knowledge`. */
  outputDir?: string;
  /** Cloud-sync API base URL (dormant in v0.3). */
  apiUrl?: string;
  /** Chain name (dormant in v0.3). */
  chain?: string;
  /** Owner wallet address (dormant in v0.3). */
  walletAddress?: string;
  /** Private key for cloud sync (dormant in v0.3). */
  privateKey?: string;
  /** Auto-handle subscribe + FHE permit on cloud sync. Default: `true`. */
  autoSetup?: boolean;
}

/** Fully resolved (defaults applied) configuration. */
export interface ResolvedBrainSkillConfig {
  outputDir: string;
  apiUrl: string;
  chain: string;
  walletAddress?: string;
  privateKey?: string;
  autoSetup: boolean;
}

export function resolveConfig(input: BrainSkillConfig = {}): ResolvedBrainSkillConfig {
  const env = loadEnv();
  return {
    outputDir: input.outputDir ?? env.outputDir ?? DEFAULT_OUTPUT_DIR,
    apiUrl: input.apiUrl ?? env.apiUrl ?? DEFAULT_API_URL,
    chain: input.chain ?? env.chain ?? DEFAULT_CHAIN,
    walletAddress: input.walletAddress ?? env.walletAddress,
    privateKey: input.privateKey ?? env.privateKey,
    autoSetup: input.autoSetup ?? true,
  };
}
