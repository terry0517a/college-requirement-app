/**
 * Admission groups that are not an ordinary choice for every student, found by the programme name.
 *
 * How this list was built (December 2026):
 *  - Every scheme name that occurs in the site's Taiwan programme names was collected.
 *  - For each one the CAC programme page of the 116 admission year (entry 2027) was read; `page` is
 *    the page that was read and `says` is what it asks for, in short.
 *  - The result was cross-checked against CAC's own list of programmes with measures for
 *    disadvantaged students (https://www.cac.edu.tw/apply116/help_vulnerable.php): no other
 *    scheme name appears there.
 *
 * Deliberately NOT in the list, because the pages read put no limit on who may apply:
 *  - 紫荊 (國立中正大學, 116_041332): open to everyone; one seat is reserved for disadvantaged students.
 *  - APCS組, 資安組, 不分系, 運動科學組, 普渡雙聯組, 自費: open to anyone with the scores.
 *  - 原住民族樂舞與藝術學士學位學程 (國立東華大學): a subject of study. No 116 page exists, so a limit
 *    could not be confirmed (its data is from 2025, so it is listed as an old-year programme).
 *
 * To review every year: a scheme can change its rules or its name.
 */

/** Which toggle a student uses to say "this applies to me". */
export type SpecialKind = 'disadvantaged' | 'publicFunded' | 'youthSavings' | 'male' | 'female'

/**
 * required: the page turns away applicants without the status.
 * priority: anyone may apply, but students with the status are admitted or considered first.
 */
export type SpecialRule = 'required' | 'priority'

export type SpecialGroup = {
  /** Text looked for in the Chinese programme name. */
  text: string
  kind: SpecialKind
  rule: SpecialRule
  school: string
  /** CAC programme code of the page read (116 admission year), null when there was none to read. */
  page: string | null
  says: string
}

/** The pages read are at `${RULES_PAGE_BASE}${page}.htm`. */
export const RULES_PAGE_BASE = 'https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_'

export const SPECIAL_GROUPS: SpecialGroup[] = [
  { text: '希望組', kind: 'disadvantaged', rule: 'required', school: '國立臺灣大學', page: '001662', says: '限招收低收、中低收入戶、特殊境遇家庭、新住民子女、偏遠地區高中學生' },
  { text: '晨光招生', kind: 'disadvantaged', rule: 'required', school: '國立臺灣師範大學', page: '002472', says: '招收符合經濟不利資格或新住民子女' },
  { text: '興翼招生', kind: 'disadvantaged', rule: 'required', school: '國立中興大學', page: '003482', says: '未具經濟弱勢或經濟不利證明者取消報名第二階段資格' },
  { text: '成星招生', kind: 'disadvantaged', rule: 'required', school: '國立成功大學', page: '004642', says: '須繳交經濟弱勢證明' },
  { text: '薪火招生', kind: 'disadvantaged', rule: 'required', school: '高雄醫學大學', page: '007252', says: '限定經濟或文化不利考生報考' },
  // Only in 2024 data, with no 116 page to read; the same university's 薪火招生 is limited.
  { text: '新火招生', kind: 'disadvantaged', rule: 'required', school: '高雄醫學大學', page: null, says: '沒有 116 學年度頁面可查' },
  { text: '屯蒙-', kind: 'disadvantaged', rule: 'required', school: '國立陽明交通大學', page: '013332', says: '須符合所列任一弱勢身分' },
  { text: '南星', kind: 'disadvantaged', rule: 'required', school: '國立中山大學', page: '027362', says: '招收符合經濟不利資格考生，須上傳證明' },
  { text: '韶光組', kind: 'disadvantaged', rule: 'required', school: '中山醫學大學', page: '026022', says: '不符合資格者取消第二階段報名資格' },
  { text: '芝山組', kind: 'disadvantaged', rule: 'required', school: '國立臺北教育大學', page: '032022', says: '未符合報考資格者取消報名；資格列於該校重要事項說明（五）' },
  { text: '展翼組', kind: 'disadvantaged', rule: 'required', school: '國立暨南國際大學', page: '058042', says: '招收低收、中低收入戶、特殊境遇家庭等資格' },
  { text: '飛鳶組', kind: 'disadvantaged', rule: 'required', school: '國立臺北大學', page: '099022', says: '申請者皆須上傳經濟弱勢證明' },
  { text: '展翅', kind: 'disadvantaged', rule: 'required', school: '臺北醫學大學', page: '109172', says: '限經濟不利考生報考' },
  { text: '薪傳組', kind: 'disadvantaged', rule: 'required', school: '馬偕醫學院', page: '152082', says: '列有報考資格（低收、中低收入戶、新移民子女等）' },

  { text: '政星招生', kind: 'disadvantaged', rule: 'priority', school: '國立政治大學', page: '006472', says: '符合所列弱勢身分者優先考量' },
  { text: '旭日招生', kind: 'disadvantaged', rule: 'priority', school: '國立清華大學', page: '011492', says: '歡迎經濟不利學生報考，未持有政府證明也可以' },
  { text: '向日葵', kind: 'disadvantaged', rule: 'priority', school: '國立中央大學', page: '016382', says: '優先錄取經濟弱勢、新住民及其子女' },
  { text: '揚鷹招生', kind: 'disadvantaged', rule: 'priority', school: '國立彰化師範大學', page: '023242', says: '以持有經濟弱勢證明者為優先考量對象' },
  { text: '柳川招生', kind: 'disadvantaged', rule: 'priority', school: '國立臺中教育大學', page: '031062', says: '優先錄取經濟弱勢學生' },
  { text: '嘉星招生', kind: 'disadvantaged', rule: 'priority', school: '國立中正大學', page: '041342', says: '特別考量經濟弱勢學生，不具資格者請審慎考量' },
  { text: '翔飛', kind: 'disadvantaged', rule: 'priority', school: '慈濟大學', page: '108202', says: '低收或中低收入戶考生優先錄取' },

  // 成星招生己組(醫學系公費) is found by 成星 first: the entry condition matters more than the duty.
  { text: '公費', kind: 'publicFunded', rule: 'required', school: '各校', page: '001252', says: '須簽契約，有服務年數及地點規定；師培公費生分發到指定縣市（002102）' },
  { text: '青年儲蓄帳戶', kind: 'youthSavings', rule: 'required', school: '各校', page: '011482', says: '僅限參與青年儲蓄帳戶方案者報考' },
]
