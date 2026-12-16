/** Birleşik diff (unified diff) ayrıştırma ve bulgu doğrulama yardımcıları. */

export type DiffLineKind = 'add' | 'del' | 'ctx';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  /** Eski dosyadaki satır numarası (`add` için null). */
  oldLine: number | null;
  /** Yeni dosyadaki satır numarası (`del` için null). */
  newLine: number | null;
}

export interface Hunk {
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: DiffLine[];
}

export interface FileDiff {
  path: string;
  previousPath?: string;
  status: string;
  additions: number;
  deletions: number;
  hunks: Hunk[];
  /** GitHub inline yorumlarının RIGHT tarafında kabul ettiği satırlar. */
  rightLines: Set<number>;
  /** GitHub inline yorumlarının LEFT tarafında kabul ettiği satırlar. */
  leftLines: Set<number>;
  /** Prompt bütçesi için diff metninin yaklaşık boyu. */
  patchChars: number;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;

/**
 * `patch` alanını (GitHub PR files API) hunk'lara ayırır.
 * Hunk sonu, başlıktaki satır sayıları tükenince belirlenir; böylece içeriği
 * `+++` ile başlayan bir ekleme satırı dosya başlığı sanılmaz.
 */
export function parsePatch(patch: string): Hunk[] {
  const rawLines = patch.split('\n');
  const hunks: Hunk[] = [];
  let index = 0;

  while (index < rawLines.length) {
    const raw = rawLines[index] as string;
    const match = HUNK_HEADER.exec(raw);
    if (!match) {
      index += 1;
      continue;
    }

    const oldStart = Number(match[1]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newStart = Number(match[3]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);

    const hunk: Hunk = {
      header: raw,
      oldStart,
      oldCount,
      newStart,
      newCount,
      lines: [],
    };

    let oldLine = oldStart;
    let newLine = newStart;
    let oldRemaining = oldCount;
    let newRemaining = newCount;
    index += 1;

    while (index < rawLines.length && (oldRemaining > 0 || newRemaining > 0)) {
      const line = rawLines[index] as string;
      if (line === '' && index === rawLines.length - 1) break;
      // "\ No newline at end of file" — satır sayılmaz.
      if (line.startsWith('\\')) {
        index += 1;
        continue;
      }

      const marker = line[0];
      const text = line.slice(1);

      if (marker === '+') {
        hunk.lines.push({ kind: 'add', text, oldLine: null, newLine });
        newLine += 1;
        newRemaining -= 1;
      } else if (marker === '-') {
        hunk.lines.push({ kind: 'del', text, oldLine, newLine: null });
        oldLine += 1;
        oldRemaining -= 1;
      } else if (marker === ' ' || line === '') {
        hunk.lines.push({ kind: 'ctx', text: line === '' ? '' : text, oldLine, newLine });
        oldLine += 1;
        newLine += 1;
        oldRemaining -= 1;
        newRemaining -= 1;
      } else {
        break;
      }
      index += 1;
    }

    hunks.push(hunk);
  }

  return hunks;
}

export interface FileMeta {
  path: string;
  previousPath?: string;
  status: string;
  additions: number;
  deletions: number;
}

/** Diff'ten doğrulanabilir satır kümelerini çıkarır. */
export function buildFileDiff(meta: FileMeta, patch: string): FileDiff {
  const hunks = parsePatch(patch);
  const rightLines = new Set<number>();
  const leftLines = new Set<number>();

  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.newLine !== null) rightLines.add(line.newLine);
      if (line.oldLine !== null) leftLines.add(line.oldLine);
    }
  }

  return {
    path: meta.path,
    previousPath: meta.previousPath,
    status: meta.status,
    additions: meta.additions,
    deletions: meta.deletions,
    hunks,
    rightLines,
    leftLines,
    patchChars: patch.length,
  };
}

export interface FindingLocation {
  file: string;
  line: number;
  side: 'RIGHT' | 'LEFT';
}

/**
 * Bulgunun hedef satırı gerçekten diff içinde mi? GitHub, diff dışındaki
 * satırlara inline yorum gönderimini 422 ile reddeder; bu yüzden yayından
 * önce doğrulanır.
 */
export function isValidLocation(
  files: ReadonlyMap<string, FileDiff>,
  loc: FindingLocation,
): boolean {
  const file = files.get(loc.file);
  if (!file) return false;
  if (!Number.isInteger(loc.line) || loc.line <= 0) return false;
  return loc.side === 'LEFT'
    ? file.leftLines.has(loc.line)
    : file.rightLines.has(loc.line);
}

export interface SelectionResult {
  selected: FileDiff[];
  skipped: { path: string; reason: string }[];
  totalDiffChars: number;
}

/**
 * PR dosyalarını filtrelere ve bütçelere göre seçer. Sıra korunur;
 * dosya sayısı ve toplam diff boyu ayrı ayrı sınırlanır.
 */
export function selectFiles(
  files: {
    filename: string;
    previousFilename?: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }[],
  options: {
    include: readonly string[];
    ignore: readonly string[];
    maxFiles: number;
    maxDiffChars: number;
    isIncluded: (
      path: string,
      include: readonly string[],
      ignore: readonly string[],
    ) => boolean;
  },
): SelectionResult {
  const selected: FileDiff[] = [];
  const skipped: { path: string; reason: string }[] = [];
  let totalDiffChars = 0;

  for (const file of files) {
    if (selected.length >= options.maxFiles) {
      skipped.push({ path: file.filename, reason: 'max-files budget reached' });
      continue;
    }
    if (file.status === 'removed') {
      skipped.push({ path: file.filename, reason: 'deleted file' });
      continue;
    }
    if (!file.patch) {
      skipped.push({
        path: file.filename,
        reason: 'no reviewable patch (binary or too large)',
      });
      continue;
    }
    if (!options.isIncluded(file.filename, options.include, options.ignore)) {
      skipped.push({ path: file.filename, reason: 'filtered by paths/ignore' });
      continue;
    }

    const diff = buildFileDiff(
      {
        path: file.filename,
        previousPath: file.previousFilename,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
      },
      file.patch,
    );

    if (totalDiffChars + diff.patchChars > options.maxDiffChars) {
      skipped.push({ path: file.filename, reason: 'max-diff-kb budget reached' });
      continue;
    }

    totalDiffChars += diff.patchChars;
    selected.push(diff);
  }

  return { selected, skipped, totalDiffChars };
}
