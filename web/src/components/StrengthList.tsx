import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import type { SchoolDetail } from '@/lib/queries/school'
import { strengthFieldLabel } from '@/lib/strength-labels'
import NoData from './NoData'

export default function StrengthList({
  strengths,
  locale,
  dict,
}: {
  strengths: SchoolDetail['strengths']
  locale: Locale
  dict: Dictionary
}) {
  const t = dict.school
  if (strengths.fields.length === 0) return <NoData label={strengths.checked ? t.strengthsNone : t.strengthsPending} />
  const num = (n: number) => n.toLocaleString(locale === 'zh' ? 'zh-TW' : 'en-US')
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {strengths.fields.map((f) => (
          <li key={f.name} className="flex flex-wrap items-baseline gap-x-3 text-sm">
            <span className="font-medium break-words">{strengthFieldLabel(f.name, locale)}</span>
            <span className="text-subtle">{t.works.replace('{n}', num(f.works))}</span>
          </li>
        ))}
      </ul>
      {strengths.topics.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">{t.topTopics}</h3>
          <ol className="mt-1 list-inside list-decimal space-y-1 text-sm">
            {strengths.topics.map((x) => (
              <li key={`${x.field}-${x.name}`} className="break-words">
                {x.name}{' '}
                <span className="text-subtle">
                  ({strengthFieldLabel(x.field, locale)} · {num(x.works)})
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-xs text-subtle">{t.strengthsNote}</p>
    </div>
  )
}
