'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { GSAT_SUBJECTS, LIMITS, type ExperienceType, type GsatSubject, type ProjectType } from '@/lib/profile/schema'
import {
  blankForm,
  formKey,
  fromProfile,
  parseYear,
  toProfile,
  validateForm,
  type FormItem as Item,
  type FormState as State,
} from '@/lib/profile/form'
import { clearDraft, clearProfile, readDraft, readProfile, writeDraft, writeProfile } from '@/lib/profile/store'
import type { Dictionary } from '@/i18n/dictionaries'
import type { Locale } from '@/i18n/config'
import { ITEM_CODES } from '@/lib/fit/review'
import { reviewNames } from './FitReasons'

type T = Dictionary['profile']

const input = 'w-full rounded-lg border border-line bg-surface px-2 py-1 aria-invalid:border-red-600'
const btn = 'btn-ghost px-3 py-1 text-sm'
const errorId = (id: string) => `${id}-error`

/** A section with its title and one line on what its answers are used for. */
function Section({ title, hint, children }: { title: string; hint: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="section-title">{title}</h2>
        <p className="text-sm text-subtle">{hint}</p>
      </div>
      {children}
    </section>
  )
}

export default function ProfileForm({
  locale,
  fields,
  t,
  subjects,
  reviewItems,
}: {
  locale: Locale
  fields: { code: string; name: string }[]
  t: T
  /** GSAT subject names in the page's language. */
  subjects: Record<GsatSubject, string>
  /** Names of the official review items by code. */
  reviewItems: Dictionary['fit']['reviewNames']
}) {
  const router = useRouter()
  const [s, setS] = useState<State>(blankForm)
  // What is saved (or blank): anything different is an unsaved change. null until read from storage.
  const [saved, setSaved] = useState<State | null>(null)
  const [restored, setRestored] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const dirty = saved !== null && formKey(s) !== formKey(saved)

  // Read after mount so server and first client render match.
  useEffect(() => {
    const p = readProfile()
    const base = p ? fromProfile(p) : blankForm()
    const draft = readDraft()
    const useDraft = draft !== null && formKey(draft) !== formKey(base)
    /* eslint-disable react-hooks/set-state-in-effect */
    setSaved(base)
    setS(useDraft ? draft : base)
    setRestored(useDraft)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [])

  // Unsaved changes are kept as a draft on this device, so leaving the page in any way loses nothing.
  useEffect(() => {
    if (saved === null) return
    if (dirty) writeDraft(s)
    else clearDraft()
  }, [s, saved, dirty])

  const errors = useMemo(
    () => new Map(submitted ? validateForm(s).map((e) => [e.id, t.errors[e.key]]) : []),
    [submitted, s, t],
  )
  /** Marks a field that must be corrected and ties it to its message. */
  const invalid = (id: string) => (errors.has(id) ? { 'aria-invalid': true, 'aria-describedby': errorId(id) } : {})
  const message = (id: string) =>
    errors.has(id) && (
      <p id={errorId(id)} role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">
        {errors.get(id)}
      </p>
    )

  const set = <K extends keyof State>(k: K, v: State[K]) => setS((o) => ({ ...o, [k]: v }))
  const gradeOptions = Array.from({ length: 16 }, (_, i) => String(i))
  const number = (id: string, label: string, key: 'gpa' | 'satRw' | 'satMath' | 'act' | 'budgetAmount', range: { min: number; max?: number; step?: string }) => (
    <div>
      <label htmlFor={id} className="block text-sm">{label}</label>
      <input id={id} type="number" {...range} className={input} value={s[key]} onChange={(e) => set(key, e.target.value)} {...invalid(id)} />
      {message(id)}
    </div>
  )

  function submit() {
    setSubmitted(true)
    setSaveError(null)
    const found = validateForm(s)
    if (found.length > 0) {
      document.getElementById(found[0].id)?.focus()
      return
    }
    const p = toProfile(s)
    if (!p) return setSaveError(t.saveError)
    if (!writeProfile(p)) return setSaveError(t.storageError)
    clearDraft()
    setSaved(s)
    setRestored(false)
    router.push(`/${locale}/results`)
  }

  const projectTypes: [ProjectType, string][] = [
    ['competition', t.pCompetition], ['project', t.pProject], ['portfolio', t.pPortfolio], ['research', t.pResearch],
  ]
  const experienceTypes: [ExperienceType, string][] = [
    ['club', t.eClub], ['volunteer', t.eVolunteer], ['internship', t.eInternship], ['leadership', t.eLeadership], ['other', t.eOther],
  ]

  function updateItem(key: 'projects' | 'experiences', i: number, patch: Partial<Item>) {
    setS((o) => ({ ...o, [key]: o[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) }))
  }

  function itemList(key: 'projects' | 'experiences', types: [string, string][], title: string, hint: string, addLabel: string) {
    const list = s[key]
    const isProject = key === 'projects'
    return (
      <Section title={title} hint={hint}>
        {list.map((it, i) => {
          const n = t.item.replace('{n}', String(i + 1))
          const id = `${key}-${i}`
          const roc = isProject ? parseYear(it.year) : null
          const codes = ITEM_CODES[it.type as ProjectType | ExperienceType] ?? []
          return (
            <fieldset key={id} className="space-y-3 card p-4">
              <legend className="px-1 text-sm">{n}</legend>
              <div>
                <label htmlFor={`${id}-type`} className="block text-sm">{n} {t.itemType}</label>
                <select id={`${id}-type`} aria-describedby={`${id}-official`} className={input} value={it.type} onChange={(e) => updateItem(key, i, { type: e.target.value })}>
                  {types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <p id={`${id}-official`} className="mt-1 text-xs text-subtle">
                  {codes.length > 0 ? t.officialItem.replace('{items}', reviewNames(codes, reviewItems, locale)) : t.officialItemNone}
                </p>
              </div>
              <div>
                <label htmlFor={`${id}-name`} className="block text-sm">{n} {t.itemName}</label>
                <input id={`${id}-name`} className={input} maxLength={LIMITS.name} value={it.name} onChange={(e) => updateItem(key, i, { name: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`${id}-summary`} className="block text-sm">{n} {t.itemSummary}</label>
                <textarea id={`${id}-summary`} className={`${input} block`} maxLength={LIMITS.summary} value={it.summary} onChange={(e) => updateItem(key, i, { summary: e.target.value })} />
              </div>
              {isProject ? (
                <div>
                  <label htmlFor={`${id}-year`} className="block text-sm">{n} {t.itemYear}</label>
                  <input id={`${id}-year`} inputMode="numeric" maxLength={10} className={input} value={it.year} onChange={(e) => updateItem(key, i, { year: e.target.value })} {...invalid(`${id}-year`)} />
                  {roc?.fromRoc && (
                    <p role="status" className="mt-1 text-sm text-subtle">
                      {t.rocNote.replace('{roc}', String(roc.fromRoc)).replace('{year}', String(roc.year))}
                    </p>
                  )}
                  {message(`${id}-year`)}
                </div>
              ) : (
                <div>
                  <label htmlFor={`${id}-duration`} className="block text-sm">{n} {t.itemDuration}</label>
                  <input id={`${id}-duration`} className={input} maxLength={LIMITS.duration} value={it.duration} onChange={(e) => updateItem(key, i, { duration: e.target.value })} />
                </div>
              )}
              <button type="button" className={btn} onClick={() => setS((o) => ({ ...o, [key]: o[key].filter((_, j) => j !== i) }))}>
                {t.remove} {n}
              </button>
            </fieldset>
          )
        })}
        {list.length < LIMITS.items && (
          <button
            type="button"
            className={btn}
            onClick={() => setS((o) => ({ ...o, [key]: [...o[key], { type: types[0][0], name: '', summary: '', year: '', duration: '' }] }))}
          >
            {addLabel}
          </button>
        )}
      </Section>
    )
  }

  return (
    <form
      className="min-w-0 [@media(scripting:none)]:hidden"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {/* Closed until the saved answers are read: what is entered before that would be overwritten. */}
      <fieldset disabled={saved === null} className="min-w-0 space-y-10">
        {restored && dirty && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-tint px-4 py-3 text-sm">
            <p className="min-w-0 flex-1 basis-60">{t.draftNotice}</p>
            <button
              type="button"
              className={btn}
              onClick={() => {
                if (saved) setS(saved)
                setRestored(false)
                setSubmitted(false)
              }}
            >
              {t.draftDiscard}
            </button>
          </div>
        )}

        <Section
          title={t.gradesTitle}
          hint={
            <>
              {s.system === 'tw_gsat' && t.gradesHintTw}
              {s.system === 'us' && t.gradesHintUs}
              {locale === 'en' && ' '}
              {t.gradesOneSystem}
            </>
          }
        >
          <div>
            <label htmlFor="pf-system" className="block text-sm">
              {t.system}{locale === 'en' && ' '}<span className="text-subtle">{t.required}</span>
            </label>
            <select id="pf-system" className={input} value={s.system} onChange={(e) => set('system', e.target.value as State['system'])} {...invalid('pf-system')}>
              <option value="">{t.systemNone}</option>
              <option value="tw_gsat">{t.systemTw}</option>
              <option value="us">{t.systemUs}</option>
            </select>
            {message('pf-system')}
          </div>
          {s.system === 'tw_gsat' && (
            <fieldset className="min-w-0">
              <legend className="mb-3 text-sm font-medium">
                {t.atLeastOneSubject}{locale === 'en' && ' '}<span className="font-normal text-subtle">{t.required}</span>
              </legend>
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                {GSAT_SUBJECTS.map((sub) => {
                  const id = `pf-gsat-${sub}`
                  return (
                    <div key={sub}>
                      <label htmlFor={id} className="block text-sm">{subjects[sub]}</label>
                      <select id={id} className={input} value={s.gsat[sub] ?? ''} onChange={(e) => set('gsat', { ...s.gsat, [sub]: e.target.value })} {...invalid(id)}>
                        <option value="">{t.notTaken}</option>
                        {gradeOptions.map((g) => <option key={g} value={g}>{g}</option>)}
                      </select>
                      {message(id)}
                    </div>
                  )
                })}
                <div>
                  <label htmlFor="pf-listening" className="block text-sm">{t.listening}</label>
                  <select id="pf-listening" className={input} value={s.listening} onChange={(e) => set('listening', e.target.value)}>
                    <option value="">{t.notTaken}</option>
                    {['A', 'B', 'C', 'F'].map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
            </fieldset>
          )}
          {s.system === 'us' && (
            <fieldset className="min-w-0">
              <legend className="mb-3 text-sm font-medium">
                {t.satOrAct}{locale === 'en' && ' '}<span className="font-normal text-subtle">{t.required}</span>
              </legend>
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                {number('pf-satrw', t.satRw, 'satRw', { min: 200, max: 800, step: '10' })}
                {number('pf-satmath', t.satMath, 'satMath', { min: 200, max: 800, step: '10' })}
                {number('pf-act', t.act, 'act', { min: 1, max: 36 })}
                {number('pf-gpa', t.gpa, 'gpa', { min: 0, max: 4, step: '0.01' })}
              </div>
            </fieldset>
          )}
        </Section>

        <Section title={t.fieldsTitle} hint={t.fieldsHint}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 sm:gap-x-5">
            {fields.map((f) => (
              <label key={f.code} className="flex min-w-0 items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 shrink-0"
                  checked={s.fields.includes(f.code)}
                  onChange={(e) => set('fields', e.target.checked ? [...s.fields, f.code] : s.fields.filter((c) => c !== f.code))}
                />
                <span className="min-w-0 break-words">{f.name}</span>
              </label>
            ))}
          </div>
        </Section>

        <Section title={t.budgetTitle} hint={t.budgetHint}>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            {number('pf-budget', t.budgetAmount, 'budgetAmount', { min: 1 })}
            <div>
              <label htmlFor="pf-currency" className="block text-sm">{t.currency}</label>
              <select id="pf-currency" className={input} value={s.currency} onChange={(e) => set('currency', e.target.value as State['currency'])}>
                <option value="TWD">TWD</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>
        </Section>

        <Section title={t.residenceTitle} hint={t.residenceHint}>
          <div>
            <label htmlFor="pf-country" className="block text-sm">{t.country}</label>
            <select id="pf-country" className={input} value={s.country} onChange={(e) => set('country', e.target.value as State['country'])}>
              <option value="TW">{t.countryTW}</option>
              <option value="US">{t.countryUS}</option>
              <option value="other">{t.countryOther}</option>
            </select>
          </div>
          {s.country === 'US' && (
            <div>
              <label htmlFor="pf-state" className="block text-sm">{t.usState}</label>
              <input id="pf-state" maxLength={2} className={input} value={s.usState} onChange={(e) => set('usState', e.target.value)} {...invalid('pf-state')} />
              {message('pf-state')}
            </div>
          )}
        </Section>

        {itemList('projects', projectTypes, t.projectsTitle, t.projectsHint, t.addProject)}
        {itemList('experiences', experienceTypes, t.experiencesTitle, t.experiencesHint, t.addExperience)}

        {saveError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{saveError}</p>}
        <div className="flex flex-wrap gap-3 whitespace-nowrap">
          <button type="submit" className="btn-primary">{t.save}</button>
          <button
            type="button"
            className="btn-ghost px-4 py-2"
            onClick={() => {
              if (!window.confirm(t.confirmClear)) return
              clearProfile()
              setS(blankForm())
              setSaved(blankForm())
              setRestored(false)
              setSubmitted(false)
            }}
          >
            {t.clear}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
