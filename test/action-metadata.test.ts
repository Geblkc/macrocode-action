import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = new URL('..', import.meta.url);
const metadata = parse(readFileSync(new URL('action.yml', root), 'utf8')) as {
  name: string;
  description: string;
  author?: string;
  branding?: { icon?: string; color?: string };
  inputs?: Record<string, { description?: string; required?: boolean; default?: string }>;
  outputs?: Record<string, { description?: string }>;
  runs: { using: string; main: string };
};

/** action.yml ile kodun ayni girdi kumesini kullanmasi icin bekci liste. */
const EXPECTED_INPUTS = [
  'api-key',
  'provider',
  'model',
  'base-url',
  'github-token',
  'fail-on',
  'severity-threshold',
  'comment-mode',
  'review-language',
  'paths',
  'ignore',
  'max-findings',
  'max-files',
  'max-diff-kb',
  'skip-if-reviewed',
  'dry-run',
];

const EXPECTED_OUTPUTS = [
  'findings',
  'blocking',
  'review-url',
  'usage-tokens',
  'skipped',
];

describe('action.yml', () => {
  it('declares the fields GitHub Marketplace requires', () => {
    expect(metadata.name).toBe('MacroCode Review');
    expect(metadata.name.length).toBeLessThanOrEqual(60);
    expect(metadata.description.length).toBeLessThanOrEqual(125);
    expect(metadata.author).toBeTruthy();
    expect(metadata.runs.using).toBe('node24');
    expect(metadata.runs.main).toBe('dist/index.js');
    expect(existsSync(new URL(metadata.runs.main, root))).toBe(true);
  });

  it('has valid branding', () => {
    expect(metadata.branding?.icon).toBe('message-square');
    expect([
      'white',
      'black',
      'yellow',
      'blue',
      'green',
      'orange',
      'red',
      'purple',
      'gray-dark',
    ]).toContain(metadata.branding?.color);
  });

  it('keeps the input list in sync with the code', () => {
    expect(Object.keys(metadata.inputs ?? {}).sort()).toEqual(
      [...EXPECTED_INPUTS].sort(),
    );
    const source = readFileSync(new URL('src/inputs.ts', root), 'utf8');
    for (const name of EXPECTED_INPUTS) {
      expect(source, `inputs.ts does not read "${name}"`).toContain(`'${name}'`);
    }
  });

  it('keeps the output list in sync with the code', () => {
    expect(Object.keys(metadata.outputs ?? {}).sort()).toEqual(
      [...EXPECTED_OUTPUTS].sort(),
    );
    const source = readFileSync(new URL('src/run.ts', root), 'utf8');
    const used = new Set(
      [...source.matchAll(/setOutput\('([a-z0-9-]+)'/g)].map(
        (match) => match[1] as string,
      ),
    );
    expect([...used].sort()).toEqual([...EXPECTED_OUTPUTS].sort());
  });

  it('describes every input and output', () => {
    for (const [name, input] of Object.entries(metadata.inputs ?? {})) {
      expect(input.description, name).toBeTruthy();
    }
    for (const [name, output] of Object.entries(metadata.outputs ?? {})) {
      expect(output.description, name).toBeTruthy();
    }
  });
});
