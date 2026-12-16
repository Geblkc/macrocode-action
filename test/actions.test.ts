import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendSummary,
  escapeData,
  escapeProperty,
  getInput,
  setOutput,
  setSecret,
} from '../src/actions.js';

const tempDirs: string[] = [];

function tempFile(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'macrocode-action-test-'));
  tempDirs.push(dir);
  return join(dir, name);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('escapeData / escapeProperty', () => {
  it('escapes workflow command characters', () => {
    expect(escapeData('a%b\r\nc')).toBe('a%25b%0D%0Ac');
    expect(escapeProperty('a,b:c%')).toBe('a%2Cb%3Ac%25');
  });
});

describe('getInput', () => {
  it('reads INPUT_ variables, upper-cases names and trims values', () => {
    const env = { 'INPUT_API-KEY': '  key  ', 'INPUT_DRY-RUN': 'true' };
    expect(getInput('api-key', env)).toBe('key');
    expect(getInput('dry-run', env)).toBe('true');
    expect(getInput('missing', env)).toBe('');
  });
});

describe('setOutput / appendSummary', () => {
  it('writes key=value lines to GITHUB_OUTPUT', () => {
    const file = tempFile('output');
    process.env.GITHUB_OUTPUT = file;
    setOutput('findings', '3');
    setOutput('blocking', 'false');
    const content = readFileSync(file, 'utf8');
    expect(content).toContain('findings=3');
    expect(content).toContain('blocking=false');
    delete process.env.GITHUB_OUTPUT;
  });

  it('appends summaries with a trailing newline', () => {
    const file = tempFile('summary');
    process.env.GITHUB_STEP_SUMMARY = file;
    appendSummary('## Summary');
    appendSummary('next line\n');
    const content = readFileSync(file, 'utf8');
    expect(content).toBe('## Summary\nnext line\n');
    delete process.env.GITHUB_STEP_SUMMARY;
  });
});

describe('setSecret', () => {
  it('does not emit a command for an empty value', () => {
    const write = process.stdout.write;
    let output = '';
    process.stdout.write = ((chunk: string) => {
      output += chunk;
      return true;
    }) as typeof process.stdout.write;
    try {
      setSecret('');
      expect(output).toBe('');
      setSecret('abc');
      expect(output).toContain('::add-mask::abc');
    } finally {
      process.stdout.write = write;
    }
  });
});
