/**
 * Cross-runtime environment loader.
 *
 * In Node, reads `process.env`. In browser / edge runtimes (Cloudflare
 * Workers, Deno, etc.) `process` may be unavailable; we return an empty
 * record so callers must pass config explicitly.
 */
export interface BrainSkillEnv {
  apiUrl?: string;
  chain?: string;
  walletAddress?: string;
  privateKey?: string;
  outputDir?: string;
}

export function loadEnv(): BrainSkillEnv {
  const env = readProcessEnv();
  return {
    apiUrl: env.BRAIN_API_URL,
    chain: env.BRAIN_CHAIN,
    walletAddress: env.BRAIN_WALLET_ADDRESS,
    privateKey: env.BRAIN_PRIVATE_KEY,
    outputDir: env.BRAIN_OUTPUT_DIR,
  };
}

function readProcessEnv(): Record<string, string | undefined> {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  return g.process?.env ?? {};
}
