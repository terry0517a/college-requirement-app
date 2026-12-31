# tests/test_cac_sieve_job.py
import datetime, pathlib
from decimal import Decimal
import httpx
from collegedata.cac_http import CacFetcher
from collegedata.parsers.cac_sieve import SieveRow, SieveLevel, SieveParseResult
from collegedata.jobs.cac_sieve import CacSieveJob, target_years, parse_college_list, college_list_url, image_url
from collegedata.jobs.cac_common import Budget
from collegedata.jobs.cac_rules import query_url
from collegedata.runner import run_job

FIX = pathlib.Path(__file__).with_name("fixtures") / "cac"
LIST = (FIX / "115_collegeList.htm").read_text(encoding="utf-8")
TODAY = datetime.date(2026, 10, 29)

def _row(code, name, gender=None, quota=23, school="001"):
    return SieveRow(school, code, gender, name, quota, "一般校系",
                    {"國文": "前標", "英文": "均標", "數學A": None, "數學B": None, "社會": None, "自然": None, "英聽": None},
                    {"國文": Decimal("3"), "英文": None, "數學A": None, "數學B": None, "社會": None, "自然": None, "學測科目組合": None},
                    {}, [SieveLevel(1, "社會10", ["社會"], Decimal("10"))], True, [])

def fake_parse(png, school_code, ocr=None):
    if school_code == "001":
        return SieveParseResult([_row("001012", "中國文學系"), _row("001082", "戲劇學系", "男", 8), _row("001082", "戲劇學系", "女", 9)], 0, [], ["一般校系"])
    return SieveParseResult([_row(school_code + "012", "某學系", school=school_code)], 0, [], ["一般校系"])

def _clock():
    t = [0.0]
    def now(): return t[0]
    def sleep(s): t[0] += s
    return now, sleep

def _job(**kw):
    now, sleep = _clock()
    f = CacFetcher(httpx.Client(), min_interval=0, sleep=sleep, clock=now)
    return CacSieveJob(today=TODAY, parse=kw.pop("parse", fake_parse), fetcher=f, budget=Budget(max_schools=kw.pop("max_schools", 10), time_budget=datetime.timedelta(minutes=75), started=0.0, clock=now), **kw)

def _mock_year(httpx_mock, roc, html=LIST, pngs=("001",)):
    httpx_mock.add_response(url=college_list_url(roc), text=html, is_reusable=True)
    for c in pngs:
        httpx_mock.add_response(url=image_url(roc, c), content=b"png", is_reusable=True)

def test_target_years_roll_on_may_first():
    assert target_years(datetime.date(2027, 4, 30)) == [115, 114, 113]
    assert target_years(datetime.date(2027, 5, 1)) == [116, 115, 114]

def test_parse_college_list():
    lst = parse_college_list(LIST)
    assert len(lst) == 64 and lst[0] == ("001", "國立臺灣大學")

def test_writes_programs_requirement_and_sieve(db, httpx_mock):
    _mock_year(httpx_mock, 115, pngs=("001", "002"))
    for roc in (114, 113):
        _mock_year(httpx_mock, roc, pngs=())
    r = run_job(_job(max_schools=2), db)
    assert r.status == "success" and r.rows_written == 4
    rows = db.execute("""select p.name_zh, q.requirement, s.sieve, s.tiebreak, q.year, q.pathway, q.system_code
                         from admission_requirement q join program p on p.id = q.program_id
                         join admission_stat s on s.program_id = q.program_id and s.year = q.year and s.pathway = q.pathway
                         order by p.name_zh collate "C" """).fetchall()
    assert [x[0] for x in rows] == ["中國文學系", "戲劇學系(女)", "戲劇學系(男)", "某學系"]
    req = rows[0][1]
    assert req["cac_code"] == "001012" and req["quota"] == 23 and req["thresholds"]["國文"] == "前標"
    assert req["sources"]["sieve_image"] == image_url(115, "001")
    assert rows[0][2] == [{"order": 1, "label": "社會10", "subjects": ["社會"], "min_score": "10"}]
    assert rows[0][3] == "同級分超額篩選" and rows[0][4:] == (2026, "tw_apply", "tw_gsat")
    done = db.execute("select roc_year, school_code, status, rows_written from cac_fetch order by roc_year desc, school_code").fetchall()
    assert done == [(115, "001", "done", 3), (115, "002", "done", 1)]   # 額度 2 所，最新學年優先

