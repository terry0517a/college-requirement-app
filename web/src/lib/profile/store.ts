// Browser-only access to the profile kept in localStorage. Never import db / queries here.
import { parseDraft, type FormState } from './form'
import { PROFILE_KEY, parseProfile, type Profile } from './schema'

export const PROFILE_EVENT = 'profile'
/** What was typed in the profile form but not saved yet. Kept on this device only, like the profile. */
const DRAFT_KEY = 'profile-draft:v1'

export function readProfile(): Profile | null {
  try {
    const s = window.localStorage.getItem(PROFILE_KEY)
    return s ? parseProfile(JSON.parse(s)) : null
  } catch {
    return null
  }
}

/** False when the browser refused to keep it (storage blocked or full). */
function store(key: string, value: string | null): boolean {
  let ok = true
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    ok = false
  }
  window.dispatchEvent(new Event(PROFILE_EVENT))
  return ok
}

export function writeProfile(p: Profile): boolean {
  return store(PROFILE_KEY, JSON.stringify({ ...p, updatedAt: new Date().toISOString() }))
}

export function clearProfile(): void {
  clearDraft()
  store(PROFILE_KEY, null)
}

export function readDraft(): FormState | null {
  return parseDraft(snapshotDraft())
}

export function writeDraft(s: FormState): void {
  store(DRAFT_KEY, JSON.stringify(s))
}

export function clearDraft(): void {
  if (snapshotDraft() !== '') store(DRAFT_KEY, null)
}

export function subscribeProfile(cb: () => void): () => void {
  window.addEventListener('storage', cb)
  window.addEventListener(PROFILE_EVENT, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(PROFILE_EVENT, cb)
  }
}

function snapshot(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

/** Raw stored strings ('' when none) for useSyncExternalStore. */
export const snapshotProfile = (): string => snapshot(PROFILE_KEY)
export const snapshotDraft = (): string => snapshot(DRAFT_KEY)
