import { compact, words } from './text'

// Programme words. Taiwanese programmes only have Chinese names, so English words are mapped to
// the Chinese names they stand for, and general ones ("engineering") to a field of study.
// `field` is a code of the site's own field list (supabase/migrations/0003_us_scorecard.sql).

type Entry = {
  /** Short forms in Chinese; the full names below need not be repeated. */
  short?: string[]
  /** Full Chinese names (without 學系/系) as they appear in programme names. */
  names: string[]
  /** English words or phrases. */
  en?: string[]
  field?: string
  /** The English words cover the whole field, not just the names above. */
  whole?: boolean
}

const ENTRIES: readonly Entry[] = [
  { short: ['資工'], names: ['資訊工程', '資訊科學'], en: ['computer science', 'computer engineering', 'cs', 'csie', 'computing'], field: 'cs', whole: true },
  { short: ['資訊'], names: ['資訊工程', '資訊科學', '資訊管理'], field: 'cs' },
  { short: ['資管'], names: ['資訊管理'], en: ['information management', 'information systems', 'mis'], field: 'cs' },
  { names: ['人工智慧'], en: ['artificial intelligence', 'ai'], field: 'cs' },
  { names: ['資料科學'], en: ['data science'], field: 'cs' },
  { short: ['電機', '電機資訊'], names: ['電機工程'], en: ['electrical engineering', 'ee'], field: 'engineering' },
  { short: ['電子'], names: ['電子工程'], en: ['electronic engineering', 'electronics'], field: 'engineering' },
  { short: ['機械'], names: ['機械工程'], en: ['mechanical engineering'], field: 'engineering' },
  { short: ['化工'], names: ['化學工程'], en: ['chemical engineering'], field: 'engineering' },
  { short: ['土木'], names: ['土木工程'], en: ['civil engineering'], field: 'engineering' },
  { short: ['材料'], names: ['材料科學', '材料工程'], en: ['materials science', 'materials engineering'], field: 'engineering' },
  { short: ['工工', '工管'], names: ['工業工程', '工業管理'], en: ['industrial engineering'], field: 'engineering' },
  { short: ['環工'], names: ['環境工程'], en: ['environmental engineering'], field: 'engineering' },
  { short: ['航太'], names: ['航空太空'], en: ['aerospace', 'aerospace engineering', 'aeronautics'], field: 'engineering' },
  { short: ['醫工'], names: ['生物醫學工程', '醫學工程'], en: ['biomedical engineering'], field: 'engineering' },
  { short: ['財金'], names: ['財務金融'], en: ['finance'], field: 'business' },
  { short: ['企管'], names: ['企業管理'], en: ['business administration'], field: 'business' },
  { short: ['國企'], names: ['國際企業'], en: ['international business'], field: 'business' },
  { short: ['國貿'], names: ['國際貿易', '國際經營與貿易'], en: ['international trade'], field: 'business' },
  { names: ['會計'], en: ['accounting', 'accountancy'], field: 'business' },
  { names: ['行銷'], en: ['marketing'], field: 'business' },
  { names: ['觀光', '餐旅'], en: ['tourism', 'hospitality'], field: 'business' },
  { short: ['中文'], names: ['中國文學', '中國語文'], en: ['chinese literature', 'chinese'], field: 'humanities' },
  { short: ['外文'], names: ['外國語文', '外國文學'], en: ['foreign languages', 'foreign languages and literature', 'foreign literature'], field: 'humanities' },
  { short: ['英文'], names: ['英國語文', '英美語文', '英語'], en: ['english', 'english literature'], field: 'humanities' },
  { short: ['應外'], names: ['應用外語'], en: ['applied foreign languages'], field: 'humanities' },
  { short: ['應英'], names: ['應用英語', '應用英文'], en: ['applied english'], field: 'humanities' },
  { short: ['日文'], names: ['日本語文', '日本語', '日語'], en: ['japanese'], field: 'humanities' },
  { names: ['歷史', '史學'], en: ['history'], field: 'humanities' },
  { names: ['哲學'], en: ['philosophy'], field: 'humanities' },
  { names: ['翻譯'], en: ['translation'], field: 'humanities' },
  { short: ['生科'], names: ['生命科學'], en: ['life science', 'life sciences'], field: 'life_science', whole: true },
  { short: ['生技'], names: ['生物科技', '生物技術'], en: ['biotechnology'], field: 'life_science' },
  { short: ['應數'], names: ['應用數學'], en: ['applied mathematics', 'applied math'], field: 'math' },
  { names: ['數學'], en: ['mathematics', 'math', 'maths'], field: 'math' },
  { names: ['統計'], en: ['statistics'], field: 'math' },
  { names: ['物理'], en: ['physics'], field: 'physical_science' },
  { short: ['應化'], names: ['應用化學'], en: ['applied chemistry'], field: 'physical_science' },
  { names: ['化學'], en: ['chemistry'], field: 'physical_science' },
  { names: ['心理'], en: ['psychology'], field: 'psychology', whole: true },
  { short: ['法'], names: ['法律'], en: ['law'], field: 'law', whole: true },
  { short: ['醫'], names: ['醫學'], en: ['medicine', 'medical'], field: 'health' },
  { names: ['牙醫'], en: ['dentistry', 'dental'], field: 'health' },
  { names: ['中醫'], en: ['chinese medicine'], field: 'health' },
  { names: ['獸醫'], en: ['veterinary medicine', 'veterinary'], field: 'health' },
  { names: ['藥學'], en: ['pharmacy'], field: 'health' },
  { names: ['護理'], en: ['nursing'], field: 'health' },
  { names: ['營養'], en: ['nutrition'], field: 'health' },
  { short: ['公衛'], names: ['公共衛生'], en: ['public health'], field: 'health' },
  { short: ['物治'], names: ['物理治療'], en: ['physical therapy'], field: 'health' },
  { short: ['職治'], names: ['職能治療'], en: ['occupational therapy'], field: 'health' },
  { names: ['經濟'], en: ['economics', 'econ'], field: 'social_science' },
  { names: ['政治'], en: ['political science', 'politics'], field: 'social_science' },
  { names: ['社會學'], en: ['sociology'], field: 'social_science' },
  { short: ['社工'], names: ['社會工作'], en: ['social work'], field: 'social_science' },
  { names: ['人類學'], en: ['anthropology'], field: 'social_science' },
  { names: ['建築'], en: ['architecture'], field: 'architecture' },
  { names: ['音樂'], en: ['music'], field: 'arts' },
  { names: ['美術'], en: ['fine arts', 'fine art'], field: 'arts' },
  { names: ['舞蹈'], en: ['dance'], field: 'arts' },
  { names: ['戲劇'], en: ['drama', 'theatre', 'theater'], field: 'arts' },
  { names: ['設計'], en: ['design'], field: 'arts' },
  { names: ['新聞'], en: ['journalism'], field: 'communication' },
  { short: ['大傳'], names: ['大眾傳播'], en: ['mass communication'], field: 'communication' },
  { names: ['農藝', '農業'], en: ['agriculture', 'agronomy'], field: 'agriculture', whole: true },

  // Whole fields of study
  { names: [], en: ['engineering'], field: 'engineering', whole: true },
  { names: ['生物'], en: ['biology', 'biological sciences', 'biological science'], field: 'life_science', whole: true },
  { names: [], en: ['physical sciences', 'physical science'], field: 'physical_science', whole: true },
  { names: [], en: ['business', 'management', 'business and management'], field: 'business', whole: true },
  { names: [], en: ['social science', 'social sciences'], field: 'social_science', whole: true },
  { names: [], en: ['public affairs'], field: 'public_affairs', whole: true },
  { names: [], en: ['health', 'medicine and health'], field: 'health', whole: true },
  { names: ['教育'], en: ['education', 'teaching'], field: 'education', whole: true },
  { names: [], en: ['humanities'], field: 'humanities', whole: true },
  { names: ['藝術'], en: ['arts', 'art', 'performing arts', 'visual arts'], field: 'arts', whole: true },
  { names: ['傳播'], en: ['communication', 'communications', 'media'], field: 'communication', whole: true },
  { names: [], en: ['interdisciplinary'], field: 'interdisciplinary', whole: true },
]