def test_done_units_are_not_refetched(db, httpx_mock):
    _mock_year(httpx_mock, 115, pngs=("001", "002", "003", "004"))
    for roc in (114, 113):
        _mock_year(httpx_mock, roc, pngs=())
    run_job(_job(max_schools=2), db)
    n_before = len(httpx_mock.get_requests())
    run_job(_job(max_schools=2), db)
    image_requests = [q for q in httpx_mock.get_requests()[n_before:] if q.url.path.endswith(".png")]
    assert {q.url.path.split("/")[-1] for q in image_requests} == {"003.png", "004.png"}

def test_busy_stops_run_but_keeps_finished_schools(db, httpx_mock):
    httpx_mock.add_response(url=college_list_url(115), text=LIST)
    httpx_mock.add_response(url=image_url(115, "001"), content=b"png")
    httpx_mock.add_response(url=image_url(115, "002"), text="流量過大，請稍後再試。")
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404)
    r = run_job(_job(max_schools=5), db)
    assert r.status == "success"
    assert db.execute("select status from cac_fetch where school_code='001'").fetchone() == ("done",)
    assert db.execute("select count(*) from cac_fetch where school_code='002'").fetchone() == (0,)
    assert not any(q.url.path.endswith("003.png") for q in httpx_mock.get_requests())

def test_parse_failure_marks_unit_failed_and_continues(db, httpx_mock):
    def bad_parse(png, school_code, ocr=None):
        if school_code == "001": raise ValueError("no table")
        return fake_parse(png, school_code)
    _mock_year(httpx_mock, 115, pngs=("001", "002"))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404)
    r = run_job(_job(max_schools=2, parse=bad_parse), db)
    assert r.status == "success" and r.rows_written == 1
    assert db.execute("select status, error from cac_fetch where school_code='001'").fetchone()[0] == "failed"
    assert "ValueError" in db.execute("select error from cac_fetch where school_code='001'").fetchone()[0]

def test_all_units_failed_fails_job(db, httpx_mock):
    def bad_parse(png, school_code, ocr=None): raise ValueError("x")
    _mock_year(httpx_mock, 115, pngs=("001",))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    r = run_job(_job(max_schools=1, parse=bad_parse), db)
    assert r.status == "failed" and "all 1 units failed" in r.error

def test_newest_year_404_fails(db, httpx_mock):
    httpx_mock.add_response(url=college_list_url(115), status_code=404, is_reusable=True)
    r = run_job(_job(), db)
    assert r.status == "failed" and "404" in r.error

def _noisy(n_skipped, rows):
    def parse(png, school_code, ocr=None): return SieveParseResult(rows, n_skipped, ["skip"], ["一般校系"])
    return parse

def _one_school(httpx_mock, listing=None):
    """One school with a 115 image. listing: the HTML of CAC's own 115 programme list of the school,
    or None when CAC no longer publishes that year's system."""
    _mock_year(httpx_mock, 115, pngs=("001",))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    _no_listing(httpx_mock, *((115, 116, 117) if listing is None else (116, 117)))
    if listing is not None:
        _mock_listing(httpx_mock, 115, listing)

def _no_listing(httpx_mock, *rocs):
    for roc in rocs:
        httpx_mock.add_response(url=query_url(roc), status_code=404, is_reusable=True, is_optional=True)

def _mock_listing(httpx_mock, roc, listing):
    httpx_mock.add_response(url=query_url(roc), text='<a href="./system/ColQry_x/">q</a>')
    httpx_mock.add_response(url=f"https://www.cac.edu.tw/apply{roc}/system/ColQry_x/ShowGsd.php", method="POST", text=listing)

def _known_program(db, name, school="國立臺灣大學"):
    """A programme whose name came from a text source (a rules page), not from an image."""
    from collegedata.jobs.uac import load_school_map
    from collegedata.sources import ensure_source
    src = ensure_source(db, "cac")
    name_en, domain = load_school_map()[school]
    inst = db.execute("select id from institution where domain = %s", (domain,)).fetchone()
    inst = inst[0] if inst else db.execute(
        """insert into institution (country_code, name_en, name_zh, domain, source_id, source_url, fetched_at)
           values ('TW', %s, %s, %s, %s, 'u', now()) returning id""", (name_en, school, domain, src)).fetchone()[0]
    pid = db.execute("""insert into program (institution_id, name_zh, source_id, source_url, fetched_at)
                        values (%s, %s, %s, 'u', now()) returning id""", (inst, name, src)).fetchone()[0]
    db.execute("""insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
                  values (%s, 2027, 'tw_apply', 'tw_gsat', '{"sources": {"rules_page": "u"}}', %s, 'u', now())""", (pid, src))

