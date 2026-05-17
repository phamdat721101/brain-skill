import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RestClient } from '../src/client.js';
import {
  BrainSkillError,
  PermitRequiredError,
  SubscriptionRequiredError,
} from '../src/errors.js';

const cfg = {
  apiUrl: 'https://api.test',
  chain: 'arbitrum-sepolia',
  walletAddress: '0xabc',
  privateKey: undefined,
  autoSetup: true,
};

interface FakeCall {
  url: string;
  init: RequestInit;
}

function mockFetch(response: { status?: number; body?: unknown; headers?: Record<string, string> } = {}) {
  const calls: FakeCall[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    calls.push({ url, init });
    const status = response.status ?? 200;
    const text = JSON.stringify(response.body ?? { ok: true });
    return new Response(text, { status, headers: response.headers });
  });
  vi.stubGlobal('fetch', fn);
  return { calls };
}

describe('RestClient', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('attaches wallet + chain headers and Content-Type for JSON', async () => {
    const { calls } = mockFetch({ body: [] });
    await new RestClient(cfg).listBrains();
    const c = calls[0]!;
    expect(c.url).toBe('https://api.test/brains?page=1');
    const h = c.init.headers as Record<string, string>;
    expect(h['x-wallet-address']).toBe('0xabc');
    expect(h['x-chain']).toBe('arbitrum-sepolia');
    expect(h['Content-Type']).toBe('application/json');
  });

  it('omits Content-Type for multipart uploads', async () => {
    const { calls } = mockFetch({ body: { brainId: 1, estimatedChunks: 1 } });
    await new RestClient(cfg).upload('hello', 1);
    const h = calls[0]!.init.headers as Record<string, string>;
    expect(h['Content-Type']).toBeUndefined();
    expect(calls[0]!.init.body).toBeInstanceOf(FormData);
  });

  it('encrypted upload appends keyHigh, keyLow, nonce, encrypted=true', async () => {
    const { calls } = mockFetch({ body: { brainId: 1, estimatedChunks: 1, encrypted: true } });
    await new RestClient(cfg).uploadEncrypted(
      new Uint8Array([1, 2, 3]),
      { keyHigh: 'hi', keyLow: 'lo', nonce: 'no' },
      42,
    );
    const form = calls[0]!.init.body as FormData;
    expect(form.get('encrypted')).toBe('true');
    expect(form.get('keyHigh')).toBe('hi');
    expect(form.get('keyLow')).toBe('lo');
    expect(form.get('nonce')).toBe('no');
    expect(form.get('brainId')).toBe('42');
  });

  it('importPermit puts userAddress + serializedPermit in body', async () => {
    const { calls } = mockFetch({ body: { ok: true } });
    await new RestClient(cfg).importPermit('SERIALIZED');
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body).toEqual({ userAddress: '0xabc', serializedPermit: 'SERIALIZED' });
  });

  it('maps 402 → SubscriptionRequiredError', async () => {
    mockFetch({ status: 402 });
    await expect(new RestClient(cfg).chat('hi')).rejects.toBeInstanceOf(SubscriptionRequiredError);
  });

  it('maps 403 → PermitRequiredError', async () => {
    mockFetch({ status: 403 });
    await expect(new RestClient(cfg).upload('hi')).rejects.toBeInstanceOf(PermitRequiredError);
  });

  it('throws BrainSkillError for other non-2xx responses', async () => {
    mockFetch({ status: 500 });
    await expect(new RestClient(cfg).listBrains()).rejects.toBeInstanceOf(BrainSkillError);
  });
});
