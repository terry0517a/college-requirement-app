import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { ADMIN_PAGE_SIZE, caseSummary, countOpenOnDay, listAdminCases, type AdminCase } from '@/lib/cases/admin'
import { parseDay, parsePage } from '@/lib/cases/admin-input'
import type { CaseStatus } from '@/lib/cases/types'
import { taipeiDay } from '@/lib/server/taipei-time'
import AdminShell from '../AdminShell'
import { deleteCaseAction, hideCaseAction, restoreCaseAction } from '../actions'
import { approveCaseAction, hideDayAction } from './actions'

type Status = 'all' | CaseStatus
type Params = Promise<Record<string, string | string[] | undefined>>
type Filters = { status: Status; q: string; day: string | null; page: number }

const n = (v: number) => v.toLocaleString('en-US')
const STATUS_LABEL: Record<Status, string> = { pending: '待審核', published: '已公開', hidden: '已下架', all: '全部' }
const btn = 'btn-ghost px-2 py-1 text-sm'
const field = 'rounded-lg border border-line px-2 py-1'

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

// The query functions do not validate their input, so the page does. The page opens on the
// review queue: no (or an unknown) status means pending.
function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const s = first(sp.status)
  const status: Status = s === 'published' || s === 'hidden' || s === 'all' ? s : 'pending'
  const q = [...first(sp.q)].slice(0, 100).join('')
  return { status, q, day: parseDay(first(sp.day)), page: parsePage(first(sp.page)) }
}

function Big({ label, value }: { label: string; value: number }) {
  return (
    <div className="card p-5">
      <div className="text-sm text-subtle">{label}</div>
      <div className="text-3xl font-semibold tabular-nums">{n(value)}</div>
    </div>
  )
}

function scoreText(c: AdminCase, t: Dictionary['cases']): string {
  const s = c.scores
  const list = (label: string, o: Record<string, number> | undefined) =>
    o && Object.keys(o).length > 0 ? [`${label} ${Object.entries(o).map(([k, v]) => `${k} ${v}`).join('、')}`] : []
  const one = (label: string, v: number | undefined) => (v === undefined ? [] : [`${label} ${v}`])
  return [
    ...list(t.gsat, s.gsat), ...one(t.schoolRankPct, s.schoolRankPct), ...list(t.ast, s.ast),
    ...one(t.sat, s.sat), ...one(t.act, s.act), ...one(t.gpa, s.gpa),
  ].join('；')
}

function Item({ c, t }: { c: AdminCase; t: Dictionary['cases'] }) {
  const scores = scoreText(c, t)
  const texts: [string, string | null][] = [
    [t.major, c.majorText],
    [t.scores, scores === '' ? null : scores],
    [t.projects, c.projectsText],
    [t.experiences, c.experiencesText],
    [t.story, c.story],
  ]
  return (
    <li className="border-t border-line py-4">
      <article aria-label={`案例 ${c.id}`} className="space-y-2">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-subtle">
          <span className={c.status === 'pending' ? 'chip chip-brand' : 'chip'}>{STATUS_LABEL[c.status]}</span>
          <span className="tabular-nums">編號 {c.id}</span>
          <span className="tabular-nums">{taipeiDay(new Date(c.createdAt))} 投稿</span>
        </p>
        {/* A waiting case is there to be read, so it is open; the others open on request. */}
        <details open={c.status === 'pending'}>
          <summary className="cursor-pointer [overflow-wrap:anywhere]">
            <span className="font-medium">{[c.institutionName, c.programName].filter(Boolean).join(' ')}</span>
            <span className="text-sm text-subtle">
              {' '}{c.applyYear}・{t.channels[c.channel]}・{t.results[c.result]}
            </span>
          </summary>
          <dl className="mt-2 max-w-3xl space-y-2 text-sm">
            {texts.map(([label, text]) =>
              text === null ? null : (
                <div key={label}>
                  <dt className="text-subtle">{label}</dt>
                  <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</dd>
                </div>
              ),
            )}
          </dl>
        </details>
        <div className="flex flex-wrap items-start gap-2 pt-1">
          {c.status === 'pending' && (
            <form action={approveCaseAction.bind(null, c.id)}>
              <button type="submit" className={btn}>通過</button>
            </form>
          )}
          {c.status === 'hidden' ? (
            <form action={restoreCaseAction.bind(null, c.id)}>
              <button type="submit" className={btn}>恢復</button>
            </form>
          ) : (
            <form action={hideCaseAction.bind(null, c.id)}>
              <button type="submit" className={btn}>下架</button>
            </form>
          )}
          <details>
            <summary className={`${btn} cursor-pointer`}>永久刪除</summary>
            <form action={deleteCaseAction.bind(null, c.id)} className="mt-2">
              <button type="submit" className={`${btn} font-semibold`}>確定刪除</button>
            </form>
          </details>
        </div>
      </article>
    </li>
  )
}