def test_noisy_image_keeps_rows_of_known_programs_only(db, httpx_mock):
    # 1 of 4 rows unreadable (25%): above the clean-image limit, so only rows whose name
    # matches a programme known from a text source are written; a misread name adds nothing.
    _known_program(db, "中國文學系")
    _known_program(db, "戲劇學系(男)")
    rows = [_row("001012", "中國文學系"), _row("001082", "戲劇學系", "男", 8), _row("001092", "辣绿凯社彩凯社組")]
    _one_school(httpx_mock)
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and r.rows_written == 2
    got = db.execute("""select p.name_zh, q.requirement->>'sieve_partial' from admission_stat s join program p on p.id = s.program_id
                        join admission_requirement q on q.program_id = p.id and q.year = s.year
                        where s.year = 2026 order by p.name_zh collate "C" """).fetchall()
    assert got == [("中國文學系", "true"), ("戲劇學系(男)", "true")]
    assert db.execute("select count(*) from program where name_zh like '辣%'").fetchone() == (0,)
    assert db.execute("select status, rows_written, rows_skipped from cac_fetch").fetchone() == ("done", 2, 2)

def _written(db):
    return [n for (n,) in db.execute("""select p.name_zh from admission_stat s join program p on p.id = s.program_id
                                        where s.year = 2026 order by p.name_zh collate "C" """)]

def test_noisy_image_keeps_a_known_base_name_with_a_known_group_suffix(db, httpx_mock):
    # The base name is a known programme of this school and "(APCS組)" is a suffix some text source
    # already uses (here at another school), so only the combination is new: the row is kept.
    _known_program(db, "資訊工程學系")
    _known_program(db, "電機工程學系(APCS組)", school="國立政治大學")
    _one_school(httpx_mock)
    r = run_job(_job(max_schools=1, parse=_noisy(1, [_row("001012", "資訊工程學系（APCS組）")])), db)
    assert r.status == "success" and _written(db) == ["資訊工程學系(APCS組)"]
    assert db.execute("select count(*) from admission_requirement where requirement ? 'sieve_partial'").fetchone() == (1,)

def test_noisy_image_matches_the_base_of_a_known_suffixed_name(db, httpx_mock):
    _known_program(db, "資訊工程學系(APCS組)")
    _known_program(db, "物理學系(資安組)", school="國立政治大學")
    _one_school(httpx_mock)
    r = run_job(_job(max_schools=1, parse=_noisy(1, [_row("001012", "資訊工程學系(資安組)")])), db)
    assert r.status == "success" and _written(db) == ["資訊工程學系(資安組)"]

def test_noisy_image_drops_a_suffix_no_text_source_uses(db, httpx_mock):
    # "(公费生)" is a misreading of "(公費生)": the base matches, the suffix is unknown, so nothing is created.
    _known_program(db, "教育學系")
    _known_program(db, "物理學系(公費生)")
    _one_school(httpx_mock)
    rows = [_row("001012", "教育學系"), _row("001022", "教育學系(公费生)"), _row("001032", "教育學系(公費生)(亂碼)")]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["教育學系"]

def test_noisy_image_drops_a_suffixed_row_whose_base_is_unknown(db, httpx_mock):
    _known_program(db, "教育學系")
    _known_program(db, "物理學系(公費生)")
    _one_school(httpx_mock)
    rows = [_row("001012", "教育學系"), _row("001022", "敎肓學系(公費生)"), _row("001032", "教育學系甲組(公費生)")]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["教育學系"]

def test_noisy_image_base_must_belong_to_the_same_school(db, httpx_mock):
    _known_program(db, "教育學系")
    _known_program(db, "資訊工程學系(APCS組)", school="國立政治大學")
    _one_school(httpx_mock)
    rows = [_row("001012", "教育學系"), _row("001022", "資訊工程學系(APCS組)")]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["教育學系"]

