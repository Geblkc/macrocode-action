import { getInput } from './actions.js';
import { parseGlobList } from './globs.js';
import { SEVERITIES, type Severity } from './types.js';

export const PROVIDER_IDS = [
  'anthropic',
  'openai',
  'openrouter',
  'deepseek',
  'xai',
  'gemini',
  'custom',
] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderDefaults {
  baseUrl: string;
  model: string;
  /** API gövdesi biçimi. */
  style: 'anthropic' | 'openai' | 'gemini';
  label: string;
}

/** Sağlayıcı varsayılanları. `model` kullanıcı tarafından ezilebilir. */
export const PROVIDERS: Record<ProviderId, ProviderDefaults> = {
  anthropic: {
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
    style: 'anthropic',
    label: 'Anthropic',
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5',
    style: 'openai',
    label: 'OpenAI',
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'anthropic/claude-sonnet-4.5',
    style: 'openai',
    label: 'OpenRouter',
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    style: 'openai',
    label: 'DeepSeek',
  },
  xai: {
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-4',
    style: 'openai',
    label: 'xAI',
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-pro',
    style: 'gemini',
    label: 'Google Gemini',
  },
  custom: {
    baseUrl: '',
    model: '',
    style: 'openai',
    label: 'Custom endpoint',
  },
};

export type CommentMode = 'review' | 'comment' | 'annotations' | 'none';
const COMMENT_MODES: readonly CommentMode[] = [
  'review',
  'comment',
  'annotations',
  'none',
];

export interface ActionInputs {
  provider: ProviderId;
  model: string;
  apiKey: string;
  baseUrl: string;
  githubToken: string;
  failOn: Severity | 'none';
  severityThreshold: Severity;
  commentMode: CommentMode;
  reviewLanguage: string;
  include: string[];
  ignore: string[];
  maxFindings: number;
  maxFiles: number;
  maxDiffKb: number;
  skipIfReviewed: boolean;
  dryRun: boolean;
}

function readBoolean(read: InputReader, name: string, fallback: boolean): boolean {
  const raw = read(name).trim().toLowerCase();
  if (raw === '') return fallback;
  if (['true', '1', 'yes', 'on'].includes(raw)) return true;
  if (['false', '0', 'no', 'off'].includes(raw)) return false;
  throw new Error(`Input "${name}" must be true or false, got "${raw}".`);
}

function readInt(
  read: InputReader,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = read(name).trim();
  if (raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(
      `Input "${name}" must be an integer between ${min} and ${max}, got "${raw}".`,
    );
  }
  return value;
}

function readEnum<T extends string>(
  read: InputReader,
  name: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = read(name).trim().toLowerCase();
  if (raw === '') return fallback;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new Error(
      `Input "${name}" must be one of: ${allowed.join(', ')} (got "${raw}").`,
    );
  }
  return raw as T;
}

function readProvider(read: InputReader): ProviderId {
  const raw = read('provider').trim().toLowerCase();
  if (raw === '') return 'anthropic';
  if (!(PROVIDER_IDS as readonly string[]).includes(raw)) {
    throw new Error(
      `Input "provider" must be one of: ${PROVIDER_IDS.join(', ')} (got "${raw}").`,
    );
  }
  return raw as ProviderId;
}

/** Action girdilerini okur ve doğrular. Geçersiz girdi action'ı hemen durdurur. */
export type InputReader = (name: string) => string;

export function getInputs(read: InputReader = getInput): ActionInputs {
  const provider = readProvider(read);
  const defaults = PROVIDERS[provider];

  const apiKey = read('api-key').trim();
  if (apiKey === '') {
    throw new Error('Input "api-key" is required. Store the key as a repository secret.');
  }

  const baseUrlInput = read('base-url').trim();
  if (provider === 'custom' && baseUrlInput === '') {
    throw new Error('Input "base-url" is required when provider is "custom".');
  }

  const model = read('model').trim() || defaults.model;
  if (model === '') {
    throw new Error('Input "model" is required when provider is "custom".');
  }

  const failOn = readEnum(read, 'fail-on', ['none', ...SEVERITIES] as const, 'high');
  const severityThreshold = readEnum(read, 'severity-threshold', SEVERITIES, 'low');

  return {
    provider,
    model,
    apiKey,
    baseUrl: (baseUrlInput || defaults.baseUrl).replace(/\/+$/, ''),
    githubToken: read('github-token').trim(),
    failOn,
    severityThreshold: severityThreshold as Severity,
    commentMode: readEnum(read, 'comment-mode', COMMENT_MODES, 'review'),
    reviewLanguage: read('review-language').trim() || 'English',
    include: parseGlobList(read('paths')),
    ignore: parseGlobList(read('ignore')),
    maxFindings: readInt(read, 'max-findings', 25, 0, 100),
    maxFiles: readInt(read, 'max-files', 50, 1, 300),
    maxDiffKb: readInt(read, 'max-diff-kb', 300, 1, 5000),
    skipIfReviewed: readBoolean(read, 'skip-if-reviewed', true),
    dryRun: readBoolean(read, 'dry-run', false),
  };
}
