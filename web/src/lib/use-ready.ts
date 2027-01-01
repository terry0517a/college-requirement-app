'use client'

import { useSyncExternalStore } from 'react'

const noop = () => () => {}

/**
 * False in the server's HTML and until the page's scripts run. What a visitor taps or types before
 * that is lost without a word, so controls that need scripts stay disabled until this is true.
 */
export function useReady(): boolean {
  return useSyncExternalStore(noop, () => true, () => false)
}