def _listing(*names):
    return "".join(f"<tr><td><b>國立臺灣大學   <br>{n}     <font color=#FF0000>(00101{i})</font></b></td></tr>"
                   for i, n in enumerate(names))

def test_noisy_image_keeps_a_name_on_the_official_list_of_that_year(db, httpx_mock):
    # a group that existed that year only: no rules page knows it, CAC's own list of the year does
    _known_program(db, "中國文學系")
    rows = [_row("001012", "中國文學系"), _row("001022", "中國音樂學系作曲組"), _row("001032", "中國音樂學系作典組")]
    _one_school(httpx_mock, _listing("中國文學系", "中國音樂學系作曲組"))
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["中國文學系", "中國音樂學系作曲組"]

def test_official_list_name_is_written_as_the_list_spells_it(db, httpx_mock):
    # the image has a hyphen where the list has a full-width bracket and an en dash
    _known_program(db, "中國文學系")
    rows = [_row("001012", "中國文學系"), _row("001022", "中國音樂學系擦弦組(一)-胡琴")]
    _one_school(httpx_mock, _listing("中國文學系", "中國音樂學系擦弦組（一）–胡琴"))
    run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert _written(db) == ["中國文學系", "中國音樂學系擦弦組(一)–胡琴"]

def test_noisy_image_keeps_a_name_on_the_list_of_a_following_year(db, httpx_mock):
    # CAC has taken the image's own year offline; the next year's list still names the programme
    _known_program(db, "中國文學系")
    rows = [_row("001012", "中國文學系"), _row("001022", "中國音樂學系作曲組")]
    _mock_year(httpx_mock, 115, pngs=("001",))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    _no_listing(httpx_mock, 115, 117)
    _mock_listing(httpx_mock, 116, _listing("中國音樂學系作曲組"))
    run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert _written(db) == ["中國文學系", "中國音樂學系作曲組"]

def test_noisy_image_is_judged_without_the_list_when_it_cannot_be_read(db, httpx_mock):
    _known_program(db, "中國文學系")
    rows = [_row("001012", "中國文學系"), _row("001022", "中國音樂學系作曲組")]
    _mock_year(httpx_mock, 115, pngs=("001",))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    httpx_mock.add_exception(httpx.ConnectError("down"), url=query_url(115))
    _no_listing(httpx_mock, 116, 117)
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["中國文學系"]

def test_noisy_image_drops_rows_sharing_one_name(db, httpx_mock):
    # Several rows read with the same name (the part that tells them apart was lost) would
    # overwrite one another under a single programme, so none of them is written.
    _known_program(db, "音樂學系")
    _known_program(db, "美術學系(A組)")
    _one_school(httpx_mock)
    rows = [_row("001012", "美術學系(A組)"), _row("001022", "音樂學系(A組)", quota=3), _row("001032", "音樂學系(A組)", quota=5),
            _row("001042", "音樂學系", quota=1), _row("001052", "音樂學系", quota=2)]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["美術學系(A組)"]
    assert db.execute("select status, rows_written, rows_skipped from cac_fetch").fetchone() == ("done", 1, 5)

def _major(code, major, quota, name="音樂學系"):
    r = _row(code, name, quota=quota)
    r.extra = {"主修樂器": major}
    return r

def test_known_misreadings_of_a_major_are_repaired(db, httpx_mock):
    _one_school(httpx_mock)
    rows = [_major("001532", "鋼季", 19), _major("001532", "豎<", 1), _major("001532", "聲樂", 8)]
    r = run_job(_job(max_schools=1, parse=_noisy(0, rows)), db)
    assert r.status == "success" and _written(db) == ["音樂學系(聲樂)", "音樂學系(豎琴)", "音樂學系(鋼琴)"]
    # ... and the page shows the repaired word too, not only the name
    shown = db.execute("select requirement->'extra'->>'主修樂器' from admission_requirement").fetchall()
    assert sorted(v for (v,) in shown) == sorted(["鋼琴", "豎琴", "聲樂"])

def _quotas(db):
    return db.execute("""select p.name_zh, (q.requirement->>'quota')::int from admission_requirement q
                         join program p on p.id = q.program_id where q.year = 2026 order by p.name_zh collate "C" """).fetchall()

