-- More official sources for Taiwan: where a school is and what it charges (Ministry of Education),
-- the technical universities' admission by GSAT scores (四技申請入學), and the star programme
-- (繁星推薦) results.

-- Cases about the technical universities' own route.
alter table case_submission drop constraint case_submission_channel_check;
alter table case_submission add constraint case_submission_channel_check check (channel in (
  'tw_apply', 'tw_star', 'tw_tech', 'tw_exam', 'tw_other',
  'us_ed', 'us_ea', 'us_rd', 'us_rolling', 'us_transfer', 'us_other'));

-- Where a Taiwanese school is comes from another source than its name and website.
alter table institution add column place_source_id int references source;
alter table institution add column place_source_url text;
alter table institution add column place_fetched_at timestamptz;

-- Results that are more than one number: the star programme's two rounds with their ranking
-- criteria, and the extra APCS places of the technical universities.
alter table admission_stat add column detail jsonb;

-- Fees in Taiwan are set per semester and per kind of college, so one school has several.
create table tuition_standard (
  id serial primary key,
  institution_id int not null references institution,
  year int not null,
  college text not null,
  amount int not null check (amount > 0),
  currency char(3) not null default 'TWD',
  source_id int not null references source,
  source_url text not null,
  fetched_at timestamptz not null,
  unique (institution_id, year, college)
);

alter table tuition_standard enable row level security;
create policy "tuition_standard_anon_read" on tuition_standard for select to anon using (true);
grant select on tuition_standard to web_reader;
create policy tuition_standard_web_reader_read on tuition_standard for select to web_reader using (true);
