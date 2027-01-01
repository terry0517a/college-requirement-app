import json
import pathlib
import re

import httpx

from collegedata.jobs.hipo import upsert_institutions
from collegedata.jobs.openalex import OpenAlexJob, match_institutions, name_key
from collegedata.runner import run_job
from collegedata.sources import ensure_source

FIXDIR = pathlib.Path(__file__).with_name("fixtures")
NTU = json.loads((FIXDIR / "openalex_ntu.json").read_text())["results"][0] | {
    "homepage_url": "https://www.ntu.edu.tw/", "country_code": "TW", "display_name_alternatives": [],
    "geo": {"city": "Taipei", "region": None}}
URL_RE = re.compile(r"https://api\.openalex\.org/institutions\?.*")


def _rec(name, url, country="US", region=None, works=500, ident=None, alt=(), topics=3):
    return {"id": f"https://openalex.org/{ident or 'I' + name_key(name).replace(' ', '')}", "display_name": name,
            "display_name_alternatives": list(alt), "homepage_url": url, "country_code": country,
            "ror": "https://ror.org/x", "works_count": works, "geo": {"region": region},
            "topics": [{"id": f"https://openalex.org/T{n}", "display_name": f"Topic {n}", "count": 10 - n,
                        "field": {"display_name": "Medicine"}} for n in range(topics)]}


def _inst(ident, name, domain, country="US", region=None, web_url=None):
    return {"id": ident, "country": country, "name": name, "domain": domain, "web_url": web_url, "region": region}


def _add(db, name, domain, country="US", region=None, program=True):
    src = ensure_source(db, "hipo")
    upsert_institutions(db, [{"alpha_two_code": country, "name": name, "domains": [domain],
                              "web_pages": [f"https://www.{domain.split('#')[0]}/"]}], src, "http://x")
    iid = db.execute("select id from institution where domain = %s", (domain,)).fetchone()[0]
    db.execute("update institution set region = %s where id = %s", (region, iid))
    if program:
        db.execute("""insert into program (institution_id, code, name_en, source_id, source_url, fetched_at)
                      values (%s, 'all', 'All', %s, 'http://x', now())""", (iid, src))
    return iid


def _page(*records, count=None):
    return {"meta": {"count": len(records) if count is None else count}, "results": list(records)}


def _job():
    return OpenAlexJob(client=httpx.Client(), api_key="", pause=0)


# --- which school is which -------------------------------------------------------------------

def test_matches_by_name_and_website():
    ours = [_inst(1, "Princeton University", "princeton.edu")]
    recs = [_rec("Princeton University", "https://www.princeton.edu")]
    assert match_institutions(ours, recs)[1]["display_name"] == "Princeton University"


def test_campus_words_the_department_of_education_adds_do_not_matter():
    ours = [_inst(1, "Georgia Institute of Technology-Main Campus", "gatech.edu"),
            _inst(2, "University of Oklahoma-Norman Campus", "ou.edu"),
            _inst(3, "Kent State University at Kent", "kent.edu"),
            _inst(4, "Purdue University-Main Campus", "purdue.edu"),
            _inst(5, "Southern Arkansas University Main Campus", "saumag.edu")]
    recs = [_rec("Georgia Institute of Technology", "https://www.gatech.edu"),
            _rec("Georgia Tech Research Institute", "https://www.gtri.gatech.edu"),
            _rec("University of Oklahoma", "https://www.ou.edu"), _rec("University of Oklahoma - Tulsa", "https://www.ou.edu/tulsa"),
            _rec("Kent State University", "https://www.kent.edu"), _rec("Kent State University at Stark", "https://www.kent.edu/stark"),
            _rec("Southern Arkansas University", "https://web.saumag.edu"),
            _rec("Purdue University West Lafayette", "https://www.purdue.edu", works=90000),
            _rec("Purdue University System", "https://www.purdue.edu", works=120000),
            _rec("Purdue University in Indianapolis", "https://www.purdue.edu", works=300)]
    got = {k: v["display_name"] for k, v in match_institutions(ours, recs).items()}
    assert got == {1: "Georgia Institute of Technology", 2: "University of Oklahoma", 3: "Kent State University",
                   4: "Purdue University West Lafayette", 5: "Southern Arkansas University"}


