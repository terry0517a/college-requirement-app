import postgres from 'postgres'

// Schools and programmes for the search tests, on top of the seed. Ids from 7000 so they never
// meet the seed's; call remove() afterwards, other test files count rows.

const TW: [id: number, zh: string, en: string, domain: string, control: string, programs: [string, string][]][] = [
  [7001, '國立清華大學', 'National Tsing Hua University', 'nthu.edu.tw', 'public', [['資訊工程學系', 'cs'], ['中國文學系', 'humanities'], ['音樂學系', 'arts']]],
  [7002, '國立成功大學', 'National Cheng Kung University', 'ncku.edu.tw', 'public', [['電機工程學系', 'engineering'], ['醫學系', 'health'], ['資訊工程學系', 'cs']]],
  [7003, '國立臺灣師範大學', 'National Taiwan Normal University', 'ntnu.edu.tw', 'public', [['音樂學系', 'arts'], ['資訊工程學系', 'cs']]],
  [7004, '國立中山大學', 'National Sun Yat-sen University', 'nsysu.edu.tw', 'public', [['音樂學系', 'arts'], ['生物醫學系', 'health']]],
  [7005, '中山醫學大學', 'Chung Shan Medical University', 'csmu.edu.tw', 'private', [['醫學系(公費生)', 'health'], ['醫學系', 'health'], ['醫學檢驗暨生物技術學系', 'health']]],
  [7006, '國立中興大學', 'National Chung Hsing University', 'nchu.edu.tw', 'public', [['獸醫學系', 'health'], ['植物醫學系', 'agriculture']]],
  [7007, '中國醫藥大學', 'China Medical University', 'cmu.edu.tw', 'private', [['醫學系Ａ組', 'health'], ['醫學系B組', 'health'], ['中醫學系甲組', 'health'], ['醫學系', 'health'], ['牙醫學系', 'health']]],
  [7008, '國立中央大學', 'National Central University', 'ncu.edu.tw', 'public', [['中國文學系', 'humanities']]],
]
const US: [id: number, en: string, domain: string, city: string, state: string][] = [
  [7101, 'Massachusetts Institute of Technology', 'web.mit.edu', 'Cambridge', 'MA'],
  [7102, 'Mitchell College', 'mitchell.edu', 'New London', 'CT'],
  [7103, 'Smith College', 'smith.edu', 'Northampton', 'MA'],
  [7104, 'Eastern Kentucky University', 'eku.edu', 'Richmond', 'KY'],
  [7105, 'University of California-Los Angeles', 'ucla.edu', 'Los Angeles', 'CA'],
  [7106, 'Carnegie Mellon University', 'cmu.edu', 'Pittsburgh', 'PA'],
  [7107, 'Boston University', 'bu.edu', 'Boston', 'MA'],
  [7108, 'Butler University', 'butler.edu', 'Indianapolis', 'IN'],
]
const AT = '2026-10-30 03:00:00+00'

export function searchFixtures(url = process.env.DATABASE_URL!) {
  const db = postgres(url, { max: 1 })
  const remove = async () => {
    await db`delete from program where institution_id between 7000 and 7999`
    await db`delete from institution where id between 7000 and 7999`
  }
  return {
    async insert() {
      await remove()
      let pid = 70000
      for (const [id, zh, en, domain, control, programs] of TW) {
        await db`insert into institution (id, country_code, name_zh, name_en, domain, control, source_id, source_url, fetched_at)
          values (${id}, 'TW', ${zh}, ${en}, ${domain}, ${control}, 1, 'https://github.com/Hipo/university-domains-list', ${AT})`
        for (const [name, field] of programs) {
          await db`insert into program (id, institution_id, name_zh, field_code, source_id, source_url, fetched_at)
            values (${pid++}, ${id}, ${name}, ${field}, 3, 'https://www.cac.edu.tw/', ${AT})`
        }
      }
      for (const [id, en, domain, city, state] of US) {
        const url = `https://collegescorecard.ed.gov/school/?${id}`
        await db`insert into institution (id, country_code, name_en, domain, city, region, control, source_id, source_url, fetched_at)
          values (${id}, 'US', ${en}, ${domain}, ${city}, ${state}, 'private', 4, ${url}, ${AT})`
        for (const [name, code, field] of [
          ['All programs', 'all', null],
          ['Computer and Information Sciences and Support Services', '11', 'cs'],
          ['Business, Management, Marketing, and Related Support Services', '52', 'business'],
        ]) {
          await db`insert into program (id, institution_id, name_en, code, field_code, source_id, source_url, fetched_at)
            values (${pid++}, ${id}, ${name}, ${code}, ${field}, 4, ${url}, ${AT})`
        }
      }
    },
    async remove() {
      await remove()
      await db.end()
    },
  }
}
