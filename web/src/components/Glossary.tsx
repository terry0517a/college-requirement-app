import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import gsatStandards from '@/lib/fit/data/gsat-standards.json'
import { formatEntryYear, listSep } from '@/lib/format'
import { twTerms } from '@/lib/tw-terms'
import type { GlossaryTerm } from './GlossaryLink'
import GlossaryOpener from './GlossaryOpener'

// The official pages each statement was checked against.
const CEEC = 'https://www.ceec.edu.tw'
const URLS = {
  srcGsat: `${CEEC}/xmdoc/cont?xsmsid=0J018585669569761568`,
  srcGsatEn: `${CEEC}/en/xmdoc/cont?xsmsid=0J180519762978782512`,
  srcAstEn: `${CEEC}/en/xmdoc/cont?xsmsid=0J180520257949680510`,
  srcGuide: `${CEEC}/files/file_pool/1/0n219322933399846372/113%E5%AD%B8%E5%B9%B4%E5%BA%A6%E8%80%83%E8%A9%A6%E7%B0%A1%E7%AB%A0.pdf`,
  srcStandards: `${CEEC}/files/file_pool/1/0q056337576731252771/115%E5%AD%B8%E5%B9%B4%E5%BA%A6%E5%AD%B8%E7%A7%91%E8%83%BD%E5%8A%9B%E6%B8%AC%E9%A9%97%E7%9B%B8%E9%97%9C%E7%B5%B1%E8%A8%88%E8%B3%87%E6%96%99%E8%AA%AA%E6%98%8E%E6%9C%83.pdf`,
  srcCac: 'https://www.cac.edu.tw/apply116/appform_1.php',
  srcUacQa: 'https://www.uac.edu.tw/QA.htm',
  srcUacGuide: 'https://www.uac.edu.tw/116data/116recruit.pdf',
} as const

const SOURCES: Record<GlossaryTerm, (keyof typeof URLS)[]> = {
  level: ['srcGsat', 'srcGsatEn'],
  standards: ['srcGuide', 'srcCac', 'srcStandards'],
  check: ['srcCac'],
  multiplier: ['srcCac'],
  tiebreak: ['srcCac'],
  weighted: ['srcUacQa', 'srcUacGuide'],
  names: ['srcGsatEn', 'srcAstEn', 'srcCac', 'srcUacGuide'],
}

const STANDARDS = [
  ['頂標', 'top'],
  ['前標', 'upper'],
  ['均標', 'median'],
  ['後標', 'lower'],
  ['底標', 'bottom'],
] as const

function StandardsTable({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const t = dict.glossary
  const years = gsatStandards.years as Record<string, Record<string, Record<string, number>>>
  const year = Math.max(...Object.keys(years).map(Number))
  const terms = twTerms(locale)
  return (
    <table className="mt-3 w-full max-w-lg text-sm">
      <caption className="pb-1 text-left text-xs text-subtle">
        {t.standardsTable.replace('{year}', formatEntryYear(year, locale))}
      </caption>
      <thead>
        <tr className="border-b border-line">
          <th scope="col" className="py-1.5 pr-1 text-left font-medium">{t.subject}</th>
          {STANDARDS.map(([zh, key]) => (
            <th key={zh} scope="col" className="px-1 py-1.5 text-right text-xs font-medium whitespace-nowrap sm:text-sm">{t[key]}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Object.entries(years[String(year)]).map(([subject, levels]) => (
          <tr key={subject} className="border-b border-line">
            <th scope="row" className="py-1.5 pr-1 text-left font-normal">{terms.subject(subject)}</th>
            {STANDARDS.map(([zh]) => (
              <td key={zh} className="px-1 py-1.5 text-right tabular-nums">{levels[zh] ?? '—'}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Collapsed explanations of the admission terms on the programme page. */
export default function Glossary({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const t = dict.glossary
  const colon = locale === 'zh' ? '：' : ': '
  const entry = (term: GlossaryTerm, extra?: React.ReactNode) => (
    <div id={`term-${term}`} className="scroll-mt-16">
      <h3 className="font-semibold">{t[`${term}Term`]}</h3>
      <p className="mt-1">{t[`${term}Body`]}</p>
      {extra}
      <p className="mt-1.5 text-xs text-subtle">
        {t.source}
        {colon}
        {SOURCES[term].map((k, i) => (
          <span key={k}>
            {i > 0 && listSep(locale)}
            <a href={URLS[k]} target="_blank" rel="noopener noreferrer" className="underline">
              {t[k]}
            </a>
          </span>
        ))}
      </p>
    </div>
  )
  return (
    <details id="glossary" className="scroll-mt-16">
      <summary className="section-title cursor-pointer">{t.title}</summary>
      <div className="max-w-3xl space-y-5 pt-3 text-sm leading-relaxed">
        <p className="text-subtle">{t.intro}</p>
        {entry('level')}
        {entry('standards', <StandardsTable dict={dict} locale={locale} />)}
        {entry('check')}
        {entry('multiplier')}
        {entry('tiebreak')}
        {entry('weighted')}
        {entry('names')}
      </div>
      <GlossaryOpener />
    </details>
  )
}