def test_same_host_matches_when_the_names_differ():
    ours = [_inst(1, "Touro University", "touro.edu")]
    assert match_institutions(ours, [_rec("Touro College", "http://www.touro.edu/")])[1]["display_name"] == "Touro College"


def test_a_campus_is_not_given_the_research_of_another_school_on_the_same_domain():
    ours = [_inst(1, "Cal Poly Maritime Academy", "maritime.calpoly.edu", region="CA")]
    assert match_institutions(ours, [_rec("California Polytechnic State University", "https://www.calpoly.edu")]) == {}


def test_a_namesake_in_another_state_is_not_a_match():
    ours = [_inst(1, "Columbia College", "columbiasc.edu", region="SC")]
    recs = [_rec("Columbia College", "https://www.ccis.edu", region="Missouri")]
    assert match_institutions(ours, recs) == {}


def test_same_name_in_the_same_state_matches_a_school_that_moved_its_website():
    ours = [_inst(1, "Saint Vincent College", "stvincent.edu", region="PA")]
    recs = [_rec("St. Vincent College", "https://www.old-stvincent.org", region="Pennsylvania")]
    assert match_institutions(ours, recs)[1]["display_name"] == "St. Vincent College"


def test_taiwanese_schools_match_by_website_whatever_the_name():
    ours = [_inst(1, "Da-Yeh University", "dyu.edu.tw", "TW"), _inst(2, "National Yang Ming Chiao Tung University", "nycu.edu.tw", "TW"),
            _inst(3, "Chung Yuan Christian University", "cycu.edu.tw", "TW")]
    recs = [_rec("Dayeh University", "http://www.dyu.edu.tw/", "TW"),
            _rec("National Yang Ming Chiao Tung University", "https://www.nycu.edu.tw", "TW"),
            _rec("Disaster Prevention Research Center", "https://dpwe.nycu.edu.tw", "TW"),
            _rec("Chung Yuan Christian University", "http://eng.cycu.edu.tw/", "TW")]
    assert {k: v["display_name"] for k, v in match_institutions(ours, recs).items()} == {
        1: "Dayeh University", 2: "National Yang Ming Chiao Tung University", 3: "Chung Yuan Christian University"}


def test_one_record_is_never_given_to_two_schools():
    ours = [_inst(1, "Touro University Worldwide", "touro.edu#1"), _inst(2, "Touro University", "touro.edu")]
    got = match_institutions(ours, [_rec("Touro University", "http://www.touro.edu/")])
    assert list(got) == [2]


# --- the run ---------------------------------------------------------------------------------

def test_writes_top10_strengths_and_ids(db, httpx_mock):
    iid = _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    httpx_mock.add_response(url=URL_RE, json=_page(NTU))
    r = run_job(_job(), db)
    assert r.status == "success" and r.rows_written == 10
    assert db.execute("select openalex_id, ror_id, openalex_checked_at is not null from institution where id = %s",
                      (iid,)).fetchone() == (NTU["id"], NTU["ror"], True)
    rows = db.execute("select rank, works_count, source_url from strength order by rank").fetchall()
    assert [r[0] for r in rows] == list(range(1, 11))
    assert [r[1] for r in rows] == sorted((t["count"] for t in NTU["topics"]), reverse=True)[:10]
    assert {r[2] for r in rows} == {NTU["id"]}  # the school's own page, not the 2,300-row list


def test_reads_every_page_of_the_list_with_one_request_each(db, httpx_mock):
    a, b = _add(db, "Alpha University", "alpha.edu"), _add(db, "Beta University", "beta.edu")
    httpx_mock.add_response(url=re.compile(r".*[?&]page=1(&|$).*"), json=_page(_rec("Alpha University", "https://alpha.edu"), count=2))
    httpx_mock.add_response(url=re.compile(r".*[?&]page=2(&|$).*"), json=_page(_rec("Beta University", "https://beta.edu"), count=2))
    assert run_job(_job(), db).status == "success"
    assert len(httpx_mock.get_requests()) == 2
    assert {x[0] for x in db.execute("select distinct institution_id from strength").fetchall()} == {a, b}
    q = httpx_mock.get_requests()[0].url.params
    assert q["filter"] == "country_code:tw|us,type:education,works_count:>99" and "api_key" not in q


