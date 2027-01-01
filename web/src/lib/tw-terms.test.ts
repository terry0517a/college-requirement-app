import { extraEntries, inSubjectOrder, isPointScore, isRunTogether, maxWeightedScore, multiplierEntries, otherScreens, starItem, thresholdEntries, twTerms, skillTests } from './tw-terms'

test('zh keeps the official wording', () => {
  const t = twTerms('zh')
  expect(t.subject('數學A')).toBe('數學A')
  expect(t.value('頂標')).toBe('頂標')
  expect(t.value('70分')).toBe('70 分')
  expect(t.combo('國英數A自')).toBe('國英數A自')
  expect(t.weight('數甲')).toBe('數甲')
})

test('en translates the closed vocabulary and brackets the Chinese term once', () => {
  const t = twTerms('en')
  expect(t.subject('英文')).toBe('English (英文)')
  expect(t.subject('英文')).toBe('English')
  expect(t.value('頂標')).toBe('top (頂標)')
  expect(t.value('頂標')).toBe('top')
  expect(t.subject('英聽')).toBe('English listening (英聽)')
  expect(t.value('A級')).toBe('Level A')
  expect(t.value('B')).toBe('Level B')
  expect(t.value('70分')).toBe('70 points')
  expect(t.combo('英數A自')).toBe('English + Math A (數學A) + Science (自然)')
})

test('en leaves unknown text alone', () => {
  const t = twTerms('en')
  expect(t.subject('書面審查')).toBe('書面審查')
  expect(t.value('另行公告')).toBe('另行公告')
  expect(t.combo('國英某')).toBe('國英某')
  expect(t.combo('學測科目組合')).toBe('Subject combination (學測科目組合)')
})

test('step names drop the score that follows them', () => {
  const zh = twTerms('zh')
  expect(zh.step({ label: '(英文+自然)26', subjects: ['英文', '自然'], min_score: 26 })).toBe('英文+自然')
  expect(zh.step({ label: '國英數A自58', subjects: ['國文', '英文', '數學A', '自然'], min_score: 58 })).toBe('國英數A自')
  expect(zh.step({ label: '主修84.5', subjects: [], min_score: 84.5 })).toBe('主修')
  expect(zh.step({ label: '數學A', subjects: ['數學A'], min_score: null })).toBe('數學A')
  // the digits are not the score: keep what the source printed
  expect(zh.step({ label: '數學A15', subjects: ['數學A'], min_score: 5 })).toBe('數學A15')
  const en = twTerms('en')
  expect(en.step({ label: '(英文+自然)26', subjects: ['英文', '自然'], min_score: 26 })).toBe('English (英文) + Science (自然)')
  expect(en.step({ label: '主修84.5', subjects: [], min_score: 84.5 })).toBe('Main instrument (主修)')
})

test('isPointScore: not a whole number from 0 to 15, or a skills-test item', () => {
  const step = (label: string, min_score: number | null) => ({ label, subjects: [], min_score })
  expect(isPointScore(step('國文13', 13))).toBe(false)
  expect(isPointScore(step('國文0', 0))).toBe(false)
  expect(isPointScore(step('國文', null))).toBe(false)
  expect(isPointScore(step('主修84.36', 84.36))).toBe(true)
  expect(isPointScore(step('(英文+自然)26', 26))).toBe(true)
  for (const s of ['主修', '副修', '樂理', '視唱', '聽寫']) expect(isPointScore(step(`${s}12`, 12))).toBe(true)
})

test('combos replace the unlabelled combination entry', () => {
  const multipliers = { 國文: null, 英文: '3', 學測科目組合: '10' } as unknown as Record<string, number | null>
  expect(multiplierEntries({ multipliers })).toEqual([['英文', '3'], ['學測科目組合', '10']])
  expect(multiplierEntries({ multipliers, combos: [] })).toEqual([['英文', '3'], ['學測科目組合', '10']])
  expect(multiplierEntries({ multipliers, combos: [{ label: '國英數A社', multiplier: '10' }] })).toEqual([['英文', '3'], ['國英數A社', '10']])
  expect(multiplierEntries({ multipliers: {}, combos: [{ label: '國英數A自', multiplier: '3.0' }] })).toEqual([['國英數A自', '3']])
})

test('maxWeightedScore: 60 levels per subject, 100 for the skills test', () => {
  const w = (subject: string, weight: number) => ({ subject, weight })
  expect(maxWeightedScore(2026, [w('數甲', 1.25), w('物', 1), w('化', 1), w('英', 1)])).toBe(255)
  expect(maxWeightedScore(2026, [w('術', 1.75), w('國', 1.25), w('歷', 1)])).toBe(310)
  expect(maxWeightedScore(2026, [])).toBeNull()
  expect(maxWeightedScore(2026, [w('不明', 1)])).toBeNull()
  // before the 60-level scale was checked
  expect(maxWeightedScore(2023, [w('國', 1)])).toBeNull()
})

