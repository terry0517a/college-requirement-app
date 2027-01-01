# tests/test_tw_tidy.py
import logging

from psycopg.types.json import Jsonb

from collegedata.fields import classify_tw_program
from collegedata.jobs.tw_tidy import TwTidyJob
from collegedata.jobs.uac import _institution_id, load_school_map
from collegedata.runner import run_job
from collegedata.sources import ensure_source

OLD, NEW = "2026-06-01+00", "2026-12-01+00"


def _school(db, name="國立臺灣大學"):
    return _institution_id(db, {}, name, load_school_map(), ensure_source(db, "cac"), "u")


def _prog(db, inst, name):
    return db.execute("""insert into program (institution_id, name_zh, source_id, source_url, fetched_at)
                         values (%s, %s, %s, 'u', now()) returning id""", (inst, name, ensure_source(db, "cac"))).fetchone()[0]


def _image(db, pid, year, code, at=OLD, level="均標", partial=False):
    """What the screening-image job writes: a requirement and a screening result."""
    sid = ensure_source(db, "cac")
    req = {"cac_code": code, "quota": 20, "thresholds": {"國文": level},
           "sources": {"sieve_image": f"img/{year}"}, **({"sieve_partial": True} if partial else {})}
    db.execute("""insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
                  values (%s, %s, 'tw_apply', 'tw_gsat', %s, %s, %s, %s)""", (pid, year, Jsonb(req), sid, f"img/{year}", at))
    db.execute("""insert into admission_stat (program_id, year, pathway, admitted_count, sieve, source_id, source_url, fetched_at)
                  values (%s, %s, 'tw_apply', NULL, %s, %s, %s, %s)""",
               (pid, year, Jsonb([{"order": 1, "label": level, "subjects": ["國文"], "min_score": "10"}]), sid, f"img/{year}", at))


def _rules(db, pid, year, code, at=OLD):
    """What the rules-page job writes: a requirement with the second stage."""
    sid = ensure_source(db, "cac")
    req = {"cac_code": code, "quota": 21, "thresholds": {"國文": "前標"}, "stage2": {"stage1_pct": 40},
           "sources": {"rules_page": f"page/{code}"}}
    db.execute("""insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
                  values (%s, %s, 'tw_apply', 'tw_gsat', %s, %s, %s, %s)""", (pid, year, Jsonb(req), sid, f"page/{code}", at))


def _dist(db, pid, year, score=400):
    """What the UAC job writes: a placement result."""
    db.execute("""insert into admission_stat (program_id, year, pathway, min_score, admitted_count, source_id, source_url, fetched_at)
                  values (%s, %s, 'tw_distribution', %s, 30, %s, 'pdf', now())""", (pid, year, score, ensure_source(db, "uac")))


def _names(db, inst):
    return [n for (n,) in db.execute("select name_zh from program where institution_id = %s order by name_zh collate \"C\"", (inst,))]


def _rows(db, pid):
    """(table, year, pathway) of everything stored for a programme."""
    q = db.execute("select 'req', year, pathway from admission_requirement where program_id = %s", (pid,)).fetchall()
    s = db.execute("select 'stat', year, pathway from admission_stat where program_id = %s", (pid,)).fetchall()
    return sorted(q + s)


def _tidy(db, **kw):
    return TwTidyJob(**kw).run(db)


def test_two_spellings_become_one_programme_named_as_the_rules_page_names_it(db):
    inst = _school(db, "亞洲大學")
    a = _prog(db, inst, "心理學系(心理師研修組)"); _dist(db, a, 2025)
    b = _prog(db, inst, "心理學系心理師研修組"); _image(db, b, 2026, "132012"); _rules(db, b, 2027, "132012")
    assert _tidy(db) == 1
    assert _names(db, inst) == ["心理學系心理師研修組"]
    assert _rows(db, b) == [("req", 2026, "tw_apply"), ("req", 2027, "tw_apply"),
                            ("stat", 2025, "tw_distribution"), ("stat", 2026, "tw_apply")]


