type Named = { nameZh: string | null; nameEn: string | null }

/** Full-width to half-width, lower case, no spaces, 台 = 臺. */
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replaceAll('台', '臺')

// Endings that say what kind of unit it is, not what it teaches.
const UNIT = /學士學位學程|學位學程|學士班|學程|學系/g
const SHORT_FORM = /^\p{Script=Han}{2,4}$/u

/** 資工 → 資訊工程學系: the characters appear in this order. */
function isShortFormOf(short: string, name: string): boolean {
  let from = 0
  for (const ch of short) {
    const at = name.indexOf(ch, from)
    if (at < 0) return false
    from = at + ch.length
  }
  return true
}

/** Programs whose name contains the text, or that the text abbreviates (資工, 電機系). Keeps the order. */
export function matchPrograms<T extends Named>(items: T[], text: string): T[] {
  const q = normalize(text)
  if (!q) return items
  const direct = (p: T) => [p.nameZh, p.nameEn].some((n) => n !== null && normalize(n).includes(q))
  // 醫學系 typed in full means that name; 資工系 only exists as a short form.
  if (q.endsWith('系')) {
    const hits = items.filter(direct)
    if (hits.length > 0) return hits
  }
  const short = q.replace(/系$/, '')
  if (!SHORT_FORM.test(short)) return items.filter(direct)
  return items.filter(
    (p) => direct(p) || (p.nameZh !== null && isShortFormOf(short, normalize(p.nameZh).replace(UNIT, ''))),
  )
}
