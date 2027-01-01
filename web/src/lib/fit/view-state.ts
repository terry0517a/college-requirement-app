// What the student chose on the results page, kept for this browser tab so that opening a card and
// pressing Back (or reloading) returns to the same list at the same place. Browser-only.
import type { SortKey } from './results'
import { SPECIAL_KINDS, type SpecialKind } from './special'
import type { Tier } from './types'

const KEY = 'results-view:v1'
export const PAGE = 20

export type TabTier = Exclude<Tier, 'insufficient'>
export type GroupKey = Tier | 'special' | 'old'
export type ViewState = {
  tier: TabTier | null
  q: string
  field: string
  sort: SortKey
  /** Only programmes that name what the student entered among the documents they review. */
  experience: boolean
  qualifies: SpecialKind[]
  /** How many cards each group shows; PAGE when absent. */
  shown: Partial<Record<GroupKey, number>>
  open: GroupKey[]
  /** Scroll position when a card was opened. */
  y: number | null
}

export const TABS: TabTier[] = ['reach', 'match', 'safety']
const GROUPS: GroupKey[] = [...TABS, 'insufficient', 'special', 'old']

export const initialView = (): ViewState => ({
  tier: null, q: '', field: '', sort: 'closest', experience: false, qualifies: [], shown: {}, open: [], y: null,
})

export function parseView(raw: string | null): ViewState {
  const v = initialView()
  let o: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw ?? '')
    if (typeof parsed !== 'object' || parsed === null) return v
    o = parsed as Record<string, unknown>
  } catch {
    return v
  }
  const only = <T>(x: unknown, all: readonly T[]): T[] => (Array.isArray(x) ? all.filter((k) => x.includes(k)) : [])
  const count = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= PAGE
  if (TABS.includes(o.tier as TabTier)) v.tier = o.tier as TabTier
  if (typeof o.q === 'string') v.q = o.q
  if (typeof o.field === 'string') v.field = o.field
  if (o.sort === 'school' || o.sort === 'review') v.sort = o.sort
  v.experience = o.experience === true
  v.qualifies = only(o.qualifies, SPECIAL_KINDS)
  v.open = only(o.open, GROUPS)
  const shown = typeof o.shown === 'object' && o.shown !== null ? (o.shown as Record<string, unknown>) : {}
  for (const g of GROUPS) if (count(shown[g])) v.shown[g] = shown[g]
  if (typeof o.y === 'number' && Number.isFinite(o.y) && o.y >= 0) v.y = o.y
  return v
}

export function readView(): ViewState {
  try {
    return parseView(window.sessionStorage.getItem(KEY))
  } catch {
    return initialView()
  }
}

export function writeView(v: ViewState): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // storage unavailable: the list just starts from the top next time
  }
}

// Back within the site fires popstate before the results page is shown again. Following a link to
// the results page does not, and then the list should start at the top.
let poppedAt = -Infinity
let firstShow = true
if (typeof window !== 'undefined') window.addEventListener('popstate', () => (poppedAt = performance.now()))

/** True when the page is being shown because of Back or Forward. */
export function cameBack(): boolean {
  if (performance.now() - poppedAt < 5000) return true
  if (!firstShow) return false
  firstShow = false
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  return nav?.type === 'back_forward'
}
