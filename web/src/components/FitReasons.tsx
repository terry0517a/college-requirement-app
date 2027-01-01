import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import type { Reason } from '@/lib/fit/types'
import { formatMoney, listSep } from '@/lib/format'
import SourceNote from './SourceNote'

/** Fill {placeholders} in a template; unknown placeholders are left as-is. */
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m)
}

type Labels = Dictionary['fit']

/** Subject name for the page's language; anything that is not a known subject is shown as it is. */
export function subjectName(subject: string, labels: Labels): string {
  return Object.hasOwn(labels.subjects, subject) ? labels.subjects[subject as keyof Labels['subjects']] : subject
}

/** "英文+自然" -> "英文＋自然合計": several subjects always read as a sum. */
function subjectSum(subjects: string, labels: Labels, locale: Locale): string {
  const names = subjects.split('+').map((s) => subjectName(s, labels))
  if (names.length === 1) return names[0]
  return fill(labels.reasons.sum, { subjects: names.join(locale === 'zh' ? '＋' : ' + ') })
}

/** Names of official review items ("J,G") in the page's language. */
export function reviewNames(codes: readonly string[], names: Labels['reviewNames'], locale: Locale): string {
  return codes.map((c) => names[c as keyof Labels['reviewNames']] ?? c).join(listSep(locale))
}

/** "國文 15, 英文 14" (built in compute.ts) in the page's language. */
function levelList(raw: string, labels: Labels, locale: Locale): string {
  return raw
    .split(', ')
    .map((x) => {
      const [subject, level] = x.split(' ')
      return `${subjectName(subject, labels)} ${level}`
    })
    .join(listSep(locale))
}

export function reasonText(r: Reason, labels: Labels, locale: Locale = 'zh'): string {
  const params: Record<string, string> = {}
  for (const [k, v] of Object.entries(r.params)) params[k] = String(v)
  if (typeof params.basis === 'string' && params.basis in labels.basis) {
    params.basis = labels.basis[params.basis as keyof typeof labels.basis]
  }
  for (const k of ['tuition', 'budget'] as const) {
    const v = r.params[k]
    if (typeof v === 'number') params[k] = formatMoney(v, 'USD', locale)
  }
  if (params.subject !== undefined) params.subject = subjectName(params.subject, labels)
  if (params.years !== undefined) params.years = params.years.split(',').join(listSep(locale))
  if (params.codes !== undefined) params.items = reviewNames(params.codes.split(','), labels.reviewNames, locale)
  if (r.key === 'convertedFromGsat') params.gsat = levelList(params.gsat, labels, locale)
  if (r.key === 'sieveMargin') {
    const margin = Number(r.params.margin)
    params.subjects = subjectSum(params.subjects, labels, locale)
    params.gap = String(Math.abs(margin))
    const { sieveBelow, sieveEqual, sieveAbove } = labels.reasons
    return fill(margin < 0 ? sieveBelow : margin === 0 ? sieveEqual : sieveAbove, params)
  }
  if (r.key === 'techMargin') {
    const margin = Number(r.params.margin)
    params.gap = String(Math.abs(margin))
    const { techBelow, techEqual, techAbove } = labels.reasons
    return fill(margin < 0 ? techBelow : margin === 0 ? techEqual : techAbove, params)
  }
  return fill(labels.reasons[r.key], params)
}

export default function FitReasons({
  reasons,
  labels,
  locale = 'zh',
}: {
  reasons: Reason[]
  labels: Labels
  locale?: Locale
}) {
  if (reasons.length === 0) return null
  return (
    <ul className="space-y-1 text-sm">
      {reasons.map((r, i) => (
        <li key={`${r.key}-${i}`}>
          <p className="break-words">{reasonText(r, labels, locale)}</p>
          {r.source && (
            <SourceNote
              name={r.source.name}
              url={r.source.url}
              fetchedAt={r.source.fetchedAt}
              locale={locale}
              labels={{ source: labels.source, fetched: labels.fetched }}
            />
          )}
        </li>
      ))}
    </ul>
  )
}
