import { expect, test } from 'vitest'
import en from '@/i18n/en.json'
import zh from '@/i18n/zh.json'
import { MAX_NETWORK_VIEWS, MAX_NEW_PER_SOURCE, MAX_VIEWS } from './limits'

const n = (v: number) => v.toLocaleString('en-US')

// The About page tells visitors the limits in its own words; this keeps those words true.
test('the About page states the limits the counter applies', () => {
  expect(zh.about.usageBody).toContain(`同一網路每天最多計入 ${n(MAX_NEW_PER_SOURCE)} 位新訪客、${n(MAX_NETWORK_VIEWS)} 次瀏覽`)
  expect(zh.about.usageBody).toContain(`同一訪客同一類頁面每天最多計 ${n(MAX_VIEWS)} 次`)
  expect(en.about.usageBody).toContain(`one network adds at most ${n(MAX_NEW_PER_SOURCE)} new visitors and ${n(MAX_NETWORK_VIEWS)} views a day`)
  expect(en.about.usageBody).toContain(`one visitor at most ${n(MAX_VIEWS)} views of one type of page a day`)
})
