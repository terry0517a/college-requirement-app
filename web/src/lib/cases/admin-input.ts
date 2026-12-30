import { addDays } from '@/lib/server/taipei-time'

// Untrusted values from admin URLs and server-action arguments.

export const validRowId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647

/** A real calendar day as YYYY-MM-DD, else null. */
export function parseDay(raw: unknown): string | null {
  if (typeof raw !== 'string' || !/^20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(raw)) return null
  // 02-31 rolls over to March: not a real day.
  return addDays(raw, 0) === raw ? raw : null
}

/** A page number from a query string, clamped to 1..10000. */
export function parsePage(raw: string): number {
  const p = Number(raw)
  return Number.isInteger(p) ? Math.min(10000, Math.max(1, p)) : 1
}
