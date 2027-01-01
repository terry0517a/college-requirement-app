import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { listSep } from '@/lib/format'
import { displayName } from '@/lib/names'
import type { Sibling } from '@/lib/program-family'

type Block = 'apply' | 'sieve' | 'distribution'
const SHOWN = 8

export function SiblingLinks({ siblings, locale }: { siblings: Sibling[]; locale: Locale }) {
  return siblings.map((s, i) => (
    <span key={s.id}>
      {i > 0 && listSep(locale)}
      {locale === 'zh' && '「'}
      <Link href={`/${locale}/programs/${s.id}`} prefetch={false} className="text-brand underline">
        {displayName(locale, s.nameZh, s.nameEn)}
      </Link>
      {locale === 'zh' && '」'}
    </span>
  ))
}

/** Inside an empty block: which sibling has this data. Renders nothing when none has. */
export function SiblingHint({ siblings, block, dict, locale }: { siblings: Sibling[]; block: Block; dict: Dictionary; locale: Locale }) {
  const having = siblings.filter((s) => s[block]).slice(0, SHOWN)
  if (having.length === 0) return null
  return (
    <p className="text-sm break-words">
      {dict.program[`${block}In`]}
      {locale === 'en' && ' '}
      <SiblingLinks siblings={having} locale={locale} />
    </p>
  )
}

function Mark({ on, label, dict, locale }: { on: boolean; label: string; dict: Dictionary; locale: Locale }) {
  return (
    <span className={`whitespace-nowrap ${on ? '' : 'text-subtle'}`}>
      <span aria-hidden="true" className={on ? 'text-brand before:content-["✓_"]' : 'before:content-["–_"]'} />
      <span className="sr-only">
        {on ? dict.program.has : dict.program.hasNot}
        {locale === 'en' && ': '}
      </span>
      {label}
    </span>
  )
}

/** The other programmes of the same department, with the data blocks each one has. */
export default function SiblingPrograms({ siblings, dict, locale }: { siblings: Sibling[]; dict: Dictionary; locale: Locale }) {
  const t = dict.program
  // These two routes are marked only where one of the siblings uses them.
  const any = { tech: siblings.some((s) => s.tech), star: siblings.some((s) => s.star) }
  const list = (rows: Sibling[]) => (
    <ul className="text-sm">
      {rows.map((s) => (
        <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-2">
          <Link href={`/${locale}/programs/${s.id}`} prefetch={false} className="min-w-0 break-words text-brand hover:underline">
            {displayName(locale, s.nameZh, s.nameEn)}
          </Link>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <Mark on={s.apply} label={t.blockApply} dict={dict} locale={locale} />
            <Mark on={s.sieve} label={t.blockSieve} dict={dict} locale={locale} />
            <Mark on={s.distribution} label={t.blockDistribution} dict={dict} locale={locale} />
            {any.tech && <Mark on={s.tech} label={t.blockTech} dict={dict} locale={locale} />}
            {any.star && <Mark on={s.star} label={t.blockStar} dict={dict} locale={locale} />}
          </span>
        </li>
      ))}
    </ul>
  )
  return (
    <>
      <p className="text-xs text-subtle">{t.siblingsNote}</p>
      {list(siblings.slice(0, SHOWN))}
      {siblings.length > SHOWN && (
        <details>
          <summary className="cursor-pointer text-sm text-subtle">{t.moreSiblings.replace('{n}', String(siblings.length - SHOWN))}</summary>
          {list(siblings.slice(SHOWN))}
        </details>
      )}
    </>
  )
}
