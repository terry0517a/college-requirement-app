import type { Locale } from '@/i18n/config'

// Official English names of Taiwan's cities and counties (Ministry of the Interior).
const COUNTIES: Record<string, string> = {
  臺北市: 'Taipei City',
  新北市: 'New Taipei City',
  桃園市: 'Taoyuan City',
  臺中市: 'Taichung City',
  臺南市: 'Tainan City',
  高雄市: 'Kaohsiung City',
  基隆市: 'Keelung City',
  新竹市: 'Hsinchu City',
  嘉義市: 'Chiayi City',
  新竹縣: 'Hsinchu County',
  苗栗縣: 'Miaoli County',
  彰化縣: 'Changhua County',
  南投縣: 'Nantou County',
  雲林縣: 'Yunlin County',
  嘉義縣: 'Chiayi County',
  屏東縣: 'Pingtung County',
  宜蘭縣: 'Yilan County',
  花蓮縣: 'Hualien County',
  臺東縣: 'Taitung County',
  澎湖縣: 'Penghu County',
  金門縣: 'Kinmen County',
  連江縣: 'Lienchiang County',
}

/** "Stanford, CA", or a Taiwanese city or county in the page's language. Empty when unknown. */
export function placeName(x: { country: 'TW' | 'US'; city: string | null; region: string | null }, locale: Locale): string {
  const city = locale === 'en' && x.country === 'TW' && x.city ? (COUNTIES[x.city] ?? x.city) : x.city
  return [city, x.region].filter(Boolean).join(', ')
}
