'use client'

import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { displayName } from '@/lib/names'
import type { Profile } from '@/lib/profile/schema'
import { buildRows, groupRows, matchesText, sortRows, type ResultRow, type SortKey } from '@/lib/fit/results'
import { SPECIAL_KINDS, latestSieveYear, type SpecialKind } from '@/lib/fit/special'
import type { FitData } from '@/lib/fit/types'
import { PAGE, TABS, cameBack, initialView, readView, writeView, type GroupKey, type TabTier, type ViewState } from '@/lib/fit/view-state'
import { experienceCodes } from '@/lib/fit/review'
import FitReasons, { reviewNames } from './FitReasons'
import { FitTags, TierBadge } from './FitTier'

export type Region = 'all' | 'tw' | 'us'
type Labels = { locale: Locale; fit: Dictionary['fit']; t: Dictionary['results'] }

const input = 'w-full rounded-lg border border-line bg-surface px-2 py-1.5'

/** The student's list. Rendered in the browser only, once the profile and the data are there. */
export default function ResultsList({
  locale,
  fit,
  t,
  fields,
  profile,
  data,
  region,
  onRegion,
}: Labels & {
  fields: { code: string; name: string }[]
  profile: Profile
  data: FitData[]
  region: Region
  onRegion: (r: Region) => void
}) {
  const [view, setView] = useState<ViewState>(readView)
  const patch = (p: Partial<ViewState>) => setView((v) => ({ ...v, ...p }))
  // A new filter or order is a new list: start it at its first cards again.
  const refilter = (p: Partial<ViewState>) => patch({ ...p, shown: {} })
  useEffect(() => writeView(view), [view])

  // The list is built after the page is shown, too late for the browser's own scroll restoration.
  useLayoutEffect(() => {
    const { y } = readView()
    if (y === null || !cameBack()) return
    const restore = () => window.scrollTo({ top: y, behavior: 'instant' })
    restore()
    const frame = requestAnimationFrame(restore)
    return () => cancelAnimationFrame(frame)
  }, [])

  const q = useDeferredValue(view.q)
  const field = fields.some((f) => f.code === view.field) ? view.field : ''
  const all = useMemo(() => buildRows(profile, data, field || null), [profile, data, field])
  // What the student entered, in official review items. Only Taiwanese rules name them.
  const codes = useMemo(() => experienceCodes(profile), [profile])
  const canMatch = region !== 'us' && codes.length > 0
  const onlyMatched = canMatch && view.experience
  const sort: SortKey = view.sort === 'review' && !canMatch ? 'closest' : view.sort
  const found = useMemo(() => all.filter((r) => matchesText(r, q)), [all, q])
  const matched = useMemo(() => found.filter((r) => r.review !== null), [found])
  // The rest of them have no tier: they are in the groups under the tabs.
  const tiered = useMemo(() => {
    const { tiers } = groupRows(matched, view.qualifies)
    return tiers.reach.length + tiers.match.length + tiers.safety.length
  }, [matched, view.qualifies])
  const rows = useMemo(() => sortRows(onlyMatched ? matched : found, sort, locale), [onlyMatched, matched, found, sort, locale])
  const groups = useMemo(() => groupRows(rows, view.qualifies), [rows, view.qualifies])
  const latestYear = useMemo(() => data.map(latestSieveYear).find((y) => y !== null) ?? null, [data])
  // Before a tier is chosen: the first one with something in it, whatever is typed in the filter.
  const firstTier = useMemo(() => {
    const { tiers } = groupRows(all, [])
    return (['match', 'reach', 'safety'] as const).find((x) => tiers[x].length > 0) ?? 'match'
  }, [all])
  const kindCounts = useMemo(() => {
    const m = new Map<SpecialKind, number>()
    for (const r of rows) if (r.special && r.oldYear === null) m.set(r.special.kind, (m.get(r.special.kind) ?? 0) + 1)
    return m
  }, [rows])

  const tier: TabTier = view.tier ?? firstTier
  const current = groups.tiers[tier]
  const notes = region === 'us' ? fit.tierNoteUs : region === 'tw' ? fit.tierNote : fit.tierNoteAll
  const filtered = view.q.trim() !== '' || field !== '' || onlyMatched
  const count = (n: number) => t.count.replace('{n}', n.toLocaleString('en-US'))
  const list = (key: GroupKey, items: ResultRow[], plain = false) => (
    <CardList
      rows={items}
      shown={view.shown[key] ?? PAGE}
      onMore={() => patch({ shown: { ...view.shown, [key]: (view.shown[key] ?? PAGE) + PAGE } })}
      plain={plain}
      locale={locale}
      fit={fit}
      t={t}
    />
  )
  const group = (key: 'special' | 'old' | 'insufficient', title: string, n: number, body: ReactNode) => (
    <section aria-label={title}>
      <details
        open={view.open.includes(key)}
        onToggle={(e) => {
          const open = e.currentTarget.open
          if (open !== view.open.includes(key)) patch({ open: open ? [...view.open, key] : view.open.filter((k) => k !== key) })
        }}
      >
        <summary className="cursor-pointer py-1 font-semibold">
          {title}
          {count(n)}
        </summary>
        <div className="mt-2 space-y-3 pb-2">{body}</div>
      </details>
    </section>
  )

  return (
    <div
      className="space-y-5"
      onClickCapture={(e) => {
        // Written at once: the page may be gone before an effect runs.
        if ((e.target as Element).closest('a')) {
          const y = window.scrollY
          writeView({ ...view, y })
          patch({ y })
        }
      }}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className="col-span-2 block min-w-0 text-sm md:col-span-1">
          <span className="text-subtle">{t.search}</span>
          <input type="search" maxLength={60} className={input} value={view.q} onChange={(e) => refilter({ q: e.target.value })} />
        </label>
        <label className="col-span-2 block min-w-0 text-sm sm:col-span-1">
          <span className="text-subtle">{t.field}</span>
          <select className={input} value={field} onChange={(e) => refilter({ field: e.target.value })}>
            <option value="">{profile.fields.length > 0 ? t.fieldMine : t.fieldAll}</option>
            {fields.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
          </select>
        </label>
        <label className="block min-w-0 text-sm">
          <span className="text-subtle">{t.region}</span>
          <select className={input} value={region} onChange={(e) => onRegion(e.target.value as Region)}>
            <option value="all">{t.regionAll}</option>
            <option value="tw">{t.regionTw}</option>
            <option value="us">{t.regionUs}</option>
          </select>
        </label>
        <label className="block min-w-0 text-sm sm:col-span-2 md:col-span-1">
          <span className="text-subtle">{t.sort}</span>
          <select className={input} value={sort} onChange={(e) => refilter({ sort: e.target.value as SortKey })}>
            <option value="closest">{t.sortClosest}</option>
            <option value="school">{t.sortSchool}</option>
            {canMatch && <option value="review">{t.sortReview}</option>}
          </select>
        </label>
      </div>

      {region !== 'us' && (
        <section aria-labelledby="experience-title" className="space-y-2 rounded-lg bg-tint px-4 py-3 text-sm">
          <h2 id="experience-title" className="font-semibold">{t.expTitle}</h2>
          {canMatch ? (
            <>
              <p>
                {t.expCount
                  .replace('{items}', reviewNames(codes, fit.reviewNames, locale))
                  .replace('{n}', matched.length.toLocaleString('en-US'))
                  .replace('{m}', tiered.toLocaleString('en-US'))}
              </p>
              <label className="flex min-h-11 items-center gap-2 font-medium sm:min-h-0">
                <input type="checkbox" className="shrink-0" checked={view.experience} onChange={(e) => refilter({ experience: e.target.checked })} />
                {t.expOnly}
              </label>
              <p className="text-subtle">{t.expNote}</p>
            </>
          ) : (
            <p>
              {profile.projects.length + profile.experiences.length > 0 ? t.expNoCode : t.expNone}{' '}
              <Link href={`/${locale}/profile`} className="underline">{t.editProfile}</Link>
            </p>
          )}
        </section>
      )}

      <div>
        <div role="group" aria-label={t.tiersLabel} className="sticky top-0 z-10 -mx-4 grid grid-cols-3 border-b border-line bg-page px-4 pt-2 md:mx-0 md:px-0">
          {TABS.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={x === tier}
              onClick={() => patch({ tier: x })}
              className={`-mb-px border-b-2 py-2 text-sm whitespace-nowrap sm:text-base ${x === tier ? 'border-brand font-semibold' : 'border-transparent text-subtle hover:border-line'}`}
            >
              {fit[x]}
              <span className="text-xs tabular-nums sm:text-sm">{count(groups.tiers[x].length)}</span>
            </button>
          ))}
        </div>
        <section aria-label={fit[tier]} className="min-w-0 space-y-3 pt-3">
          <p className="text-sm text-subtle">{notes[tier]}</p>
          {current.length === 0 && <p className="text-sm">{filtered ? t.emptyFiltered : t.empty}</p>}
          {list(tier, current)}
        </section>
        {filtered && (
          <button type="button" className="btn-ghost mt-3 px-3 py-1.5 text-sm" onClick={() => refilter({ q: initialView().q, field: '', experience: false })}>
            {t.clearFilters}
          </button>
        )}
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        {kindCounts.size > 0 &&
          group('special', t.specialTitle, groups.special.length, (
            <>
              <p className="text-sm text-subtle">{t.specialNote}</p>
              <fieldset className="min-w-0 text-sm">
                <legend>{t.specialToggle}</legend>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                  {SPECIAL_KINDS.filter((k) => kindCounts.has(k)).map((k) => (
                    <label key={k} className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        checked={view.qualifies.includes(k)}
                        onChange={(e) => patch({ qualifies: e.target.checked ? [...view.qualifies, k] : view.qualifies.filter((x) => x !== k) })}
                      />
                      <span>{t.kinds[k]}{count(kindCounts.get(k)!)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {list('special', groups.special, true)}
            </>
          ))}
        {groups.old.length > 0 &&
          group('old', t.oldTitle, groups.old.length, (
            <>
              <p className="text-sm text-subtle">{t.oldNote.replace('{year}', String(latestYear))}</p>
              {list('old', groups.old, true)}
            </>
          ))}
        {group('insufficient', t.insufficientTitle, groups.tiers.insufficient.length, list('insufficient', groups.tiers.insufficient, true))}
      </div>
    </div>
  )
}

function CardList({
  rows,
  shown,
  onMore,
  plain,
  locale,
  fit,
  t,
}: Labels & { rows: ResultRow[]; shown: number; onMore: () => void; plain: boolean }) {
  if (rows.length === 0) return null
  const n = Math.min(shown, rows.length)
  return (
    <>
      <ul className="grid gap-3 md:grid-cols-3">
        {rows.slice(0, n).map((row) => (
          <Card key={row.program.id} row={row} plain={plain} locale={locale} fit={fit} />
        ))}
      </ul>
      {rows.length > PAGE && (
        <div className="flex items-center gap-4 text-sm">
          {rows.length > n && (
            <button type="button" onClick={onMore} className="btn-ghost px-3 py-1.5">
              {t.showMore}
            </button>
          )}
          <p className="text-subtle tabular-nums">
            {t.shownOf.replace('{shown}', n.toLocaleString('en-US')).replace('{n}', rows.length.toLocaleString('en-US'))}
          </p>
        </div>
      )}
    </>
  )
}

/** `plain`: no tier badge, for groups that are not a tier. */
function Card({ row, plain, locale, fit }: { row: ResultRow; plain: boolean; locale: Locale; fit: Dictionary['fit'] }) {
  const { program, inst, fit: result } = row
  // Show one reason together with its own source: the first reason if it has one, else the first sourced reason.
  const shown = result.reasons[0]?.source ? result.reasons[0] : (result.reasons.find((r) => r.source) ?? result.reasons[0])
  // Converted scores always show the original score (convertedFrom* carries the raw levels / ACT).
  const converted = result.approximate ? result.reasons.find((r) => r.key === 'convertedFromGsat' || r.key === 'convertedFromAct') : undefined
  const review = result.reasons.find((r) => r.key === 'reviewItems' || r.key === 'reviewItemsNoPct')
  const reasons = [...new Set([shown, converted, review])].filter((r) => r !== undefined)
  const school = displayName(locale, inst.nameZh, inst.nameEn)
  const wholeSchool = program.code === 'all' && inst.country === 'US'
  return (
    <li className="min-w-0 space-y-1.5 card p-4">
      <p className="break-words font-medium">
        <Link href={`/${locale}/programs/${program.id}`} prefetch={false} className="underline">
          {wholeSchool ? school : displayName(locale, program.nameZh, program.nameEn)}
        </Link>
      </p>
      {!wholeSchool && (
        <p className="break-words text-sm">
          <Link href={`/${locale}/schools/${inst.id}`} prefetch={false} className="underline">
            {school}
          </Link>
        </p>
      )}
      {!plain && <TierBadge fit={result} labels={fit} />}
      <FitTags special={row.special} oldYear={row.oldYear} labels={fit} />
      <FitReasons reasons={reasons} labels={fit} locale={locale} />
    </li>
  )
}
