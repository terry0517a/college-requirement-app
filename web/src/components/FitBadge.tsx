'use client'

import { useMemo } from 'react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { computeFit } from '@/lib/fit/compute'
import { latestSieveYear, oldYearOf, specialOf } from '@/lib/fit/special'
import { useFitData, useProfile } from '@/lib/fit/use-fit'
import { listSep } from '@/lib/format'
import FitReasons from './FitReasons'
import SourceNote from './SourceNote'
import { FitTags, TierBadge } from './FitTier'

/** Fit tier of one program for the stored profile; renders nothing without a profile, data or on error. */
export default function FitBadge({
  programId,
  country,
  labels,
  detail = false,
  locale = 'zh',
}: {
  programId: number
  country: 'TW' | 'US'
  labels: Dictionary['fit']
  detail?: boolean
  locale?: Locale
}) {
  const profile = useProfile()
  const { data } = useFitData(profile ? country : null)
  const found = useMemo(() => {
    if (!profile || !data) return null
    const program = data.programs.find((p) => p.id === programId)
    const inst = program && data.institutions.find((i) => i.id === program.instId)
    if (!program || !inst) return null
    return {
      fit: computeFit(profile, program, inst),
      special: country === 'TW' ? specialOf(program.nameZh) : null,
      oldYear: oldYearOf(program, latestSieveYear(data)),
    }
  }, [profile, data, programId, country])
  if (!found) return null
  const { fit: result, special, oldYear } = found
  const tierNote = country === 'TW' ? labels.tierNote : labels.tierNoteUs
  const withSource = detail ? undefined : result.reasons.find((r) => r.source)
  const rawYear = withSource?.params.year ?? withSource?.params.years
  const yearText = rawYear === undefined ? null : String(rawYear).split(',').join(listSep(locale))
  return (
    <div className="space-y-2">
      <TierBadge fit={result} labels={labels} note={result.tier === 'insufficient' ? undefined : tierNote[result.tier]} />
      <FitTags special={special} oldYear={oldYear} labels={labels} />
      {withSource?.source && (
        <div className="space-y-0.5">
          {yearText && <p className="text-xs text-subtle">{labels.dataYear.replace('{year}', yearText)}</p>}
          <SourceNote
            name={withSource.source.name}
            url={withSource.source.url}
            fetchedAt={withSource.source.fetchedAt}
            locale={locale}
            labels={{ source: labels.source, fetched: labels.fetched }}
          />
        </div>
      )}
      {detail && (
        <div className="space-y-1">
          <h2 className="text-sm font-medium">{labels.yourFit}</h2>
          <FitReasons reasons={result.reasons} labels={labels} locale={locale} />
          {result.tier !== 'insufficient' && (
            <p className="text-xs text-subtle">{country === 'TW' ? labels.noteTw : labels.noteUs}</p>
          )}
        </div>
      )}
    </div>
  )
}
