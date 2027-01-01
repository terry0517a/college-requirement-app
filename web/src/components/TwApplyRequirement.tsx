import type { TwApplyRequirement as Requirement } from '@/db/types'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatRocDates, formatTwd, listSep as sep } from '@/lib/format'
import { extraEntries, isRunTogether, multiplierEntries, thresholdEntries, twTerms } from '@/lib/tw-terms'
import { parseReviewItems } from '@/lib/fit/review'
import { safeHttpUrl } from '@/lib/url'
import { reviewNames } from './FitReasons'
import GlossaryLink from './GlossaryLink'

/** One year's CAC requirement: quota, standards, multipliers, extras and the stage 2 schedule. */
export default function TwApplyRequirement({
  requirement: r,
  locale,
  dict,
}: {
  requirement: Requirement
  locale: Locale
  dict: Dictionary
}) {
  const t = dict.program
  const thresholds = thresholdEntries(r)
  const multipliers = multiplierEntries(r)
  const terms = twTerms(locale)
  const entries = extraEntries(r)
  const extra = entries.filter(([k]) => !isRunTogether(k)).map(([k, v]) => `${k} ${v}`)
  if (extra.length < entries.length) extra.push(t.extraApcs)
  const s2 = r.stage2
  // By name instead of by letter; a text in another form is quoted as it is.
  const review = parseReviewItems(s2?.review_items)
  const quotesReview = review ? review.some((g) => g.own.length > 0) : Boolean(s2?.review_items)
  const website = safeHttpUrl(s2?.website)
  const sieveImage = safeHttpUrl(r.sources?.sieve_image)
  const rulesPage = safeHttpUrl(r.sources?.rules_page)
  const weights = Object.entries(s2?.gsat_weights ?? {}).filter(([, v]) => v !== null)
  const hasQuotes = Boolean(
    r.group || r.gender || extra.length || quotesReview || s2?.tiebreak_order?.length || s2?.items?.length,
  )
  const row = (label: React.ReactNode, value: React.ReactNode) => (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className="break-words [overflow-wrap:anywhere]">{value}</dd>
    </>
  )
  return (
    <div className="space-y-4">
      {r.sieve_partial && <p className="rounded-lg bg-tint px-3 py-2 text-sm text-subtle">{t.sievePartial}</p>}
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-6">
        {r.cac_code != null && row(t.cacCode, r.cac_code)}
        {r.group && row(t.group, r.group)}
        {r.gender && row(t.gender, r.gender)}
        {r.quota != null && row(t.quota, r.quota)}
        {thresholds.length > 0 &&
          row(
            <GlossaryLink term="check">{t.thresholds}</GlossaryLink>,
            thresholds.map(([k, v], idx) => (
              <span key={k} className="inline-block whitespace-pre-wrap">
                {terms.combo(k)}
                {locale === 'zh' ? ' ' : ': '}
                {idx === 0 && v.endsWith('標') ? <GlossaryLink term="standards">{terms.value(v)}</GlossaryLink> : terms.value(v)}
                {idx < thresholds.length - 1 && sep(locale)}
              </span>
            )),
          )}
        {multipliers.length > 0 && row(<GlossaryLink term="multiplier">{t.multipliers}</GlossaryLink>, multipliers.map(([k, v], idx) => (
          <span key={k} className="inline-block whitespace-pre-wrap">
            {`${terms.combo(k)} ×${v}${idx < multipliers.length - 1 ? sep(locale) : ''}`}
          </span>
        )))}
        {extra.length > 0 && row(t.extra, extra.join(sep(locale)))}
      </dl>
      {s2 ? (
        <div className="space-y-2">
          <h4 className="pt-2 font-semibold">{t.stage2}</h4>
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-6">
            {weights.length > 0 && row(t.gsatWeights, weights.map(([k, v]) => `${terms.subject(k)} ×${Number(v)}`).join(sep(locale)))}
            {s2.stage1_pct != null && row(t.stage1Pct, `${s2.stage1_pct}%`)}
            {s2.tiebreak_order && s2.tiebreak_order.length > 0 && row(t.tiebreakOrder, s2.tiebreak_order.join(' > '))}
            {s2.review_items &&
              row(
                t.reviewItems,
                review ? (
                  <ul className="space-y-1">
                    {review.map((g) => {
                      const items = [...(g.codes.length > 0 ? [reviewNames(g.codes, dict.fit.reviewNames, locale)] : []), ...g.own].join(sep(locale))
                      const name = dict.fit.reviewGroups[g.group]
                      return <li key={g.group}>{g.group === '修課紀錄' ? name : `${name}${locale === 'zh' ? '：' : ': '}${items}`}</li>
                    })}
                  </ul>
                ) : (
                  s2.review_items
                ),
              )}
            {s2.exam_date && row(t.examDate, formatRocDates(s2.exam_date, locale))}
            {s2.expected_candidates != null && row(t.expectedCandidates, s2.expected_candidates)}
            {s2.fee != null && row(t.fee, formatTwd(s2.fee, locale))}
            {s2.website &&
              row(
                t.website,
                website ? <a href={website} target="_blank" rel="noopener noreferrer" className="break-all text-brand underline">
                  {s2.website}
                </a> : s2.website,
              )}
          </dl>
          {s2.items && s2.items.length > 0 && (
            <table className="w-full text-sm">
              <caption className="pt-3 pb-2 text-left text-xs text-subtle">{t.items}</caption>
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2.5 pr-3 text-left font-medium sm:px-3">{t.itemName}</th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium whitespace-nowrap sm:px-3">{t.itemThreshold}</th>
                  <th scope="col" className="py-2.5 pl-2 text-left font-medium whitespace-nowrap sm:px-3">{t.itemPct}</th>
                </tr>
              </thead>
              <tbody>
                {s2.items.map((it, idx) => (
                  <tr key={`${it.name}-${idx}`} className="border-b border-line">
                    <th scope="row" className="py-2.5 pr-3 text-left font-normal [overflow-wrap:anywhere] sm:px-3">{it.name}</th>
                    <td className="px-2 py-2.5 align-top sm:px-3">{it.threshold ? terms.value(it.threshold) : '—'}</td>
                    <td className="py-2.5 pl-2 align-top whitespace-nowrap sm:px-3">{it.pct != null ? `${it.pct}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <p className="text-xs text-subtle">{t.stage1Only}</p>
      )}
      {locale === 'en' && hasQuotes && <p className="text-xs text-subtle">{t.quoted}</p>}
      {(sieveImage || rulesPage) && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {sieveImage && (
            <li>
              <a href={sieveImage} target="_blank" rel="noopener noreferrer" className="text-brand underline">
                {t.sieveImage}
              </a>
            </li>
          )}
          {rulesPage && (
            <li>
              <a href={rulesPage} target="_blank" rel="noopener noreferrer" className="text-brand underline">
                {t.rulesPage}
              </a>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
