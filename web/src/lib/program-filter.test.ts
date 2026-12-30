import { matchPrograms } from './program-filter'

const names = [
  '資訊工程學系(APCS組)', '資源工程學系', '電機工程學系', '醫學系', '牙醫學系', '醫務管理學系',
  '企業管理學系', '臺灣文學系', '國際企業學士學位學程',
]
type Name = { nameZh: string | null; nameEn: string | null }
const rows: Name[] = names.map((nameZh) => ({ nameZh, nameEn: null }))
const find = (q: string, list = rows) => matchPrograms(list, q).map((r) => r.nameZh ?? r.nameEn)

test('empty text keeps everything', () => {
  expect(find('  ')).toEqual(names)
})
test('part of a name', () => {
  expect(find('工程')).toEqual(['資訊工程學系(APCS組)', '資源工程學系', '電機工程學系'])
  expect(find('apcs')).toEqual(['資訊工程學系(APCS組)'])
  expect(find('ＡＰＣＳ')).toEqual(['資訊工程學系(APCS組)'])
})
test('short forms the way students type them', () => {
  expect(find('資工')).toEqual(['資訊工程學系(APCS組)', '資源工程學系'])
  expect(find('資工系')).toEqual(['資訊工程學系(APCS組)', '資源工程學系'])
  expect(find('電機系')).toEqual(['電機工程學系'])
  expect(find('企管')).toEqual(['企業管理學系'])
})
test('the ending 學系 does not take part in short forms', () => {
  expect(find('醫學')).toEqual(['醫學系', '牙醫學系'])
  expect(find('醫學系')).toEqual(['醫學系', '牙醫學系'])
})
test('台 and 臺 are the same', () => {
  expect(find('台灣文學')).toEqual(['臺灣文學系'])
})
test('English names match on whole pieces, not scattered letters', () => {
  const en = ['Computer Science', 'Civil Engineering'].map((nameEn) => ({ nameZh: null, nameEn }))
  expect(find('computer', en)).toEqual(['Computer Science'])
  expect(find('ce', en)).toEqual(['Computer Science'])
  expect(find('cing', en)).toEqual([])
})
test('no match', () => {
  expect(find('法律')).toEqual([])
})
