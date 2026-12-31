// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// The owner's connection: a migration alters tables, which web_writer may not.
import { sql } from '@/db/client'

const file = join(process.cwd(), '../supabase/migrations/0017_case_review_and_reports.sql')

// Everything here happens inside a transaction that is rolled back.
class Rollback extends Error {}
async function inRollback(fn: (tx: typeof sql) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      await fn(tx as unknown as typeof sql)
      throw new Rollback()
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e
    })
}
afterAll(() => sql.end())

test('applies to a database that already holds published and hidden cases, and changes none of them', async () => {
  await inRollback(async (tx) => {
    // Back to the state before the migration.
    await tx.unsafe(`
      drop table error_report;
      alter table case_submission drop constraint case_submission_status_check;
      alter table case_submission add constraint case_submission_status_check check (status in ('published', 'hidden'));
      alter table case_submission alter column status set default 'published';`)
    const rows = () => tx`select id, status, status_changed_at, story, created_at from case_submission order by id`
    const before = [...(await rows())]
    expect(new Set(before.map((r) => r.status))).toEqual(new Set(['published', 'hidden']))
    const text = readFileSync(file, 'utf8')
    await tx.unsafe(text)
    await tx.unsafe(text) // applying it twice is harmless
    expect([...(await rows())]).toEqual(before)
    await tx`update case_submission set status = 'pending' where id = 9001`
    expect((await tx`select id from case_public order by id`).map((r) => r.id)).toEqual([9002])
  })
})

test('a case stored without a status is not public', async () => {
  await inRollback(async (tx) => {
    const [r] = await tx`
      insert into case_submission (institution_id, apply_year, channel, result, manage_token_hash, content_hash)
      values (1, 115, 'tw_apply', 'admitted', repeat('7', 64), repeat('8', 64)) returning id, status`
    expect(r.status).toBe('pending')
    expect(await tx`select 1 from case_public where id = ${r.id}`).toHaveLength(0)
  })
})

test('error_report: row-level security on, only web_writer has access', async () => {
  const [t] = await sql`select relrowsecurity as rls from pg_class where oid = 'error_report'::regclass`
  expect(t.rls).toBe(true)
  const policies = await sql`select policyname, cmd, roles::text[] as roles from pg_policies where tablename = 'error_report'`
  expect([...policies]).toEqual([{ policyname: 'error_report_web_writer_all', cmd: 'ALL', roles: ['web_writer'] }])
  for (const role of ['anon', 'authenticated', 'web_reader', 'web_writer']) {
    const [has] = await sql`select 1 from pg_roles where rolname = ${role}`
    if (!has) continue
    for (const p of ['select', 'insert', 'update', 'delete']) {
      const [r] = await sql`select has_table_privilege(${role}, 'error_report', ${p}) as ok`
      expect(r.ok, `${role} ${p}`).toBe(role === 'web_writer')
    }
    const [s] = await sql`select has_sequence_privilege(${role}, 'error_report_id_seq', 'usage') as ok`
    expect(s.ok, `${role} sequence`).toBe(role === 'web_writer')
  }
})

test('web_writer can do everything the site needs with the new table and status', async () => {
  await inRollback(async (tx) => {
    await tx`set local role web_writer`
    const [r] = await tx`insert into error_report (locale, page_path, kind, message) values ('zh', '/', 'other', 'x') returning id, status`
    expect(r.status).toBe('new')
    await tx`update error_report set status = 'done' where id = ${r.id}`
    expect(await tx`delete from error_report where id = ${r.id} returning id`).toHaveLength(1)
    expect(await tx`update case_submission set status = 'pending' where id = 9001 returning id`).toHaveLength(1)
    await tx`set local role web_reader`
    expect((await tx`select id from case_public order by id`).map((x) => x.id)).toEqual([9002])
  })
})

test('error_report holds no visitor data columns, and refuses bad values', async () => {
  const cols = await sql`select column_name from information_schema.columns where table_name = 'error_report'`
  expect(cols.map((c) => c.column_name).sort()).toEqual(['created_at', 'id', 'kind', 'locale', 'message', 'page_path', 'status'])
  const good = { locale: 'zh', kind: 'number', message: 'x', page_path: '/zh', status: 'new' }
  for (const bad of [{ locale: 'fr' }, { kind: 'nope' }, { message: '' }, { message: 'x'.repeat(1001) }, { page_path: '//evil.example' }, { page_path: 'https://evil.example' }, { status: 'open' }]) {
    await expect(sql`insert into error_report ${sql({ ...good, ...bad })}`, JSON.stringify(bad)).rejects.toThrow(/check constraint/)
  }
})