def test_rows_of_one_programme_split_by_major_become_separate_programmes(db, httpx_mock):
    # A music department is one row per instrument, all with the same code and name; the
    # instrument column tells them apart, so it becomes part of the programme name.
    _one_school(httpx_mock)
    rows = [_major("001532", "鋼琴", 19), _major("001532", "聲樂", 8), _major("001532", "單簧管(豎笛)", 1)]
    r = run_job(_job(max_schools=1, parse=_noisy(0, rows)), db)
    assert r.status == "success" and r.rows_written == 3
    assert _quotas(db) == [("音樂學系(單簧管/豎笛)", 1), ("音樂學系(聲樂)", 8), ("音樂學系(鋼琴)", 19)]

def test_clean_image_rows_sharing_one_name_are_not_written(db, httpx_mock):
    _one_school(httpx_mock)
    rows = [_row(f"0010{i}2", f"第{i}學系") for i in range(40)] + [_row("001992", "音樂學系", quota=1), _row("001992", "音樂學系", quota=2)]
    r = run_job(_job(max_schools=1, parse=_noisy(0, rows)), db)
    assert r.status == "success" and r.rows_written == 40
    assert db.execute("select count(*) from program where name_zh = '音樂學系'").fetchone() == (0,)
    assert db.execute("select status, rows_written, rows_skipped from cac_fetch").fetchone() == ("done", 40, 2)

def test_noisy_image_keeps_a_known_major_of_a_known_programme(db, httpx_mock):
    # 鋼深 is a misreading: it is not an instrument the job knows, so it creates nothing.
    _known_program(db, "音樂學系")
    _one_school(httpx_mock)
    rows = [_major("001532", "鋼琴", 19), _major("001532", "鋼深", 8), _major("001542", "鋼琴", 3, name="音藥學系")]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["音樂學系(鋼琴)"]

def test_clean_image_is_not_marked_partial_and_may_add_programs(db, httpx_mock):
    _one_school(httpx_mock)
    rows = [_row(f"0010{i}2", f"第{i}學系") for i in range(20)]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)  # 1 of 21 skipped: under 5%
    assert r.status == "success" and r.rows_written == 20
    assert db.execute("select count(*) from admission_requirement where requirement ? 'sieve_partial'").fetchone() == (0,)

def test_noisy_image_with_no_known_program_fails_unit(db, httpx_mock):
    _one_school(httpx_mock)
    r = run_job(_job(max_schools=1, parse=_noisy(1, [_row("001012", "中國文學系")])), db)
    assert r.status == "failed"
    assert db.execute("select count(*) from admission_stat").fetchone() == (0,)

def test_mostly_unreadable_image_fails_unit(db, httpx_mock):
    _known_program(db, "中國文學系")
    _one_school(httpx_mock)
    r = run_job(_job(max_schools=1, parse=_noisy(3, [_row("001012", "中國文學系")])), db)  # 3 of 4 skipped
    assert r.status == "failed"
    assert db.execute("select count(*) from admission_stat").fetchone() == (0,)

def test_rerun_merges_requirement_keeping_other_sources(db, httpx_mock):
    from collegedata.jobs.cac_common import merge_requirement
    _mock_year(httpx_mock, 115, pngs=("001",))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    run_job(_job(max_schools=1), db)
    pid, sid = db.execute("select p.id, p.source_id from program p where name_zh='中國文學系'").fetchone()
    merge_requirement(db, pid, 2026, {"stage2": {"stage1_pct": 20}, "sources": {"rules_page": "http://r"}}, sid, "http://r")
    req = db.execute("select requirement from admission_requirement where program_id=%s", (pid,)).fetchone()[0]
    assert req["stage2"] == {"stage1_pct": 20} and req["quota"] == 23
    assert req["sources"] == {"sieve_image": image_url(115, "001"), "rules_page": "http://r"}

def test_registered_in_runner():
    from collegedata.runner import REGISTRY
    assert "cac_sieve" in REGISTRY


def test_budget_from_env_treats_empty_as_unset(monkeypatch):
    monkeypatch.setenv("CAC_MAX_SCHOOLS", "")
    monkeypatch.setenv("CAC_TIME_BUDGET_MINUTES", "")
    b = Budget.from_env(clock=lambda: 5.0)
    assert b.max_schools == 10 and b.time_budget == datetime.timedelta(minutes=75) and b.started == 5.0
    monkeypatch.setenv("CAC_MAX_SCHOOLS", "3")
    assert Budget.from_env().max_schools == 3


