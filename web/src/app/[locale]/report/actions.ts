'use server'

import { headers } from 'next/headers'
import { getWriteSql } from '@/db/write-client'
import { submitReport } from '@/lib/cases/report'
import { readReportInput } from '@/lib/cases/report-input'
import type { FieldError } from '@/lib/cases/types'
import { clientInfo } from '@/lib/server/client-info'
import { getAppSecret } from '@/lib/server/secret'

export type ReportFormState =
  | { status: 'idle' }
  | { status: 'error'; errors: FieldError[] }
  | { status: 'done' }
  | { status: 'unavailable' }

export async function submitReportAction(_prev: ReportFormState, formData: FormData): Promise<ReportFormState> {
  const sql = getWriteSql()
  const secret = getAppSecret()
  if (!sql || !secret) return { status: 'unavailable' }

  const read = readReportInput(formData)
  if ('errors' in read) return { status: 'error', errors: read.errors }

  // The address is only hashed into the rate-limit key; it is never stored with the report.
  const { ip } = clientInfo(await headers())
  try {
    const r = await submitReport(sql, read.input, { ip, now: new Date(), secret })
    return r.ok === false ? { status: 'error', errors: r.errors } : { status: 'done' }
  } catch (e) {
    // Only the error name: the message or postgres error could carry submitted content.
    console.error('report: submit failed', e instanceof Error ? e.name : 'error')
    return { status: 'unavailable' }
  }
}
