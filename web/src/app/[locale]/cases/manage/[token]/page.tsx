import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import { getOwnCase } from '@/lib/cases/manage'
import { formatDate } from '@/lib/format'
import { displayName } from '@/lib/names'
import { pageMetadata } from '@/lib/seo'
import { deleteOwnCaseAction } from '../../actions'
import DeleteCase from './DeleteCase'

// Private page: never indexed, and the URL (which holds the token) is never sent as a
// referrer (Referrer-Policy: no-referrer is set in next.config.ts).
export async function generateMetadata({ params }: PageProps<'/[locale]/cases/manage/[token]'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const t = (await getDictionary(locale)).caseForm.manage
  // path null: the address holds the secret that can delete the case, so the head never repeats it.
  return pageMetadata({ locale, path: null, title: t.title, description: t.intro, index: false })
}

// Request-time and blocking on purpose: the lookup is never cached (a cached render would
// keep the token-bearing URL in the page cache). The real 404 status for a wrong token comes
// from src/proxy.ts; the check here covers a case deleted in between. Unknown, malformed and
// deleted tokens all look the same.
export const instant = false

export default async function ManageCasePage({ params }: PageProps<'/[locale]/cases/manage/[token]'>) {
  const { locale, token } = await params
  if (!hasLocale(locale)) notFound()
  const own = await getOwnCase(token)
  if (!own) notFound()
  const dict = await getDictionary(locale)
  const t = dict.caseForm.manage
  const c = dict.cases
  const year = (own.channel.startsWith('tw_') ? c.yearTw : c.yearUs).replace('{year}', String(own.applyYear))
  const result =
    own.result === 'admitted' && own.channel === 'tw_apply' ? c.resultPrimary : c.results[own.result]
  const rows: [string, string][] = [
    [c.school, displayName(locale, own.institutionNameZh, own.institutionNameEn)],
    ...(own.programNameZh || own.programNameEn
      ? [[c.program, displayName(locale, own.programNameZh, own.programNameEn)] as [string, string]]
      : []),
    ...(own.majorText ? [[c.major, own.majorText] as [string, string]] : []),
    [c.year, year],
    [c.channel, c.channels[own.channel]],
    [c.result, result],
    [t.status, t[own.status]],
    [t.submitted, formatDate(own.createdAt, locale)],
  ]
  const help = own.status === 'pending' ? t.pendingHelp : own.status === 'hidden' ? t.hiddenHelp : null
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="page-title">{t.title}</h1>
        <p className="text-subtle">{t.intro}</p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm [&_dd]:[overflow-wrap:anywhere]">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-subtle">{k}</dt>
            <dd className="whitespace-pre-wrap">{val}</dd>
          </div>
        ))}
      </dl>
      {help && <p className="text-sm text-subtle">{help}</p>}
      <DeleteCase action={deleteOwnCaseAction.bind(null, locale, token)} t={t} />
    </div>
  )
}
