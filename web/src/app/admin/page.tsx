import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { caseSummary } from '@/lib/cases/admin'
import { countNewReports } from '@/lib/cases/report'
import { isPasswordShort } from '@/lib/admin/password'
import AdminShell from './AdminShell'

async function PasswordNote() {
  await connection()
  if (!isPasswordShort()) return null
  return <p className="mt-6 max-w-xl">後台密碼少於 16 個字元，比較容易被猜中。請到 Vercel 把 ADMIN_PASSWORD 換成更長的隨機密碼，再重新部署。</p>
}

async function Waiting() {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法顯示待辦。</p>
  const [cases, reports] = await Promise.all([caseSummary(sql, new Date()), countNewReports(sql)])
  const items: [string, number, string][] = [
    ['待審核的案例', cases.pending, '/admin/cases'],
    ['未處理的回報', reports, '/admin/reports?status=new'],
  ]
  return (
    <ul className="grid grid-cols-2 gap-3 sm:max-w-md">
      {items.map(([label, value, href]) => (
        <li key={href}>
          <Link href={href} className="card card-link block p-5">
            <span className="block text-sm text-subtle">{label}</span>
            <span className="block text-3xl font-semibold tabular-nums">{value.toLocaleString('en-US')}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default function AdminIndex() {
  return (
    <AdminShell>
      <h1 className="mb-4 text-2xl font-semibold">等你處理</h1>
      <Waiting />
      <PasswordNote />
    </AdminShell>
  )
}
