import { appendFileSync } from 'node:fs';
import { EOL } from 'node:os';

/**
 * GitHub Actions ile konuşmak için gereken en küçük yardımcı küme.
 * `@actions/core` yerine kullanılır: sıfır çalışma zamanı bağımlılığı,
 * ~40 KB paket boyutu ve denetlenebilir tek dosya.
 */

export interface AnnotationProperties {
  title?: string;
  file?: string;
  startLine?: number;
  endLine?: number;
}

export function escapeData(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

export function escapeProperty(value: string): string {
  return escapeData(value).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

const INPUT_PREFIX = 'INPUT_';

/** `INPUT_<NAME>` ortam değişkenini okur (boşluklar `_` olur, değer trim edilir). */
export function getInput(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const key = `${INPUT_PREFIX}${name.replace(/ /g, '_').toUpperCase()}`;
  return (env[key] ?? '').trim();
}

/** Loglarda değeri maskeler. Boş değer için komut yazmaz. */
export function setSecret(value: string): void {
  if (!value) return;
  process.stdout.write(`::add-mask::${escapeData(value)}${EOL}`);
}

export function info(message: string): void {
  process.stdout.write(`${message}${EOL}`);
}

function issue(
  kind: 'error' | 'warning' | 'notice',
  message: string,
  properties: AnnotationProperties = {},
): void {
  const parts: string[] = [];
  if (properties.title) parts.push(`title=${escapeProperty(properties.title)}`);
  if (properties.file) parts.push(`file=${escapeProperty(properties.file)}`);
  if (properties.startLine !== undefined) parts.push(`line=${properties.startLine}`);
  if (properties.endLine !== undefined) parts.push(`endLine=${properties.endLine}`);
  const suffix = parts.length > 0 ? ` ${parts.join(',')}` : '';
  process.stdout.write(`::${kind}${suffix}::${escapeData(message)}${EOL}`);
}

export function error(message: string, properties?: AnnotationProperties): void {
  issue('error', message, properties);
}

export function warning(message: string, properties?: AnnotationProperties): void {
  issue('warning', message, properties);
}

export function notice(message: string, properties?: AnnotationProperties): void {
  issue('notice', message, properties);
}

function appendToFile(envName: string, content: string): boolean {
  const target = process.env[envName];
  if (!target) return false;
  appendFileSync(target, content);
  return true;
}

/** Tek satırlık değerler için çıktı yazar (GITHUB_OUTPUT dosyasına). */
export function setOutput(name: string, value: string): void {
  const line = `${name}=${value}${EOL}`;
  if (!appendToFile('GITHUB_OUTPUT', line)) info(`Output ${name}=${value}`);
}

/** İş özetine Markdown ekler (GITHUB_STEP_SUMMARY). */
export function appendSummary(markdown: string): void {
  const body = markdown.endsWith('\n') ? markdown : `${markdown}\n`;
  if (!appendToFile('GITHUB_STEP_SUMMARY', body)) info(body.trimEnd());
}

/** İşi başarısız işaretler; çıkış kodu 1 olur. */
export function setFailed(message: string): void {
  error(message);
  process.exitCode = 1;
}
