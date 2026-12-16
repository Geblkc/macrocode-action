import { describe, expect, it } from 'vitest';
import { isRetryable, retryDelayFromHeaders, withRetry } from '../src/retry.js';

describe('withRetry', () => {
  it('returns the first successful result', async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      return 'ok';
    });
    expect(result).toBe('ok');
    expect(calls).toBe(1);
  });

  it('retries retryable errors with exponential delays', async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw Object.assign(new Error('boom'), { status: 503 });
        return 'ok';
      },
      { baseDelayMs: 10, sleep: async (ms) => void delays.push(ms) },
    );
    expect(result).toBe('ok');
    expect(calls).toBe(3);
    expect(delays).toEqual([10, 20]);
  });

  it('honours Retry-After hints', async () => {
    const delays: number[] = [];
    let calls = 0;
    await withRetry(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw Object.assign(new Error('slow down'), {
            status: 429,
            retryAfterMs: 5000,
          });
        }
        return 'ok';
      },
      { sleep: async (ms) => void delays.push(ms) },
    );
    expect(delays).toEqual([5000]);
  });

  it('does not retry non-retryable errors', async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw Object.assign(new Error('bad request'), { status: 400 });
        },
        { sleep: async () => undefined },
      ),
    ).rejects.toThrow('bad request');
    expect(calls).toBe(1);
  });

  it('stops after the configured number of retries', async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw Object.assign(new Error('server error'), { status: 500 });
        },
        { retries: 2, sleep: async () => undefined },
      ),
    ).rejects.toThrow('server error');
    expect(calls).toBe(3);
  });

  it('refuses to start when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      withRetry(async () => 'never', { signal: controller.signal }),
    ).rejects.toThrow(/Aborted/);
  });
});

describe('isRetryable', () => {
  it('recognises retryable statuses and flags', () => {
    expect(isRetryable({ status: 429 })).toBe(true);
    expect(isRetryable({ status: 503 })).toBe(true);
    expect(isRetryable({ retryable: true })).toBe(true);
    expect(isRetryable({ status: 404 })).toBe(false);
    expect(isRetryable(new Error('plain'))).toBe(false);
    expect(isRetryable(null)).toBe(false);
  });
});

describe('retryDelayFromHeaders', () => {
  it('reads Retry-After seconds', () => {
    expect(retryDelayFromHeaders(new Headers({ 'retry-after': '3' }))).toBe(3000);
  });

  it('reads rate limit reset when exhausted', () => {
    const reset = Math.floor(Date.now() / 1000) + 10;
    const delay = retryDelayFromHeaders(
      new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }),
    );
    expect(delay).toBeGreaterThan(0);
    expect(delay).toBeLessThanOrEqual(10_000);
  });

  it('returns undefined without useful headers', () => {
    expect(retryDelayFromHeaders(new Headers())).toBeUndefined();
  });
});
