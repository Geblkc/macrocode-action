/**
 * Glob -> RegExp. Cift yildiz her seyi (dizin ayirici dahil), tek yildiz tek
 * segmenti, soru isareti tek karakteri esler. Bastaki cift yildiz + egik cizgi
 * istege bagli dizin anlamina gelir.
 */
export function globToRegExp(glob: string): RegExp {
  let out = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i] as string;
    if (char === '*') {
      if (glob[i + 1] === '*') {
        i += 1;
        if (glob[i + 1] === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
      continue;
    }
    if (char === '?') {
      out += '[^/]';
      continue;
    }
    if ('\\^$.|+()[]{}'.includes(char)) {
      out += `\\${char}`;
      continue;
    }
    out += char;
  }
  return new RegExp(`${out}$`);
}

/** Virgul veya satir sonu ile ayrilmis glob listesini diziye cevirir. */
export function parseGlobList(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Yol, glob listelerinden herhangi biriyle eslesiyor mu? */
export function matchesAny(path: string, globs: readonly string[]): boolean {
  return globs.some((glob) => globToRegExp(glob).test(path));
}

/**
 * Bir yolun incelenip incelenmeyecegine karar verir.
 * `include` bossa tum yollar dahildir; `ignore` her zaman kazanir.
 */
export function isIncluded(
  path: string,
  include: readonly string[],
  ignore: readonly string[],
): boolean {
  if (include.length > 0 && !matchesAny(path, include)) return false;
  return !matchesAny(path, ignore);
}
