import json, pathlib, re, httpx
from collegedata.jobs.hipo import HipoJob, upsert_institutions
from collegedata.sources import ensure_source
from collegedata.runner import run_job

FIX = json.loads(pathlib.Path(__file__).with_name("fixtures").joinpath("hipo_sample.json").read_text())

def test_upsert_is_idempotent(db):
    sid = ensure_source(db, "hipo")
    assert upsert_institutions(db, FIX, sid, "http://x") == 3
    assert upsert_institutions(db, FIX, sid, "http://x") == 3
    assert db.execute("select count(*) from institution").fetchone()[0] == 3

def test_country_and_domain_mapping(db):
    sid = ensure_source(db, "hipo")
    upsert_institutions(db, FIX, sid, "http://x")
    row = db.execute("select country_code, name_en, domain, web_url from institution where domain='ntu.edu.tw'").fetchone()
    assert row == ("TW", "National Taiwan University", "ntu.edu.tw", "http://www.ntu.edu.tw/")

def test_job_reads_the_list_over_https_and_keeps_supported_countries(db, httpx_mock):
    # one file with every country, served by GitHub over https (the API host only speaks plain http)
    from collegedata.jobs.hipo import HIPO_URL
    assert HIPO_URL.startswith("https://raw.githubusercontent.com/Hipo/university-domains-list/")
    other = {"alpha_two_code": "JP", "name": "Somewhere University", "domains": ["somewhere.ac.jp"], "web_pages": ["https://www.somewhere.ac.jp/"]}
    httpx_mock.add_response(url=HIPO_URL, json=FIX + [other])
    assert run_job(HipoJob(client=httpx.Client()), db).rows_written == 3
    assert db.execute("select count(*) from institution where country_code not in ('TW', 'US')").fetchone() == (0,)
    assert db.execute("select distinct source_url from institution").fetchall() == [(HIPO_URL,)]

def test_a_list_that_is_not_a_list_fails_the_job(db, httpx_mock):
    from collegedata.jobs.hipo import HIPO_URL
    httpx_mock.add_response(url=HIPO_URL, json={"message": "Not Found"}, is_reusable=True)
    assert run_job(HipoJob(client=httpx.Client()), db).status == "failed"

def test_does_not_overwrite_rows_owned_by_other_sources(db):
    hipo = ensure_source(db, "hipo"); sc = ensure_source(db, "scorecard")
    upsert_institutions(db, FIX, hipo, "http://x")
    db.execute("update institution set name_en='Stanford University', source_id=%s, scorecard_id=243744 where domain='stanford.edu'", (sc,))
    assert upsert_institutions(db, FIX, hipo, "http://y") == 3
    row = db.execute("select name_en, source_id, source_url from institution where domain='stanford.edu'").fetchone()
    assert row == ("Stanford University", sc, "http://x")
    assert db.execute("select source_url from institution where domain='ntu.edu.tw'").fetchone()[0] == "http://y"

def test_drops_non_http_web_urls(db):
    # the list is edited by many hands: only http(s) links are kept
    sid = ensure_source(db, "hipo")
    recs = [
        {"alpha_two_code": "TW", "name": "Evil U", "domains": ["evil.edu.tw"], "web_pages": ["javascript:alert(1)"]},
        {"alpha_two_code": "TW", "name": "Data U", "domains": ["data.edu.tw"], "web_pages": ["  DATA:text/html,x"]},
        {"alpha_two_code": "TW", "name": "Good U", "domains": ["good.edu.tw"], "web_pages": ["HTTPS://good.edu.tw/"]},
    ]
    assert upsert_institutions(db, recs, sid, "http://x") == 3
    rows = dict(db.execute("select domain, web_url from institution").fetchall())
    assert rows == {"evil.edu.tw": None, "data.edu.tw": None, "good.edu.tw": "HTTPS://good.edu.tw/"}


def test_a_checked_english_name_is_not_overwritten(db):
    src = ensure_source(db, "hipo")
    rec = {"alpha_two_code": "TW", "name": "National Tsinghua University", "domains": ["nthu.edu.tw"], "web_pages": ["http://new.nthu.edu.tw/"]}
    upsert_institutions(db, [rec], src, "u")
    db.execute("update institution set name_zh = '國立清華大學', name_en = 'National Tsing Hua University' where domain = 'nthu.edu.tw'")
    upsert_institutions(db, [rec], src, "u")
    assert db.execute("select name_en, web_url from institution where domain = 'nthu.edu.tw'").fetchone() == \
        ("National Tsing Hua University", "http://new.nthu.edu.tw/")
