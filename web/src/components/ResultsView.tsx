'use client'

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { gradeGap } from '@/lib/profile/usable'
import { snapshotDraft, subscribeProfile } from '@/lib/profile/store'
import { useFitData, useProfile } from '@/lib/fit/use-fit'
import ResultsList, { type Region } from './ResultsList'

type Props = {
  locale: Locale
  fit: Dictionary['fit']
  t: Dictionary['results']
  fields: { code: string; name: string }[]
}

const noopSubscribe = () => () => {}

export default function ResultsView(props: Props) {
  return (
    <Suspense fallback={<Loading t={props.t} />}>
      <WithRegion {...props} />
    </Suspense>
  )
}

/** Hidden without JavaScript, where it would stay for ever (the layout's note explains instead). */
function Loading({ t }: { t: Props['t'] }) {
  return <p className="text-subtle [@media(scripting:none)]:hidden">{t.loading}</p>
}

function WithRegion(props: Props) {
  const r = useSearchParams().get('region')
  // Cookie is only readable after mount; null until then so nothing is downloaded early.
  const [saved, setSaved] = useState<Region | null>(null)
  useEffect(() => {
    const m = document.cookie.match(/(?:^|;\s*)region=(tw|us|all)(?:;|$)/)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cookie is only readable after mount
    setSaved(m ? (m[1] as Region) : 'all')
  }, [])
  const param: Region | null = r === 'tw' || r === 'us' || r === 'all' ? r : null
  return <Inner {...props} region={param ?? saved} />
}

function Inner({ locale, fit, t, fields, region }: Props & { region: Region | null }) {
  const profile = useProfile()
  const hasDraft = useSyncExternalStore(subscribeProfile, snapshotDraft, () => '') !== ''
  // false on the server and the first client render, so SSR and hydration match.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false)
  const needTw = region !== null && region !== 'us'
  const needUs = region !== null && region !== 'tw'
  const gapTw = profile && gradeGap(profile, 'TW')
  const gapUs = profile && gradeGap(profile, 'US')
  // Nothing in the chosen region can be compared: explain instead of listing thousands of unknowns.
  const usable = profile !== null && ((needTw && !gapTw) || (needUs && !gapUs))
  const tw = useFitData(usable && needTw ? 'TW' : null)
  const us = useFitData(usable && needUs ? 'US' : null)
  const data = useMemo(() => {
    if ((needTw && !tw.data) || (needUs && !us.data)) return null
    return [needTw ? tw.data : null, needUs ? us.data : null].filter((d) => d !== null)
  }, [needTw, needUs, tw.data, us.data])

  // In the URL, so a reload or Back keeps the choice.
  const setRegion = (r: Region) => window.history.replaceState(null, '', `?region=${r}`)
  const profileLink = (label: string, primary = false) => (
    <Link href={`/${locale}/profile`} className={primary ? 'btn-primary' : 'underline'}>
      {label}
    </Link>
  )

  if (!mounted || region === null) return <Loading t={t} />
  if (!profile) {
    return (
      <div className="space-y-3">
        <p>{hasDraft ? t.draftNoProfile : t.noProfile}</p>
        <p>{profileLink(hasDraft ? t.draftLink : t.fillProfile, true)}</p>
      </div>
    )
  }
  const draftNote = hasDraft && (
    <p className="rounded-lg bg-tint px-4 py-3 text-sm">
      {t.draft} {profileLink(t.draftLink)}
    </p>
  )
  const gaps = [needTw && gapTw ? t.gaps[gapTw] : null, needUs && gapUs ? t.gaps[gapUs] : null].filter((g) => g !== null)
  if (!usable) {
    const other = region === 'tw' && !gapUs ? 'us' : region === 'us' && !gapTw ? 'tw' : null
    return (
      <div className="space-y-4">
        {draftNote}
        {gaps.map((g) => <p key={g}>{g}</p>)}
        <div className="flex flex-wrap gap-3">
          {profileLink(t.editProfile, true)}
          {other && (
            <button type="button" className="btn-ghost px-4 py-2" onClick={() => setRegion(other)}>
              {other === 'us' ? t.seeUs : t.seeTw}
            </button>
          )}
        </div>
      </div>
    )
  }
  if (tw.error || us.error) {
    return (
      <div className="space-y-3" role="alert">
        <p>{fit.loadError}</p>
        <button
          type="button"
          onClick={() => {
            if (tw.error) tw.retry()
            if (us.error) us.retry()
          }}
          className="btn-ghost px-4 py-2"
        >
          {fit.retry}
        </button>
      </div>
    )
  }
  if (!data) return <Loading t={t} />
  return (
    <div className="space-y-5">
      {draftNote}
      {gaps.map((g) => (
        <p key={g} className="text-sm">
          {g} {profileLink(t.editProfile)}
        </p>
      ))}
      <ResultsList locale={locale} fit={fit} t={t} fields={fields} profile={profile} data={data} region={region} onRegion={setRegion} />
    </div>
  )
}