function href(f: Filters, page: number) {
  const p = new URLSearchParams()
  if (f.status !== 'pending') p.set('status', f.status)
  if (f.q) p.set('q', f.q)
  if (f.day) p.set('day', f.day)
  if (page > 1) p.set('page', String(page))
  const s = p.toString()
  return s ? `/admin/cases?${s}` : '/admin/cases'
}

// For a flood of junk: everything submitted on the chosen day, whatever the other filters say.
function DayTakedown({ day, open }: { day: string; open: { pending: number; published: number } }) {
  const total = open.pending + open.published
  return (
    <section aria-label="整天下架" className="card mt-4 flex flex-wrap items-start gap-x-4 gap-y-2 p-4 text-sm">
      <p className="py-1">
        {day} 投稿、還沒下架的案例共 {n(total)} 則（待審核 {n(open.pending)}、已公開 {n(open.published)}）。
      </p>
      {total > 0 && (
        <details>
          <summary className={`${btn} cursor-pointer`}>這天全部下架</summary>
          <form action={hideDayAction.bind(null, day)} className="mt-2">
            <button type="submit" className={`${btn} font-semibold`}>確定下架 {n(total)} 則</button>
          </form>
        </details>
      )}
    </section>
  )
}

async function Cases({ searchParams }: { searchParams: Params }) {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法管理案例。</p>
  const f = parseFilters(await searchParams)
  const [sum, list, dict, open] = await Promise.all([
    caseSummary(sql, new Date()),
    listAdminCases(sql, f),
    getDictionary('zh'),
    f.day ? countOpenOnDay(sql, f.day) : null,
  ])
  const pages = Math.max(1, Math.ceil(list.total / ADMIN_PAGE_SIZE))
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Big label="待審核案例數" value={sum.pending} />
        <Big label="公開案例數" value={sum.published} />
        <Big label="已下架案例數" value={sum.hidden} />
        <Big label="累計投稿案例數" value={sum.submittedEver} />
      </div>
      <form method="get" action="/admin/cases" className="mt-6 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          狀態
          <select name="status" defaultValue={f.status} className={field}>
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          校名關鍵字
          <input name="q" defaultValue={f.q} maxLength={100} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          投稿日期
          <input type="date" name="day" defaultValue={f.day ?? ''} className={field} />
        </label>
        <button type="submit" className={btn}>篩選</button>
      </form>
      {f.day && open && <DayTakedown day={f.day} open={open} />}

      <p className="mb-2 mt-4 text-sm text-subtle">共 {n(list.total)} 則</p>
      {list.rows.length === 0 ? (
        <p>{f.status === 'pending' && !f.q && !f.day ? '沒有等待審核的案例。' : '沒有符合的案例。'}</p>
      ) : (
        <ul className="border-b border-line">
          {list.rows.map((c) => <Item key={c.id} c={c} t={dict.cases} />)}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="案例分頁" className="mt-4 flex items-center gap-4 text-sm">
          {f.page > 1 && <Link href={href(f, f.page - 1)} className="underline">上一頁</Link>}
          <span>第 {f.page} / {pages} 頁</span>
          {f.page < pages && <Link href={href(f, f.page + 1)} className="underline">下一頁</Link>}
        </nav>
      )}
      <h2 className="mb-2 mt-8 text-lg font-semibold">近 30 天退回次數（依原因）</h2>
      {sum.rejected30d.length === 0 ? (
        <p className="text-sm text-subtle">近 30 天沒有退回。</p>
      ) : (
        <ul className="text-sm">
          {sum.rejected30d.map((r) => (
            <li key={r.reason}>{r.reason}：<span className="tabular-nums">{n(r.count)}</span></li>
          ))}
        </ul>
      )}
    </>
  )
}

export default function AdminCasesPage({ searchParams }: { searchParams: Params }) {
  return (
    <AdminShell>
      <h1 className="mb-4 text-2xl font-semibold">案例管理</h1>
      <Cases searchParams={searchParams} />
    </AdminShell>
  )
}
