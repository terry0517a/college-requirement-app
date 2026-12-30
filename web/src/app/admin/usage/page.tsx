import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { caseSummary } from '@/lib/cases/admin'
import { loginFailuresLastDay } from '@/lib/admin/login-failures'
import { countingNotes } from '@/lib/usage/notes'
import { getUsageStats, type UsageStats } from '@/lib/usage/stats'
import AdminShell from '../AdminShell'

const n = (v: number) => v.toLocaleString('en-US')
const h2 = 'mb-2 mt-8 text-lg font-semibold'
const th = 'border-b border-line px-2 py-1 text-left font-medium'
const td = 'border-b border-line px-2 py-1 tabular-nums'

const taipeiTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

const PAGE_TYPE: Record<string, string> = {
  home: '首頁',
  explore: '探索',
  school: '學校頁',
  program: '校系頁',
  compare: '比較',
  profile: '個人檔案',
  results: '結果',
  cases: '案例',
  case_new: '投稿',
  about: '關於',
  other: '其他',
}

function Big({ label, value }: { label: string; value: number }) {
  return (
    <div className="card p-5">
      <div className="text-sm text-subtle">{label}</div>
      <div className="text-3xl font-semibold tabular-nums">{n(value)}</div>
    </div>
  )
}

function Chart({ daily }: { daily: UsageStats['daily'] }) {
  const max = Math.max(1, ...daily.map((d) => d.visitors))
  const W = 600
  const H = 160
  const slot = W / daily.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="近 30 天每日不重複訪客" className="w-full text-brand">
      {daily.map((d, i) => {
        const h = (d.visitors / max) * (H - 4)
        return (
          <rect key={d.day} x={i * slot + 1} y={H - h} width={slot - 2} height={h} fill="currentColor">
            <title>{`${d.day}：${n(d.visitors)} 位訪客，${n(d.views)} 次瀏覽`}</title>
          </rect>
        )
      })}
    </svg>
  )
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>{head.map((c) => <th key={c} className={th}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={String(r[0])}>
            {r.map((c, i) => <td key={i} className={i === 0 ? `${td} whitespace-nowrap` : td}>{typeof c === 'number' ? n(c) : c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

async function Stats() {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法顯示統計。</p>
  const now = new Date()
  const [s, cs, logins] = await Promise.all([
    getUsageStats(sql, now),
    caseSummary(sql, now),
    loginFailuresLastDay(sql, now),
  ])
  const refused = s.refused.filter((r) => r.day >= s.daily[0].day)
  return (
    <>
      <p className="mb-4 text-sm text-subtle">{s.since ? `自 ${s.since} 起統計` : '尚無統計資料'}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Big label="累計不重複訪客（瀏覽器＋網路組合）" value={s.lifetime.visitors} />
        <Big label="累計造訪人次" value={s.lifetime.visits} />
        <Big label="累計瀏覽次數" value={s.lifetime.views} />
        <Big label="國家／地區數" value={s.lifetime.countries} />
        <Big label="累計投稿案例數" value={cs.submittedEver} />
        <Big label="目前公開案例數" value={cs.published} />
      </div>
      {s.visitorRows >= 100000 && (
        <p className="mt-4 card p-4 text-sm">
          不重複訪客紀錄已有 {n(s.visitorRows)} 筆，資料量偏大，建議評估清理或升級資料庫方案。
        </p>
      )}

      <h2 className={h2}>近期</h2>
      <Table
        head={['期間', '不重複訪客', '瀏覽次數']}
        rows={[
          ['今天', s.today.visitors, s.today.views],
          ['昨天', s.yesterday.visitors, s.yesterday.views],
        ]}
      />
      <Table
        head={['期間', '造訪人次', '瀏覽次數']}
        rows={[
          ['近 7 天（含今天）', s.last7.visits, s.last7.views],
          ['近 30 天（含今天）', s.last30.visits, s.last30.views],
        ]}
      />

      <h2 className={h2}>近 30 天每日訪客</h2>
      <Chart daily={s.daily} />
      <details className="mt-3">
        <summary className="cursor-pointer text-sm underline">顯示表格</summary>
        <Table
          head={['日期', '不重複訪客', '瀏覽次數']}
          rows={[...s.daily].reverse().map((d) => [d.day, d.visitors, d.views])}
        />
      </details>

      <h2 className={h2}>近 30 天未計入的造訪</h2>
      <p className="mb-2 text-sm text-subtle">
        超過上限、沒有算進任何數字的次數，依碰到的上限分開列。某天特別多，通常是有人灌水，或整所學校共用一個網路。
        {s.refusedSince && `從 ${s.refusedSince} 開始記錄。`}
      </p>
      {refused.length === 0 ? (
        <p className="text-sm">近 30 天沒有未計入的造訪。</p>
      ) : (
        <Table
          head={['日期', '新訪客上限', '單一訪客瀏覽上限', '單一網路瀏覽上限', '合計']}
          rows={refused.map((r) => [r.day, r.newVisitor, r.views, r.networkViews, r.total])}
        />
      )}

      <h2 className={h2}>每月</h2>
      <Table
        head={['月份', '不重複訪客', '瀏覽次數']}
        rows={[...s.monthly].reverse().map((m) => [m.month, m.visitors, m.views])}
      />

      <h2 className={h2}>近 30 天熱門頁面類型（前 10）</h2>
      <Table head={['頁面類型', '瀏覽次數']} rows={s.pages.map((p) => [PAGE_TYPE[p.pageType] ?? p.pageType, p.views])} />

      <h2 className={h2}>國家／地區（累計）</h2>
      <Table head={['國家／地區', '不重複訪客']} rows={s.countries.map((c) => [c.country ?? '未知', c.visitors])} />

      <h2 className={h2}>後台登入</h2>
      <p className="text-sm">
        近 24 小時登入失敗 <span className="font-semibold tabular-nums">{n(logins.count)}</span> 次
        {logins.last && `，最近一次在 ${taipeiTime.format(logins.last)}`}。
      </p>
      <p className="mt-1 text-sm text-subtle">
        自己打錯也算在內。次數很多代表有人在猜密碼，請確認後台密碼夠長且沒有用在別處。
      </p>

      <h2 className={h2}>怎麼算的</h2>
      <ul className="list-disc space-y-1 pl-5 text-sm text-subtle">
        {countingNotes('zh', s.refusedSince).map((t) => <li key={t}>{t}</li>)}
      </ul>
      <p className="mt-6 flex gap-4 text-sm">
        {/* A file download, not a page: a plain anchor is what we want. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/admin/usage/export" className="underline">下載 CSV</a>
        <Link href="/admin/usage/summary" className="underline">摘要畫面</Link>
      </p>
    </>
  )
}

export default function UsagePage() {
  return (
    <AdminShell>
      <h1 className="text-2xl font-semibold">使用統計</h1>
      <Stats />
    </AdminShell>
  )
}
