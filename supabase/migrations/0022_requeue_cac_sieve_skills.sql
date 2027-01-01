-- One-off: the screening images put art and PE departments in tables of two lines per programme, which
-- the reader skipped or split in two; it also took the English listening grade of some music tables for
-- a science standard, and read a quota of 11 as 1 or 111. It reads them now. The images that failed, that
-- had a skipped row or that gave such a quota are fetched once more by the next runs of cac_sieve.
delete from cac_fetch f
where f.job = 'cac_sieve'
  and (f.status = 'failed' or f.rows_skipped > 0
       or exists (select 1 from admission_requirement r
                  where r.pathway = 'tw_apply' and r.year = f.roc_year + 1911
                    and r.requirement->'sources' ? 'sieve_image'
                    and r.requirement->>'cac_code' like f.school_code || '%'
                    and (r.requirement->>'quota' = '111'
                         or (r.requirement->>'quota' = '1' and r.requirement->>'group' = '美術校系'))));
