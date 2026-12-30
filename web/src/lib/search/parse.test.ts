import { readFileSync } from 'node:fs'
import { ALIAS_DOMAINS, aliasDomains } from './aliases'
import { planSearch } from './parse'
import { PROGRAM_ENTRIES, chineseTerm, englishTerm } from './programs'
import { cleanQuery, fold } from './text'

test('cleanQuery strips control and invisible characters and cuts by code point', () => {
  expect(cleanQuery('a\0b', 100)).toBe('ab')
  expect(cleanQuery('台大\u200b\u0007 資工\t', 100)).toBe('台大 資工')
  expect(cleanQuery('\0', 100)).toBe('')
  expect(cleanQuery('😀'.repeat(5), 3)).toBe('😀😀😀')
})

test('width, case and 臺/台 are folded', () => {
  expect(fold('臺大ＮＴＵ（甲）')).toBe('台大ntu(甲)')
})

test('every Taiwanese alias domain is a school of the pipeline list', () => {
  const csv = readFileSync(new URL('../../../../pipeline/config/tw_institutions.csv', import.meta.url), 'utf8')
  const domains = new Set(csv.trim().split('\n').slice(1).map((l) => l.trim().split(',').at(-1)))
  for (const d of ALIAS_DOMAINS.filter((x) => x.endsWith('.tw'))) expect(domains, d).toContain(d)
  expect(new Set(ALIAS_DOMAINS).size).toBe(ALIAS_DOMAINS.length)
})

test.each([
  ['台大', 'ntu.edu.tw'], ['臺大', 'ntu.edu.tw'], ['清大', 'nthu.edu.tw'], ['交大', 'nycu.edu.tw'],
  ['陽明交大', 'nycu.edu.tw'], ['陽明', 'nycu.edu.tw'], ['政大', 'nccu.edu.tw'], ['成大', 'ncku.edu.tw'],
  ['師大', 'ntnu.edu.tw'], ['臺師大', 'ntnu.edu.tw'], ['中央', 'ncu.edu.tw'], ['中山', 'nsysu.edu.tw'],
  ['中興', 'nchu.edu.tw'], ['中正', 'ccu.edu.tw'], ['北大', 'ntpu.edu.tw'], ['北醫', 'tmu.edu.tw'],
  ['高醫', 'kmu.edu.tw'], ['中國醫', 'cmu.edu.tw'], ['長庚', 'cgu.edu.tw'], ['輔大', 'fju.edu.tw'],
  ['東吳', 'scu.edu.tw'], ['淡江', 'tku.edu.tw'], ['逢甲', 'fcu.edu.tw'], ['東海', 'thu.edu.tw'],
  ['中原', 'cycu.edu.tw'], ['元智', 'yzu.edu.tw'], ['北藝大', 'tnua.edu.tw'], ['臺藝大', 'ntua.edu.tw'],
  ['南藝大', 'tnnua.edu.tw'], ['高師大', 'nknu.edu.tw'], ['彰師大', 'ncue.edu.tw'], ['海大', 'ntou.edu.tw'],
  ['東華', 'ndhu.edu.tw'], ['暨大', 'ncnu.edu.tw'], ['嘉大', 'ncyu.edu.tw'], ['高大', 'nuk.edu.tw'],
  ['北市大', 'utaipei.edu.tw'], ['國北教', 'ntue.edu.tw'], ['中教大', 'ntcu.edu.tw'],
  ['NTU', 'ntu.edu.tw'], ['ｎｔｕ', 'ntu.edu.tw'], ['NTHU', 'nthu.edu.tw'], ['NYCU', 'nycu.edu.tw'],
  ['NCKU', 'ncku.edu.tw'], ['NCCU', 'nccu.edu.tw'], ['NTNU', 'ntnu.edu.tw'], ['NCU', 'ncu.edu.tw'],
  ['NSYSU', 'nsysu.edu.tw'], ['NCHU', 'nchu.edu.tw'], ['CCU', 'ccu.edu.tw'],
  ['MIT', 'mit.edu'], ['UCLA', 'ucla.edu'], ['UCB', 'berkeley.edu'], ['UC Berkeley', 'berkeley.edu'],
  ['UCSD', 'ucsd.edu'], ['UCSB', 'ucsb.edu'], ['UCI', 'uci.edu'], ['UCD', 'ucdavis.edu'], ['USC', 'usc.edu'],
  ['NYU', 'nyu.edu'], ['CMU', 'cmu.edu'], ['UIUC', 'illinois.edu'], ['UPenn', 'upenn.edu'],
  ['Caltech', 'caltech.edu'], ['Georgia Tech', 'gatech.edu'], ['UMich', 'umich.edu'], ['UT Austin', 'utexas.edu'],
  ['UNC', 'unc.edu'], ['UVA', 'virginia.edu'], ['UW', 'washington.edu'], ['Purdue', 'purdue.edu'],
  ['JHU', 'jhu.edu'], ['Stanford', 'stanford.edu'], ['Harvard', 'harvard.edu'], ['Yale', 'yale.edu'],
  ['Princeton', 'princeton.edu'], ['Columbia', 'columbia.edu'], ['Cornell', 'cornell.edu'], ['Duke', 'duke.edu'],
  ['Northwestern', 'northwestern.edu'], ['Brown', 'brown.edu'], ['Dartmouth', 'dartmouth.edu'],
  ['Rice', 'rice.edu'], ['BU', 'bu.edu'], ['NEU', 'northeastern.edu'],
])('short name %s means %s', (name, domain) => {
  expect(aliasDomains(name)[0]).toBe(domain)
})

