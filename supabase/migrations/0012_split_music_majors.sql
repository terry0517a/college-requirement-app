-- A music department is one row per instrument in the screening image, all with the same name.
-- Earlier runs wrote those rows over one another under the plain programme name, so what is stored
-- there is one arbitrary instrument's data. Remove it; the job now writes one programme per
-- instrument, e.g. 「音樂學系(鋼琴)」. Rows that also carry a rules page are left alone.
delete from admission_stat s
using admission_requirement q
where q.program_id = s.program_id and q.year = s.year and q.pathway = s.pathway
  and s.pathway = 'tw_apply'
  and q.requirement->'extra' ? '主修樂器'
  and not coalesce(q.requirement->'sources', '{}'::jsonb) ? 'rules_page';

delete from admission_requirement
where pathway = 'tw_apply'
  and requirement->'extra' ? '主修樂器'
  and not coalesce(requirement->'sources', '{}'::jsonb) ? 'rules_page';

-- Fetch the eight schools with a music table again.
delete from cac_fetch
where job = 'cac_sieve' and school_code in ('002', '022', '031', '033', '035', '050', '056', '100');
