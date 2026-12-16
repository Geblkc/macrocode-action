import { numberOrZero, postJson, truncate, withRetries } from './common.js';
import type { ProviderClient, ProviderRequest, ProviderResponse } from './types.js';
import { ProviderError } from './types.js';

interface AnthropicResponse {
  model?: string;
  content?: { type?: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

export async function callAnthropic(request: ProviderRequest): Promise<ProviderResponse> {
  const data = await postJson<AnthropicResponse>(
    'Anthropic',
    `${request.baseUrl}/v1/messages`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': request.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxOutputTokens,
        temperature: 0,
        system: request.system,
        messages: [{ role: 'user', content: request.user }],
      }),
      signal: request.signal,
    },
  );

  const text = (data.content ?? [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text as string)
    .join('\n')
    .trim();

  if (!text) {
    throw new ProviderError('Anthropic returned an empty review.', {
      upstreamBody: truncate(JSON.stringify(data)),
    });
  }

  return {
    text,
    model: data.model ?? request.model,
    usage: {
      inputTokens: numberOrZero(data.usage?.input_tokens),
      outputTokens: numberOrZero(data.usage?.output_tokens),
    },
  };
}

export function createAnthropicProvider(): ProviderClient {
  return withRetries('anthropic', 'Anthropic', callAnthropic);
}
