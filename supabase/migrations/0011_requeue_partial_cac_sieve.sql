-- Screening images read as "noisy" (more than 5% of rows unreadable or not written) are fetched
-- again so the relaxed name rule can keep rows such as 「資訊工程學系(APCS組)」. Rows already
-- written stay as they are; the job only adds to them.
delete from cac_fetch
where job = 'cac_sieve' and status = 'done'
  and rows_skipped > 0.05 * (rows_written + rows_skipped);
