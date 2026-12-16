import { describe, expect, it } from 'vitest';
import {
  buildInlineComment,
  buildReviewBody,
  buildStepSummary,
  severityCounts,
  toInlineComments,
} from '../src/output.js';
import type { Finding } from '../src/types.js';

const findings: Finding[] = [
  {
    file: 'src/a.ts',
    line: 12,
    side: 'RIGHT',
    severity: 'high',
    title: 'Unchecked | input',
    body: 'This can crash.',
    suggestion: 'const safe = value ?? 0;',
  },
  {
    file: 'src/b.ts',
    line: 4,
    side: 'LEFT',
    severity: 'low',
    title: 'Minor',
    body: 'Small thing.',
  },
];

const base = {
  headSha: 'abc123',
  providerLabel: 'Anthropic',
  model: 'claude-test',
  filesReviewed: 2,
  filesSkipped: 1,
  usage: { inputTokens: 100, outputTokens: 50 },
  failures: [],
};

describe('severityCounts', () => {
  it('counts findings per severity', () => {
    expect(severityCounts(findings)).toEqual({
      critical: 0,
      high: 1,
      medium: 0,
      low: 1,
      info: 0,
    });
  });
});

describe('buildReviewBody', () => {
  it('includes an idempotency marker, model info and a findings table', () => {
    const body = buildReviewBody({ ...base, findings });
    expect(body).toContain('<!-- macrocode-review:sha=abc123 -->');
    expect(body).toContain('Anthropic');
    expect(body).toContain('`claude-test`');
    expect(body).toContain('src/a.ts:12');
    expect(body).toContain('Unchecked \\| input');
    expect(body).toContain('high: 1');
    expect(body).toContain('Tokens: 100 in / 50 out');
  });

  it('explains when there are no findings', () => {
    const body = buildReviewBody({ ...base, findings: [] });
    expect(body).toContain('No findings above the configured severity threshold.');
  });

  it('flags incomplete runs', () => {
    const body = buildReviewBody({ ...base, findings: [], failures: ['timeout'] });
    expect(body).toContain('1 review request(s) failed');
  });
});

describe('inline comments', () => {
  it('renders severity, body and a suggestion block', () => {
    const comment = buildInlineComment(findings[0]!);
    expect(comment).toContain('**high · Unchecked | input**');
    expect(comment).toContain('This can crash.');
    expect(comment).toContain('```suggestion');
    expect(comment).toContain('const safe = value ?? 0;');
  });

  it('maps findings to GitHub comment positions', () => {
    expect(toInlineComments(findings)).toEqual([
      {
        path: 'src/a.ts',
        line: 12,
        side: 'RIGHT',
        body: expect.stringContaining('Unchecked'),
      },
      { path: 'src/b.ts', line: 4, side: 'LEFT', body: expect.stringContaining('Minor') },
    ]);
  });
});

describe('buildStepSummary', () => {
  it('summarises findings, skips and the review URL', () => {
    const summary = buildStepSummary({
      ...base,
      findings,
      files: [],
      skipped: [{ path: 'lock.yaml', reason: 'filtered by paths/ignore' }],
      dryRun: false,
      commentMode: 'review',
      reviewUrl: 'https://github.com/o/r/pull/1#pullrequestreview-1',
    });
    expect(summary).toContain('Files reviewed: 2');
    expect(summary).toContain('Findings: 2');
    expect(summary).toContain('lock.yaml');
    expect(summary).toContain('https://github.com/o/r/pull/1#pullrequestreview-1');
  });

  it('notes dry runs', () => {
    const summary = buildStepSummary({
      ...base,
      findings: [],
      files: [],
      skipped: [],
      dryRun: true,
      commentMode: 'annotations',
    });
    expect(summary).toContain('dry run, nothing posted');
  });
});
