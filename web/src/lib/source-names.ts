import type { Locale } from '@/i18n/config'

// English names as the bodies print them on their own sites (www.cac.edu.tw, www.uac.edu.tw,
// www.edu.tw, www.jctv.ntut.edu.tw). The other sources are already stored under an English name.
const EN_NAMES: Record<string, string> = {
  大學甄選入學委員會: 'College Admissions Committee (CAC, 大學甄選入學委員會)',
  大學考試入學分發委員會: 'University Admission Committee (UAC, 大學考試入學分發委員會)',
  教育部: 'Ministry of Education, Taiwan (教育部)',
  技專校院招生委員會聯合會: 'Joint Commission of Technological and Vocational College Admission Committee (JCTV, 技專校院招生委員會聯合會)',
}

export function sourceName(name: string, locale: Locale): string {
  return locale === 'en' ? (EN_NAMES[name] ?? name) : name
}

/** True when a link names no document, only an organisation's front page (or is no link at all). */
export function isHomePage(url: string): boolean {
  try {
    const u = new URL(url)
    return u.pathname === '/' && !u.search
  } catch {
    return true
  }
}