test('programme short forms expand to the full name', () => {
  for (const [short, full] of [
    ['資工', '資訊工程'], ['電機', '電機工程'], ['機械', '機械工程'], ['化工', '化學工程'], ['土木', '土木工程'],
    ['財金', '財務金融'], ['企管', '企業管理'], ['國企', '國際企業'], ['外文', '外國語文'], ['中文', '中國文學'],
    ['資管', '資訊管理'], ['生科', '生命科學'], ['材料', '材料科學'], ['應數', '應用數學'], ['應外', '應用外語'],
  ]) {
    expect(chineseTerm(short)!.contains, short).toContain(full)
    expect(chineseTerm(`${short}系`)!.contains, `${short}系`).toContain(full)
  }
  for (const name of ['心理', '法律', '醫學', '牙醫', '藥學', '護理', '獸醫', '經濟', '會計', '統計', '建築']) {
    expect(chineseTerm(name)!.contains).toEqual([name])
  }
  expect(chineseTerm('醫學系')!.contains).toEqual(['醫學系', '醫學學系'])
  expect(chineseTerm('心理系')!.contains).toContain('心理學系')
})

test('English programme words map to Chinese names or a field', () => {
  expect(englishTerm('Computer Science')).toMatchObject({ known: true, term: { fields: ['cs'] } })
  expect(englishTerm('Department of Chinese Literature')!.term.contains).toContain('中國文學')
  expect(englishTerm('music')!.term).toMatchObject({ contains: ['音樂'], fields: [] })
  expect(englishTerm('kentucky')!.known).toBe(false)
  const migration = readFileSync(new URL('../../../../supabase/migrations/0003_us_scorecard.sql', import.meta.url), 'utf8')
  for (const e of PROGRAM_ENTRIES) if (e.field) expect(migration).toContain(`('${e.field}', `)
})

test('school + programme queries split, together or apart, in either order', () => {
  const has = (q: string, domain: string, name: string) =>
    planSearch(q).splits.some((s) => s.school.domains.includes(domain) && s.program.contains.includes(name))
  expect(has('台大資工', 'ntu.edu.tw', '資訊工程')).toBe(true)
  expect(has('成大電機', 'ncku.edu.tw', '電機工程')).toBe(true)
  expect(has('師大音樂', 'ntnu.edu.tw', '音樂')).toBe(true)
  expect(has('臺大 資訊', 'ntu.edu.tw', '資訊')).toBe(true)
  expect(has('資工 台大', 'ntu.edu.tw', '資訊工程')).toBe(true)
  expect(has('NTU資工', 'ntu.edu.tw', '資訊工程')).toBe(true)
  expect(has('中央大學資工', 'ncu.edu.tw', '資訊工程')).toBe(true)
  expect(has('NTU computer science', 'ntu.edu.tw', '資訊工程')).toBe(true)
  expect(has('中山醫學系', 'csmu.edu.tw', '醫學系')).toBe(true)
  const full = planSearch('臺灣大學資訊工程').splits
  expect(full.some((s) => s.school.zh === '台灣大學' && s.program.contains.includes('資訊工程'))).toBe(true)
  expect(planSearch('mitchell').splits).toEqual([])
})

test('a short name ending in 大 is only that school', () => {
  for (const q of ['海大', '暨大']) expect(planSearch(q)).toMatchObject({ program: null, school: { zh: null } })
})
