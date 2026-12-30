import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatDate } from '@/lib/format'
import { sourceName } from '@/lib/source-names'
import { safeHttpUrl } from '@/lib/url'

type Row = { year: number; source: { name: string; url: string }; fetchedAt: string }

/** One line for a block that covers several years: a link per year and the newest fetch date. */
export default function SourceLine({ rows, dict, locale }: { rows: Row[]; dict: Dictionary; locale: Locale }) {
  const zh = locale === 'zh'
  const colon = zh ? '：' : ': '
  const names = [...new Set(rows.map((r) => r.source.name))]
  return names.map((name) => {
    const own = rows.filter((r) => r.source.name === name).sort((a, b) => a.year - b.year)
    const newest = own.reduce((a, r) => (r.fetchedAt > a ? r.fetchedAt : a), own[0].fetchedAt)
    const [before, after] = dict.program.announced.split('{years}')
    return (
      <p key={name} className="text-xs leading-relaxed text-subtle">
        {dict.common.source}
        {colon}
        {sourceName(name, locale)}
        {zh ? '（' : ', '}
        {before}
        {own.map((r, i) => {
          const url = safeHttpUrl(r.source.url)
          const label = zh ? r.year - 1911 : r.year
          return (
            <span key={r.year}>
              {i > 0 && (zh ? '／' : ' / ')}
              {url ? (
                <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                  {label}
                </a>
              ) : (
                label
              )}
            </span>
          )
        })}
        {after}
        {zh && '）'}
        {' · '}
        {dict.program.retrieved}
        {colon}
        <time dateTime={newest}>{formatDate(newest, locale)}</time>
      </p>
    )
  })
}
