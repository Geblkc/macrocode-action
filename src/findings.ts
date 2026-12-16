import { isValidLocation, type FileDiff } from './diff.js';
import {
  SEVERITY_RANK,
  isSeverity,
  type Finding,
  type Side,
  type Severity,
} from './types.js';

/**
 * Modelden gelen metinden JSON nesnesini çıkarır. Kod bloğu, açıklama veya
 * fazladan metin olsa bile ilk dengeli `{...}` bloğunu bulur.
 */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidates = fenced?.[1] ? [fenced[1].trim(), trimmed] : [trimmed];

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Dengeli parantez taramasına düş.
    }
    const start = candidate.indexOf('{');
    if (start === -1) continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < candidate.length; i += 1) {
      const char = candidate[i] as string;
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(candidate.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

interface RawFinding {
  file?: unknown;
  line?: unknown;
  side?: unknown;
  severity?: unknown;
  title?: unknown;
  body?: unknown;
  suggestion?: unknown;
}

function asString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function asLine(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim()))
    return Number(value.trim());
  return null;
}

export interface NormalizeOptions {
  files: ReadonlyMap<string, FileDiff>;
  maxFindings: number;
  minSeverity: Severity;
  /** Diff'te olmayan bulguları da saymak için (tanılama). */
  onRejected?: (reason: string, raw: unknown) => void;
}

export interface NormalizeResult {
  findings: Finding[];
  rejected: number;
}

/**
 * Modelin döndürdüğü ham JSON'u doğrulanmış bulgulara çevirir.
 * - Dosya diff kümesinde olmalı.
 * - Satır, ilgili tarafta gerçekten bulunmalı.
 * - Severity eşiğin altındaysa düşürülür.
 * - Aynı dosya/satır/başlık tekrarı ayıklanır.
 */
export function normalizeFindings(
  payload: unknown,
  options: NormalizeOptions,
): NormalizeResult {
  const container = payload as { findings?: unknown } | null;
  const list = Array.isArray(container?.findings)
    ? container.findings
    : Array.isArray(payload)
      ? payload
      : [];

  const seen = new Set<string>();
  const findings: Finding[] = [];
  let rejected = 0;

  for (const item of list) {
    const raw = (item ?? {}) as RawFinding;
    const file = asString(raw.file, 500);
    const line = asLine(raw.line);
    const sideRaw = asString(raw.side, 10).toUpperCase();
    const side: Side = sideRaw === 'LEFT' ? 'LEFT' : 'RIGHT';
    const severityRaw = asString(raw.severity, 20).toLowerCase() || 'medium';
    const title = asString(raw.title, 160);
    const body = asString(raw.body, 4000);

    if (!file || line === null || !title || !body) {
      rejected += 1;
      options.onRejected?.('missing file, line, title or body', item);
      continue;
    }
    if (!isSeverity(severityRaw)) {
      rejected += 1;
      options.onRejected?.(`unknown severity "${severityRaw}"`, item);
      continue;
    }
    const severity = severityRaw;
    if (SEVERITY_RANK[severity] < SEVERITY_RANK[options.minSeverity]) continue;
    if (!isValidLocation(options.files, { file, line, side })) {
      rejected += 1;
      options.onRejected?.(
        `line ${side}:${line} is not part of the diff for ${file}`,
        item,
      );
      continue;
    }

    const suggestion = asString(raw.suggestion, 4000) || undefined;
    const key = `${file}:${side}:${line}:${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    findings.push({ file, line, side, severity, title, body, suggestion });
  }

  findings.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );

  return { findings: findings.slice(0, options.maxFindings), rejected };
}