def test_budget_exhausted_by_count_or_time():
    b = Budget(2, datetime.timedelta(minutes=1), 0.0)
    assert not b.exhausted(1, lambda: 59.0)
    assert b.exhausted(2, lambda: 0.0)
    assert b.exhausted(0, lambda: 60.0)


def _list_html(*codes):
    return "".join(f'<a href="report/{c}.htm">({c})國立臺灣大學</a>' for c in codes)


def test_failed_unit_does_not_poison_institution_cache(db, httpx_mock):
    calls = []
    def flaky(png, school_code, ocr=None):
        calls.append(school_code)
        if len(calls) == 1:
            bad = _row("001012", "中國文學系")
            bad.extra = {"x": object()}   # not JSON serialisable: fails after institution/program were written
            return SieveParseResult([bad], 0, [], ["一般校系"])
        return fake_parse(png, school_code)
    httpx_mock.add_response(url=college_list_url(115), text=_list_html("001"))
    httpx_mock.add_response(url=college_list_url(114), text=_list_html("001"))
    httpx_mock.add_response(url=college_list_url(113), status_code=404)
    for roc in (115, 114):
        httpx_mock.add_response(url=image_url(roc, "001"), content=b"png")
    r = run_job(_job(max_schools=5, parse=flaky), db)
    assert r.status == "success" and r.rows_written == 3
    got = db.execute("select roc_year, status from cac_fetch order by roc_year desc").fetchall()
    assert got == [(115, "failed"), (114, "done")]


def test_busy_before_any_success_fails_job(db, httpx_mock):
    httpx_mock.add_response(url=college_list_url(115), status_code=503, is_reusable=True)
    r = run_job(_job(), db)
    assert r.status == "failed" and "BusyError" in r.error


def test_busy_on_first_unit_fails_job(db, httpx_mock):
    httpx_mock.add_response(url=college_list_url(115), text=LIST, is_reusable=True)
    httpx_mock.add_response(url=image_url(115, "001"), status_code=503, is_reusable=True)
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404)
    r = run_job(_job(), db)
    assert r.status == "failed" and "BusyError" in r.error


def test_failed_unit_records_rows_skipped(db, httpx_mock):
    def skippy(png, school_code, ocr=None):
        if school_code != "001": return fake_parse(png, school_code)
        return SieveParseResult([_row("001012", "中國文學系")], 1, [], ["一般校系"])
    _mock_year(httpx_mock, 115, pngs=("001", "002"))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    _no_listing(httpx_mock, 115, 116, 117)
    run_job(_job(max_schools=2, parse=skippy), db)
    assert db.execute("select status, rows_written, rows_skipped from cac_fetch where school_code='001'").fetchone() == ("failed", 0, 1)


def test_zero_rows_parsed_is_failed_not_done(db, httpx_mock):
    def empty(png, school_code, ocr=None):
        if school_code != "001": return fake_parse(png, school_code)
        return SieveParseResult([], 0, [], [])
    _mock_year(httpx_mock, 115, pngs=("001", "002"))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    r = run_job(_job(max_schools=2, parse=empty), db)
    assert r.status == "success"
    assert db.execute("select status, error from cac_fetch where school_code='001'").fetchone() == ("failed", "UnitQualityError: no rows parsed")


def test_literal_urls_for_115():
    assert college_list_url(115) == "https://www.cac.edu.tw/cacportal/apply_his_report/115/115_sieve_standard/collegeList.htm"
    assert image_url(115, "001") == "https://www.cac.edu.tw/cacportal/apply_his_report/115/115_sieve_standard/report/pict/001.png"


def test_gender_suffix_applied_once_by_job(db, httpx_mock):
    # rows exactly as the real parser emits them: unsuffixed name, gender in its own field
    def real_shaped(png, school_code, ocr=None):
        return SieveParseResult([_row("001082", "戲劇學系", "男", 8), _row("001082", "戲劇學系", "女", 9)], 0, [], ["一般校系"])
    _mock_year(httpx_mock, 115, pngs=("001",))
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)
    r = run_job(_job(max_schools=1, parse=real_shaped), db)
    assert r.status == "success" and r.rows_written == 2
    names = [x[0] for x in db.execute("select name_zh from program order by name_zh").fetchall()]
    assert names == ["戲劇學系(女)", "戲劇學系(男)"]


