-- One-off: the rules parser now keeps the screening lines on several subjects taken together
-- (e.g. 國英數A自 ×3), which earlier runs dropped. Every school's ROC 116 pages are fetched again
-- on the following runs of cac_rules.
delete from cac_fetch
where job = 'cac_rules' and roc_year = 116;
