import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { listSep as sep } from '@/lib/format'
import type { ProgramDetail } from '@/lib/queries/program'
import { inSubjectOrder, starItem, twTerms } from '@/lib/tw-terms'
import GlossaryLink from './GlossaryLink'

const th = 'py-2.5 pr-3 text-left font-medium sm:px-3'
const td = 'py-2.5 pr-3 align-top tabular-nums whitespace-nowrap sm:px-3'

/** One year of 繁星推薦: places, standards and the cut-off of each comparison step per round. */
export default function TwStar({ row: r, dict, locale }: { row: ProgramDetail['twStar'][number]; dict: Dictionary; locale: Locale }) {
  const t = dict.program
  const d = r.detail
  const terms = twTerms(locale)
  const thresholds = inSubjectOrder(Object.entries(d.thresholds))
  const skills = Object.entries(d.skills)
  const items = d.rounds[0]?.criteria.map((c) => c.item) ?? []
  const tied = d.rounds.some((x) => x.criteria.some((c) => c.tie))
  const note = (s: string) => (locale === 'zh' ? `（${s}）` : ` (${s})`)
  const line = (label: React.ReactNode, value: React.ReactNode) => (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className="break-words [overflow-wrap:anywhere]">{value}</dd>
    </>
  )
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-6">
        {line(t.cacCode, d.code)}
        {d.quota !== null && line(t.quota, d.quota)}
        {r.admittedCount !== null && line(d.counts === 'screened' ? t.starScreened : t.admittedCount, r.admittedCount)}
        {thresholds.length > 0 &&
          line(
            <GlossaryLink term="check">{t.thresholds}</GlossaryLink>,
            thresholds
              .map(([k, v]) => `${terms.subject(k)}${locale === 'zh' ? ' ' : ': '}${terms.value(v.standard)}${v.level ? note(locale === 'zh' ? `${v.level} 級分` : `level ${v.level}`) : ''}`)
              .join(sep(locale)),
          )}
        {skills.length > 0 &&
          line(
            t.starSkills,
            skills.map(([k, v]) => `${k} ${terms.value(v.standard)}${v.points ? note(terms.value(v.points)) : ''}`).join(sep(locale)),
          )}
      </dl>
      {items.length > 0 && (
        <table className="w-full text-sm">
          <caption className="sr-only">{t.starTable}</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={th}>{t.starOrder}</th>
              {d.rounds.map((x) => (
                <th key={x.round} scope="col" className={`${th} whitespace-nowrap`}>
                  {t.starRound.replace('{n}', String(x.round))}
                  {x.admitted !== null && d.rounds.length > 1 && (
                    <span className="block text-xs font-normal text-subtle">
                      {(d.counts === 'screened' ? t.starRoundScreened : t.starRoundAdmitted).replace('{n}', String(x.admitted))}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={item} className="border-b border-line">
                <th scope="row" className="py-2.5 pr-3 text-left align-top font-normal [overflow-wrap:anywhere] sm:px-3">
                  <span className="text-subtle tabular-nums">{i + 1}. </span>
                  {starItem(item, locale)}
                </th>
                {d.rounds.map((x) => {
                  const c = x.criteria.find((y) => y.item === item)
                  return (
                    <td key={x.round} className={td}>
                      {c?.value ?? <span className="text-subtle">—</span>}
                      {c?.tie && '＊'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {tied && <p className="text-xs text-subtle">{d.counts === 'screened' ? t.starTieScreened : t.starTie}</p>}
    </div>
  )
}
