import { describe, expect, it } from 'vitest';
import { globToRegExp, isIncluded, matchesAny, parseGlobList } from '../src/globs.js';

describe('globToRegExp', () => {
  it('matches a single path segment with *', () => {
    const re = globToRegExp('src/*.ts');
    expect(re.test('src/index.ts')).toBe(true);
    expect(re.test('src/lib/index.ts')).toBe(false);
  });

  it('matches nested paths with **', () => {
    const re = globToRegExp('src/**/*.ts');
    expect(re.test('src/index.ts')).toBe(true);
    expect(re.test('src/lib/deep/file.ts')).toBe(true);
    expect(re.test('test/index.ts')).toBe(false);
  });

  it('escapes regular expression characters', () => {
    const re = globToRegExp('a+b(c).ts');
    expect(re.test('a+b(c).ts')).toBe(true);
    expect(re.test('aab(c).ts')).toBe(false);
  });
});

describe('parseGlobList', () => {
  it('splits on commas and newlines and trims', () => {
    expect(parseGlobList('**/*.lock,\n dist/** ')).toEqual(['**/*.lock', 'dist/**']);
  });

  it('drops empty entries', () => {
    expect(parseGlobList(' , \n ')).toEqual([]);
  });
});

describe('isIncluded', () => {
  it('includes everything when no include globs are set', () => {
    expect(isIncluded('src/a.ts', [], ['**/*.lock'])).toBe(true);
  });

  it('honours include globs', () => {
    expect(isIncluded('src/a.ts', ['src/**'], [])).toBe(true);
    expect(isIncluded('docs/a.md', ['src/**'], [])).toBe(false);
  });

  it('lets ignore win over include', () => {
    expect(isIncluded('src/a.lock', ['src/**'], ['**/*.lock'])).toBe(false);
  });

  it('matchesAny works with several patterns', () => {
    expect(matchesAny('pnpm-lock.yaml', ['**/yarn.lock', '**/pnpm-lock.yaml'])).toBe(
      true,
    );
  });
});
