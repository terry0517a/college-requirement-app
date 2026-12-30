'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { displayName } from '@/lib/names'
import { matchPrograms } from '@/lib/program-filter'

export type ProgramRow = {
  id: number
  nameZh: string | null
  nameEn: string | null
  /** Field of study, already in the page's language. */
  field: { code: string; label: string } | null
  hasApply: boolean
  hasSieve: boolean
  distribution: { year: number; minScore: number | null } | null
  oldOnly: boolean
}

type Labels = Pick<
  Dictionary['school'],
  | 'programName' | 'field' | 'badgeApply' | 'badgeSieve' | 'badgeDistribution' | 'markApply' | 'markSieve'
  | 'markDistribution' | 'has' | 'hasNot' | 'programsCaption' | 'filterLabel' | 'filterPlaceholder' | 'filterCount'
  | 'filterNone' | 'filterClear' | 'allFields' | 'otherField' | 'oldTitle' | 'oldNote'
>

/** Below this a list is read at a glance and needs no filter. */
const FILTER_FROM = 10
const NO_FIELD = 'none'
const codeOf = (p: ProgramRow) => p.field?.code ?? NO_FIELD

/** A Taiwanese school's programs with a name filter and field chips. The server renders the full list. */
export default function ProgramList({
  rows,
  locale,
  labels: t,
  noData,
}: {
  rows: ProgramRow[]
  locale: Locale
  labels: Labels
  noData: string
}) {
  const [text, setText] = useState('')
  const [field, setField] = useState<string | null>(null)

  const current = rows.filter((p) => !p.oldOnly)
  const old = rows.filter((p) => p.oldOnly)
  const inField = (list: ProgramRow[]) => (field === null ? list : list.filter((p) => codeOf(p) === field))
  const textHits = matchPrograms(current, text)
  const shown = inField(textHits)
  const oldShown = inField(matchPrograms(old, text))
  const chips = [...new Map(current.map((p) => [codeOf(p), p.field?.label ?? t.otherField]))]
  const onlyOldMatches = shown.length === 0 && oldShown.length > 0
  const clear = () => {
    setText('')
    setField(null)
  }
  const chip = (code: string | null, label: string, n: number) => (
    <button
      key={code ?? 'all'}
      type="button"
      aria-pressed={field === code}
      onClick={() => setField(field === code ? null : code)}
      className={`rounded-lg border px-2.5 py-1 text-sm ${
        field === code ? 'border-ink bg-tint font-medium' : 'border-line bg-surface hover:border-ink'
      }`}
    >
      {label} <span className="text-subtle tabular-nums">{n}</span>
    </button>
  )

  return (
    <div className="space-y-4">
      {rows.length >= FILTER_FROM && (
        <div className="space-y-3" data-program-filter="">
          {/* The filter needs JavaScript; without it the full list below is all there is. */}
          <noscript>
            <style>{'[data-program-filter]{display:none}'}</style>
          </noscript>
          <label className="block text-sm sm:max-w-sm">
            <span className="text-subtle">{t.filterLabel}</span>
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t.filterPlaceholder}
              autoComplete="off"
              maxLength={60}
              className="w-full rounded-lg border border-line px-3 py-2 text-base sm:text-sm"
            />
          </label>
          {chips.length > 1 && (
            <div role="group" aria-label={t.field} className="flex flex-wrap gap-2">
              {chip(null, t.allFields, textHits.length)}
              {chips.map(([code, label]) => chip(code, label, textHits.filter((p) => codeOf(p) === code).length))}
            </div>
          )}
          <p role="status" className="text-sm text-subtle">
            {t.filterCount.replace('{n}', String(shown.length)).replace('{total}', String(current.length))}
          </p>
        </div>
      )}
      {shown.length > 0 && <ProgramTable rows={shown} caption={t.programsCaption} locale={locale} labels={t} noData={noData} />}
      {shown.length === 0 && !onlyOldMatches && (
        <p className="text-sm text-subtle">
          {t.filterNone}{' '}
          <button type="button" onClick={clear} className="text-brand underline">
            {t.filterClear}
          </button>
        </p>
      )}
      {oldShown.length > 0 && (
        // The key starts the group afresh when the filter leaves only old programs, so it opens by itself.
        <details key={onlyOldMatches ? 'open' : 'closed'} open={onlyOldMatches} className="text-sm">
          <summary className="cursor-pointer py-1.5 font-medium">
            {t.oldTitle.replace('{n}', String(oldShown.length))}
          </summary>
          <p className="pt-1 pb-3 text-subtle">{t.oldNote}</p>
          <ProgramTable
            rows={oldShown}
            caption={t.oldTitle.replace('{n}', String(oldShown.length))}
            locale={locale}
            labels={t}
            noData={noData}
          />
        </details>
      )}
    </div>
  )
}

