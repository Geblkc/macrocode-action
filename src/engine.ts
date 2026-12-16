import type { FileDiff } from './diff.js';
import { extractJsonObject, normalizeFindings } from './findings.js';
import type { PullRequestSummary } from './prompt.js';
import { buildSystemPrompt, buildUserPrompt, planBatches } from './prompt.js';
import type { ProviderClient } from './providers/index.js';
import { ProviderError } from './providers/index.js';
import type { Finding, Severity, Usage } from './types.js';

export const DEFAULT_MAX_OUTPUT_TOKENS = 4096;
const PROVIDER_TIMEOUT_MS = 5 * 60 * 1000;

export interface ReviewOptions {
  client: ProviderClient;
  files: readonly FileDiff[];
  pr: PullRequestSummary;
  model: string;
  apiKey: string;
  baseUrl: string;
  language: string;
  severityThreshold: Severity;
  maxFindings: number;
  concurrency?: number;
  /** Test ve ileri düzey kullanım için grup boyutu. */
  maxBatchChars?: number;
}

export interface ReviewOutcome {
  findings: Finding[];
  usage: Usage;
  rejected: number;
  batchCount: number;
  failures: string[];
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  map: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await map(items[index] as T, index);
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * Diff'i gruplara böler, her grubu sağlayıcıya gönderir, dönen JSON'u
 * doğrular. Tek bir grup başarısız olursa diğerleri devam eder; hepsi
 * başarısız olursa ilk hata fırlatılır.
 */
export async function reviewDiff(options: ReviewOptions): Promise<ReviewOutcome> {
  const batches = planBatches(options.files, options.maxBatchChars);
  const system = buildSystemPrompt({
    language: options.language,
    severityThreshold: options.severityThreshold,
    maxFindings: options.maxFindings,
  });

  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  const findings: Finding[] = [];
  const failures: string[] = [];
  let providerFailures = 0;
  let rejected = 0;

  const results = await mapWithConcurrency(
    batches,
    options.concurrency ?? 2,
    async (batch) => {
      const batchFiles = new Map(batch.files.map((file) => [file.path, file]));

      try {
        const response = await options.client.review({
          system,
          user: buildUserPrompt(options.pr, batch.text),
          model: options.model,
          apiKey: options.apiKey,
          baseUrl: options.baseUrl,
          maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        });

        usage.inputTokens += response.usage.inputTokens;
        usage.outputTokens += response.usage.outputTokens;

        const parsed = extractJsonObject(response.text);
        if (parsed === null) {
          failures.push('Model response did not contain a JSON object.');
          return null;
        }

        const normalized = normalizeFindings(parsed, {
          files: batchFiles,
          maxFindings: options.maxFindings,
          minSeverity: options.severityThreshold,
          onRejected: (reason) => {
            console.log(`[macrocode] Dropped finding: ${reason}`);
          },
        });
        rejected += normalized.rejected;
        return normalized.findings;
      } catch (error) {
        const message =
          error instanceof ProviderError
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error);
        providerFailures += 1;
        failures.push(message);
        console.warn(`[macrocode] Review batch failed: ${message}`);
        return null;
      }
    },
  );

  for (const batchFindings of results) {
    if (batchFindings) findings.push(...batchFindings);
  }

  // Sağlayıcı isteklerinin tamamı düştüyse yapılandırma hatalıdır: işi durdur.
  // Yalnızca modelin geçersiz JSON döndürmesi işi durdurmaz; bulgular boş kalır.
  if (batches.length > 0 && providerFailures === batches.length) {
    throw new Error(
      `Every review request failed. Check the provider, model and API key. First error: ${failures[0]}`,
    );
  }

  return {
    findings: findings.slice(0, options.maxFindings),
    usage,
    rejected,
    batchCount: batches.length,
    failures,
  };
}

export { normalizeFindings };
