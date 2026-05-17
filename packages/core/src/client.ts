import type { ResolvedBrainSkillConfig } from './config.js';
import {
  BrainSkillError,
  PermitRequiredError,
  SubscriptionRequiredError,
} from './errors.js';

/** Brain metadata returned from `/brains` endpoints. */
export interface Brain {
  id: number;
  owner_address: string;
  title: string;
  description: string;
  tags: string[];
  published: boolean;
  created_at: string;
}

export interface ChatResponse {
  response: string;
  stored: boolean;
  sources: string[];
}

export interface UploadResult {
  brainId: number;
  estimatedChunks: number;
  encrypted?: boolean;
}

export interface SubscribeResult {
  txHash: string;
  expiresAt: string;
  tier: string;
}

export interface PermitStatus {
  authorized: boolean;
  reason: string;
}

/** Mutable state cache used by lifecycle to skip redundant on-chain calls. */
export interface RestClientState {
  subscribed: boolean;
  hasPermit: boolean;
  defaultBrainId?: number;
}

/**
 * Universal REST client for fhe-ai-context. Uses native `fetch`, `FormData`,
 * and `Blob` — all available in Node 20+, browser, Cloudflare Workers, Deno.
 *
 * SOLID note: this class only speaks HTTP to the fhe-ai-context API. Higher
 * concerns (auto-lifecycle, encryption, chunking) live in sibling modules
 * and depend on this client through dependency injection.
 */
export class RestClient {
  readonly state: RestClientState = { subscribed: false, hasPermit: false };

  constructor(private readonly cfg: ResolvedBrainSkillConfig) {
    if (!cfg.walletAddress) {
      // RestClient is dormant in v0.3 (cloud sync is opt-in). If a caller
      // constructs it explicitly without a wallet, fail clearly.
      throw new Error(
        'RestClient requires walletAddress. Set BRAIN_WALLET_ADDRESS or pass walletAddress to createBrainSkill().',
      );
    }
  }

  // ───────── brains ─────────
  listBrains(page = 1) {
    return this.request<Brain[]>(`/brains?page=${page}`);
  }
  searchBrains(query: string) {
    return this.request<Brain[]>(`/brains/search?q=${encodeURIComponent(query)}`);
  }
  getBrain(id: string | number) {
    return this.request<Brain>(`/brains/${id}`);
  }
  getMyBrains() {
    return this.request<Brain[]>('/brains/mine');
  }
  createBrain(title: string) {
    return this.request<Brain>('/brains/create', {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  }

  // ───────── chat ─────────
  chat(message: string, brainId?: string | number, mode: 'learn' | 'store' = 'learn') {
    return this.request<ChatResponse>('/chat', {
      method: 'POST',
      body: JSON.stringify({ message, brainId, mode }),
    });
  }
  getHistory(brainId?: string | number, limit = 20) {
    const params = new URLSearchParams();
    if (brainId !== undefined) params.set('brainId', String(brainId));
    params.set('limit', String(limit));
    return this.request<Array<{ role: string; content: string; created_at: string }>>(
      `/chat/history?${params}`,
    );
  }

  // ───────── lifecycle helpers ─────────
  subscribe(tier: 'week' | 'month' | 'quarter' = 'week') {
    return this.request<SubscribeResult>('/subscribe', {
      method: 'POST',
      body: JSON.stringify({ tier }),
    });
  }
  importPermit(serializedPermit: string) {
    return this.request<{ ok: true }>('/permit/import', {
      method: 'POST',
      body: JSON.stringify({
        userAddress: this.cfg.walletAddress!,
        serializedPermit,
      }),
    });
  }
  async permitStatus(): Promise<PermitStatus> {
    const url = `${this.cfg.apiUrl}/permit/status?address=${encodeURIComponent(
      this.cfg.walletAddress!,
    )}`;
    const res = await fetch(url);
    if (!res.ok) throw new BrainSkillError(`permit/status: ${res.status}`);
    return (await res.json()) as PermitStatus;
  }

  // ───────── upload ─────────
  upload(content: string, brainId?: number): Promise<UploadResult> {
    const form = new FormData();
    form.append('file', new Blob([content], { type: 'text/plain' }), 'brain.txt');
    if (brainId !== undefined) form.append('brainId', String(brainId));
    return this.request<UploadResult>('/upload', { method: 'POST', body: form });
  }
  uploadEncrypted(
    ciphertext: Uint8Array,
    keys: { keyHigh: string; keyLow: string; nonce: string },
    brainId?: number,
  ): Promise<UploadResult> {
    const form = new FormData();
    form.append('file', new Blob([ciphertext as BlobPart]), 'brain.enc');
    form.append('encrypted', 'true');
    form.append('keyHigh', keys.keyHigh);
    form.append('keyLow', keys.keyLow);
    form.append('nonce', keys.nonce);
    if (brainId !== undefined) form.append('brainId', String(brainId));
    return this.request<UploadResult>('/upload', { method: 'POST', body: form });
  }

  // ───────── transport ─────────
  private headers(isMultipart: boolean): Record<string, string> {
    const h: Record<string, string> = {
      'x-wallet-address': this.cfg.walletAddress!,
      'x-chain': this.cfg.chain,
    };
    if (!isMultipart) h['Content-Type'] = 'application/json';
    return h;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const isMultipart = init.body instanceof FormData;
    const res = await fetch(`${this.cfg.apiUrl}${path}`, {
      ...init,
      headers: {
        ...this.headers(isMultipart),
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    });
    if (res.status === 402) throw new SubscriptionRequiredError();
    if (res.status === 403) throw new PermitRequiredError();
    if (!res.ok) {
      const body = await safeText(res);
      throw new BrainSkillError(`${path} → ${res.status}: ${body}`);
    }
    return (await res.json()) as T;
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '<unreadable>';
  }
}
