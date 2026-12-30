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
