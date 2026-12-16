import type { Usage } from '../types.js';

export interface ProviderRequest {
  system: string;
  user: string;
  model: string;
  apiKey: string;
  baseUrl: string;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface ProviderResponse {
  text: string;
  usage: Usage;
  model: string;
}

export interface ProviderClient {
  id: string;
  label: string;
  review(request: ProviderRequest): Promise<ProviderResponse>;
}

export class ProviderError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly upstreamBody?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      retryable?: boolean;
      retryAfterMs?: number;
      upstreamBody?: string;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'ProviderError';
    this.status = options.status ?? 0;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
    this.upstreamBody = options.upstreamBody;
  }
}