def test_a_placement_spelling_beats_an_image_spelling(db):
    inst = _school(db, "逢甲大學")
    a = _prog(db, inst, "資訊工程學系APCS組"); _image(db, a, 2024, "040012")
    b = _prog(db, inst, "資訊工程學系(APCS組)"); _dist(db, b, 2026)
    _tidy(db)
    assert _names(db, inst) == ["資訊工程學系(APCS組)"]


def test_among_image_only_spellings_the_newest_year_names_the_programme(db):
    inst = _school(db, "逢甲大學")
    a = _prog(db, inst, "資訊工程學系資安組"); _image(db, a, 2024, "040022")
    b = _prog(db, inst, "資訊工程學系(資安組)"); _image(db, b, 2026, "040032")
    _tidy(db)
    assert _names(db, inst) == ["資訊工程學系(資安組)"] and len(_rows(db, b)) == 4


def test_a_stored_misreading_the_parser_now_repairs_is_renamed(db):
    inst = _school(db)
    a = _prog(db, inst, "國際體育運動事務學土學位學程"); _image(db, a, 2024, "001652")
    assert _tidy(db) == 1
    assert _names(db, inst) == ["國際體育運動事務學士學位學程"]
    assert db.execute("select field_code from program where id = %s", (a,)).fetchone() == (classify_tw_program("國際體育運動事務學士學位學程"),)


def test_a_name_that_is_repaired_and_then_joined_is_reported_once(db, caplog):
    inst = _school(db, "逢甲大學")
    ghost = _prog(db, inst, "澳洲昆土蘭大學商學雙學土學位學程"); _image(db, ghost, 2025, "040512")
    real = _prog(db, inst, "澳洲昆士蘭大學商學雙學士學位學程"); _rules(db, real, 2027, "040522")
    with caplog.at_level(logging.WARNING):
        assert _tidy(db) == 1
    assert _names(db, inst) == ["澳洲昆士蘭大學商學雙學士學位學程"] and "1 joined, 0 renamed" in caplog.text


def test_a_repaired_name_joins_the_programme_that_already_has_it(db):
    inst = _school(db, "國立臺北大學")
    ghost = _prog(db, inst, "曾計學系(飛鳶組)"); _image(db, ghost, 2025, "099112")
    real = _prog(db, inst, "會計學系(飛鳶組)"); _image(db, real, 2026, "099122"); _rules(db, real, 2027, "099122")
    _tidy(db)
    assert _names(db, inst) == ["會計學系(飛鳶組)"]
    assert ("stat", 2025, "tw_apply") in _rows(db, real)


def test_a_name_one_character_off_joins_the_vouched_programme(db):
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2024, "001322")
    real = _prog(db, inst, "土木工程學系"); _image(db, real, 2026, "001332"); _rules(db, real, 2027, "001332")
    assert _tidy(db) == 1
    assert _names(db, inst) == ["土木工程學系"]
    assert _rows(db, real) == [("req", 2024, "tw_apply"), ("req", 2026, "tw_apply"), ("req", 2027, "tw_apply"),
                               ("stat", 2024, "tw_apply"), ("stat", 2026, "tw_apply")]


def test_a_real_department_next_to_a_similar_one_stays(db):
    inst = _school(db, "中國文化大學")
    other = _school(db, "國立臺灣大學")
    _dist(db, _prog(db, other, "地理環境資源學系"), 2026)      # 地理 is an ordinary word somewhere
    _dist(db, _prog(db, other, "物理學系"), 2026)
    geo = _prog(db, inst, "地理學系"); _image(db, geo, 2026, "012112")
    _rules(db, _prog(db, inst, "地質學系"), 2027, "012122")
    assert _tidy(db) == 0
    assert _names(db, inst) == ["地理學系", "地質學系"]


