import Link from 'next/link'
import type { Dictionary } from '@/i18n/dictionaries'
import { PAGE_SIZE } from '@/lib/explore-params'

export default function Pagination({
  params,
  total,
  hrefFor,
  dict,
  pageSize = PAGE_SIZE,
  label,
}: {
  params: { page: number }
  total: number
  hrefFor: (page: number) => string
  dict: Dictionary
  pageSize?: number
  label?: string
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const pastEnd = total > 0 && params.page > pages
  if (pages <= 1 && !pastEnd) return null
  const href = hrefFor
  const t = dict.explore
  const cls = 'btn-ghost min-h-11 px-4 py-1 lg:min-h-9 lg:px-3'
  // Asked for a page that does not exist: one way back, and no "page 500 of 83".
  if (pastEnd) {
    return (
      <nav aria-label={label ?? t.pagination} className="text-sm">
        <Link href={href(pages)} prefetch={false} className={cls}>
          {t.lastPage.replace('{page}', String(pages))}
        </Link>
      </nav>
    )
  }
  return (
    <nav aria-label={label ?? t.pagination} className="flex flex-wrap items-center justify-between gap-2 text-sm">
      {params.page > 1 ? (
        <Link href={href(params.page - 1)} prefetch={false} className={cls} rel="prev">
          {t.prev}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-subtle">
        {t.page.replace('{page}', String(params.page)).replace('{pages}', String(pages))}
      </span>
      {params.page < pages ? (
        <Link href={href(params.page + 1)} prefetch={false} className={cls} rel="next">
          {t.next}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  )
}
