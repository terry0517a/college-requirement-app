'use client'

import { useRef, useState, type ReactNode } from 'react'

/**
 * Frame of the comparison table. Phones show two programs at a time (see the column widths in the
 * compare page); with more than two, a line above says which ones are showing and steps sideways.
 */
export default function CompareScroller({
  count,
  labels,
  action,
  children,
}: {
  count: number
  labels: { range: string; showPrev: string; showNext: string }
  action: ReactNode
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [first, setFirst] = useState(0)
  const hidden = Math.max(count - 2, 0) // columns that do not fit on a phone
  const at = Math.min(first, hidden) // a removal can leave fewer columns than were scrolled past
  const measure = () => {
    const el = ref.current
    const max = el ? el.scrollWidth - el.clientWidth : 0
    setFirst(el && max > 0 ? Math.round((el.scrollLeft / max) * hidden) : 0)
  }
  const go = (column: number) => {
    const el = ref.current
    if (el) el.scrollTo({ left: ((el.scrollWidth - el.clientWidth) * column) / hidden })
  }
  const step = 'btn-ghost h-9 w-9 disabled:pointer-events-none disabled:opacity-40'
  return (
    <div className="space-y-2">
      <div className="flex min-h-9 items-center gap-2 text-sm">
        {hidden > 0 && (
          <div className="flex items-center gap-2 sm:hidden">
            <span className="text-subtle" aria-live="polite">
              {labels.range
                .replace('{from}', String(at + 1))
                .replace('{to}', String(at + 2))
                .replace('{n}', String(count))}
            </span>
            <button type="button" className={step} aria-label={labels.showPrev} disabled={at === 0} onClick={() => go(Math.max(at - 2, 0))}>
              <span aria-hidden="true">←</span>
            </button>
            <button type="button" className={step} aria-label={labels.showNext} disabled={at === hidden} onClick={() => go(Math.min(at + 2, hidden))}>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}
        <div className="ml-auto">{action}</div>
      </div>
      <div className="@container relative">
        <div
          ref={ref}
          onScroll={measure}
          className="snap-x snap-mandatory scroll-pl-(--label) overflow-x-auto rounded-lg border border-line motion-safe:scroll-smooth sm:snap-none"
        >
          {children}
        </div>
        {at < hidden && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-px right-px w-2 rounded-r-lg bg-linear-to-l from-line to-transparent sm:hidden" />
        )}
      </div>
    </div>
  )
}