def test_a_name_with_two_possible_originals_stays(db):
    inst = _school(db, "國立成功大學")
    _image(db, _prog(db, inst, "金計學系"), 2024, "004112")
    _dist(db, _prog(db, inst, "會計學系"), 2026)
    _dist(db, _prog(db, inst, "統計學系"), 2026)
    assert _tidy(db) == 0 and len(_names(db, inst)) == 3


def test_groups_of_one_department_are_never_joined(db):
    inst = _school(db)
    _image(db, _prog(db, inst, "音樂學系(長號)"), 2026, "001532")
    _image(db, _prog(db, inst, "音樂學系(小號)"), 2026, "001532")
    _rules(db, _prog(db, inst, "音樂學系"), 2027, "001532")
    _image(db, _prog(db, inst, "資訊管理學系C組"), 2024, "001712")
    _rules(db, _prog(db, inst, "資訊管理學系A組"), 2027, "001722")
    assert _tidy(db) == 0 and len(_names(db, inst)) == 5


def test_an_older_reading_of_the_same_row_gives_way_to_the_newer_one(db):
    # the image of one year was read twice; the first reading had the name wrong
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2024, "001322", at=OLD, level="底標")
    real = _prog(db, inst, "土木工程學系"); _image(db, real, 2024, "001322", at=NEW, level="前標"); _dist(db, real, 2026)
    assert _tidy(db) == 1
    assert _names(db, inst) == ["土木工程學系"]
    assert db.execute("select requirement->'thresholds'->>'國文' from admission_requirement where program_id = %s and year = 2024", (real,)).fetchone() == ("前標",)
    assert db.execute("select sieve->0->>'label' from admission_stat where program_id = %s and year = 2024 and pathway = 'tw_apply'", (real,)).fetchone() == ("前標",)


def test_a_newer_reading_under_the_wrong_name_replaces_the_older_one(db):
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2024, "001322", at=NEW, level="前標")
    real = _prog(db, inst, "土木工程學系"); _image(db, real, 2024, "001322", at=OLD, level="底標", partial=True); _dist(db, real, 2026)
    _tidy(db)
    req = db.execute("select requirement from admission_requirement where program_id = %s and year = 2024", (real,)).fetchone()[0]
    assert req["thresholds"]["國文"] == "前標" and "sieve_partial" not in req
    assert db.execute("select sieve->0->>'label' from admission_stat where program_id = %s and year = 2024 and pathway = 'tw_apply'", (real,)).fetchone() == ("前標",)


def test_the_rules_page_and_a_later_image_of_one_year_are_combined(db):
    inst = _school(db)
    real = _prog(db, inst, "土木工程學系"); _rules(db, real, 2027, "001322", at=OLD)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2027, "001322", at=NEW)
    _tidy(db)
    req = db.execute("select requirement from admission_requirement where program_id = %s and year = 2027", (real,)).fetchone()[0]
    # what the official page states is never replaced by what was read off an image
    assert req["stage2"] == {"stage1_pct": 40} and req["thresholds"]["國文"] == "前標" and req["quota"] == 21
    assert req["sources"] == {"rules_page": "page/001322", "sieve_image": "img/2027"}
    assert ("stat", 2027, "tw_apply") in _rows(db, real)


def test_two_rows_of_one_year_with_different_codes_are_two_programmes(db, caplog):
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2026, "001999")
    real = _prog(db, inst, "土木工程學系"); _image(db, real, 2026, "001322"); _rules(db, real, 2027, "001322")
    with caplog.at_level(logging.WARNING):
        assert _tidy(db) == 0
    assert _names(db, inst) == ["土不工程學系", "土木工程學系"]
    assert "001999" in caplog.text


def test_placement_results_of_one_year_under_both_spellings_block_the_merge(db):
    inst = _school(db, "亞洲大學")
    _dist(db, _prog(db, inst, "護理學系(國際護理組)"), 2025, 410)
    _dist(db, _prog(db, inst, "護理學系國際護理組"), 2025, 395)
    assert _tidy(db) == 0 and len(_names(db, inst)) == 2


