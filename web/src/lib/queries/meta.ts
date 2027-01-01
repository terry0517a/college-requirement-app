import 'server-only'
import { asc } from 'drizzle-orm'
import { db, sql } from '@/db/client'
import { field, source } from '@/db/schema'

export async function listFields(): Promise<
  { code: string; name_zh: string; name_en: string; sort: number }[]
> {
  const rows = await db.select().from(field).orderBy(asc(field.sort))
  return rows.map((r) => ({ code: r.code, name_zh: r.nameZh, name_en: r.nameEn, sort: r.sort }))
}

export async function listSources(): Promise<
  { id: number; code: string; name: string; url: string; license: string | null }[]
> {
  const rows = await db.select().from(source).orderBy(asc(source.id))
  return rows.map(({ id, code, name, url, license }) => ({ id, code, name, url, license }))
}

const iso = (d: Date | string) => new Date(d).toISOString()

type DatedRow = { id: number; at: Date | string }
const dated = (rows: DatedRow[]) => rows.map((r) => ({ id: r.id, lastModified: iso(r.at) }))

/**
 * Every Taiwanese programme, with the newest fetch date of anything on its page. US programme rows
 * are fields of study whose pages repeat the school's figures, so only the school is listed.
 */
export async function listSitemapPrograms(limit: number): Promise<{ id: number; lastModified: string }[]> {
  const rows = await sql<DatedRow[]>`
    select p.id, greatest(p.fetched_at, r.at, a.at) as at
    from program p
    join institution i on i.id = p.institution_id
    left join (select program_id, max(fetched_at) as at from admission_requirement group by program_id) r
      on r.program_id = p.id
    left join (select program_id, max(fetched_at) as at from admission_stat group by program_id) a
      on a.program_id = p.id
    where i.country_code = 'TW'
    order by p.id limit ${limit}`
  return dated(rows)
}

/** Every school that has a page (at least one programme), with the newest fetch date of its data. */
export async function listSitemapSchools(limit: number): Promise<{ id: number; lastModified: string }[]> {
  const rows = await sql<DatedRow[]>`
    with fetched as (
      select id as institution_id, fetched_at from institution
      union all select institution_id, fetched_at from program
      union all select institution_id, fetched_at from cost
      union all select institution_id, fetched_at from strength
      union all select institution_id, fetched_at from institution_stat
      union all select institution_id, fetched_at from tuition_standard
      union all select p.institution_id, r.fetched_at
        from admission_requirement r join program p on p.id = r.program_id
      union all select p.institution_id, a.fetched_at
        from admission_stat a join program p on p.id = a.program_id
    )
    select i.id, max(f.fetched_at) as at
    from institution i join fetched f on f.institution_id = i.id
    where exists (select 1 from program p where p.institution_id = i.id)
    group by i.id order by i.id limit ${limit}`
  return dated(rows)
}

export type Coverage = {
  /** Years held per route, ascending. Taiwan: year of entry. US: College Scorecard data year. */
  years: Record<'twStandards' | 'twScreening' | 'twPlacement' | 'twStar' | 'twTech' | 'twTuition' | 'usAdmission' | 'usTuition', number[]>
  /** Schools that have a page. */
  schools: { tw: number; us: number }
  twPrograms: number
}

/** What the database holds right now, for the About page. */
export async function getCoverage(): Promise<Coverage> {
  const [years, [counts]] = await Promise.all([
    sql<{ kind: keyof Coverage['years']; year: number }[]>`
      select 'twStandards' as kind, year from admission_requirement where pathway = 'tw_apply'
      union select 'twScreening', year from admission_stat where pathway = 'tw_apply'
      union select 'twPlacement', year from admission_stat where pathway = 'tw_distribution'
      union select 'twStar', year from admission_stat where pathway = 'tw_star'
      union select 'twTech', year from admission_requirement where pathway = 'tw_tech'
      union select 'twTech', year from admission_stat where pathway = 'tw_tech'
      union select 'twTuition', year from tuition_standard
      union select 'usAdmission', year from admission_stat where pathway = 'us_freshman'
      union select 'usTuition', c.year from cost c
        join institution i on i.id = c.institution_id where i.country_code = 'US'
      order by year`,
    sql<{ tw: number; us: number; programs: number }[]>`
      select count(distinct i.id) filter (where i.country_code = 'TW')::int as tw,
             count(distinct i.id) filter (where i.country_code = 'US')::int as us,
             count(*) filter (where i.country_code = 'TW')::int as programs
      from institution i join program p on p.institution_id = i.id`,
  ])
  const of = (kind: keyof Coverage['years']) => years.filter((r) => r.kind === kind).map((r) => r.year)
  return {
    years: {
      twStandards: of('twStandards'),
      twScreening: of('twScreening'),
      twPlacement: of('twPlacement'),
      twStar: of('twStar'),
      twTech: of('twTech'),
      twTuition: of('twTuition'),
      usAdmission: of('usAdmission'),
      usTuition: of('usTuition'),
    },
    schools: { tw: counts.tw, us: counts.us },
    twPrograms: counts.programs,
  }
}

/** Newest fetch date (ISO) per source code; a source without data has no entry. */
export async function latestFetchBySource(): Promise<Record<string, string>> {
  const rows = await sql<{ code: string; at: Date | string }[]>`
    select s.code, max(f.at) as at
    from source s join (
      select source_id, max(fetched_at) as at from institution group by source_id
      union all select source_id, max(fetched_at) from program group by source_id
      union all select source_id, max(fetched_at) from admission_requirement group by source_id
      union all select source_id, max(fetched_at) from admission_stat group by source_id
      union all select source_id, max(fetched_at) from cost group by source_id
      union all select source_id, max(fetched_at) from strength group by source_id
      union all select source_id, max(fetched_at) from institution_stat group by source_id
      union all select source_id, max(fetched_at) from tuition_standard group by source_id
      union all select place_source_id, max(place_fetched_at) from institution where place_source_id is not null group by 1
    ) f on f.source_id = s.id
    group by s.code`
  return Object.fromEntries(rows.map((r) => [r.code, iso(r.at)]))
}
