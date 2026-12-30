import { compact, hasCjk, words } from './text'

// Short names people say out loud, keyed by the school's web domain (stable across databases,
// unlike the numeric id). Taiwanese domains are those of pipeline/config/tw_institutions.csv.
// Full names need no entry: they already match the name columns. 臺 and 台 are the same here.
// When one short name belongs to two schools, both list it and the order below decides.

const SCHOOLS: readonly (readonly [domain: string, ...names: string[]])[] = [
  // Taiwan
  ['ntu.edu.tw', '台大', 'NTU'],
  ['nthu.edu.tw', '清大', '清華', 'NTHU'],
  ['nycu.edu.tw', '交大', '陽明交大', '陽明', '陽明大學', '交通大學', 'NYCU', 'NCTU'],
  ['nccu.edu.tw', '政大', 'NCCU'],
  ['ncku.edu.tw', '成大', '成功', 'NCKU'],
  ['ntnu.edu.tw', '師大', '台師大', '台灣師大', 'NTNU'],
  ['ncu.edu.tw', '中央', '中大', 'NCU'],
  ['nsysu.edu.tw', '中山', 'NSYSU'],
  ['nchu.edu.tw', '中興', '興大', 'NCHU'],
  ['ccu.edu.tw', '中正', 'CCU'],
  ['ntpu.edu.tw', '北大', 'NTPU'],
  ['tmu.edu.tw', '北醫', '北醫大', 'TMU'],
  ['kmu.edu.tw', '高醫', '高醫大', 'KMU'],
  ['csmu.edu.tw', '中山醫', '中山醫大', 'CSMU'],
  ['cgu.edu.tw', '長庚', 'CGU'],
  ['fju.edu.tw', '輔大', '輔仁', 'FJU'],
  ['scu.edu.tw', '東吳'],
  ['tku.edu.tw', '淡江', 'TKU'],
  ['fcu.edu.tw', '逢甲', 'FCU'],
  ['thu.edu.tw', '東海', 'THU'],
  ['cycu.edu.tw', '中原', 'CYCU'],
  ['yzu.edu.tw', '元智', 'YZU'],
  ['pccu.edu.tw', '文化', '文大', 'PCCU'],
  ['tnua.edu.tw', '北藝大', 'TNUA'],
  ['ntua.edu.tw', '台藝大', 'NTUA'],
  ['tnnua.edu.tw', '南藝大', 'TNNUA'],
  ['nknu.edu.tw', '高師大', 'NKNU'],
  ['ncue.edu.tw', '彰師大', 'NCUE'],
  ['ntou.edu.tw', '海大', '海洋大學', 'NTOU'],
  ['ndhu.edu.tw', '東華', 'NDHU'],
  ['ncnu.edu.tw', '暨大', '暨南', 'NCNU'],
  ['ncyu.edu.tw', '嘉大', 'NCYU'],
  ['nuk.edu.tw', '高大', 'NUK'],
  ['utaipei.edu.tw', '北市大'],
  ['ntue.edu.tw', '國北教', '國北教大', '北教大', 'NTUE'],
  ['ntcu.edu.tw', '中教大', 'NTCU'],
  ['nutn.edu.tw', '南大', 'NUTN'],
  ['nptu.edu.tw', '屏大', 'NPTU'],
  ['nttu.edu.tw', '東大', 'NTTU'],
  ['niu.edu.tw', '宜大'],
  ['nuu.edu.tw', '聯大', 'NUU'],
  ['nqu.edu.tw', '金大', 'NQU'],
  ['ntsu.edu.tw', '國體', '國體大', 'NTSU'],
  ['ntus.edu.tw', '台體', '台體大', 'NTUS'],

  // United States
  ['mit.edu', 'MIT', '麻省理工', '麻省理工學院'],
  ['stanford.edu', 'Stanford', '史丹佛', '史丹佛大學', '史丹福', '史丹福大學'],
  ['harvard.edu', 'Harvard', '哈佛', '哈佛大學'],
  ['yale.edu', 'Yale', '耶魯', '耶魯大學'],
  ['princeton.edu', 'Princeton', '普林斯頓', '普林斯頓大學'],
  ['columbia.edu', 'Columbia', '哥倫比亞', '哥倫比亞大學'],
  ['cornell.edu', 'Cornell', '康乃爾', '康乃爾大學'],
  ['upenn.edu', 'UPenn', 'Penn', '賓州大學', '賓夕法尼亞大學'],
  ['brown.edu', 'Brown', '布朗', '布朗大學'],
  ['dartmouth.edu', 'Dartmouth', '達特茅斯', '達特茅斯學院'],
  ['duke.edu', 'Duke', '杜克', '杜克大學'],
  ['northwestern.edu', 'Northwestern', '西北大學'],
  ['jhu.edu', 'JHU', 'Johns Hopkins', 'John Hopkins', '約翰霍普金斯', '約翰霍普金斯大學'],
  ['caltech.edu', 'Caltech', 'Cal Tech', '加州理工', '加州理工學院'],
  ['rice.edu', 'Rice', '萊斯大學'],
  ['uchicago.edu', 'UChicago', '芝加哥大學'],
  ['berkeley.edu', 'UCB', 'UC Berkeley', 'Berkeley', '柏克萊', '加州大學柏克萊分校', '柏克萊加大'],
  ['ucla.edu', 'UCLA', 'UC Los Angeles', '加州大學洛杉磯分校', '洛杉磯加大'],
  ['ucsd.edu', 'UCSD', 'UC San Diego', '加州大學聖地牙哥分校'],
  ['ucsb.edu', 'UCSB', 'UC Santa Barbara', '加州大學聖塔芭芭拉分校'],
  ['uci.edu', 'UCI', 'UC Irvine', '加州大學爾灣分校'],
  ['ucdavis.edu', 'UCD', 'UC Davis', '加州大學戴維斯分校'],
  ['usc.edu', 'USC', '南加大', '南加州大學'],
  ['nyu.edu', 'NYU', '紐約大學'],
  ['cmu.edu', 'CMU', 'Carnegie Mellon', '卡內基美隆', '卡內基美隆大學'],
  ['illinois.edu', 'UIUC', 'U of I', '伊利諾大學香檳分校'],
  ['uiuc.edu', 'UIUC'],
  ['gatech.edu', 'Georgia Tech', 'GaTech', '喬治亞理工', '喬治亞理工學院'],
  ['umich.edu', 'UMich', 'U Mich', '密西根大學'],
  ['utexas.edu', 'UT Austin', '德州大學奧斯汀分校'],
  ['unc.edu', 'UNC', 'UNC Chapel Hill', '北卡羅來納大學'],
  ['virginia.edu', 'UVA', '維吉尼亞大學'],
  ['washington.edu', 'UW', 'UDub', '華盛頓大學'],
  ['uw.edu', 'UW'],
  ['purdue.edu', 'Purdue', '普渡', '普渡大學'],
  ['bu.edu', 'BU', '波士頓大學'],
  ['northeastern.edu', 'NEU', '東北大學'],
  ['neu.edu', 'NEU'],
  // 中國醫藥大學 also calls itself CMU; Carnegie Mellon is listed first.
  ['cmu.edu.tw', '中國醫', '中國醫大', 'CMU'],
]

