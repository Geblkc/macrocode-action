import { retryDelayFromHeaders, withRetry } from '../retry.js';
import type { ProviderClient, ProviderRequest, ProviderResponse } from './types.js';
import { ProviderError } from './types.js';

const MAX_ERROR_BODY = 600;

export function truncate(text: string, max = MAX_ERROR_BODY): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
}

/** Sağlayıcı isteğini atar; HTTP hatasını yeniden denenebilir `ProviderError`'a çevirir. */
export async function postJson<T>(
  label: string,
  url: string,
  init: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ProviderError(`${label} request failed: ${message}`, {
      retryable: true,
      cause: error,
    });
  }

  if (!response.ok) {
    const body = truncate(await response.text().catch(() => ''));
    const retryable = response.status === 429 || response.status >= 500;
    throw new ProviderError(
      `${label} API returned ${response.status}${body ? `: ${body}` : ''}`,
      {
        status: response.status,
        retryable,
        retryAfterMs: retryDelayFromHeaders(response.headers),
        upstreamBody: body,
      },
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ProviderError(`${label} returned a response that is not valid JSON.`, {
      retryable: true,
    });
  }
}

/** Sağlayıcı istemcisini yeniden deneme sarmalayıcısıyla üretir. */
export function withRetries(
  id: string,
  label: string,
  call: (request: ProviderRequest) => Promise<ProviderResponse>,
): ProviderClient {
  return {
    id,
    label,
    review(request: ProviderRequest): Promise<ProviderResponse> {
      return withRetry(() => call(request), {
        retries: 2,
        signal: request.signal,
        onRetry: (error, attempt, delayMs) => {
          const reason = error instanceof Error ? error.message : String(error);
          console.warn(
            `[macrocode] ${label} request failed (attempt ${attempt}), retrying in ${Math.round(
              delayMs / 1000,
            )}s: ${reason}`,
          );
        },
      });
    },
  };
}

export function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
