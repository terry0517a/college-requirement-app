import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { toQueryString, type ExploreParams } from '@/lib/explore-params'
import ExploreFormSync from './ExploreFormSync'

type FieldOption = { code: string; name_zh: string; name_en: string }

// 16px text on phones: iOS zooms into smaller inputs.
const input =
  'min-h-11 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-base lg:min-h-10 lg:text-sm'
const button = 'min-h-11 shrink-0 lg:min-h-10'

/**
 * Plain GET form: works without JS. Server component; values come from parsed params, and the
 * key remounts it whenever they change, so the controls always show what is applied.
 * On phones everything but the keyword is folded behind a <details>; it is a sibling of the
 * panel it opens so that wide screens can always show the panel. The panel follows the `open`
 * attribute by a plain selector, and ExploreFormSync marks the panel itself as well: a browser that
 * does not restyle what comes after an element when its attribute changes would show nothing.
 */
export default function ExploreFilters({
  params,
  fields,
  locale,
  dict,
}: {
  params: ExploreParams
  fields: FieldOption[]
  locale: Locale
  dict: Dictionary
}) {
  const t = dict.explore
  const active = [
    params.region !== 'all',
    params.field,
    params.control,
    params.maxTuition,
    params.size,
  ].filter(Boolean).length
  const usNote = params.region === 'tw' ? t.usOnlyNow : t.usOnly
  return (
    <form
      key={toQueryString(params, { page: 1 })}
      action={`/${locale}/explore#results`}
      method="get"
      autoComplete="off"
      className="card px-4 pt-4 pb-1 sm:p-5"
    >
      <ExploreFormSync />
      <label htmlFor="explore-q" className="text-sm text-subtle">
        {t.keyword}
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="explore-q"
          type="search"
          name="q"
          defaultValue={params.q ?? ''}
          maxLength={100}
          placeholder={t.keywordPlaceholder}
          className={`${input} min-w-0 flex-1`}
        />
        <button type="submit" className={`btn-primary ${button}`}>
          {t.search}
        </button>
      </div>
      <details open={active > 0} className="sm:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="inline-block size-1.5 rotate-45 border-r-[1.5px] border-b-[1.5px] border-subtle transition-transform [details[open]_&]:-rotate-[135deg]"
          />
          {active > 0 ? t.moreFiltersActive.replace('{n}', String(active)) : t.moreFilters}
        </summary>
      </details>
      <div className="hidden gap-4 pt-1 pb-3 data-open:grid [details[open]~&]:grid sm:grid sm:grid-cols-2 sm:pt-4 sm:pb-0 lg:grid-cols-3">
        <label className="block text-sm">
          <span className="text-subtle">{dict.region.label}</span>
          <select name="region" defaultValue={params.region} className={input}>
            <option value="all">{dict.region.all}</option>
            <option value="tw">{dict.region.tw}</option>
            <option value="us">{dict.region.us}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-subtle">{t.field}</span>
          <select name="field" defaultValue={params.field ?? ''} className={input}>
            <option value="">{t.fieldAny}</option>
            {fields.map((f) => (
              <option key={f.code} value={f.code}>
                {locale === 'zh' ? f.name_zh : f.name_en}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-subtle">{t.control}</span>
          <select name="control" defaultValue={params.control ?? ''} className={input}>
            <option value="">{t.controlAny}</option>
            <option value="public">{t.public}</option>
            <option value="private">{t.private}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-subtle">{t.maxTuition}</span>
          <input
            type="number"
            name="maxTuition"
            min={1}
            step={1}
            inputMode="numeric"
            defaultValue={params.maxTuition ?? ''}
            aria-describedby="us-only-tuition"
            className={input}
          />
          <span id="us-only-tuition" className="mt-1 block text-xs text-subtle">
            {usNote}
          </span>
        </label>
        <label className="block text-sm">
          <span className="text-subtle">{t.size}</span>
          <select name="size" defaultValue={params.size ?? ''} aria-describedby="us-only-size" className={input}>
            <option value="">{t.sizeAny}</option>
            <option value="small">{t.small}</option>
            <option value="medium">{t.medium}</option>
            <option value="large">{t.large}</option>
          </select>
          <span id="us-only-size" className="mt-1 block text-xs text-subtle">
            {usNote}
          </span>
        </label>
        {/* Lines up with the controls beside it: one label line above, same height. */}
        <div className="flex items-center gap-4 self-start sm:pt-[1.625rem]">
          <button type="submit" className={`btn-ghost px-4 text-sm ${button}`}>
            {t.apply}
          </button>
          <Link href={`/${locale}/explore`} prefetch={false} className="inline-flex min-h-11 items-center text-sm underline lg:min-h-10">
            {t.reset}
          </Link>
        </div>
      </div>
    </form>
  )
}
