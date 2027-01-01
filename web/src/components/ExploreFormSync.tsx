'use client'

import { useEffect, useRef } from 'react'

/**
 * Puts the filter form back to the values of its URL when a page is shown again: Next keeps the
 * page it navigates away from hidden (its effects run again on return), and the browser's own
 * back button restores a whole page as it was left. Either way half-changed controls would
 * claim filters that the results below do not have.
 * It also marks the folded panel as open or closed (see ExploreFilters).
 */
export default function ExploreFormSync() {
  const ref = useRef<HTMLInputElement>(null)
  const shown = useRef(false)
  useEffect(() => {
    const reset = () => ref.current?.form?.reset()
    // Not on the first run: the visitor may have started typing before hydration.
    if (shown.current) reset()
    // The form submits to #results, but the page streams in after the browser has looked for it.
    else if (window.location.hash === '#results' && window.scrollY === 0) {
      document.getElementById('results')?.scrollIntoView()
    }
    shown.current = true
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) reset()
    }
    window.addEventListener('pageshow', onPageShow)
    const details = ref.current?.form?.querySelector('details')
    const mark = () => details?.nextElementSibling?.toggleAttribute('data-open', details.open)
    mark()
    details?.addEventListener('toggle', mark)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      details?.removeEventListener('toggle', mark)
    }
  }, [])
  return <input type="hidden" ref={ref} />
}
