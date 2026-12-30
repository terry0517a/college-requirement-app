'use client'

import { useEffect, useRef } from 'react'

/**
 * Opens the collapsed glossary it sits in and scrolls to an entry when a term link points there.
 * The browser cannot be left to do it: not every one opens a closed <details>, and after a client
 * navigation the previous programme page stays in the document, hidden, with the same ids.
 */
export default function GlossaryOpener() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const details = ref.current?.closest('details')
    if (!details) return
    const open = (hash: string) => {
      const target = hash.startsWith('#term-') ? details.querySelector(`[id="${CSS.escape(hash.slice(1))}"]`) : null
      if (!target) return
      details.open = true
      requestAnimationFrame(() => target.scrollIntoView())
    }
    const onHash = () => open(window.location.hash)
    // A second click on the same link changes no hash, so clicks are watched as well.
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href^="#term-"]') : null
      if (a) open(a.getAttribute('href')!)
    }
    onHash()
    window.addEventListener('hashchange', onHash)
    document.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('hashchange', onHash)
      document.removeEventListener('click', onClick)
    }
  }, [])
  return <span ref={ref} hidden />
}
