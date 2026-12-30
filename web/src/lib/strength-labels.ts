import type { Locale } from '@/i18n/config'

/** The 26 research fields of OpenAlex (https://api.openalex.org/fields) in Traditional Chinese. */
export const STRENGTH_FIELDS_ZH: Record<string, string> = {
  'Agricultural and Biological Sciences': '農業與生物科學',
  'Arts and Humanities': '藝術與人文',
  'Biochemistry, Genetics and Molecular Biology': '生物化學、遺傳與分子生物',
  'Business, Management and Accounting': '商業、管理與會計',
  'Chemical Engineering': '化學工程',
  Chemistry: '化學',
  'Computer Science': '資訊科學',
  'Decision Sciences': '決策科學',
  Dentistry: '牙醫',
  'Earth and Planetary Sciences': '地球與行星科學',
  'Economics, Econometrics and Finance': '經濟、計量經濟與財務金融',
  Energy: '能源',
  Engineering: '工程',
  'Environmental Science': '環境科學',
  'Health Professions': '醫事與健康照護',
  'Immunology and Microbiology': '免疫與微生物',
  'Materials Science': '材料科學',
  Mathematics: '數學',
  Medicine: '醫學',
  Neuroscience: '神經科學',
  Nursing: '護理',
  'Pharmacology, Toxicology and Pharmaceutics': '藥理、毒理與藥學',
  'Physics and Astronomy': '物理與天文',
  Psychology: '心理',
  'Social Sciences': '社會科學',
  Veterinary: '獸醫',
}

/** Field name for display. English keeps the source name; unknown names are returned as they are. */
export function strengthFieldLabel(name: string, locale: Locale): string {
  return locale === 'zh' && Object.hasOwn(STRENGTH_FIELDS_ZH, name) ? STRENGTH_FIELDS_ZH[name] : name
}
