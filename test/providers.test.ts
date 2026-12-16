import { afterEach, describe, expect, it, vi } from 'vitest';
import { callAnthropic } from '../src/providers/anthropic.js';
import { callOpenAICompatible } from '../src/providers/openaiCompatible.js';
import { callGemini } from '../src/providers/gemini.js';
import { ProviderError } from '../src/providers/types.js';

const request = {
  system: 'system prompt',
  user: 'user prompt',
  model: 'test-model',
  apiKey: 'secret-key',
  baseUrl: 'https://api.example.test/v1',
  maxOutputTokens: 1000,
};

function mockFetch(body: unknown, init: ResponseInit = { status: 200 }) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, options?: RequestInit) => {
      calls.push({ url: String(url), init: options ?? {} });
      return new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('callAnthropic', () => {
  it('sends the expected request and reads text and usage', async () => {
    const calls = mockFetch({
      model: 'claude-test',
      content: [
        { type: 'text', text: '{"findings":[]}' },
        { type: 'tool_use', id: 'x' },
      ],
      usage: { input_tokens: 12, output_tokens: 3 },
    });

    const result = await callAnthropic(request);
    expect(result.text).toBe('{"findings":[]}');
    expect(result.model).toBe('claude-test');
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 3 });

    const call = calls[0]!;
    expect(call.url).toBe('https://api.example.test/v1/v1/messages');
    const headers = call.init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('secret-key');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    const body = JSON.parse(String(call.init.body));
    expect(body.model).toBe('test-model');
    expect(body.max_tokens).toBe(1000);
    expect(body.temperature).toBe(0);
    expect(body.system).toBe('system prompt');
    expect(body.messages).toEqual([{ role: 'user', content: 'user prompt' }]);
  });

  it('throws a typed error on HTTP failure', async () => {
    mockFetch({ error: 'bad key' }, { status: 401 });
    await expect(callAnthropic(request)).rejects.toMatchObject({
      name: 'ProviderError',
      status: 401,
      retryable: false,
    });
  });

  it('throws when the response has no text', async () => {
    mockFetch({ content: [], usage: {} });
    await expect(callAnthropic(request)).rejects.toBeInstanceOf(ProviderError);
  });
});

describe('callOpenAICompatible', () => {
  it('uses the bearer token and sends system and user messages', async () => {
    const calls = mockFetch({
      model: 'gpt-test',
      choices: [{ message: { content: '{"findings":[]}' } }],
      usage: { prompt_tokens: 7, completion_tokens: 9 },
    });

    const result = await callOpenAICompatible(request, {
      id: 'openai',
      label: 'OpenAI',
      tokenParameter: 'max_completion_tokens',
    });

    expect(result.text).toBe('{"findings":[]}');
    expect(result.usage).toEqual({ inputTokens: 7, outputTokens: 9 });

    const call = calls[0]!;
    expect(call.url).toBe('https://api.example.test/v1/chat/completions');
    const headers = call.init.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer secret-key');
    const body = JSON.parse(String(call.init.body));
    expect(body.messages).toEqual([
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'user prompt' },
    ]);
    expect(body.max_completion_tokens).toBe(1000);
    expect(body.max_tokens).toBeUndefined();
  });

  it('supports array content parts', async () => {
    mockFetch({
      choices: [
        {
          message: {
            content: [{ type: 'text', text: 'part one' }, { text: 'part two' }],
          },
        },
      ],
      usage: {},
    });
    const result = await callOpenAICompatible(request, { id: 'x', label: 'X' });
    expect(result.text).toBe('part one\npart two');
  });

  it('falls back to max_tokens for generic endpoints', async () => {
    const calls = mockFetch({ choices: [{ message: { content: '{}' } }], usage: {} });
    await callOpenAICompatible(request, { id: 'x', label: 'X' });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.max_tokens).toBe(1000);
    expect(body.max_completion_tokens).toBeUndefined();
  });
});

describe('callGemini', () => {
  it('sends the API key as a header and parses candidate text', async () => {
    const calls = mockFetch({
      modelVersion: 'gemini-test',
      candidates: [{ content: { parts: [{ text: '{"findings":[]}' }] } }],
      usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 },
    });

    const result = await callGemini({ ...request, model: 'models/gemini-test' });
    expect(result.text).toBe('{"findings":[]}');
    expect(result.usage).toEqual({ inputTokens: 4, outputTokens: 2 });

    const call = calls[0]!;
    expect(call.url).toBe(
      'https://api.example.test/v1/models/gemini-test:generateContent',
    );
    expect(call.url).not.toContain('secret-key');
    const headers = call.init.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('secret-key');
    const body = JSON.parse(String(call.init.body));
    expect(body.systemInstruction.parts[0].text).toBe('system prompt');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });
});
