# tests/test_migrations_data.py
"""The one-off data migrations, run again on rows made for the test."""
from pathlib import Path

from psycopg.types.json import Jsonb

from collegedata.jobs.cac_common import record_unit, upsert_program
from collegedata.jobs.uac import _institution_id, load_school_map
from collegedata.sources import ensure_source

MIGRATIONS = Path(__file__).resolve().parents[2] / "supabase" / "migrations"


def _sql(prefix: str) -> str:
    (path,) = MIGRATIONS.glob(f"{prefix}_*.sql")
    return path.read_text(encoding="utf-8")


def _marked(db, name, year, code, partial=True):
    sid = ensure_source(db, "cac")
    inst = _institution_id(db, {}, "國立臺灣大學", load_school_map(), sid, "u")
    pid = upsert_program(db, inst, name, sid, "u")
    req = {"cac_code": code, "sources": {"sieve_image": "img"}, **({"sieve_partial": True} if partial else {})}
    db.execute("""insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
                  values (%s, %s, 'tw_apply', 'tw_gsat', %s, %s, 'img', now())""", (pid, year, Jsonb(req), sid))
    return pid


def _still_marked(db):
    return sorted(n for (n,) in db.execute("""select p.name_zh from admission_requirement q join program p on p.id = q.program_id
                                              where q.requirement ? 'sieve_partial'"""))


def test_0016_clears_the_mark_only_where_the_last_reading_was_clean(db):
    _marked(db, "甲學系", 2026, "001012")    # 115/001 read again without a skipped row
    _marked(db, "乙學系", 2025, "001022")    # 114/001: 3 of 100 rows unreadable, still a clean image
    _marked(db, "丙學系", 2024, "001032")    # 113/001: 10 of 50 unreadable, the image is noisy
    _marked(db, "丁學系", 2026, "002012")    # 115/002 failed
    _marked(db, "戊學系", 2026, "003012")    # 115/003 never recorded
    record_unit(db, "cac_sieve", 115, "001", "u", "done", 60, 0, None)
    record_unit(db, "cac_sieve", 114, "001", "u", "done", 97, 3, None)
    record_unit(db, "cac_sieve", 113, "001", "u", "done", 40, 10, None)
    record_unit(db, "cac_sieve", 115, "002", "u", "failed", 0, 30, "x")
    record_unit(db, "cac_rules", 115, "003", "u", "done", 60, 0, None)       # another job's record says nothing
    db.execute(_sql("0016"))
    assert _still_marked(db) == ["丁學系", "丙學系", "戊學系"]


def test_0015_queues_every_school_of_the_116_rules_again_and_nothing_else(db):
    record_unit(db, "cac_rules", 116, "001", "u", "done", 73, 0, None)
    record_unit(db, "cac_rules", 116, "002", "u", "failed", 0, 0, "x")
    record_unit(db, "cac_rules", 115, "001", "u", "done", 73, 0, None)
    record_unit(db, "cac_sieve", 115, "001", "u", "done", 60, 0, None)
    db.execute(_sql("0015"))
    left = db.execute("select job, roc_year, school_code from cac_fetch order by 1, 2, 3").fetchall()
    assert left == [("cac_rules", 115, "001"), ("cac_sieve", 115, "001")]


def _step(order, label, subjects, score):
    return {"order": order, "label": label, "subjects": subjects, "min_score": score}


