-- Guards for the visitor statistics, the admin login and the database itself.
-- Adds only: no existing row in visit_day, visit_month, visitor_seen, usage_daily or
-- usage_monthly is read, changed or deleted here, so published totals stay as they were.
-- The new tables hold no IP address and no user-agent. Same access rules as 0007:
-- web_writer only, RLS on, one `{table}_web_writer_all` policy each.
-- Apply this before deploying the code that uses it (the old code keeps working with it).

-- Visits that were not counted, per Taipei day and reason:
--   new_visitor_cap    the network already had its daily number of new visitor codes
--   view_cap           this visitor code reached its daily views of this page type
--   network_view_cap   the network reached its daily total of views
create table if not exists visit_refused_daily (
  day date,
  reason text check (reason in ('new_visitor_cap', 'view_cap', 'network_view_cap')),
  count integer not null,
  primary key (day, reason)
);

-- Views counted today per network. `network` is a keyed hash that includes the day, like
-- the codes in rate_limit_event; the daily rollup deletes the rows of past days.
create table if not exists visit_network_day (
  day date,
  network char(64),
  views integer not null,
  primary key (day, network)
);

-- One row per Taipei day on which the rollup and clean-up finished. The first row also
-- marks the day from which refused visits were recorded.
create table if not exists usage_rollup_run (
  day date primary key,
  ran_at timestamptz not null
);

-- Refused admin logins per minute: a time and a number, nothing about who tried.
create table if not exists admin_login_failure (
  minute timestamptz primary key,
  count integer not null
);

-- Sessions ended by logging out, until they would have expired anyway. Only a hash.
create table if not exists admin_session_revoked (
  token_hash char(64) primary key,
  expires_at timestamptz not null
);

grant select, insert, update, delete on visit_refused_daily, visit_network_day,
  usage_rollup_run, admin_login_failure, admin_session_revoked to web_writer;

alter table visit_refused_daily enable row level security;
alter table visit_network_day enable row level security;
alter table usage_rollup_run enable row level security;
alter table admin_login_failure enable row level security;
alter table admin_session_revoked enable row level security;

drop policy if exists visit_refused_daily_web_writer_all on visit_refused_daily;
create policy visit_refused_daily_web_writer_all on visit_refused_daily for all to web_writer using (true) with check (true);
drop policy if exists visit_network_day_web_writer_all on visit_network_day;
create policy visit_network_day_web_writer_all on visit_network_day for all to web_writer using (true) with check (true);
drop policy if exists usage_rollup_run_web_writer_all on usage_rollup_run;
create policy usage_rollup_run_web_writer_all on usage_rollup_run for all to web_writer using (true) with check (true);
drop policy if exists admin_login_failure_web_writer_all on admin_login_failure;
create policy admin_login_failure_web_writer_all on admin_login_failure for all to web_writer using (true) with check (true);
drop policy if exists admin_session_revoked_web_writer_all on admin_session_revoked;
create policy admin_session_revoked_web_writer_all on admin_session_revoked for all to web_writer using (true) with check (true);

-- Counts one visit, or records why it was not counted. One call from the website, so the
-- per-network lock is held for the few milliseconds of this function and not for several
-- round trips: a classroom opening the site together does not queue up behind itself.
-- (Each statement of a volatile function sees what was committed before it started, so the
-- reads after the lock are current.) The limits themselves live in web/src/lib/usage/limits.ts.
-- Runs with the caller's rights: only web_writer has the table grants it needs.
create or replace function record_visit(
  p_day date, p_day_start timestamptz, p_now timestamptz, p_month bpchar,
  p_network bpchar, p_day_code bpchar, p_month_code bpchar, p_ever_code bpchar,
  p_country bpchar, p_page_type text,
  p_max_new integer, p_max_views integer, p_max_network_views integer
) returns table (outcome text, rollup_due boolean)
language plpgsql volatile
set search_path = public, pg_temp
as $$
begin
  rollup_due := not exists (select 1 from usage_rollup_run r where r.day = p_day);
  -- One network at a time, so concurrent requests cannot all slip under a limit.
  perform pg_advisory_xact_lock(hashtext(p_network::text));

  if not exists (select 1 from visit_day v where v.day = p_day and v.visitor = p_day_code) then
    if (select count(*) from rate_limit_event e
        where e.purpose = 'visit_new' and e.key = p_network and e.created_at >= p_day_start) >= p_max_new then
      outcome := 'new_visitor_cap';
    end if;
  elsif exists (select 1 from visit_day v where v.day = p_day and v.visitor = p_day_code
                and v.page_type = p_page_type and v.views >= p_max_views) then
    outcome := 'view_cap';
  end if;
  if outcome is null and exists (select 1 from visit_network_day w
      where w.day = p_day and w.network = p_network and w.views >= p_max_network_views) then
    outcome := 'network_view_cap';
  end if;

  if outcome is not null then
    insert into visit_refused_daily as f (day, reason, count) values (p_day, outcome, 1)
    on conflict (day, reason) do update set count = f.count + 1;
    return next;
    return;
  end if;

  if not exists (select 1 from visit_day v where v.day = p_day and v.visitor = p_day_code) then
    insert into rate_limit_event (purpose, key, created_at) values ('visit_new', p_network, p_now);
  end if;
  insert into visit_day as v (day, visitor, page_type, views) values (p_day, p_day_code, p_page_type, 1)
  on conflict (day, visitor, page_type) do update set views = v.views + 1;
  insert into visit_network_day as w (day, network, views) values (p_day, p_network, 1)
  on conflict (day, network) do update set views = w.views + 1;
  insert into visit_month (month, visitor) values (p_month, p_month_code) on conflict do nothing;
  insert into visitor_seen (visitor, first_day, country) values (p_ever_code, p_day, p_country) on conflict do nothing;
  outcome := 'counted';
  return next;
end
$$;

revoke all on function record_visit(date, timestamptz, timestamptz, bpchar, bpchar, bpchar, bpchar, bpchar,
  bpchar, text, integer, integer, integer) from public;
grant execute on function record_visit(date, timestamptz, timestamptz, bpchar, bpchar, bpchar, bpchar, bpchar,
  bpchar, text, integer, integer, integer) to web_writer;

-- Supabase's default privileges give new objects to its own roles; take that back.
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on visit_refused_daily, visit_network_day, usage_rollup_run,
        admin_login_failure, admin_session_revoked from %I', r);
      execute format('revoke all on function record_visit(date, timestamptz, timestamptz, bpchar, bpchar,
        bpchar, bpchar, bpchar, bpchar, text, integer, integer, integer) from %I', r);
    end if;
  end loop;
end
$$;

-- No single website query may hold a connection for more than 5 seconds. It applies to
-- connections opened after this runs.
do $$
declare
  r text;
begin
  foreach r in array array['web_reader', 'web_writer'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('alter role %I set statement_timeout = %L', r, '5s');
    end if;
  end loop;
end
$$;
