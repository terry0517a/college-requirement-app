/** Years a programme has data for, per block of the programme page. */
export type ProgramYears = {
  id: number
  nameZh: string | null
  apply: number[]
  sieve: number[]
  distribution: number[]
}

export type Sibling = { id: number; nameZh: string; apply: boolean; sieve: boolean; distribution: boolean }

const BLOCKS = ['apply', 'sieve', 'distribution'] as const

/** 醫學系(自費), 醫學系(公費生) and 醫學系A組 are all 醫學系. Empty when nothing is left to compare. */
export function baseName(nameZh: string | null): string {
  return (nameZh ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/台/g, '臺')
    .replace(/\(.*$/, '')
    .replace(/(?:[A-Z]{1,5}\d?|[甲乙丙丁戊己庚辛壬癸])組$/, '')
}

/** The other programmes of the same school that share this one's base name. */
export function familyOf(id: number, rows: ProgramYears[]): Sibling[] {
  const base = baseName(rows.find((r) => r.id === id)?.nameZh ?? null)
  if (!base) return []
  return rows
    .filter((r) => r.id !== id && r.nameZh !== null && baseName(r.nameZh) === base)
    .map((r) => ({
      id: r.id,
      nameZh: r.nameZh!,
      apply: r.apply.length > 0,
      sieve: r.sieve.length > 0,
      distribution: r.distribution.length > 0,
    }))
}

/**
 * The years a name appears in, oldest first, when the name looks discontinued; otherwise null.
 * Each block is compared with the newest year the school has for that same block, because next
 * year's rules come out long before next year's scores: a placement-only programme is not old
 * just because the school already has newer application rules.
 */
export function outdatedYears(id: number, rows: ProgramYears[]): number[] | null {
  const own = rows.find((r) => r.id === id)
  if (!own) return null
  const years = new Set<number>()
  for (const b of BLOCKS) {
    if (own[b].length === 0) continue
    if (Math.max(...own[b]) >= Math.max(...rows.flatMap((r) => r[b]))) return null
    for (const y of own[b]) years.add(y)
  }
  return years.size > 0 ? [...years].sort((a, b) => a - b) : null
}
