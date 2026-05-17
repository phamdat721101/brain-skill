import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBrainSkill } from '../src/index.js';
import { resolveConfig } from '../src/config.js';
import {
  BrainSkillError,
  IngestError,
  MissingConfigError,
  PermitRequiredError,
  SourceUnsupportedError,
  SubscriptionRequiredError,
  UploadError,
} from '../src/errors.js';

const ENV_KEYS = [
  'BRAIN_API_URL',
  'BRAIN_CHAIN',
  'BRAIN_WALLET_ADDRESS',
  'BRAIN_PRIVATE_KEY',
] as const;

describe('resolveConfig', () => {
  const original: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      original[k] = process.env[k];
      delete process.env[k];
    }
  });
  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
  });

  it('throws MissingConfigError when wallet address is absent', () => {
    expect(() => resolveConfig()).toThrow(MissingConfigError);
  });

  it('applies defaults for apiUrl, chain, and autoSetup', () => {
    const cfg = resolveConfig({ walletAddress: '0xabc' });
    expect(cfg.apiUrl).toBe('https://13-229-63-192.sslip.io');
    expect(cfg.chain).toBe('arbitrum-sepolia');
    expect(cfg.autoSetup).toBe(true);
  });

  it('reads env vars when no config is passed', () => {
    process.env.BRAIN_WALLET_ADDRESS = '0xdef';
    process.env.BRAIN_API_URL = 'http://local:3001';
    const cfg = resolveConfig();
    expect(cfg.walletAddress).toBe('0xdef');
    expect(cfg.apiUrl).toBe('http://local:3001');
  });

  it('explicit config overrides env vars', () => {
    process.env.BRAIN_WALLET_ADDRESS = '0xfromenv';
    const cfg = resolveConfig({ walletAddress: '0xfromcfg' });
    expect(cfg.walletAddress).toBe('0xfromcfg');
  });

  it('respects explicit autoSetup=false', () => {
    const cfg = resolveConfig({ walletAddress: '0xabc', autoSetup: false });
    expect(cfg.autoSetup).toBe(false);
  });
});

describe('createBrainSkill', () => {
  it('returns a handle exposing the resolved config', () => {
    const brain = createBrainSkill({ walletAddress: '0xabc' });
    expect(brain.config.walletAddress).toBe('0xabc');
    expect(brain.config.apiUrl).toBeTruthy();
  });
});

describe('error hierarchy', () => {
  it('all errors extend BrainSkillError and Error with distinct names', () => {
    const errs = [
      new MissingConfigError('walletAddress'),
      new SubscriptionRequiredError(),
      new PermitRequiredError(),
      new IngestError('boom'),
      new SourceUnsupportedError(123),
      new UploadError('boom'),
    ];
    for (const e of errs) {
      expect(e).toBeInstanceOf(BrainSkillError);
      expect(e).toBeInstanceOf(Error);
      expect(e.name).not.toBe('Error');
      expect(e.name).not.toBe('BrainSkillError');
    }
  });

  it('MissingConfigError mentions the field name and env-var hint', () => {
    const e = new MissingConfigError('walletAddress');
    expect(e.message).toContain('walletAddress');
    expect(e.message).toContain('BRAIN_WALLET_ADDRESS');
  });
});
