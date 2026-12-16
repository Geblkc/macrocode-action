import { describe, expect, it } from 'vitest';
import { getInputs } from '../src/inputs.js';

function reader(values: Record<string, string>): (name: string) => string {
  return (name) => values[name] ?? '';
}

describe('getInputs', () => {
  it('applies defaults', () => {
    const inputs = getInputs(reader({ 'api-key': 'sk-test' }));
    expect(inputs.provider).toBe('anthropic');
    expect(inputs.model).toBe('claude-sonnet-4-5');
    expect(inputs.baseUrl).toBe('https://api.anthropic.com');
    expect(inputs.failOn).toBe('high');
    expect(inputs.severityThreshold).toBe('low');
    expect(inputs.commentMode).toBe('review');
    expect(inputs.maxFiles).toBe(50);
    expect(inputs.maxDiffKb).toBe(300);
    expect(inputs.skipIfReviewed).toBe(true);
    expect(inputs.dryRun).toBe(false);
  });

  it('requires an api key', () => {
    expect(() => getInputs(reader({}))).toThrow(/api-key/);
  });

  it('requires base-url for a custom provider', () => {
    expect(() =>
      getInputs(reader({ 'api-key': 'k', provider: 'custom', model: 'local-model' })),
    ).toThrow(/base-url/);
  });

  it('requires a model for a custom provider', () => {
    expect(() =>
      getInputs(
        reader({
          'api-key': 'k',
          provider: 'custom',
          'base-url': 'https://llm.local/v1',
        }),
      ),
    ).toThrow(/model/);
  });

  it('normalises provider, model and base url', () => {
    const inputs = getInputs(
      reader({
        'api-key': 'k',
        provider: 'OpenAI',
        model: 'gpt-custom',
        'base-url': 'https://proxy.example/v1///',
      }),
    );
    expect(inputs.provider).toBe('openai');
    expect(inputs.model).toBe('gpt-custom');
    expect(inputs.baseUrl).toBe('https://proxy.example/v1');
  });

  it('rejects unknown providers and enums', () => {
    expect(() => getInputs(reader({ 'api-key': 'k', provider: 'nope' }))).toThrow(
      /provider/,
    );
    expect(() => getInputs(reader({ 'api-key': 'k', 'fail-on': 'sometimes' }))).toThrow(
      /fail-on/,
    );
    expect(() => getInputs(reader({ 'api-key': 'k', 'comment-mode': 'loud' }))).toThrow(
      /comment-mode/,
    );
  });

  it('rejects out of range numbers', () => {
    expect(() => getInputs(reader({ 'api-key': 'k', 'max-files': '0' }))).toThrow(
      /max-files/,
    );
    expect(() => getInputs(reader({ 'api-key': 'k', 'max-findings': '500' }))).toThrow(
      /max-findings/,
    );
    expect(() => getInputs(reader({ 'api-key': 'k', 'max-files': 'ten' }))).toThrow(
      /max-files/,
    );
  });

  it('parses boolean inputs in common forms', () => {
    expect(getInputs(reader({ 'api-key': 'k', 'dry-run': 'yes' })).dryRun).toBe(true);
    expect(getInputs(reader({ 'api-key': 'k', 'dry-run': 'off' })).dryRun).toBe(false);
    expect(() => getInputs(reader({ 'api-key': 'k', 'dry-run': 'maybe' }))).toThrow(
      /dry-run/,
    );
  });

  it('parses glob lists', () => {
    const inputs = getInputs(
      reader({
        'api-key': 'k',
        paths: 'src/**, docs/**',
        ignore: '**/*.lock\n**/dist/**',
      }),
    );
    expect(inputs.include).toEqual(['src/**', 'docs/**']);
    expect(inputs.ignore).toEqual(['**/*.lock', '**/dist/**']);
  });
});
