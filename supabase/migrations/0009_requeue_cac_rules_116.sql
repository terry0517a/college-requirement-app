-- One-off: the rules parser now reads pages with APCS or skills-test columns.
-- Schools that had such pages skipped (or failed entirely) are fetched again on the next run.
delete from cac_fetch
where job = 'cac_rules' and roc_year = 116 and school_code in ('028', '150', '151', '153');