/** One spelling per alias: Chinese without spaces, Latin as single-spaced words. */
export const aliasKey = (s: string): string => (hasCjk(s) ? compact(s) : words(s).join(' '))

const byAlias = new Map<string, string[]>()
for (const [domain, ...names] of SCHOOLS) {
  for (const n of names) {
    const k = aliasKey(n)
    byAlias.set(k, [...(byAlias.get(k) ?? []), domain])
  }
}

export const ALIAS_DOMAINS: readonly string[] = SCHOOLS.map(([domain]) => domain)

/** Domains of the schools a short name stands for, most likely first; [] when it is not one. */
export function aliasDomains(name: string): string[] {
  return byAlias.get(aliasKey(name)) ?? []
}

/** Every short name the (compact) text starts with, longest first, with what follows it. */
export function aliasPrefixes(text: string): { domains: string[]; name: string; rest: string }[] {
  const out: { domains: string[]; rest: string; length: number }[] = []
  for (const [k, domains] of byAlias) {
    const key = k.replaceAll(' ', '')
    if (!text.startsWith(key) || text.length === key.length) continue
    const rest = text.slice(key.length)
    // "NTU資工" is NTU + 資工, but "mitchell" is not MIT + chell.
    if (!hasCjk(key) && /^[\p{Script=Latin}\p{N}]/u.test(rest)) continue
    // 中山醫學系 is 中山醫 + 醫學系, the 醫 belongs to both.
    if (key.endsWith('醫') && rest.startsWith('學')) {
      out.push({ domains, rest: `醫${rest}`, length: key.length })
      continue
    }
    out.push({ domains, rest, length: key.length })
  }
  return out.sort((a, b) => b.length - a.length).map(({ domains, rest, length }) => ({ domains, name: text.slice(0, length), rest }))
}
