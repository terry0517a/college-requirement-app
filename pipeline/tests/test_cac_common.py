# tests/test_cac_common.py
from collegedata.jobs.cac_common import upsert_program
from collegedata.jobs.uac import _institution_id, load_school_map
from collegedata.sources import ensure_source


def _school(db, name="亞洲大學"):
    sid = ensure_source(db, "cac")
    return _institution_id(db, {}, name, load_school_map(), sid, "u"), sid


def _names(db, inst):
    return [n for (n,) in db.execute("select name_zh from program where institution_id = %s order by id", (inst,))]


def test_a_second_spelling_of_a_programme_reuses_its_row(db):
    inst, sid = _school(db)
    first = upsert_program(db, inst, "心理學系(工商與社會心理組)", sid, "u1")
    assert upsert_program(db, inst, "心理學系工商與社會心理組", sid, "u2") == first
    assert upsert_program(db, inst, "心理學系（工商與社會心理組）", sid, "u3") == first
    assert _names(db, inst) == ["心理學系(工商與社會心理組)"]      # the first spelling stays
    assert db.execute("select source_url from program where id = %s", (first,)).fetchone() == ("u3",)


def test_tai_and_dot_variants_are_one_programme(db):
    inst, sid = _school(db, "銘傳大學")
    first = upsert_program(db, inst, "資訊工程學系(APCS組・台北校區)", sid, "u")
    assert upsert_program(db, inst, "資訊工程學系(APCS組.臺北校區)", sid, "u") == first
    assert len(_names(db, inst)) == 1


def test_different_programmes_get_their_own_rows(db):
    inst, sid = _school(db)
    ids = {upsert_program(db, inst, n, sid, "u") for n in
           ("電機工程學系甲組", "電機工程學系乙組", "醫學系", "醫學系(公費生)", "音樂學系", "音樂學系(箏)")}
    assert len(ids) == 6


def test_the_exact_name_wins_when_two_rows_share_a_key(db):
    # the state before the tidy job has merged a duplicate
    inst, sid = _school(db)
    a = upsert_program(db, inst, "護理學系(國際護理組)", sid, "u")
    b = db.execute("""insert into program (institution_id, name_zh, source_id, source_url, fetched_at)
                      values (%s, '護理學系國際護理組', %s, 'u', now()) returning id""", (inst, sid)).fetchone()[0]
    assert upsert_program(db, inst, "護理學系國際護理組", sid, "u") == b
    assert upsert_program(db, inst, "護理學系(國際護理組)", sid, "u") == a


def test_the_same_name_at_another_school_is_another_programme(db):
    one, sid = _school(db, "亞洲大學")
    two, _ = _school(db, "銘傳大學")
    assert upsert_program(db, one, "資訊工程學系", sid, "u") != upsert_program(db, two, "資訊工程學系", sid, "u")


RULES = {"cac_code": "001582", "quota": 57, "thresholds": {"英文": "頂標"}, "multipliers": {"數學A": "2.5"},
         "stage2": {"stage1_pct": 20}, "sources": {"rules_page": "page"}}
IMAGE = {"cac_code": "001582", "quota": 51, "thresholds": {"英文": "均標"}, "multipliers": {"數學A": "25"},
         "group": "第二類組", "extra": {"note": "x"}, "sources": {"sieve_image": "img"}}


def _stored(db, pid, year=2027):
    return db.execute("select requirement from admission_requirement where program_id = %s and year = %s",
                      (pid, year)).fetchone()[0]


def _programme(db):
    inst, sid = _school(db)
    return upsert_program(db, inst, "資訊工程學系", sid, "u"), sid


def test_an_image_read_later_never_replaces_what_the_rules_page_states(db):
    from collegedata.jobs.cac_common import merge_requirement
    pid, sid = _programme(db)
    merge_requirement(db, pid, 2027, RULES, sid, "page")
    merge_requirement(db, pid, 2027, IMAGE, sid, "img")
    req = _stored(db, pid)
    assert req["quota"] == 57 and req["thresholds"] == {"英文": "頂標"} and req["multipliers"] == {"數學A": "2.5"}
    assert req["stage2"] == {"stage1_pct": 20}
    assert req["group"] == "第二類組" and req["extra"] == {"note": "x"}        # what only the image has is added
    assert req["sources"] == {"rules_page": "page", "sieve_image": "img"}


def test_the_rules_page_replaces_what_an_earlier_image_reading_said(db):
    from collegedata.jobs.cac_common import merge_requirement
    pid, sid = _programme(db)
    merge_requirement(db, pid, 2027, IMAGE, sid, "img")
    merge_requirement(db, pid, 2027, RULES, sid, "page")
    req = _stored(db, pid)
    assert req["quota"] == 57 and req["thresholds"] == {"英文": "頂標"} and req["group"] == "第二類組"
    assert req["sources"] == {"rules_page": "page", "sieve_image": "img"}


def test_a_clean_second_reading_of_an_image_clears_the_partly_read_mark(db):
    from collegedata.jobs.cac_common import merge_requirement
    pid, sid = _programme(db)
    merge_requirement(db, pid, 2026, {**IMAGE, "sieve_partial": True}, sid, "img")
    assert _stored(db, pid, 2026)["sieve_partial"] is True
    merge_requirement(db, pid, 2026, RULES, sid, "page")            # a rules page says nothing about the image
    assert _stored(db, pid, 2026)["sieve_partial"] is True
    merge_requirement(db, pid, 2026, IMAGE, sid, "img")
    assert "sieve_partial" not in _stored(db, pid, 2026)
