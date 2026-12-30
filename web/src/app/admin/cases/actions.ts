'use server'

import { updateTag } from 'next/cache'
import { getWriteSql } from '@/db/write-client'
import { requireAdmin } from '@/lib/admin/guard'
import { approveCase, hideCasesOfDay } from '@/lib/cases/admin'
import { parseDay, validRowId } from '@/lib/cases/admin-input'

// Public endpoints like the case actions in ../actions.ts: each checks the session and its
// argument itself, and ends with updateTag('cases') so the public pages change at once.

export async function approveCaseAction(id: number): Promise<void> {
  await requireAdmin()
  const sql = getWriteSql()
  if (!sql || !validRowId(id)) return
  await approveCase(sql, id, new Date())
  updateTag('cases')
}

export async function hideDayAction(day: string): Promise<void> {
  await requireAdmin()
  const sql = getWriteSql()
  const valid = parseDay(day)
  if (!sql || !valid) return
  await hideCasesOfDay(sql, valid, new Date())
  updateTag('cases')
}
