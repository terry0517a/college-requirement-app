-- Two things:
-- 1. Cases with free text wait for a person before they are public: new status 'pending'.
--    case_public is unchanged and still shows status = 'published' only. No existing row
--    is touched. The column default becomes 'pending', so a case stored without an
--    explicit status is never public by accident.
-- 2. error_report: what visitors send through /{locale}/report. Same access as the case
--    tables (0008): row-level security on, one web_writer policy, nothing for anon,
--    authenticated or web_reader. No IP, browser string or contact detail is stored.

alter table case_submission drop constraint if exists case_submission_status_check;
alter table case_submission add constraint case_submission_status_check
  check (status in ('pending', 'published', 'hidden'));
alter table case_submission alter column status set default 'pending';

create table if not exists error_report (
  id serial primary key,
  created_at timestamptz not null default now(),
  locale text not null check (locale in ('zh', 'en')),
  -- The page the visitor came from: a path on this site, or null when not known.
  page_path text check (char_length(page_path) <= 300 and page_path ~ '^/($|[^/\\])'),
  kind text not null check (kind in ('number', 'name', 'missing', 'takedown', 'other')),
  message text not null check (char_length(message) between 1 and 1000),
  status text not null default 'new' check (status in ('new', 'done'))
);
create index if not exists error_report_created on error_report (created_at desc);

grant select, insert, update, delete on error_report to web_writer;
grant usage, select on sequence error_report_id_seq to web_writer;

-- Supabase's default privileges grant new objects to anon and authenticated; take
-- that back (authenticated may not exist on plain Postgres).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on error_report from anon;
    revoke all on sequence error_report_id_seq from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on error_report from authenticated;
    revoke all on sequence error_report_id_seq from authenticated;
  end if;
end
$$;

alter table error_report enable row level security;

drop policy if exists error_report_web_writer_all on error_report;
create policy error_report_web_writer_all on error_report for all to web_writer using (true) with check (true);
