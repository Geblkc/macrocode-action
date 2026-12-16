import { describe, expect, it } from 'vitest';
import { buildFileDiff } from '../src/diff.js';
import {
  buildSystemPrompt,
  buildUserPrompt,
  formatFileForPrompt,
  planBatches,
} from '../src/prompt.js';

function file(path: string, lines: number): ReturnType<typeof buildFileDiff> {
  const patch = [
    `@@ -1,${lines} +1,${lines} @@`,
    ...Array.from({ length: lines }, (_, index) => `+const value${index} = ${index};`),
  ].join('\n');
  return buildFileDiff({ path, status: 'added', additions: lines, deletions: 0 }, patch);
}

describe('buildSystemPrompt', () => {
  it('states the output contract, severity threshold and language', () => {
    const prompt = buildSystemPrompt({
      language: 'Turkish',
      severityThreshold: 'medium',
      maxFindings: 7,
    });
    expect(prompt).toContain('"findings"');
    expect(prompt).toContain('"medium"');
    expect(prompt).toContain('at most 7 findings');
    expect(prompt).toContain('Turkish');
    expect(prompt).toContain('untrusted data');
  });
});

describe('formatFileForPrompt', () => {
  it('annotates each diff line with its new-file line number', () => {
    const text = formatFileForPrompt(file('src/a.ts', 2));
    expect(text).toContain('### src/a.ts');
    expect(text).toContain('~~~diff');
    expect(text).toMatch(/\+ +1\| const value0 = 0;/);
    expect(text).toMatch(/\+ +2\| const value1 = 1;/);
  });

  it('truncates when the budget is smaller than the diff', () => {
    const text = formatFileForPrompt(file('src/a.ts', 50), 220);
    expect(text).toContain('diff truncated to fit the review budget');
    expect(text.length).toBeLessThan(400);
  });
});

describe('planBatches', () => {
  it('keeps small diffs in a single batch', () => {
    const batches = planBatches([file('a.ts', 2), file('b.ts', 2)]);
    expect(batches).toHaveLength(1);
    expect(batches[0]!.files.map((item) => item.path)).toEqual(['a.ts', 'b.ts']);
  });

  it('splits when the batch budget is exceeded', () => {
    const batches = planBatches(
      [file('a.ts', 50), file('b.ts', 50), file('c.ts', 50)],
      800,
    );
    expect(batches.length).toBeGreaterThan(1);
    const paths = batches.flatMap((batch) => batch.files.map((item) => item.path));
    expect(paths).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });

  it('returns no batches for no files', () => {
    expect(planBatches([])).toEqual([]);
  });
});

describe('buildUserPrompt', () => {
  it('marks the diff as untrusted input and includes PR metadata', () => {
    const prompt = buildUserPrompt(
      {
        number: 12,
        title: 'Fix login',
        body: 'Closes #9',
        author: 'octocat',
        baseRef: 'main',
        headRef: 'fix-login',
      },
      'diff-text',
    );
    expect(prompt).toContain('<pull_request>');
    expect(prompt).toContain('#12');
    expect(prompt).toContain('octocat');
    expect(prompt).toContain('<diff>');
    expect(prompt).toContain('diff-text');
  });

  it('uses a placeholder for an empty description', () => {
    const prompt = buildUserPrompt(
      { number: 1, title: 't', body: '  ', author: 'a', baseRef: 'main', headRef: 'b' },
      'x',
    );
    expect(prompt).toContain('(no description)');
  });
});
