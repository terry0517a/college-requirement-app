-- The screening job now also consults CAC's programme lists of the two following years (the
-- image's own year is offline for 113 and 114) and repairs more misread characters in names.
-- Re-queue the noisy school-years once more. Rows already written stay: a rerun only updates them.
delete from cac_fetch
where job = 'cac_sieve' and status = 'done'
  and rows_skipped > 0.05 * (rows_written + rows_skipped);
