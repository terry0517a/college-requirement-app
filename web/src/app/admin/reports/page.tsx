import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { getDictionary } from '@/i18n/dictionaries'
import { parsePage } from '@/lib/cases/admin-input'
import { countNewReports, listReports, REPORTS_PER_PAGE, type ErrorReport } from '@/lib/cases/report'
import { taipeiDay } from '@/lib/server/taipei-time'
import AdminShell from '../AdminShell'
import { deleteReportAction, markReportDoneAction } from './actions'

type Params = Promise<Record<string, string | string[] | undefined>>
const n = (v: number) => v.toLocaleString('en-US')
const btn = 'btn-ghost px-2 py-1 text-sm'
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

function Report({ r, kind }: { r: ErrorReport; kind: string }) {
  return (
    <li className="border-t border-line py-4">
      <article aria-label={`回報 ${r.id}`} className="space-y-2">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-subtle">
          <span className={r.status === 'new' ? 'chip chip-brand' : 'chip'}>{r.status === 'new' ? '未處理' : '已處理'}</span>
          <span className="font-medium text-ink">{kind}</span>
          <span className="tabular-nums">{taipeiDay(new Date(r.createdAt))}</span>
          <span>{r.locale === 'zh' ? '中文版' : '英文版'}</span>
        </p>
        {r.path ? (
          <p className="text-sm [overflow-wrap:anywhere]">
            {/* A public page outside /admin (its own root layout): a plain link in a new tab. */}
            <a href={r.path} target="_blank" rel="noopener noreferrer" className="text-brand underline">{r.path}</a>
          </p>
        ) : (
          <p className="text-sm text-subtle">沒有附上頁面</p>
        )}
        <p className="max-w-3xl whitespace-pre-wrap [overflow-wrap:anywhere]">{r.message}</p>
        <div className="flex flex-wrap items-start gap-2 pt-1">
          {r.status === 'new' && (
            <form action={markReportDoneAction.bind(null, r.id)}>
              <button type="submit" className={btn}>標為已處理</button>
            </form>
          )}
          <details>
            <summary className={`${btn} cursor-pointer`}>刪除</summary>
            <form action={deleteReportAction.bind(null, r.id)} className="mt-2">
              <button type="submit" className={`${btn} font-semibold`}>確定刪除</button>
            </form>
          </details>
        </div>
      </article>
    </li>
  )
}

async function Reports({ searchParams }: { searchParams: Params }) {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法顯示回報。</p>
  const sp = await searchParams
  const status = first(sp.status) === 'new' ? 'new' : 'all'
  const page = parsePage(first(sp.page))
  const [waiting, list, dict] = await Promise.all([countNewReports(sql), listReports(sql, { status, page }), getDictionary('zh')])
  const pages = Math.max(1, Math.ceil(list.total / REPORTS_PER_PAGE))
  const href = (p: number) => {
    const q = new URLSearchParams()
    if (status === 'new') q.set('status', 'new')
    if (p > 1) q.set('page', String(p))
    const s = q.toString()
    return s ? `/admin/reports?${s}` : '/admin/reports'
  }
  const tab = (on: boolean) => (on ? 'font-semibold' : 'text-subtle underline')
  return (
    <>
      <p className="mb-4 flex gap-4 text-sm">
        <Link href="/admin/reports" aria-current={status === 'all' ? 'page' : undefined} className={tab(status === 'all')}>全部</Link>
        <Link href="/admin/reports?status=new" aria-current={status === 'new' ? 'page' : undefined} className={tab(status === 'new')}>
          未處理（{n(waiting)}）
        </Link>
      </p>
      {list.rows.length === 0 ? (
        <p>{status === 'new' ? '沒有未處理的回報。' : '還沒有人回報。'}</p>
      ) : (
        <ul className="border-b border-line">
          {list.rows.map((r) => <Report key={r.id} r={r} kind={dict.report.kinds[r.kind]} />)}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="回報分頁" className="mt-4 flex items-center gap-4 text-sm">
          {page > 1 && <Link href={href(page - 1)} className="underline">上一頁</Link>}
          <span>第 {page} / {pages} 頁</span>
          {page < pages && <Link href={href(page + 1)} className="underline">下一頁</Link>}
        </nav>
      )}
    </>
  )
}

export default function AdminReportsPage({ searchParams }: { searchParams: Params }) {
  return (
    <AdminShell>
      <h1 className="mb-4 text-2xl font-semibold">錯誤回報</h1>
      <Reports searchParams={searchParams} />
    </AdminShell>
  )
}