def _mock_older_404(httpx_mock):
    for roc in (114, 113): httpx_mock.add_response(url=college_list_url(roc), status_code=404, is_reusable=True)


def test_unknown_school_in_list_fails_before_any_download(db, httpx_mock):
    httpx_mock.add_response(url=college_list_url(115), text=_list_html("001") + '<a href="report/999.htm">(999)不存在大學</a>')
    r = run_job(_job(), db)
    assert r.status == "failed" and "UnknownSchoolError" in r.error and "不存在大學" in r.error
    assert not any(q.url.path.endswith(".png") for q in httpx_mock.get_requests())


def test_empty_college_list_fails_job(db, httpx_mock):
    httpx_mock.add_response(url=college_list_url(115), text="<html>改版了</html>")
    r = run_job(_job(), db)
    assert r.status == "failed" and "ValueError" in r.error and "no schools" in r.error


def test_budget_built_once_per_job_instance(db, httpx_mock, monkeypatch):
    calls = []
    real = Budget.from_env
    monkeypatch.setattr(Budget, "from_env", classmethod(lambda cls, clock=None: calls.append(1) or real()))
    httpx_mock.add_response(url=college_list_url(115), status_code=404, is_reusable=True)
    now, sleep = _clock()
    job = CacSieveJob(today=TODAY, parse=fake_parse, fetcher=CacFetcher(httpx.Client(), min_interval=0, sleep=sleep, clock=now))
    run_job(job, db)
    first = job.budget
    run_job(job, db)
    assert len(calls) == 1 and job.budget is first


def _attempts(db, code="001", roc=115):
    return db.execute("select status, attempts from cac_fetch where job='cac_sieve' and roc_year=%s and school_code=%s",
                      (roc, code)).fetchone()


def test_attempts_count_every_outcome(db, httpx_mock):
    outcomes = iter([ValueError("x"), ValueError("y"), None])
    def flaky(png, school_code, ocr=None):
        e = next(outcomes)
        if e: raise e
        return fake_parse(png, school_code)
    httpx_mock.add_response(url=college_list_url(115), text=_list_html("001"), is_reusable=True)
    httpx_mock.add_response(url=image_url(115, "001"), content=b"png", is_reusable=True)
    _mock_older_404(httpx_mock)
    for expected in [("failed", 1), ("failed", 2), ("done", 3)]:
        run_job(_job(parse=flaky), db)
        assert _attempts(db) == expected


def _seed(db, code, status, attempts, roc=115):
    db.execute("""insert into cac_fetch (job, roc_year, school_code, url, status, attempts, fetched_at)
                  values ('cac_sieve', %s, %s, 'u', %s, %s, now())""", (roc, code, status, attempts))


def test_exhausted_unit_is_not_retried(db, httpx_mock):
    from collegedata.jobs.cac_common import exhausted_units
    _seed(db, "001", "failed", 3)
    _seed(db, "002", "failed", 2)
    assert exhausted_units(db, "cac_sieve", 115) == {"001"}
    httpx_mock.add_response(url=college_list_url(115), text=_list_html("001", "002"))
    httpx_mock.add_response(url=image_url(115, "002"), content=b"png")
    _mock_older_404(httpx_mock)
    r = run_job(_job(), db)
    assert r.status == "success"
    assert [q.url.path.split("/")[-1] for q in httpx_mock.get_requests() if q.url.path.endswith(".png")] == ["002.png"]
    assert _attempts(db, "001") == ("failed", 3)


def test_never_attempted_units_before_failed_ones(db, httpx_mock):
    _seed(db, "001", "failed", 1)
    _seed(db, "003", "failed", 1, roc=114)
    httpx_mock.add_response(url=college_list_url(115), text=_list_html("001", "002"))
    httpx_mock.add_response(url=college_list_url(114), text=_list_html("003", "004"))
    httpx_mock.add_response(url=college_list_url(113), status_code=404)
    for roc, c in ((115, "001"), (115, "002"), (114, "003"), (114, "004")):
        httpx_mock.add_response(url=image_url(roc, c), content=b"png")
    run_job(_job(max_schools=4), db)
    order = [str(q.url).split("/apply_his_report/")[1][:3] + "/" + q.url.path.split("/")[-1]
             for q in httpx_mock.get_requests() if q.url.path.endswith(".png")]
    assert order == ["115/002.png", "114/004.png", "115/001.png", "114/003.png"]


