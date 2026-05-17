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
  'BRAIN_OUTPUT_DIR',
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

  it('returns a usable config even without walletAddress (cloud sync is dormant in v0.3)', () => {
    expect(() => resolveConfig()).not.toThrow();
    const cfg = resolveConfig();
    expect(cfg.walletAddress).toBeUndefined();
    expect(cfg.outputDir).toBeTruthy();
  });

  it('applies defaults for outputDir, apiUrl, chain, and autoSetup', () => {
    const cfg = resolveConfig();
    expect(cfg.outputDir).toBe('./knowledge');
    expect(cfg.apiUrl).toBe('https://13-229-63-192.sslip.io');
    expect(cfg.chain).toBe('arbitrum-sepolia');
    expect(cfg.autoSetup).toBe(true);
  });

  it('reads env vars when no config is passed', () => {
    process.env.BRAIN_OUTPUT_DIR = '/tmp/brain';
    process.env.BRAIN_WALLET_ADDRESS = '0xdef';
    const cfg = resolveConfig();
    expect(cfg.outputDir).toBe('/tmp/brain');
    expect(cfg.walletAddress).toBe('0xdef');
  });

  it('explicit config overrides env vars', () => {
    process.env.BRAIN_OUTPUT_DIR = '/from/env';
    const cfg = resolveConfig({ outputDir: '/from/cfg' });
    expect(cfg.outputDir).toBe('/from/cfg');
  });
});

describe('createBrainSkill', () => {
  it('returns a handle exposing config, ingest, list', () => {
    const brain = createBrainSkill({ outputDir: '/tmp/brain' });
    expect(brain.config.outputDir).toBe('/tmp/brain');
    expect(typeof brain.ingest).toBe('function');
    expect(typeof brain.list).toBe('function');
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
});
