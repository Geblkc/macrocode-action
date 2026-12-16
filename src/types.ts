/** Paylaşılan tipler. */

export const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'] as const;

export type Severity = (typeof SEVERITIES)[number];

/** Severity sıralaması; karşılaştırma ve eşik kontrolleri için. */
export const SEVERITY_RANK: Record<Severity, number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export type Side = 'RIGHT' | 'LEFT';

/** Modelin ürettiği, diff'e karşı doğrulanmış tek bir bulgu. */
export interface Finding {
  file: string;
  line: number;
  side: Side;
  severity: Severity;
  title: string;
  body: string;
  suggestion?: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export function isSeverity(value: string): value is Severity {
  return (SEVERITIES as readonly string[]).includes(value);
}
