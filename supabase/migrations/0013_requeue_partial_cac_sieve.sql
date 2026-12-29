-- The screening job now also accepts, for a noisy image, a programme name found on CAC's own
-- programme list of the same year, and repairs three known misreadings inside names.
-- Re-queue every school-year whose image was noisy so its dropped rows are read again.
-- Rows already written stay: a rerun only updates them.
delete from cac_fetch
where job = 'cac_sieve' and status = 'done'
  and rows_skipped > 0.05 * (rows_written + rows_skipped);
