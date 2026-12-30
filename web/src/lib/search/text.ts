// Text folding shared by every search box. The SQL side of the same folding is in sql.ts.

/** What the user typed, made safe to store in a URL, a cache key or a query: control characters
 *  (PostgreSQL text cannot hold NUL) and invisible format characters go, whitespace is collapsed. */
export function cleanQuery(raw: string, max: number): string {
  const s = raw.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').trim()
  return [...s].slice(0, max).join('').trim()
}

/** Width, case and 臺/台 folded. */
export const fold = (s: string): string => s.normalize('NFKC').toLowerCase().replaceAll('臺', '台')

/** Folded, without spaces: the form Chinese names are compared in. */
export const compact = (s: string): string => fold(s).replace(/\s+/g, '')

export const hasCjk = (s: string): boolean => /[\p{Script=Han}\p{Script=Bopomofo}]/u.test(s)

/** Letter/number words of a folded string: "Texas A&M" -> ["texas", "a", "m"]. */
export const words = (s: string): string[] => fold(s).match(/[\p{L}\p{N}]+/gu) ?? []
