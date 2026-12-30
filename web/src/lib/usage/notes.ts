import { MAX_NETWORK_VIEWS, MAX_NEW_PER_SOURCE, MAX_VIEWS, OLD_MAX_VIEWS } from './limits'

const n = (v: number) => v.toLocaleString('en-US')

// How the numbers are counted, one point per line. The export, the usage page and the
// summary all show this same text, and the limits come from the code that applies them.
// English is there for readers of the exported file; the admin pages show the Chinese.
export function countingNotes(lang: 'zh' | 'en', guardsSince: string | null): string[] {
  if (lang === 'zh') {
    return [
      '建議引用「每日不重複訪客」。造訪人次是它的逐日加總；瀏覽次數和累計不重複訪客比較容易偏高，只適合當參考。',
      '每日不重複訪客：同一天內，IP 與瀏覽器都相同的算一位。比對用的是加上密鑰的代碼，不存 IP、不存瀏覽器識別字串、不使用 cookie。一天以台北時間為界。',
      '造訪人次：每天的不重複訪客加總，同一人在不同天各算一次。瀏覽次數：打開頁面的總次數，包含在站內換頁。',
      '每月與累計不重複訪客：以「網路＋瀏覽器種類」計算（IPv6 只取前 64 位元，瀏覽器去掉版本號）。同一人換網路或換瀏覽器會再算一位，所以累計數字通常高於實際人數。',
      '不計入：自稱機器人的程式、關閉 JavaScript 的瀏覽器、後台頁面。',
      `上限：同一網路每天最多計入 ${n(MAX_NEW_PER_SOURCE)} 位新訪客、合計 ${n(MAX_NETWORK_VIEWS)} 次瀏覽；同一訪客同一類頁面每天最多計 ${n(MAX_VIEWS)} 次瀏覽。超過上限的造訪不計入任何數字，只依日期與原因記下次數。`,
      ...(guardsSince
        ? [`以上瀏覽上限與「未計入次數」的紀錄從 ${guardsSince} 開始。在那之前，同一訪客同一類頁面的上限是 ${n(OLD_MAX_VIEWS)} 次，沒有單一網路的瀏覽總量上限；當時的數字保持原樣，沒有重算。`]
        : []),
      `限制：不用 cookie 也不用登入的統計，無法完全防止灌水或漏算。有心人換網路或偽裝瀏覽器仍可多算；反過來，整所學校共用一個 IP 時，每天最多只算 ${n(MAX_NEW_PER_SOURCE)} 種不同的瀏覽器，用同款裝置的人也會併成一位。`,
    ]
  }
  return [
    'If you cite one figure, quote daily visitors. Visits is their day-by-day sum; views and lifetime visitors run high more easily and are for reference only.',
    'Daily visitors: the same IP address and browser on one day count as one. They are compared as keyed codes; no IP address or browser string is stored and no cookies are used. Days follow Taipei time.',
    'Visits: the sum of daily visitors, so one person on two days counts twice. Views: pages opened, including moves between pages on the site.',
    'Monthly and lifetime visitors: counted per network and kind of browser (first 64 bits of an IPv6 address, browser without version numbers). A person who changes network or browser counts again, so the lifetime figure is usually higher than the number of people.',
    'Not included: programs that identify themselves as bots, browsers with JavaScript turned off, and the admin pages.',
    `Limits: one network adds at most ${n(MAX_NEW_PER_SOURCE)} new visitors and ${n(MAX_NETWORK_VIEWS)} views a day; one visitor adds at most ${n(MAX_VIEWS)} views of one page type a day. A visit over a limit is left out of every figure and only tallied by day and reason.`,
    ...(guardsSince
      ? [`These view limits and the tally of visits not counted began on ${guardsSince}. Before that, one visitor could add ${n(OLD_MAX_VIEWS)} views of one page type a day and there was no view limit per network. Earlier figures are kept as they were recorded.`]
      : []),
    `What this cannot do: a counter without cookies or logins cannot fully prevent inflation or undercounting. Someone who changes networks or disguises their browser can still be counted more than once; a whole school behind one IP address stops at ${n(MAX_NEW_PER_SOURCE)} distinct browsers a day, and people with identical devices there count as one.`,
  ]
}