const th =
  'px-3 py-2.5 text-left font-medium sm:sticky sm:top-12 sm:bg-page sm:shadow-[inset_0_-1px_0_var(--color-border)] lg:top-0'

/**
 * One table for every width: columns from `sm` up, stacked rows below (name, field, one line of marks).
 * Changing `display` drops the native table semantics, hence the explicit roles.
 */
function ProgramTable({
  rows,
  caption,
  locale,
  labels: t,
  noData,
}: {
  rows: ProgramRow[]
  caption: string
  locale: Locale
  labels: Labels
  noData: string
}) {
  return (
    <table role="table" className="block w-full text-sm sm:table">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
        <tr role="row">
          {[t.programName, t.field, t.badgeApply, t.badgeSieve, t.badgeDistribution].map((label) => (
            <th key={label} role="columnheader" scope="col" className={th}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block sm:table-row-group">
        {rows.map((p) => {
          const none = !p.hasApply && !p.hasSieve && !p.distribution
          return (
            <tr key={p.id} role="row" className="flex flex-wrap gap-x-3 border-b border-line py-2.5 sm:table-row sm:py-0">
              <th
                role="rowheader"
                scope="row"
                className="w-full text-left font-normal [overflow-wrap:anywhere] sm:w-auto sm:px-3 sm:py-2.5"
              >
                <Link href={`/${locale}/programs/${p.id}`} prefetch={false} className="text-brand hover:underline">
                  {displayName(locale, p.nameZh, p.nameEn)}
                </Link>
              </th>
              <td role="cell" className="w-full pt-0.5 pb-1 text-xs text-subtle sm:w-auto sm:px-3 sm:py-2.5 sm:text-sm sm:text-ink">
                {p.field?.label ?? <span aria-hidden="true" className="max-sm:hidden">—</span>}
              </td>
              {none ? (
                <td role="cell" colSpan={3} className="text-xs text-subtle sm:px-3 sm:py-2.5 sm:text-sm">
                  {noData}
                </td>
              ) : (
                <>
                  <Mark on={p.hasApply} label={t.markApply} labels={t} />
                  <Mark on={p.hasSieve} label={t.markSieve} labels={t} />
                  <Mark on={p.distribution !== null} label={t.markDistribution} labels={t}>
                    {p.distribution && p.distribution.minScore !== null
                      ? `${p.distribution.minScore} (${p.distribution.year})`
                      : null}
                  </Mark>
                </>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Plain text, not a chip: a tick or a dash, with the column's short name on phones. */
function Mark({ on, label, labels, children }: { on: boolean; label: string; labels: Labels; children?: React.ReactNode }) {
  return (
    <td
      role="cell"
      className={`text-xs whitespace-nowrap tabular-nums sm:px-3 sm:py-2.5 sm:text-sm ${on ? 'text-ink' : 'text-subtle'}`}
    >
      <span aria-hidden="true">{on ? '✓' : '—'}</span>
      <span className="sm:hidden"> {label}</span>
      <span className="sr-only"> {on ? labels.has : labels.hasNot}</span>
      {children && <> {children}</>}
    </td>
  )
}
