/**
 * Typed error hierarchy. Catch {@link BrainSkillError} to handle any
 * brain-skill failure; catch a specific subclass for finer control.
 */
export class BrainSkillError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'BrainSkillError';
  }
}

export class MissingConfigError extends BrainSkillError {
  constructor(field: string) {
    super(
      `Missing required config field: ${field}. ` +
        `Set BRAIN_${field.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()} ` +
        `env var or pass it to createBrainSkill().`,
    );
    this.name = 'MissingConfigError';
  }
}

export class SubscriptionRequiredError extends BrainSkillError {
  constructor(message = 'Active subscription required. Enable autoSetup or call ensureReady().') {
    super(message);
    this.name = 'SubscriptionRequiredError';
  }
}

export class PermitRequiredError extends BrainSkillError {
  constructor(message = 'FHE permit required. Enable autoSetup or call ensureReady().') {
    super(message);
    this.name = 'PermitRequiredError';
  }
}

export class IngestError extends BrainSkillError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'IngestError';
  }
}

export class SourceUnsupportedError extends BrainSkillError {
  constructor(source: unknown) {
    const desc = typeof source === 'string' ? source : Object.prototype.toString.call(source);
    super(`Unsupported source: ${desc}`);
    this.name = 'SourceUnsupportedError';
  }
}

export class UploadError extends BrainSkillError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'UploadError';
  }
}
