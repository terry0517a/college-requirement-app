import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { rollupIfDue } from '@/lib/usage/rollup'

const answer = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })

// Called once a day by the schedule in vercel.json, so past days are totalled and their
// visitor codes deleted even when nobody visits. It needs no secret: it takes no input,
// returns nothing, and after the first run of a Taipei day a call is one small query.
export async function GET(): Promise<Response> {
  await connection()
  try {
    const sql = getWriteSql()
    if (sql) await rollupIfDue(sql, new Date())
    return answer(204)
  } catch (e) {
    console.error('usage-rollup: failed', e instanceof Error ? e.name : 'error')
    return answer(500)
  }
}
