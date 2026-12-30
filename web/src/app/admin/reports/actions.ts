'use server'

import { refresh } from 'next/cache'
import { getWriteSql } from '@/db/write-client'
import { requireAdmin } from '@/lib/admin/guard'
import { validRowId } from '@/lib/cases/admin-input'
import { deleteReport, markReportDone } from '@/lib/cases/report'

// Public endpoints: each checks the session and the id itself. Reports are never cached or
// shown publicly, so only the admin page itself has to be refreshed.

export async function markReportDoneAction(id: number): Promise<void> {
  await requireAdmin()
  const sql = getWriteSql()
  if (!sql || !validRowId(id)) return
  await markReportDone(sql, id)
  refresh()
}

export async function deleteReportAction(id: number): Promise<void> {
  await requireAdmin()
  const sql = getWriteSql()
  if (!sql || !validRowId(id)) return
  await deleteReport(sql, id)
  refresh()
}
