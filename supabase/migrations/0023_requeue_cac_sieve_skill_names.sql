-- One-off: one misread character in the name of a skills test (美術鑑賞, 彩繪技法, 體育百分等級) made the
-- reader leave out the row, or the whole art table. It puts such a name right now. The screening images
-- that had a skipped row are fetched once more by the next run of cac_sieve.
delete from cac_fetch where job = 'cac_sieve' and rows_skipped > 0;
