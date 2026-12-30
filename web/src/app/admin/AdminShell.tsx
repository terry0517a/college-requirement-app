import { Suspense } from 'react'
import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/guard'
import { logoutAction } from './actions'

async function Gate({ children }: { children: React.ReactNode }) {
  await requireAdmin()
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-3 text-sm">
        <nav className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href="/admin" className="font-semibold">待辦</Link>
          <Link href="/admin/cases" className="font-semibold">案例管理</Link>
          <Link href="/admin/reports" className="font-semibold">錯誤回報</Link>
          <Link href="/admin/usage" className="font-semibold">使用統計</Link>
        </nav>
        <form action={logoutAction} className="ml-auto">
          <button type="submit" className="underline">登出</button>
        </form>
      </div>
      {children}
    </>
  )
}

// Wraps a logged-in admin page: redirects to login when there is no session, then
// shows the tabs and logout button. The cookie read is inside Suspense (Cache Components).
export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Gate>{children}</Gate>
    </Suspense>
  )
}
