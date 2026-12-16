import { numberOrZero, postJson, truncate, withRetries } from './common.js';
import type { ProviderClient, ProviderRequest, ProviderResponse } from './types.js';
import { ProviderError } from './types.js';

interface OpenAIResponse {
  model?: string;
  choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface OpenAICompatibleOptions {
  id: string;
  label: string;
  /**
   * Çıktı token sınırı alanı. OpenAI'nin yeni reasoning modelleri
   * `max_completion_tokens` ister; diğer OpenAI-uyumlu API'ler `max_tokens`.
   */
  tokenParameter?: 'max_tokens' | 'max_completion_tokens';
}

function contentToText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part &&
        typeof part === 'object' &&
        typeof (part as { text?: unknown }).text === 'string'
          ? ((part as { text: string }).text as string)
          : '',
      )
      .join('\n');
  }
  return '';
}

export async function callOpenAICompatible(
  request: ProviderRequest,
  options: OpenAICompatibleOptions,
): Promise<ProviderResponse> {
  const tokenField = options.tokenParameter ?? 'max_tokens';
  const data = await postJson<OpenAIResponse>(
    options.label,
    `${request.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${request.apiKey}`,
      },
      body: JSON.stringify({
        model: request.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        [tokenField]: request.maxOutputTokens,
      }),
      signal: request.signal,
    },
  );

  const text = contentToText(data.choices?.[0]?.message?.content).trim();
  if (!text) {
    throw new ProviderError(`${options.label} returned an empty review.`, {
      upstreamBody: truncate(JSON.stringify(data)),
    });
  }

  return {
    text,
    model: data.model ?? request.model,
    usage: {
      inputTokens: numberOrZero(data.usage?.prompt_tokens),
      outputTokens: numberOrZero(data.usage?.completion_tokens),
    },
  };
}

export function createOpenAICompatibleProvider(
  options: OpenAICompatibleOptions,
): ProviderClient {
  return withRetries(options.id, options.label, (request) =>
    callOpenAICompatible(request, options),
  );
}
