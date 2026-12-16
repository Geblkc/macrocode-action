import { describe, expect, it } from 'vitest';
import { buildFileDiff } from '../src/diff.js';
import { reviewDiff } from '../src/engine.js';
import type { ProviderClient, ProviderResponse } from '../src/providers/index.js';
import { ProviderError } from '../src/providers/index.js';

function makeFile(path: string, lines = 3) {
  const patch = [
    `@@ -1,1 +1,${lines} @@`,
    ...Array.from({ length: lines }, (_, index) => `+const line${index} = ${index};`),
  ].join('\n');
  return buildFileDiff({ path, status: 'added', additions: lines, deletions: 0 }, patch);
}

const pr = {
  number: 7,
  title: 'Test PR',
  body: '',
  author: 'octocat',
  baseRef: 'main',
  headRef: 'feature',
};

function fakeClient(
  handler: (batch: number) => ProviderResponse | Error,
): ProviderClient & { calls: number } {
  const client = {
    id: 'fake',
    label: 'Fake',
    calls: 0,
    async review(): Promise<ProviderResponse> {
      const current = client.calls;
      client.calls += 1;
      const result = handler(current);
      if (result instanceof Error) throw result;
      return result;
    },
  };
  return client;
}

const baseOptions = {
  pr,
  model: 'fake-model',
  apiKey: 'key',
  baseUrl: 'https://example.test/v1',
  language: 'English',
  severityThreshold: 'low' as const,
  maxFindings: 25,
};

describe('reviewDiff', () => {
  it('parses and validates findings from the model response', async () => {
    const client = fakeClient(() => ({
      text: JSON.stringify({
        findings: [
          {
            file: 'src/a.ts',
            line: 2,
            side: 'RIGHT',
            severity: 'high',
            title: 'Bug',
            body: 'This breaks',
          },
        ],
      }),
      usage: { inputTokens: 100, outputTokens: 20 },
      model: 'fake-model',
    }));

    const outcome = await reviewDiff({
      ...baseOptions,
      client,
      files: [makeFile('src/a.ts')],
    });
    expect(outcome.findings).toHaveLength(1);
    expect(outcome.findings[0]!.line).toBe(2);
    expect(outcome.usage).toEqual({ inputTokens: 100, outputTokens: 20 });
    expect(outcome.failures).toEqual([]);
  });

  it('drops fabricated line numbers', async () => {
    const client = fakeClient(() => ({
      text: JSON.stringify({
        findings: [
          { file: 'src/a.ts', line: 400, severity: 'high', title: 'Bogus', body: 'No' },
        ],
      }),
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'fake-model',
    }));

    const outcome = await reviewDiff({
      ...baseOptions,
      client,
      files: [makeFile('src/a.ts')],
    });
    expect(outcome.findings).toEqual([]);
    expect(outcome.rejected).toBe(1);
  });

  it('handles non-JSON responses without throwing', async () => {
    const client = fakeClient(() => ({
      text: 'I think the code is fine.',
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'fake-model',
    }));

    const outcome = await reviewDiff({
      ...baseOptions,
      client,
      files: [makeFile('src/a.ts')],
    });
    expect(outcome.findings).toEqual([]);
    expect(outcome.failures.length).toBe(1);
  });

  it('splits large inputs into batches and keeps every file', async () => {
    const client = fakeClient(() => ({
      text: '{"findings":[]}',
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'fake-model',
    }));

    const outcome = await reviewDiff({
      ...baseOptions,
      client,
      files: [makeFile('a.ts', 60), makeFile('b.ts', 60), makeFile('c.ts', 60)],
      maxBatchChars: 600,
    });
    expect(outcome.batchCount).toBeGreaterThan(1);
    expect(client.calls).toBe(outcome.batchCount);
  });

  it('caps the number of findings', async () => {
    const findings = Array.from({ length: 5 }, (_, index) => ({
      file: 'src/a.ts',
      line: 1 + index,
      severity: 'medium',
      title: `Finding ${index}`,
      body: 'Body',
    }));
    const client = fakeClient(() => ({
      text: JSON.stringify({ findings }),
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'fake-model',
    }));

    const outcome = await reviewDiff({
      ...baseOptions,
      client,
      files: [makeFile('src/a.ts', 10)],
      maxFindings: 2,
    });
    expect(outcome.findings).toHaveLength(2);
  });

  it('continues when only one batch fails', async () => {
    const client = fakeClient((batch) => {
      if (batch === 0) return new ProviderError('upstream exploded', { status: 500 });
      return {
        text: JSON.stringify({ findings: [] }),
        usage: { inputTokens: 1, outputTokens: 1 },
        model: 'fake-model',
      };
    });

    const outcome = await reviewDiff({
      ...baseOptions,
      client,
      files: [makeFile('a.ts', 60), makeFile('b.ts', 60)],
      maxBatchChars: 500,
      concurrency: 1,
    });
    expect(outcome.failures).toHaveLength(1);
    expect(outcome.batchCount).toBeGreaterThan(1);
  });

  it('throws when every batch fails', async () => {
    const client = fakeClient(() => new ProviderError('no key', { status: 401 }));
    await expect(
      reviewDiff({ ...baseOptions, client, files: [makeFile('src/a.ts')] }),
    ).rejects.toThrow(/Every review request failed/);
  });

  it('returns no batches for no files', async () => {
    const client = fakeClient(() => ({
      text: '{"findings":[]}',
      usage: { inputTokens: 0, outputTokens: 0 },
      model: 'fake-model',
    }));
    const outcome = await reviewDiff({ ...baseOptions, client, files: [] });
    expect(outcome.batchCount).toBe(0);
    expect(client.calls).toBe(0);
  });
});
