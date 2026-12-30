import { sql } from './client'

afterAll(() => sql.end())

test.each(['web_reader', 'web_writer'])('%s has a 5 second statement timeout (migration 0018)', async (role) => {
  const [r] = await sql<{ rolconfig: string[] | null }[]>`select rolconfig from pg_roles where rolname = ${role}`
  expect(r.rolconfig).toContain('statement_timeout=5s')
})
