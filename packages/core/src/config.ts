import { loadEnv } from './env.js';
import { MissingConfigError } from './errors.js';

const DEFAULT_API_URL = 'https://13-229-63-192.sslip.io';
const DEFAULT_CHAIN = 'arbitrum-sepolia';

/**
 * User-supplied config. Every field is optional here; missing values fall
 * back to the matching `BRAIN_*` env var, then to a sensible default.
 */
export interface BrainSkillConfig {
  /** Base URL of the fhe-ai-context API. Defaults to the public testnet endpoint. */
  apiUrl?: string;
  /** Chain name. Defaults to `arbitrum-sepolia`. */
  chain?: string;
  /** Owner wallet address (`0x…`). Required either here or via `BRAIN_WALLET_ADDRESS`. */
  walletAddress?: string;
  /** Private key (`0x…`) used for future signer-required flows. */
  privateKey?: string;
  /** Auto-handle subscribe + FHE permit on first ingest. Default: `true`. */
  autoSetup?: boolean;
}

/** Fully resolved (validated, defaults applied) configuration. */
export interface ResolvedBrainSkillConfig {
  apiUrl: string;
  chain: string;
  walletAddress: string;
  privateKey?: string;
  autoSetup: boolean;
}

/**
 * Merge env vars and explicit config, apply defaults, validate required fields.
 * @throws {@link MissingConfigError} when `walletAddress` is unavailable.
 */
export function resolveConfig(input: BrainSkillConfig = {}): ResolvedBrainSkillConfig {
  const env = loadEnv();
  const walletAddress = input.walletAddress ?? env.walletAddress;
  if (!walletAddress) throw new MissingConfigError('walletAddress');

  return {
    apiUrl: input.apiUrl ?? env.apiUrl ?? DEFAULT_API_URL,
    chain: input.chain ?? env.chain ?? DEFAULT_CHAIN,
    walletAddress,
    privateKey: input.privateKey ?? env.privateKey,
    autoSetup: input.autoSetup ?? true,
  };
}
