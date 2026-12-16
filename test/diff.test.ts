import { describe, expect, it } from 'vitest';
import { buildFileDiff, isValidLocation, parsePatch, selectFiles } from '../src/diff.js';
import { isIncluded } from '../src/globs.js';

const PATCH = [
  '@@ -1,3 +1,4 @@ function main()',
  ' const a = 1;',
  '-const b = 2;',
  '+const b = 3;',
  '+const c = 4;',
  ' return a;',
].join('\n');

describe('parsePatch', () => {
  it('parses hunk headers and line numbers', () => {
    const hunks = parsePatch(PATCH);
    expect(hunks).toHaveLength(1);
    const hunk = hunks[0]!;
    expect(hunk.oldStart).toBe(1);
    expect(hunk.newStart).toBe(1);
    expect(hunk.lines.map((line) => line.kind)).toEqual([
      'ctx',
      'del',
      'add',
      'add',
      'ctx',
    ]);
    expect(hunk.lines.map((line) => line.newLine)).toEqual([1, null, 2, 3, 4]);
    expect(hunk.lines.map((line) => line.oldLine)).toEqual([1, 2, null, null, 3]);
  });

  it('does not treat added content starting with ++ as a file header', () => {
    const hunks = parsePatch(['@@ -1,1 +1,2 @@', '-old', '+++ special'].join('\n'));
    expect(hunks[0]!.lines.map((line) => line.text)).toEqual(['old', '++ special']);
  });

  it('handles the no-newline marker and multiple hunks', () => {
    const hunks = parsePatch(
      [
        '@@ -1,1 +1,1 @@',
        '-a',
        '\\ No newline at end of file',
        '+b',
        '@@ -10,1 +10,1 @@',
        '-c',
        '+d',
      ].join('\n'),
    );
    expect(hunks).toHaveLength(2);
    expect(hunks[0]!.lines).toHaveLength(2);
    expect(hunks[1]!.newStart).toBe(10);
  });

  it('returns an empty array for garbage input', () => {
    expect(parsePatch('not a diff')).toEqual([]);
  });
});

describe('buildFileDiff', () => {
  it('collects valid RIGHT and LEFT line numbers', () => {
    const diff = buildFileDiff(
      { path: 'src/a.ts', status: 'modified', additions: 2, deletions: 1 },
      PATCH,
    );
    expect([...diff.rightLines].sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    expect([...diff.leftLines].sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });
});

describe('isValidLocation', () => {
  const file = buildFileDiff(
    { path: 'src/a.ts', status: 'modified', additions: 2, deletions: 1 },
    PATCH,
  );
  const files = new Map([[file.path, file]]);

  it('accepts added and context lines on the RIGHT', () => {
    expect(isValidLocation(files, { file: 'src/a.ts', line: 2, side: 'RIGHT' })).toBe(
      true,
    );
    expect(isValidLocation(files, { file: 'src/a.ts', line: 4, side: 'RIGHT' })).toBe(
      true,
    );
  });

  it('rejects deleted lines on the RIGHT', () => {
    expect(isValidLocation(files, { file: 'src/a.ts', line: 2, side: 'LEFT' })).toBe(
      true,
    );
    expect(isValidLocation(files, { file: 'src/a.ts', line: 4, side: 'LEFT' })).toBe(
      false,
    );
  });

  it('rejects unknown files and line zero', () => {
    expect(isValidLocation(files, { file: 'src/b.ts', line: 1, side: 'RIGHT' })).toBe(
      false,
    );
    expect(isValidLocation(files, { file: 'src/a.ts', line: 0, side: 'RIGHT' })).toBe(
      false,
    );
  });
});

describe('selectFiles', () => {
  const files = [
    {
      filename: 'src/a.ts',
      status: 'modified',
      additions: 2,
      deletions: 1,
      patch: PATCH,
    },
    {
      filename: 'pnpm-lock.yaml',
      status: 'modified',
      additions: 10,
      deletions: 2,
      patch: PATCH,
    },
    {
      filename: 'assets/logo.png',
      status: 'added',
      additions: 0,
      deletions: 0,
    },
    {
      filename: 'old.ts',
      status: 'removed',
      additions: 0,
      deletions: 5,
      patch: PATCH,
    },
  ];

  it('filters ignored, binary and deleted files', () => {
    const result = selectFiles(files, {
      include: [],
      ignore: ['**/*.lock', '**/pnpm-lock.yaml'],
      maxFiles: 10,
      maxDiffChars: 100_000,
      isIncluded,
    });
    expect(result.selected.map((file) => file.path)).toEqual(['src/a.ts']);
    expect(result.skipped.map((item) => item.path)).toEqual([
      'pnpm-lock.yaml',
      'assets/logo.png',
      'old.ts',
    ]);
  });

  it('stops at the max-files budget', () => {
    const result = selectFiles(files, {
      include: [],
      ignore: [],
      maxFiles: 1,
      maxDiffChars: 100_000,
      isIncluded,
    });
    expect(result.selected).toHaveLength(1);
    expect(result.skipped.some((item) => item.reason.includes('max-files'))).toBe(true);
  });

  it('stops at the max-diff budget', () => {
    const result = selectFiles(files, {
      include: [],
      ignore: [],
      maxFiles: 10,
      maxDiffChars: 10,
      isIncluded,
    });
    expect(result.selected).toHaveLength(0);
    expect(result.skipped.some((item) => item.reason.includes('max-diff-kb'))).toBe(true);
  });
});