def test_0019_repairs_the_words_the_reader_got_wrong_and_nothing_else(db):
    sid = ensure_source(db, "cac")
    inst = _institution_id(db, {}, "國立臺灣大學", load_school_map(), sid, "u")

    def stat(name, steps, pathway="tw_apply"):
        pid = upsert_program(db, inst, name, sid, "u")
        db.execute("""insert into admission_stat (program_id, year, pathway, sieve, source_id, source_url, fetched_at)
                      values (%s, 2024, %s, %s, %s, 'img', now())""", (pid, pathway, Jsonb(steps) if steps is not None else None, sid))
        return pid

    def requirement(pid, req):
        db.execute("""insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
                      values (%s, 2024, 'tw_apply', 'tw_gsat', %s, %s, 'img', now())""", (pid, Jsonb(req), sid))

    wrong = {
        "甲": [_step(1, "(國文+英文+社盲)29", [], "29"), _step(2, "數學b8", [], "8"), _step(3, "自然9", ["自然"], "9")],
        "乙": [_step(1, "數b社23", [], "23"), _step(2, "(國文+社盲)21", [], "21")],
        "丙": [_step(1, "英數a24", [], "24"), _step(2, "英敷B社30", [], "30")],
        "丁": [_step(1, "(APCS観念題+APCS實作題)5", [], "5")],
    }
    fine = [_step(1, "英數A自33", ["英文", "數學A", "自然"], "33"), _step(2, "術科主修85", [], "85")]
    ids = {n: stat(n, s) for n, s in wrong.items()}
    ids["戊"] = stat("戊", fine)
    stat("己", None)
    requirement(ids["甲"], {"multipliers": {"國文": None}, "extra": {"經測科目組合": "3", "主修樂器": "鋼季"}, "quota": 7})
    requirement(ids["乙"], {"multipliers": {}, "extra": {"經測科目組合": "u"}})
    requirement(ids["丙"], {"multipliers": {"學測科目組合": "4"}, "extra": {"經測科目組合": "9"}})   # both read: left for a person
    requirement(ids["丁"], {"multipliers": {}, "extra": {"經測科目組合": "?"}})                    # not a number: left as it is
    requirement(ids["戊"], {"multipliers": {}, "extra": {"主修樂器": "長笛"}})

    def state():
        return (dict(db.execute("select p.name_zh, s.sieve from admission_stat s join program p on p.id = s.program_id").fetchall()),
                dict(db.execute("select p.name_zh, r.requirement from admission_requirement r join program p on p.id = r.program_id").fetchall()))

    db.execute(_sql("0019"))
    steps, reqs = state()
    assert steps["甲"] == [_step(1, "(國文+英文+社會)29", ["國文", "英文", "社會"], "29"), _step(2, "數學B8", ["數學B"], "8"), _step(3, "自然9", ["自然"], "9")]
    assert steps["乙"] == [_step(1, "數B社23", ["數學B", "社會"], "23"), _step(2, "(國文+社會)21", ["國文", "社會"], "21")]
    assert steps["丙"] == [_step(1, "英數A24", ["英文", "數學A"], "24"), _step(2, "英數B社30", ["英文", "數學B", "社會"], "30")]
    assert steps["丁"] == [_step(1, "(APCS觀念題+APCS實作題)5", [], "5")]
    assert steps["戊"] == fine and steps["己"] is None
    assert reqs["甲"] == {"multipliers": {"國文": None, "學測科目組合": "3"}, "extra": {"主修樂器": "鋼琴"}, "quota": 7}
    assert reqs["乙"] == {"multipliers": {"學測科目組合": "5"}, "extra": {}}   # a lone 5 is read as u
    assert reqs["丙"] == {"multipliers": {"學測科目組合": "4"}, "extra": {"經測科目組合": "9"}}
    assert reqs["丁"] == {"multipliers": {}, "extra": {"經測科目組合": "?"}}
    assert reqs["戊"] == {"multipliers": {}, "extra": {"主修樂器": "長笛"}}
    db.execute(_sql("0019"))   # applying it twice is harmless
    assert state() == (steps, reqs)


def test_0020_queues_only_the_schools_whose_116_rules_had_unread_pages(db):
    record_unit(db, "cac_rules", 116, "002", "u", "done", 73, 1, None)
    record_unit(db, "cac_rules", 116, "003", "u", "done", 60, 0, None)
    record_unit(db, "cac_rules", 115, "002", "u", "done", 73, 2, None)
    record_unit(db, "cac_sieve", 116, "002", "u", "done", 60, 3, None)
    db.execute(_sql("0020"))
    left = db.execute("select job, roc_year, school_code from cac_fetch order by 1, 2, 3").fetchall()
    assert left == [("cac_rules", 115, "002"), ("cac_rules", 116, "003"), ("cac_sieve", 116, "002")]