def test_time_budget_is_clamped_to_90_minutes(monkeypatch, caplog):
    monkeypatch.setenv("CAC_TIME_BUDGET_MINUTES", "100")
    b = Budget.from_env()
    assert b.time_budget == datetime.timedelta(minutes=90)
    assert "clamped" in caplog.text
    monkeypatch.setenv("CAC_TIME_BUDGET_MINUTES", "60")
    assert Budget.from_env().time_budget == datetime.timedelta(minutes=60)


def _filler(n=19):
    return [_row(f"0019{i:02d}", f"第{i}學系") for i in range(n)]

def _codes(db, year=2026):
    return dict(db.execute("""select p.name_zh, q.requirement->>'cac_code' from admission_requirement q
                              join program p on p.id = q.program_id where q.year = %s""", (year,)).fetchall())

def test_a_name_one_character_off_is_written_to_the_programme_a_text_source_knows(db, httpx_mock):
    # 土不 is in no vouched name; 土木工程學系 is this school's programme: the row is that programme's
    _known_program(db, "土木工程學系")
    _one_school(httpx_mock)
    r = run_job(_job(max_schools=1, parse=_noisy(0, [_row("001322", "土不工程學系")] + _filler())), db)
    assert r.status == "success" and r.rows_written == 20
    assert _codes(db)["土木工程學系"] == "001322"
    assert db.execute("select count(*) from program where name_zh = '土不工程學系'").fetchone() == (0,)

def test_noisy_image_keeps_a_row_one_character_off_a_known_programme(db, httpx_mock):
    _known_program(db, "中國文學系")
    _known_program(db, "土木工程學系")
    _one_school(httpx_mock)
    rows = [_row("001012", "中國文學系"), _row("001322", "土不工程學系"), _row("001092", "辣绿凯社彩凯社組")]
    r = run_job(_job(max_schools=1, parse=_noisy(1, rows)), db)
    assert r.status == "success" and _written(db) == ["中國文學系", "土木工程學系"]

def test_a_misread_twin_never_takes_the_row_of_the_name_read_right(db, httpx_mock):
    # the image holds both: the one read right keeps its programme, the twin stays what it was read as
    _known_program(db, "土木工程學系")
    _one_school(httpx_mock)
    rows = [_row("001322", "土木工程學系"), _row("001332", "土不工程學系")] + _filler(18)
    r = run_job(_job(max_schools=1, parse=_noisy(0, rows)), db)
    assert r.rows_written == 20
    assert _codes(db)["土木工程學系"] == "001322" and _codes(db)["土不工程學系"] == "001332"

def test_a_real_department_one_character_from_another_is_written_as_read(db, httpx_mock):
    _known_program(db, "地質學系")
    _known_program(db, "物理學系")
    _known_program(db, "地理環境資源學系", school="國立政治大學")
    _one_school(httpx_mock)
    run_job(_job(max_schools=1, parse=_noisy(0, [_row("001112", "地理學系")] + _filler())), db)
    assert _codes(db)["地理學系"] == "001112" and "地質學系" not in _codes(db)

def test_a_misread_department_name_keeps_each_major_apart(db, httpx_mock):
    _known_program(db, "音樂學系")
    _one_school(httpx_mock)
    rows = [_major("001532", "鋼琴", 19, name="音藥學系"), _major("001532", "聲樂", 8, name="音藥學系")] + _filler(18)
    run_job(_job(max_schools=1, parse=_noisy(0, rows)), db)
    assert {"音樂學系(鋼琴)", "音樂學系(聲樂)"} <= set(_codes(db))

def test_a_name_spelled_with_other_brackets_goes_to_the_stored_programme(db, httpx_mock):
    _known_program(db, "資訊工程學系(APCS組)")
    _one_school(httpx_mock)
    run_job(_job(max_schools=1, parse=_noisy(0, [_row("001012", "資訊工程學系APCS組")] + _filler())), db)
    assert _codes(db)["資訊工程學系(APCS組)"] == "001012"
    assert db.execute("select count(*) from program where name_zh like '資訊工程學系%'").fetchone() == (1,)
