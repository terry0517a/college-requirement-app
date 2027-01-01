import datetime
import pathlib

import pytest

from collegedata.jobs.cac_common import Budget
from collegedata.jobs.cac_star import CacStarJob, parse_codes, pdf_url, target_years
from collegedata.parsers.cac_star import StarFormatError, _row, _value, parse_star_pdf
from collegedata.runner import run_job

FIX = pathlib.Path(__file__).with_name("fixtures") / "cac"
NIU = (FIX / "star_one2seven_150.pdf").read_bytes()   # 國立宜蘭大學, ROC 115
CMU = (FIX / "star_eight_012.pdf").read_bytes()       # 中國醫藥大學, ROC 115


def test_reads_both_rounds_of_a_programme():
    code, school, rows = parse_star_pdf(NIU)
    assert (code, school) == ("150", "國立宜蘭大學")
    first = rows[0]
    assert (first.code, first.name, first.quota, first.admitted) == ("15001", "外國語文學系", 18, 18)
    assert first.thresholds == {"英文": {"standard": "均標", "level": 8}}
    assert [(r["round"], r["admitted"]) for r in first.rounds] == [(1, 4), (2, 14)]
    assert first.rounds[0]["criteria"][:2] == [{"item": "在校學業", "value": "34%"}, {"item": "學測英文", "value": None}]
    assert first.rounds[1]["criteria"][0]["value"] == "42%"


def test_reserved_extra_places_are_not_a_programme():
    _, _, rows = parse_star_pdf(NIU)
    assert len({r.code for r in rows}) == len(rows) == 15
    assert not any("外加" in r.name for r in rows)


def test_medical_departments_list_who_passed_the_screening():
    code, school, rows = parse_star_pdf(CMU)
    assert (code, school) == ("012", "中國醫藥大學")
    medicine = rows[1]
    assert (medicine.name, medicine.quota, medicine.admitted) == ("醫學系", 16, 21)
    assert medicine.thresholds["英聽"] == {"standard": "A級"}
    assert [c["value"] for c in medicine.rounds[0]["criteria"][:3]] == ["7%", "56", None]
    assert len(medicine.rounds) == 1


CELLS = ["00237", "體育與運動科學系", "3", "3", "國文\n英文\n數學A\n數學B\n社會\n自然\n英聽",
         "後標\n後標\n--\n--\n後標\n後標\n--", "9級分\n5級分\n--\n--\n8級分\n7級分", "體育(百\n分等級)", "均標", "50分",
         "在校學業\n術科體育", "3", "1%\n97.55", "--", "--\n--"]


def test_a_skills_test_with_a_wrapped_name_is_one_test():
    row = _row(CELLS)
    assert row.skills == {"體育(百分等級)": {"standard": "均標", "points": "50分"}}
    assert row.rounds == [{"round": 1, "admitted": 3, "criteria": [{"item": "在校學業", "value": "1%"},
                                                                   {"item": "術科體育", "value": "97.55"}]}]


def test_several_skills_tests_keep_their_own_standard():
    row = _row([*CELLS[:7], "素描\n彩繪技法\n美術鑑賞", "前標\n--\n頂標", "75分\n--\n84分", *CELLS[10:]])
    assert row.skills == {"素描": {"standard": "前標", "points": "75分"}, "美術鑑賞": {"standard": "頂標", "points": "84分"}}


def test_a_cutoff_that_decided_equal_scores_is_marked():
    assert _value("＊12") == ("12", True) and _value("4%") == ("4%", False) and _value(None) == (None, False)


@pytest.mark.parametrize("change", [{5: "頂尖\n後標\n--\n--\n後標\n後標\n--"}, {12: "1%"}, {12: "1%\n約五十"}])
def test_an_unexpected_table_is_an_error_not_a_guess(change):
    with pytest.raises(StarFormatError):
        _row([change.get(i, c) for i, c in enumerate(CELLS)])


def test_years_follow_the_march_announcement():
    assert target_years(datetime.date(2027, 1, 1)) == [115, 114, 113]
    assert target_years(datetime.date(2027, 4, 1)) == [116, 115, 114]


class _Resp:
    def __init__(self, text, status=200):
        self.text, self.status_code = text, status

    def raise_for_status(self):
        assert self.status_code == 200


class _Fetcher:
    """The lists name `codes`; every file is the given PDF."""

    def __init__(self, files, older=404):
        self.files, self.older, self.asked = files, older, []

    def get(self, url):
        self.asked.append(url)
        if "/115/" not in url:
            return _Resp("", self.older)
        group = "eight" if "/eight/" in url else "one2seven"
        codes = [c for c, g in self.files if g == group]
        return _Resp("".join(f'<a href="./{c}/115Standard_{c}.pdf">x</a>' for c in codes))

    def download(self, url):
        self.asked.append(url)
        return next(data for (c, g), data in self.files.items() if pdf_url(115, g, c) == url)


@pytest.fixture
def few_schools(monkeypatch):
    monkeypatch.setattr("collegedata.jobs.cac_star.MIN_SCHOOLS", {"one2seven": 1, "eight": 1})


def _job(fetcher):
    from datetime import timedelta
    return CacStarJob(fetcher=fetcher, today=datetime.date(2027, 1, 1), budget=Budget(99, timedelta(minutes=5), 0, clock=lambda: 0))


def test_stores_results_once_and_does_not_fetch_a_school_again(db, few_schools):
    files = {("150", "one2seven"): NIU, ("012", "eight"): CMU}
    r = run_job(_job(_Fetcher(files)), db)
    assert r.status == "success" and r.rows_written == 17
    got = db.execute("""select a.admitted_count, a.detail->>'counts', a.detail->>'quota', a.min_score, a.source_url
                        from admission_stat a join program p on p.id = a.program_id join institution i on i.id = p.institution_id
                        where a.pathway = 'tw_star' and a.year = 2026 and p.name_zh = '醫學系'""").fetchone()
    assert got == (21, "screened", "16", None, pdf_url(115, "eight", "012"))
    again = _Fetcher(files)
    assert run_job(_job(again), db).status == "success"
    assert not any(u.endswith(".pdf") for u in again.asked)


def test_a_file_about_another_school_is_refused(db, few_schools):
    r = run_job(_job(_Fetcher({("151", "one2seven"): NIU, ("012", "eight"): CMU})), db)
    assert r.status == "success" and r.rows_written == 2
    assert db.execute("select status, error from cac_fetch where school_code = '151'").fetchone()[0] == "failed"


def test_a_short_list_of_schools_fails_the_job(db):
    r = run_job(_job(_Fetcher({("150", "one2seven"): NIU, ("012", "eight"): CMU})), db)
    assert r.status == "failed" and "only 1 schools" in r.error


def test_codes_are_read_from_the_list():
    assert parse_codes('<a href="./001/115Standard_001.pdf"></a><a href="./002/115Standard_002.pdf"></a>'
                       '<a href="./001/115Standard_001.pdf"></a>', 115) == ["001", "002"]
