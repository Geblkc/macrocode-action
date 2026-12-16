import { describe, expect, it } from 'vitest';
import { buildFileDiff } from '../src/diff.js';
import { extractJsonObject, normalizeFindings } from '../src/findings.js';

const PATCH = ['@@ -1,2 +1,3 @@', ' const a = 1;', '+const b = 2;', ' export {};'].join(
  '\n',
);
const FILE = buildFileDiff(
  { path: 'src/a.ts', status: 'modified', additions: 1, deletions: 0 },
  PATCH,
);
const FILES = new Map([[FILE.path, FILE]]);

describe('extractJsonObject', () => {
  it('parses a bare JSON object', () => {
    expect(extractJsonObject('{"findings":[]}')).toEqual({ findings: [] });
  });

  it('parses a fenced block with prose around it', () => {
    const text = 'Here you go:\n```json\n{"findings":[{"file":"a"}]}\n```\nDone.';
    expect(extractJsonObject(text)).toEqual({ findings: [{ file: 'a' }] });
  });

  it('parses the first balanced object when brackets appear in strings', () => {
    const text = 'prefix {"note":"use { and } carefully","findings":[]} suffix';
    expect(extractJsonObject(text)).toEqual({
      note: 'use { and } carefully',
      findings: [],
    });
  });

  it('returns null when there is no JSON', () => {
    expect(extractJsonObject('no json here')).toBeNull();
  });
});

describe('normalizeFindings', () => {
  const run = (payload: unknown, maxFindings = 25) =>
    normalizeFindings(payload, {
      files: FILES,
      maxFindings,
      minSeverity: 'low',
    });

  it('keeps valid findings, sorted by severity', () => {
    const result = run({
      findings: [
        {
          file: 'src/a.ts',
          line: 2,
          side: 'RIGHT',
          severity: 'low',
          title: 'Minor',
          body: 'Low issue',
        },
        {
          file: 'src/a.ts',
          line: 1,
          side: 'RIGHT',
          severity: 'high',
          title: 'Important',
          body: 'High issue',
          suggestion: 'const a = 2;',
        },
      ],
    });
    expect(result.findings.map((finding) => finding.title)).toEqual([
      'Important',
      'Minor',
    ]);
    expect(result.findings[0]!.suggestion).toBe('const a = 2;');
    expect(result.rejected).toBe(0);
  });

  it('drops findings outside the diff', () => {
    const result = run({
      findings: [
        {
          file: 'src/a.ts',
          line: 99,
          severity: 'high',
          title: 'Bogus',
          body: 'Not in diff',
        },
        {
          file: 'src/missing.ts',
          line: 1,
          severity: 'high',
          title: 'Nope',
          body: 'No file',
        },
      ],
    });
    expect(result.findings).toEqual([]);
    expect(result.rejected).toBe(2);
  });

  it('drops unknown severities and malformed entries', () => {
    const result = run({
      findings: [
        {
          file: 'src/a.ts',
          line: 2,
          severity: 'urgent',
          title: 'Bad',
          body: 'Bad severity',
        },
        { file: 'src/a.ts', title: 'No line', body: 'Missing line' },
      ],
    });
    expect(result.rejected).toBe(2);
  });

  it('filters by minimum severity', () => {
    const result = normalizeFindings(
      {
        findings: [
          { file: 'src/a.ts', line: 2, severity: 'info', title: 'Info', body: 'Info' },
          {
            file: 'src/a.ts',
            line: 2,
            severity: 'medium',
            title: 'Medium',
            body: 'Medium',
          },
        ],
      },
      { files: FILES, maxFindings: 10, minSeverity: 'medium' },
    );
    expect(result.findings.map((finding) => finding.title)).toEqual(['Medium']);
  });

  it('deduplicates identical findings and respects the cap', () => {
    const finding = {
      file: 'src/a.ts',
      line: 2,
      severity: 'medium',
      title: 'Same',
      body: 'Same',
    };
    const result = run(
      { findings: [finding, finding, { ...finding, title: 'Other' }] },
      1,
    );
    expect(result.findings).toHaveLength(1);
  });

  it('accepts a bare array payload', () => {
    const result = run([
      {
        file: 'src/a.ts',
        line: 2,
        severity: 'medium',
        title: 'Array',
        body: 'Array form',
      },
    ]);
    expect(result.findings).toHaveLength(1);
  });
});
