-- One-off: the sieve job now keeps the readable rows of a noisy image (see CLEAN_SKIP_RATIO).
-- Units that failed under the old all-or-nothing rule are attempted again on the next run.
delete from cac_fetch where job = 'cac_sieve' and status = 'failed';
