-- One-off: an image that was read a second time, cleanly, left the "partly read" mark of the first
-- reading on its rows (the job now clears it). Where the last reading of a school's image was clean
-- (at most 5% of its rows unreadable, the job's own limit), the mark on that image's rows is stale.
update admission_requirement q
set requirement = q.requirement - 'sieve_partial'
from cac_fetch f
where q.pathway = 'tw_apply'
  and q.requirement ? 'sieve_partial'
  and f.job = 'cac_sieve' and f.status = 'done'
  and f.roc_year = q.year - 1911
  and f.school_code = left(q.requirement->>'cac_code', 3)
  and f.rows_skipped <= 0.05 * (f.rows_written + f.rows_skipped);
