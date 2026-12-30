import type { SieveStep } from '@/db/types'

/**
 * What a screening step looks at, without its score: 「(英文+自然)26」 -> 「英文＋自然」.
 * `names` translates subjects; steps with unrecognised subjects (skill tests) keep the label's own words.
 */
export function stepSubjects(step: SieveStep, names?: Record<string, string>): string {
  if (step.subjects.length) return step.subjects.map((s) => names?.[s] ?? s).join(names ? ' + ' : '＋')
  const m = /^(.*?)\s*(\d+(?:\.\d+)?)$/.exec(step.label)
  const text = m && m[1] && step.min_score !== null && Number(m[2]) === Number(step.min_score) ? m[1] : step.label
  return text.replace(/^\(([^()]*)\)$/, '$1').replaceAll('+', '＋')
}

/** What was read from an address; 'program' is the source's home page. */
export type SourceTopic = 'program' | 'requirement' | 'admission' | 'tuition' | 'strengths'
export type CompareSource = { name: string; url: string; fetchedAt: string; topic: SourceTopic; year: number | null }
export type SourceGroup = {
  name: string
  /** Where the name links to: the source's home page, or its only address. */
  url: string | null
  /** Earliest and latest fetch time of its addresses. */
  from: string
  to: string
  topics: { topic: Exclude<SourceTopic, 'program'>; links: { url: string; year: number | null }[] }[]
}

/** One group per source name, in first-seen order, so a source with a file per year is named once. */
export function groupSources(sources: CompareSource[]): SourceGroup[] {
  return [...Map.groupBy(sources, (s) => s.name)].map(([name, all]) => {
    const urls = new Set(all.map((s) => s.url))
    const times = all.map((s) => s.fetchedAt).sort()
    const topics: SourceGroup['topics'] = []
    if (urls.size > 1) {
      for (const s of all) {
        if (s.topic === 'program') continue
        let t = topics.find((x) => x.topic === s.topic)
        if (!t) topics.push((t = { topic: s.topic, links: [] }))
        if (!t.links.some((l) => l.url === s.url && l.year === s.year)) t.links.push({ url: s.url, year: s.year })
      }
    }
    return {
      name,
      url: urls.size === 1 ? all[0].url : (all.find((s) => s.topic === 'program')?.url ?? null),
      from: times[0],
      to: times[times.length - 1],
      topics,
    }
  })
}
