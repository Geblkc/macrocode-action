import { numberOrZero, postJson, truncate, withRetries } from './common.js';
import type { ProviderClient, ProviderRequest, ProviderResponse } from './types.js';
import { ProviderError } from './types.js';

interface GeminiResponse {
  modelVersion?: string;
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

export async function callGemini(request: ProviderRequest): Promise<ProviderResponse> {
  const model = request.model.replace(/^models\//, '');
  const data = await postJson<GeminiResponse>(
    'Google Gemini',
    `${request.baseUrl}/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': request.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: 'user', parts: [{ text: request.user }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: request.maxOutputTokens,
          responseMimeType: 'application/json',
        },
      }),
      signal: request.signal,
    },
  );

  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('\n')
    .trim();

  if (!text) {
    throw new ProviderError('Google Gemini returned an empty review.', {
      upstreamBody: truncate(JSON.stringify(data)),
    });
  }

  return {
    text,
    model: data.modelVersion ?? model,
    usage: {
      inputTokens: numberOrZero(data.usageMetadata?.promptTokenCount),
      outputTokens: numberOrZero(data.usageMetadata?.candidatesTokenCount),
    },
  };
}

export function createGeminiProvider(): ProviderClient {
  return withRetries('gemini', 'Google Gemini', callGemini);
}
