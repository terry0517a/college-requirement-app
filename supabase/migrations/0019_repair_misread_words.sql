-- One-off: a few words of the screening tables were stored one character wrong (about 75 rows, most
-- of them of 2024 entry). The reader repairs them now; this repairs what is already stored.

-- 1. Steps of the results: 數學b, 數b, 數a, 敷 for 數, 社盲 for 社會, 観 for 觀. The subjects of such a
--    step were not recognised either, so the programme could not be compared with a visitor's marks.
update admission_stat s
set sieve = fixed.steps
from (
  select id, jsonb_agg(
           step || jsonb_build_object('label', label, 'subjects',
             case regexp_replace(label, '^\(?(.+?)\)?[0-9.]+$', '\1')
               when '數學A' then '["數學A"]'::jsonb
               when '數學B' then '["數學B"]'::jsonb
               when '國文+社會' then '["國文", "社會"]'::jsonb
               when '國文+英文+社會' then '["國文", "英文", "社會"]'::jsonb
               when '數B社' then '["數學B", "社會"]'::jsonb
               when '英數A' then '["英文", "數學A"]'::jsonb
               when '英數B社' then '["英文", "數學B", "社會"]'::jsonb
               else step->'subjects'
             end) order by n) as steps
  from (
    select t.id, x.step, x.n,
           replace(replace(replace(replace(replace(replace(replace(x.step->>'label',
             '敷', '數'), '數學a', '數學A'), '數學b', '數學B'), '數a', '數A'), '數b', '數B'), '社盲', '社會'), '観', '觀') as label
    from admission_stat t
    cross join lateral jsonb_array_elements(t.sieve) with ordinality as x(step, n)
    where t.pathway = 'tw_apply' and jsonb_typeof(t.sieve) = 'array' and t.sieve::text ~ '敷|數學a|數學b|數a|數b|社盲|観'
  ) labels
  group by id
) fixed
where s.id = fixed.id;

-- 2. The heading 學測科目組合 read as 經測科目組合: its multiplier was kept among the other conditions.
--    A lone 5 is read as "u".
update admission_requirement
set requirement = jsonb_set(
      jsonb_set(requirement, '{multipliers,學測科目組合}', to_jsonb(replace(requirement->'extra'->>'經測科目組合', 'u', '5'))),
      '{extra}', (requirement->'extra') - '經測科目組合')
where pathway = 'tw_apply'
  and requirement->'extra'->>'經測科目組合' ~ '^(u|[0-9]+([.][0-9]+)?)$'
  and jsonb_typeof(requirement->'multipliers') = 'object'
  and requirement->'multipliers'->>'學測科目組合' is null;

-- 3. Instruments: 琴 misread. The programme names were repaired when they were stored, the value was not.
update admission_requirement
set requirement = jsonb_set(requirement, '{extra,主修樂器}', to_jsonb(
      case requirement->'extra'->>'主修樂器'
        when '鋼季' then '鋼琴' when '小提季' then '小提琴' when '中提零' then '中提琴' when '大提季' then '大提琴'
        when '低音提季' then '低音提琴' when '豎<' then '豎琴' when '筝' then '箏'
      end))
where pathway = 'tw_apply'
  and requirement->'extra'->>'主修樂器' in ('鋼季', '小提季', '中提零', '大提季', '低音提季', '豎<', '筝');