def test_a_case_follows_its_programme(db):
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2024, "001322")
    real = _prog(db, inst, "土木工程學系"); _dist(db, real, 2026)
    db.execute("""insert into case_submission (institution_id, program_id, apply_year, channel, result, manage_token_hash, content_hash)
                  values (%s, %s, 2024, 'tw_apply', 'admitted', %s, %s)""", (inst, ghost, "a" * 64, "b" * 64))
    _tidy(db)
    assert db.execute("select program_id from case_submission").fetchone() == (real,)


def test_an_empty_programme_is_removed_unless_a_case_points_at_it(db):
    inst = _school(db)
    _prog(db, inst, "空的學系")
    kept = _prog(db, inst, "有案例的學系")
    db.execute("""insert into case_submission (institution_id, program_id, apply_year, channel, result, manage_token_hash, content_hash)
                  values (%s, %s, 2024, 'tw_apply', 'admitted', %s, %s)""", (inst, kept, "c" * 64, "d" * 64))
    us = db.execute("""insert into institution (country_code, name_en, domain, source_id, source_url, fetched_at)
                       values ('US', 'Some College', 'some.edu', %s, 'u', now()) returning id""", (ensure_source(db, "cac"),)).fetchone()[0]
    db.execute("""insert into program (institution_id, name_zh, name_en, source_id, source_url, fetched_at)
                  values (%s, NULL, 'Computer Science', %s, 'u', now())""", (us, ensure_source(db, "cac")))
    assert _tidy(db) == 1
    assert _names(db, inst) == ["有案例的學系"]
    assert db.execute("select count(*) from program where institution_id = %s", (us,)).fetchone() == (1,)


def test_a_dry_run_reports_and_changes_nothing(db, caplog):
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2024, "001322")
    real = _prog(db, inst, "土木工程學系"); _dist(db, real, 2026)
    with caplog.at_level(logging.WARNING):
        assert _tidy(db, dry_run=True) == 1
    assert _names(db, inst) == ["土不工程學系", "土木工程學系"]
    assert "土不工程學系" in caplog.text and "土木工程學系" in caplog.text and "dry run" in caplog.text


def test_dry_run_is_read_from_the_environment(db, monkeypatch):
    inst = _school(db)
    _prog(db, inst, "空的學系")
    monkeypatch.setenv("TW_TIDY_DRY_RUN", "true")
    assert TwTidyJob().run(db) == 1 and _names(db, inst) == ["空的學系"]
    monkeypatch.setenv("TW_TIDY_DRY_RUN", "")
    assert TwTidyJob().run(db) == 1 and _names(db, inst) == []


def test_a_second_run_finds_nothing_and_the_runner_accepts_it(db):
    inst = _school(db)
    ghost = _prog(db, inst, "土不工程學系"); _image(db, ghost, 2024, "001322")
    real = _prog(db, inst, "土木工程學系"); _dist(db, real, 2026)
    assert run_job(TwTidyJob(), db).rows_written == 1
    again = run_job(TwTidyJob(), db)
    assert again.status == "success" and again.rows_written == 0


def test_registered_in_runner():
    from collegedata.runner import REGISTRY
    assert isinstance(REGISTRY["tw_tidy"](), TwTidyJob)


def test_an_instrument_only_the_image_has_is_not_joined_with_a_similar_one(db):
    # All instruments of a department share one CAC code, so the code cannot tell them apart.
    inst = _school(db, "國立清華大學")
    flute = _prog(db, inst, "音樂學系(長笛)"); _image(db, flute, 2026, "011572"); _rules(db, flute, 2027, "011572")
    recorder = _prog(db, inst, "音樂學系(直笛)"); _image(db, recorder, 2026, "011572")
    assert _tidy(db) == 0
    assert _names(db, inst) == ["音樂學系(直笛)", "音樂學系(長笛)"]
    assert _rows(db, recorder) == [("req", 2026, "tw_apply"), ("stat", 2026, "tw_apply")]


