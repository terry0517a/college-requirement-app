import 'server-only'
import type { Sql } from 'postgres'
import { normalizeIpForLongTerm, normalizeUaForLongTerm } from '@/lib/server/client-info'
import { hmacHex } from '@/lib/server/secret'
import { taipeiDay, taipeiMonth } from '@/lib/server/taipei-time'
import { MAX_NETWORK_VIEWS, MAX_NEW_PER_SOURCE, MAX_VIEWS } from './limits'
import type { PageType } from './page-type'

type Visit = { ip: string; ua: string; country: string | null; pageType: PageType; now: Date; secret: string }

export type RefusalReason = 'new_visitor_cap' | 'view_cap' | 'network_view_cap'

// Counts one visit, or records which limit refused it. The work is one call to the
// database function record_visit (migration 0018), which checks and writes under one lock.
// rollupDue: the daily rollup has not finished yet on this Taipei day.
export async function recordVisit(sql: Sql, v: Visit): Promise<{ outcome: 'counted' | RefusalReason; rollupDue: boolean }> {
  const day = taipeiDay(v.now)
  const month = taipeiMonth(v.now)
  const dayId = hmacHex(v.secret, ['day', day, v.ip, v.ua])
  // Month and lifetime codes use the IPv6 /64 and a version-less user-agent (errs low).
  const ip = normalizeIpForLongTerm(v.ip)
  const ua = normalizeUaForLongTerm(v.ua)
  const monthId = hmacHex(v.secret, ['month', month, ip, ua])
  const everId = hmacHex(v.secret, ['ever', ip, ua])
  // Keyed on the normalised IP so rotating addresses inside one IPv6 /64 shares one limit.
  const network = hmacHex(v.secret, ['visit_src', day, ip])
  const dayStart = new Date(`${day}T00:00:00+08:00`)

  const [r] = await sql<{ outcome: 'counted' | RefusalReason; rollup_due: boolean }[]>`
    select outcome, rollup_due from record_visit(
      ${day}, ${dayStart}, ${v.now}, ${month}, ${network}, ${dayId}, ${monthId}, ${everId},
      ${v.country}, ${v.pageType}, ${MAX_NEW_PER_SOURCE}, ${MAX_VIEWS}, ${MAX_NETWORK_VIEWS})`
  return { outcome: r.outcome, rollupDue: r.rollup_due }
}