const byShort = new Map<string, Entry>()
const byEnglish = new Map<string, Entry>()
for (const e of ENTRIES) {
  for (const n of [...(e.short ?? []), ...e.names]) if (!byShort.has(n)) byShort.set(n, e)
  for (const p of e.en ?? []) byEnglish.set(words(p).join(' '), e)
}

export const PROGRAM_ENTRIES = ENTRIES

export type ProgramTerm = {
  /** Chinese names (no 學系/系): a programme called exactly this ranks first. */
  exact: string[]
  /** Chinese text a matching programme name contains. */
  contains: string[]
  /** English words, each of which must start a word of the programme's English name. */
  words: string[]
  /** Field codes that count as a match at any school. */
  fields: string[]
  /** Field standing in for the Chinese name at US schools, which have no Chinese names. */
  usField: string | null
}

/** A Chinese programme name or short form: 資工, 電機系, 資訊工程學系. */
export function chineseTerm(raw: string): ProgramTerm | null {
  const p = compact(raw)
  if (p === '' || p === '系' || p === '學系') return null
  const isDept = p.endsWith('系')
  // 心理學系 -> 心理學 -> 心理; 醫學系 -> 醫學 only (one character says too little).
  const full = isDept ? p.slice(0, -1) : p
  const core = isDept && full.endsWith('學') && [...full].length > 2 ? full.slice(0, -1) : full
  const entry = byShort.get(full) ?? byShort.get(core)
  const isShort = entry?.short?.some((s) => s === full || s === core) ?? false
  const names = isShort ? entry!.names : []
  // With 系 typed out, "醫學系" must not drag in 醫學檢驗…學系.
  const own = isDept ? [`${full}系`, `${full}學系`, `${core}系`, `${core}學系`] : [full]
  return {
    exact: [...new Set([full, core, ...names])],
    contains: [...new Set([...own, ...names])],
    words: [],
    fields: [],
    usField: entry?.field ?? null,
  }
}

const FILLER = /^(?:(?:department|dept|school|college|faculty) of )|(?: (?:department|dept|major|majors|program|programs|programme|programmes|degree))$/g

/** English words. `known` is true when they name a programme or field in the table above. */
export function englishTerm(raw: string): { term: ProgramTerm; known: boolean } | null {
  const phrase = words(raw).join(' ').replace(FILLER, '')
  if (phrase === '') return null
  const entry = byEnglish.get(phrase)
  const names = entry?.names ?? []
  return {
    known: entry !== undefined,
    term: {
      exact: names,
      contains: names,
      words: phrase.split(' '),
      fields: entry?.whole && entry.field ? [entry.field] : [],
      usField: entry?.field ?? null,
    },
  }
}
