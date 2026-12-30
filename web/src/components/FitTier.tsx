import type { Dictionary } from '@/i18n/dictionaries'
import type { Special } from '@/lib/fit/special'
import type { FitResult, Tier } from '@/lib/fit/types'

type Labels = Dictionary['fit']

const TIER_STYLE: Record<Tier, string> = {
  reach: 'border-red-600 text-red-700 dark:text-red-400',
  match: 'border-amber-600 text-amber-700 dark:text-amber-400',
  safety: 'border-green-700 text-green-800 dark:text-green-400',
  insufficient: 'border-line text-subtle',
}

/** The tier with an optional plain-language note beside it. */
export function TierBadge({ fit, labels, note }: { fit: FitResult; labels: Labels; note?: string }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span data-tier={fit.tier} className={`rounded-lg border px-2 py-0.5 text-sm font-medium ${TIER_STYLE[fit.tier]}`}>
        {labels[fit.tier]}
      </span>
      {note && <span className="text-xs text-subtle">{note}</span>}
      {fit.approximate && <span className="text-xs text-subtle">{labels.approximate}</span>}
    </p>
  )
}

export function specialLabel(s: Special, labels: Labels): string {
  return s.kind === 'disadvantaged' ? labels.special[s.rule] : labels.special[s.kind]
}

/** Why a programme is not an ordinary choice this year; nothing for ordinary programmes. */
export function FitTags({ special, oldYear, labels }: { special: Special | null; oldYear: number | null; labels: Labels }) {
  if (!special && oldYear === null) return null
  return (
    <ul className="flex flex-wrap gap-1.5">
      {special && <li className="chip">{specialLabel(special, labels)}</li>}
      {oldYear !== null && <li className="chip">{labels.oldYear.replace('{year}', String(oldYear))}</li>}
    </ul>
  )
}