def test_a_key_is_sent_but_never_stored(db, httpx_mock):
    _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    httpx_mock.add_response(url=URL_RE, json=_page(NTU))
    assert run_job(OpenAlexJob(client=httpx.Client(), api_key="k1", pause=0), db).status == "success"
    assert httpx_mock.get_requests()[0].url.params["api_key"] == "k1"
    assert db.execute("select count(*) from strength where source_url like '%k1%'").fetchone()[0] == 0


def test_refresh_replaces_old_topics_and_moves_a_wrong_link(db, httpx_mock):
    wrong, right = _add(db, "Columbia College", "columbiasc.edu", region="SC"), _add(db, "Columbia College", "ccis.edu", region="MO")
    rec = _rec("Columbia College", "https://www.ccis.edu", region="Missouri")
    src = ensure_source(db, "openalex")
    db.execute("update institution set openalex_id = %s, ror_id = 'r' where id = %s", (rec["id"], wrong))
    db.execute("""insert into strength (institution_id, topic_id, topic_name, field_name, works_count, cited_by_count,
                  rank, source_id, source_url, fetched_at) values (%s, 'T', 'Bogus', 'Bogus', 1, 0, 1, %s, 'u', now())""", (wrong, src))
    httpx_mock.add_response(url=URL_RE, json=_page(rec))
    assert run_job(_job(), db).status == "success"
    assert db.execute("select openalex_id, ror_id from institution where id = %s", (wrong,)).fetchone() == (None, None)
    assert db.execute("select openalex_id from institution where id = %s", (right,)).fetchone()[0] == rec["id"]
    assert db.execute("select distinct institution_id, field_name from strength").fetchall() == [(right, "Medicine")]


def test_a_second_run_changes_nothing(db, httpx_mock):
    _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    httpx_mock.add_response(url=URL_RE, json=_page(NTU), is_reusable=True)
    assert run_job(_job(), db).rows_written == run_job(_job(), db).rows_written == 10
    assert db.execute("select count(*) from strength").fetchone()[0] == 10


def test_schools_without_programs_are_left_alone(db, httpx_mock):
    iid = _add(db, "National Taiwan University", "ntu.edu.tw", "TW", program=False)
    httpx_mock.add_response(url=URL_RE, json=_page(NTU))
    assert run_job(_job(), db).rows_written == 0
    assert db.execute("select openalex_checked_at from institution where id = %s", (iid,)).fetchone()[0] is None


def test_an_unfinished_list_changes_nothing_and_fails(db, httpx_mock):
    iid = _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    db.execute("update institution set openalex_id = 'https://openalex.org/Iold' where id = %s", (iid,))
    httpx_mock.add_response(url=re.compile(r".*[?&]page=1(&|$).*"), json=_page(NTU, count=2), is_reusable=True)
    httpx_mock.add_response(url=re.compile(r".*[?&]page=2(&|$).*"), status_code=429, is_reusable=True)
    r = run_job(_job(), db)
    assert r.status == "failed" and "429" in r.error
    assert db.execute("select openalex_id from institution where id = %s", (iid,)).fetchone()[0] == "https://openalex.org/Iold"


def test_a_key_never_shows_up_in_an_error(db, httpx_mock):
    _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    httpx_mock.add_response(url=URL_RE, status_code=500, is_reusable=True)
    r = run_job(OpenAlexJob(client=httpx.Client(), api_key="k1secret", pause=0), db)
    assert r.status == "failed" and "500" in r.error and "k1secret" not in r.error


def test_a_list_that_lost_most_of_its_schools_is_refused(db, httpx_mock):
    _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    for n in range(60):
        iid = _add(db, f"School {n}", f"s{n}.edu")
        db.execute("update institution set openalex_id = %s where id = %s", (f"https://openalex.org/I{n}", iid))
    httpx_mock.add_response(url=URL_RE, json=_page(NTU), is_reusable=True)
    r = run_job(_job(), db)
    assert r.status == "failed" and "matched only 1" in r.error
    assert db.execute("select count(openalex_id) from institution").fetchone()[0] == 60


def test_null_field_name_stored_as_unknown(db, httpx_mock):
    _add(db, "National Taiwan University", "ntu.edu.tw", "TW")
    rec = json.loads(json.dumps(NTU))
    rec["topics"][0]["field"] = None
    httpx_mock.add_response(url=URL_RE, json=_page(rec))
    assert run_job(_job(), db).status == "success"
    assert db.execute("select field_name from strength where rank = 1").fetchone()[0] == "Unknown"
