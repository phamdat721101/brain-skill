import { describe, expect, it, vi } from 'vitest';
import type { RestClient, RestClientState } from '../src/client.js';
import { ensureReady } from '../src/lifecycle.js';

function makeClient(state: Partial<RestClientState> = {}) {
  const importPermit = vi.fn(async () => ({ ok: true as const }));
  const subscribe = vi.fn(async () => ({ txHash: '0x', expiresAt: '', tier: 'week' }));
  const client = {
    state: { subscribed: false, hasPermit: false, ...state },
    importPermit,
    subscribe,
  } as unknown as RestClient;
  return { client, importPermit, subscribe };
}

describe('ensureReady', () => {
  it('imports permit and subscribes from a cold start, then marks state true', async () => {
    const { client, importPermit, subscribe } = makeClient();
    await ensureReady(client);
    expect(importPermit).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(client.state.hasPermit).toBe(true);
    expect(client.state.subscribed).toBe(true);
  });

  it('is a no-op when state is already warm', async () => {
    const { client, importPermit, subscribe } = makeClient({ hasPermit: true, subscribed: true });
    await ensureReady(client);
    expect(importPermit).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('only fills the missing piece when state is partial', async () => {
    const { client, importPermit, subscribe } = makeClient({ hasPermit: true });
    await ensureReady(client);
    expect(importPermit).not.toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(client.state.subscribed).toBe(true);
  });
});
