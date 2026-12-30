import type { Metadata } from 'next'
import { connection } from 'next/server'
import '../globals.css'

export const metadata: Metadata = {
  title: '後台',
  robots: { index: false, follow: false },
}

// Render every admin page fully per request, with no prerendered shell: src/proxy.ts allows
// only scripts carrying the request's nonce, and a shell built in advance has none.
export const instant = false

// No auth here: the login page uses this layout too. Every page and action calls
// requireAdmin() itself, and logged-in pages wrap their content in <AdminShell>.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection()
  return (
    <html lang="zh-Hant-TW">
      <body className="flex min-h-screen flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      </body>
    </html>
  )
}
