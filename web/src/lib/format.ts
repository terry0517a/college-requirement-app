import type { Locale } from '@/i18n/config'

const DASH = '—'
const intlLocale: Record<Locale, string> = { zh: 'zh-TW', en: 'en-US' }

const dateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** YYYY-MM-DD in Asia/Taipei, whatever the viewer's locale. */
export function formatDate(d: Date | string, locale: Locale): string {
  void locale
  return dateParts.format(typeof d === 'string' ? new Date(d) : d)
}

export function formatMoney(n: number | null, currency: string, locale: Locale): string {
  if (n === null) return DASH
  return new Intl.NumberFormat(intlLocale[locale], {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(n)
}

/** 0.0361 -> "3.6%" */
export function formatPercent(r: number | null, locale: Locale): string {
  void locale
  return r === null ? DASH : `${(r * 100).toFixed(1)}%`
}

export function formatRange(r: { p25: number; p75: number } | null): string {
  return r === null ? DASH : `${r.p25}–${r.p75}`
}

/** List separator: 、 for zh, ", " for en. */
export function listSep(locale: Locale): string {
  return locale === 'zh' ? '、' : ', '
}

// Fills {name} placeholders in one pass. Values are inserted literally (a function
// replacer, so "$&" or "$'" in user text is not interpreted, and a value containing
// "{other}" is not filled again). Unknown placeholders are left as they are.
export function fillTemplate(tpl: string, vals: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(vals, k) ? vals[k] : m))
}

/** NT$ amounts as they read in each language. */
export function formatTwd(n: number, locale: Locale): string {
  const s = n.toLocaleString(intlLocale[locale])
  return locale === 'zh' ? `新臺幣 ${s} 元` : `NT$${s}`
}

/** A year of entry with its ROC academic year; the database stores the AD year of entry. */
export function formatEntryYear(year: number, locale: Locale): string {
  const roc = year - 1911
  return locale === 'zh' ? `${roc} 學年度（${year} 年入學）` : `${year} entry (ROC year ${roc})`
}

type Ymd = { y: number; m: number; d: number }

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function parseRocDate(s: string): Ymd | null {
  const m = /^(1\d{2})\.(\d{1,2})\.(\d{1,2})$/.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]) + 1911, Number(m[2]), Number(m[3])]
  const real = new Date(Date.UTC(y, mo - 1, d))
  return real.getUTCMonth() === mo - 1 && real.getUTCDate() === d ? { y, m: mo, d } : null
}

/**
 * ROC dates as the CAC pages print them ("116.5.16", "116.5.15 至 116.5.16", "116.5.15 116.5.22")
 * in the reader's calendar. Text with anything else in it is returned unchanged.
 */
export function formatRocDates(text: string, locale: Locale): string {
  const spans: Ymd[][] = []
  for (const part of text.trim().replace(/\s*[至~～]\s*/g, '~').split(/[\s、,，]+/)) {
    const ends = part.split('~').map(parseRocDate)
    if (ends.length > 2 || ends.some((e) => e === null)) return text
    spans.push(ends as Ymd[])
  }
  if (locale === 'zh') {
    const date = (x: Ymd) => `${x.y}/${x.m}/${x.d}`
    const years = [...new Set(spans.flat().map((x) => x.y - 1911))]
    return `${spans.map((s) => s.map(date).join(' 至 ')).join('、')}（民國 ${years.join('、')} 年）`
  }
  const date = (x: Ymd) => `${x.d} ${EN_MONTHS[x.m - 1]} ${x.y}`
  return spans
    .map(([a, b]) => (!b ? date(a) : a.y === b.y && a.m === b.m ? `${a.d}–${date(b)}` : `${date(a)} – ${date(b)}`))
    .join(', ')
}