def test_a_name_from_the_technical_universities_rules_is_not_a_misreading(db):
    """Next year's rules are out before any result: their names are text, however alike two of them are."""
    inst = _school(db, "國立臺灣科技大學")
    sid = ensure_source(db, "jctv")
    for name, year in (("設計系商業設計組", 2026), ("設計系工業設計組", 2027)):
        db.execute("""insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
                      values (%s, %s, 'tw_tech', 'tw_gsat', '{"code": "1"}', %s, 'u', now())""", (_prog(db, inst, name), year, sid))
    _dist(db, db.execute("select id from program where name_zh = '設計系商業設計組'").fetchone()[0], 2026)
    assert run_job(TwTidyJob(), db).rows_written == 0
    assert len(_names(db, inst)) == 2


def test_programmes_get_this_sites_english_name_and_keep_chinese_when_a_part_is_unknown(db):
    inst = _school(db)
    for name in ("資訊管理學系(甲組)", "向日葵聯合招生甲組"):
        _dist(db, _prog(db, inst, name), 2026)
    stale = _prog(db, inst, "地球科經粤系")
    _dist(db, stale, 2026)
    db.execute("update program set name_en = 'Department of Something' where id = %s", (stale,))
    run_job(TwTidyJob(), db)
    assert dict(db.execute("select name_zh, name_en from program where institution_id = %s", (inst,)).fetchall()) == {
        "資訊管理學系(甲組)": "Department of Information Management (Group A)",
        "向日葵聯合招生甲組": None, "地球科經粤系": None}
    # programmes of other countries keep the name their source gives
    us = db.execute("""insert into institution (name_en, country_code, domain, source_id, source_url, fetched_at)
                       values ('X University', 'US', 'x.edu', %s, 'u', now()) returning id""", (ensure_source(db, "hipo"),)).fetchone()[0]
    db.execute("""insert into program (institution_id, name_en, source_id, source_url, fetched_at)
                  values (%s, 'Biology', %s, 'u', now())""", (us, ensure_source(db, "hipo")))
    run_job(TwTidyJob(), db)
    assert db.execute("select name_en from program where institution_id = %s", (us,)).fetchone()[0] == "Biology"


def _star(db, pid, year):
    """What the star-recommendation job writes."""
    db.execute("""insert into admission_stat (program_id, year, pathway, admitted_count, source_id, source_url, fetched_at)
                  values (%s, %s, 'tw_star', 1, %s, 'pdf', now())""", (pid, year, ensure_source(db, "cac")))


def test_a_major_written_in_the_star_tables_brackets_is_the_same_programme(db):
    inst = _school(db, "國立臺灣藝術大學")
    a = _prog(db, inst, "音樂學系(單簧管/豎笛)"); _image(db, a, 2026, "056052"); _rules(db, a, 2027, "056052")
    b = _prog(db, inst, "音樂學系《單簧管(豎笛)》"); _star(db, b, 2024)
    c = _prog(db, inst, "音樂學系《擊樂》"); _star(db, c, 2024)   # the star table alone names it
    d = _prog(db, inst, "音樂學系(長笛)"); _image(db, d, 2026, "056052")
    e = _prog(db, inst, "音樂學系《長笛》"); _star(db, e, 2024)
    assert _tidy(db) == 3
    assert _names(db, inst) == ["音樂學系(單簧管/豎笛)", "音樂學系(擊樂)", "音樂學系(長笛)"]
    assert ("stat", 2024, "tw_star") in _rows(db, d)   # the page that was there first keeps its address
    assert ("stat", 2024, "tw_star") in _rows(db, a)
    assert _tidy(db) == 0
