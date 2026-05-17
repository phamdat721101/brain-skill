import type { RestClient } from './client.js';

const PLACEHOLDER_PERMIT = 'brain-skill-v1';
const DEFAULT_TIER: 'week' | 'month' | 'quarter' = 'week';

/**
 * Bring the brain into a usable state by importing an FHE permit and
 * recording an active subscription. Idempotent — subsequent calls are
 * no-ops once `client.state` reflects success.
 *
 * v1 notes:
 * - Permit: a placeholder string is sent to `/permit/import`. The
 *   fhe-ai-context API stores it opaquely with a 1-hour DB cache TTL.
 *   For permanent on-chain permission, the wallet owner must also call
 *   `BrainKeyVault.authorize(platform)` directly. The plaintext upload
 *   path used by default does not require cryptographic permits.
 * - Subscription: posts `{ tier: 'week' }` to `/subscribe`. The endpoint
 *   is auth-only (no x402 challenge) on the current public testnet, so
 *   no payment is required. If the deployment later enables x402,
 *   callers can wrap `fetch` with `n-payment`'s auto-pay helper.
 */
export async function ensureReady(client: RestClient): Promise<void> {
  if (!client.state.hasPermit) {
    await client.importPermit(PLACEHOLDER_PERMIT);
    client.state.hasPermit = true;
  }
  if (!client.state.subscribed) {
    await client.subscribe(DEFAULT_TIER);
    client.state.subscribed = true;
  }
}
