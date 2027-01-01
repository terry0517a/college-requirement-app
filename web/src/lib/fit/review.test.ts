import { expect, test } from 'vitest'
import { emptyProfile, type Profile } from '@/lib/profile/schema'
import { computeFit } from './compute'
import { buildRows, sortRows } from './results'
import { experienceCodes, parseReviewItems, reviewMatch, reviewShare } from './review'
import type { FitInstitution, FitProgram, Prov } from './types'

const source: Prov = { name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/x', fetchedAt: '2027-01-01' }
const wharton = { type: 'competition' as const, name: 'Wharton Global High School Investment Competition', summary: '', year: 2026 }
const student = (o: Partial<Profile> = {}): Profile => ({
  ...emptyProfile(), grades: { system: 'tw_gsat', gsat: { 英文: 13 }, listening: null }, ...o,
})
const inst = (country: 'TW' | 'US'): FitInstitution => ({
  id: 1, country, nameZh: '甲大學', nameEn: null, region: null, tuition: null, strengthFields: [], sat: null,
})
const prog = (id: number, codes: string | null, pct: number | null = 40, min = 12): FitProgram => ({
  id, instId: 1, nameZh: `系${id}`, nameEn: null, field: 'business', code: null,
  tw: {
    sieve: { year: 2026, steps: [{ label: 'x', subjects: ['英文'], min }], source }, thresholds: null,
    ...(codes === null ? {} : { review: { year: 2027, codes, pct, source } }),
  },
})

test('reads the letter codes and the items a department wrote itself', () => {
  expect(parseReviewItems('修課紀錄(A)、課程學習成果(B、E)、多元表現(F、J、N)、學習歷程自述(O、P、Q)、其他(R.與本系理念相關之證明、S.自傳(限1頁))')).toEqual([
    { group: '修課紀錄', codes: ['A'], own: [] },
    { group: '課程學習成果', codes: ['B', 'E'], own: [] },
    { group: '多元表現', codes: ['F', 'J', 'N'], own: [] },
    { group: '學習歷程自述', codes: ['O', 'P', 'Q'], own: [] },
    { group: '其他', codes: [], own: ['與本系理念相關之證明', '自傳(限1頁)'] },
  ])
})

test('a text in another form is not guessed at', () => {
  for (const s of ['', '高中在校成績證明、自傳', '多元表現(F、競賽)', '多元表現(F、J', '特別項目(J)']) expect(parseReviewItems(s)).toBeNull()
})

test('the share of the document review in the final score', () => {
  expect(reviewShare([{ name: '審查資料', threshold: null, pct: 40 }, { name: '面試', threshold: null, pct: 30 }])).toBe(40)
  expect(reviewShare([{ name: '面試', threshold: null, pct: 30 }])).toBeNull()
  expect(reviewShare(undefined)).toBeNull()
})

test('what the student entered, in the codes of the official table', () => {
  expect(experienceCodes(student())).toEqual([])
  expect(experienceCodes(student({ projects: [wharton, wharton] }))).toEqual(['J'])
  expect(experienceCodes(student({
    projects: [{ ...wharton, type: 'portfolio' }],
    experiences: [
      { type: 'leadership', name: '社長', summary: '', duration: '' }, { type: 'club', name: '辯論社', summary: '', duration: '' },
      { type: 'volunteer', name: '圖書館', summary: '', duration: '' }, { type: 'internship', name: '公司', summary: '', duration: '' },
    ],
  }))).toEqual(['C', 'G', 'H', 'I', 'K'])
  // An entry without a name is an empty row of the form, not an experience.
  expect(experienceCodes(student({ projects: [{ ...wharton, name: ' ' }] }))).toEqual([])
})

test('a competition is matched only with programmes that name it, and never changes the tier', () => {
  const plain = student(), withPrize = student({ projects: [wharton] })
  expect(reviewMatch(withPrize, prog(1, 'AFJN'))).toEqual({ codes: ['J'], pct: 40 })
  expect(reviewMatch(withPrize, prog(2, 'AFN'))).toBeNull()
  expect(reviewMatch(withPrize, prog(3, null))).toBeNull()
  expect(reviewMatch(plain, prog(1, 'AFJN'))).toBeNull()
  const a = computeFit(plain, prog(1, 'AFJN'), inst('TW')), b = computeFit(withPrize, prog(1, 'AFJN'), inst('TW'))
  expect([b.tier, b.score, b.closeness, b.bonus]).toEqual([a.tier, a.score, a.closeness, a.bonus])
  expect(b.reasons).toEqual([...a.reasons, { key: 'reviewItems', params: { codes: 'J', pct: 40, year: 2027 }, source }])
  expect(computeFit(withPrize, prog(1, 'AJ', null), inst('TW')).reasons.at(-1)).toMatchObject({ key: 'reviewItemsNoPct', params: { codes: 'J', year: 2027 } })
})

test('the match is told as well where the grades cannot be compared', () => {
  const p = student({ projects: [wharton], grades: { system: 'tw_gsat', gsat: { 國文: 12 }, listening: null } })
  const r = computeFit(p, prog(1, 'AFJN'), inst('TW'))
  expect(r.tier).toBe('insufficient')
  expect(r.reasons.map((x) => x.key)).toEqual(['missingSubject', 'reviewItems'])
})

test('rows can be ordered by the weight of the document review, programmes that name the experience first', () => {
  const programs = [prog(1, null), prog(2, 'AJ', 20), prog(3, 'AJ', null), prog(4, 'AJ', 50), prog(5, 'AF', 90)]
  const rows = buildRows(student({ projects: [wharton] }), [{ institutions: [inst('TW')], programs }])
  expect(rows.map((r) => r.review?.pct)).toEqual([undefined, 20, null, 50, undefined])
  expect(sortRows(rows, 'review', 'zh').map((r) => r.program.id)).toEqual([4, 2, 3, 1, 5])
})
