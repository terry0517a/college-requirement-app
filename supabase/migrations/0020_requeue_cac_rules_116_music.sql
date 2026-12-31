-- One-off: the rules pages of 18 music departments carry a second table (instrument, places,
-- multiplier) that the parser did not know, so those pages were skipped. It reads them now. The
-- schools that had a skipped page are fetched again on the next run of cac_rules.
delete from cac_fetch
where job = 'cac_rules' and roc_year = 116 and rows_skipped > 0;