test('combos may carry a threshold, a multiplier or both', () => {
  const multipliers = { 學測科目組合: 10 }
  const thresholds = { 國文: '均標', 英文: null, 自然: '' }
  expect(thresholdEntries({ thresholds })).toEqual([['國文', '均標']])
  expect(thresholdEntries({ thresholds, combos: [] })).toEqual([['國文', '均標']])
  const both = [{ label: '國英社', threshold: '前標', multiplier: '3' }]
  expect(thresholdEntries({ thresholds, combos: both })).toEqual([['國文', '均標'], ['國英社', '前標']])
  expect(multiplierEntries({ multipliers, combos: both })).toEqual([['國英社', '3']])
  // a threshold-only line says nothing about multipliers, so the unlabelled one stays
  const only = [{ label: '國英社', threshold: '前標' }]
  expect(thresholdEntries({ thresholds: {}, combos: only })).toEqual([['國英社', '前標']])
  expect(multiplierEntries({ multipliers, combos: only })).toEqual([['學測科目組合', '10']])
  expect(multiplierEntries({ multipliers: {}, combos: [{ label: '國英社', multiplier: null }] })).toEqual([])
})

test('extra conditions: empty cells are left out, and columns the reader ran together are told apart', () => {
  const extra = {
    主修樂器: '鋼琴', 術科主修倍率: '15', 術科副修倍率: '--', '': '——', 國文英文數學APCS識讀: '----10', '?國文英文數學APCs識讀': '------', APCS識讀: '3級',
  }
  expect(extraEntries({ extra }).map(([k]) => k).sort()).toEqual(['APCS識讀', '主修樂器', '國文英文數學APCS識讀', '術科主修倍率'].sort())
  for (const name of ['國文英文數學APCS識讀', '?國文英文數學APCs識讀', '定標準學自然APCS實作題', '篩選倍率學會自然APCS實作題']) expect(isRunTogether(name), name).toBe(true)
  for (const name of ['APCS識讀', 'APCS 程式設計觀念', 'APCS觀念題', '術科主修倍率', '主修樂器']) expect(isRunTogether(name), name).toBe(false)
  expect(extraEntries({ extra: null as never })).toEqual([])
})

test('other screens: APCS and a skills test, once each, only where something is asked for', () => {
  const of = (extra: Record<string, string>) => otherScreens({ extra })
  expect(of({ 'APCS 程式設計觀念': '3級，倍率 3', 'APCS 程式設計實作': '倍率 2', 術科主修檢定: '均標', 術科主修倍率: '--', 主修樂器: '鋼琴' })).toEqual(['APCS', '術科'])
  expect(of({ 國文英文數學APCS識讀: '----10', 篩選倍率數學社會自然APCS實作: '------' })).toEqual(['APCS'])
  // "?" is ink the reader could not make out: something is asked for there.
  expect(of({ APCS實作: '?' })).toEqual(['APCS'])
  expect(of({ APCS識讀: '', APCS實作: '--', 術科主修檢定: '－－', 主修樂器: '鋼琴', '': 'x' })).toEqual([])
})

test('star programme items: as printed in Chinese, explained in English', () => {
  expect(starItem('學測國英數A自', 'zh')).toBe('學測國英數A自')
  expect(starItem('在校學業', 'en')).toBe('School rank, all courses (在校學業)')
  expect(starItem('學測數A', 'en')).toBe('GSAT Math A (學測數A)')
  expect(starItem('學測國英數A自', 'en')).toBe('GSAT Chinese + English + Math A + Science (學測國英數A自)')
  expect(starItem('地科學業', 'en')).toBe('School rank, Earth Science (地科學業)')
  expect(starItem('術科素描', 'en')).toBe('Skills test (術科素描)')
  expect(starItem('其他', 'en')).toBe('其他')
})

test('subjects are listed in the exam\'s own order', () => {
  expect(inSubjectOrder([['自然', 1], ['其他', 2], ['數學A', 3], ['國文', 4]]).map(([s]) => s)).toEqual(['國文', '數學A', '自然', '其他'])
})

test('the minimum of several subjects is a sum, also when it is 15 or less', () => {
  expect(isPointScore({ label: '(國文+英文)15', subjects: ['國文', '英文'], min_score: 15 })).toBe(true)
  expect(isPointScore({ label: '國文15', subjects: ['國文'], min_score: 15 })).toBe(false)
})

test('skills tests of art and PE departments', () => {
  const en = twTerms('en')
  expect(skillTests({ label: '(素描+國文)80', subjects: [], min_score: 80 })).toEqual(['素描', '國文'])
  expect(skillTests({ label: '主修84.5', subjects: [], min_score: 84.5 })).toEqual(['主修'])
  for (const label of ['國英18', '素苗39', '']) expect(skillTests({ label, subjects: [], min_score: 18 }), label).toBeNull()
  const art = { label: '(素描+彩繪技法+創意表現)174', subjects: [], min_score: 174 }
  expect(twTerms('zh').step(art)).toBe('素描+彩繪技法+創意表現')
  expect(en.step(art)).toBe('Drawing (素描) + Painting techniques (彩繪技法) + Creative expression (創意表現)')
  expect(en.step({ label: '體育百分等級75.3', subjects: [], min_score: 75.3 })).toBe('PE test percentile (體育百分等級)')
  expect(en.step({ label: '(素描+國文)80', subjects: [], min_score: 80 })).toBe('Drawing + Chinese (國文)')
  for (const s of ['素描', '水墨書畫', '美術鑑賞', '體育百分等級']) expect(isPointScore({ label: `${s}12`, subjects: [], min_score: 12 })).toBe(true)
})
