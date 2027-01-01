import datetime
import io
import pathlib
import re
import zipfile
from xml.sax.saxutils import escape

import httpx
import pytest

from collegedata.jobs import jctv
from collegedata.jobs.jctv import JctvJob, newest_year, rules_page, rules_url, screens_url
from collegedata.parsers.jctv import JctvFormatError, parse_rules, parse_screens, school_name
from collegedata.parsers.xlsx import read_sheet
from collegedata.runner import run_job

SCREENS = (pathlib.Path(__file__).with_name("fixtures") / "jctv" / "screens_115.pdf").read_bytes()
HEADER = ["學校\n代碼", "學校", "志願\n代碼", "系（組）、學程名稱", "性別要求", "招生名額", "預計複試人數", "第二階段複試費",
          "國文權重", "英文權重", "數學A\n權重", "數學B\n權重", "社會權重", "自然權重",
          "同分參酌順序1評分項目", "同分參酌順序1評分項目之占總成績比例", "同分參酌順序2評分項目", "同分參酌順序2評分項目之占總成績比例",
          "同分參酌順序3評分項目", "同分參酌順序3評分項目之占總成績比例"]
MSE = ["101", "國立臺灣科技大學", "101001", "材料科學與工程系", "未要求", "46", "276", "800", "---", "1.00", "1.00", "---", "---", "1.00",
       "學科能力測驗加權平均成績", "70", "英文學科能力測驗成績", "--", "學習歷程備審資料審查", "30"]
CIVIL = ["101", "國立臺灣科技大學", "101002", "營建工程系", "限女生", "20", "100", "800", "1.00", "2.00", "2.00", "---", "---", "2.00",
         "學科能力測驗加權平均成績", "70", "學習歷程備審資料審查", "30", "", ""]


def _xlsx(rows):
    """A minimal workbook: the first cell shared, the rest inline."""
    def cell(r, c, v):
        ref = f"{chr(65 + c)}{r}"
        return f'<c r="{ref}" t="s"><v>0</v></c>' if (r, c) == (1, 0) else \
            f'<c r="{ref}" t="inlineStr"><is><t>{escape(v)}</t></is></c>' if v else f'<c r="{ref}"/>'
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    body = "".join(f'<row r="{r}">{"".join(cell(r, c, v) for c, v in enumerate(row))}</row>' for r, row in enumerate(rows, 1))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/sharedStrings.xml", f"<sst {ns}><si><t>{rows[0][0]}</t><rPh><t>hint</t></rPh></si></sst>")
        z.writestr("xl/worksheets/sheet1.xml", f"<worksheet {ns}><sheetData>{body}</sheetData></worksheet>")
    return buf.getvalue()


RULES = _xlsx([HEADER, MSE, CIVIL])


def test_sheet_rows_are_keyed_by_header_without_line_breaks():
    row = read_sheet(RULES)[0]
    assert row["學校代碼"] == "101" and row["數學A權重"] == "1.00" and read_sheet(RULES)[1]["同分參酌順序3評分項目"] == ""


def test_rules_hold_weights_places_and_second_stage():
    mse, civil = parse_rules(RULES)
    assert (mse.code, mse.school, mse.program) == ("101001", "國立臺灣科技大學", "材料科學與工程系")
    assert mse.requirement["weights"] == {"英文": 1.0, "數學A": 1.0, "自然": 1.0}
    assert (mse.requirement["quota"], mse.requirement["interviews"], mse.requirement["fee"]) == (46, 276, 800)
    assert mse.requirement["gsat_pct"] == 70 and mse.requirement["items"] == [{"name": "學習歷程備審資料審查", "pct": 30.0}]
    assert mse.requirement["tiebreak"] == ["學測加權平均", "英文學測級分", "學習歷程備審資料審查"]
    assert mse.requirement["gender"] is None and civil.requirement["gender"] == "限女生"


def test_a_sheet_without_the_weights_is_refused():
    with pytest.raises(JctvFormatError, match="數學A權重"):
        parse_rules(_xlsx([[h for h in HEADER if "數學A" not in h], MSE]))


def test_screening_results_are_read_from_every_page():
    rows = {r.code: r for r in parse_screens(SCREENS)}
    assert len(rows) == 593
    assert (rows["101001"].program, rows["101001"].min_score, rows["101001"].apcs_level) == ("材料科學與工程系", 84.44, None)
    assert (rows["101014"].min_score, rows["101014"].apcs_level, rows["101014"].apcs_score) == (86.67, 7.0, 75.9)
    assert rows["101016"].program == "不分系學士班(A組)"


def test_the_published_minimum_is_the_weighted_average_on_a_scale_of_100():
    civil = parse_rules(RULES)[1].requirement["weights"]
    minimum = next(r.min_score for r in parse_screens(SCREENS) if r.code == "101002")
    assert minimum == 74.29 and round(78 / (15 * sum(civil.values())) * 100, 2) == minimum


def test_the_legal_person_in_front_of_a_school_name_is_dropped():
    assert school_name("嘉藥學校財團法人嘉南藥理大學") == "嘉南藥理大學"


def test_rules_of_the_next_year_are_looked_for_from_december():
    assert newest_year(datetime.date(2026, 11, 30)) == 115
    assert newest_year(datetime.date(2026, 12, 15)) == newest_year(datetime.date(2027, 1, 1)) == 116


@pytest.fixture
def small(monkeypatch):
    monkeypatch.setattr(jctv, "MIN_PROGRAMS", 2)


def _run(db, httpx_mock, screens=SCREENS):
    httpx_mock.add_response(url=rules_url(116), content=RULES)
    httpx_mock.add_response(url=screens_url(116), status_code=404)
    httpx_mock.add_response(url=rules_url(115), content=RULES)
    httpx_mock.add_response(url=screens_url(115), content=screens)
    httpx_mock.add_response(url=rules_url(114), status_code=404)
    return run_job(JctvJob(client=httpx.Client(), today=datetime.date(2027, 1, 1), pause=0), db)


def test_stores_rules_and_minimums_with_the_weights_of_the_same_year(db, httpx_mock, small):
    r = _run(db, httpx_mock)
    assert r.status == "success" and r.rows_written == 6
    school = db.execute("select id, name_en, domain, control from institution where name_zh = '國立臺灣科技大學'").fetchone()
    assert school[1:] == ("National Taiwan University of Science and Technology", "ntust.edu.tw", "public")
    rows = db.execute("""select p.name_zh, a.year, a.min_score::float8, a.subjects, a.source_url from admission_stat a
                         join program p on p.id = a.program_id where a.pathway = 'tw_tech' order by p.name_zh desc""").fetchall()
    assert [(n, y, s) for n, y, s, _, _ in rows] == [("營建工程系", 2026, 74.29), ("材料科學與工程系", 2026, 84.44)]
    assert rows[0][3] == [{"subject": "國文", "weight": 1.0}, {"subject": "英文", "weight": 2.0},
                          {"subject": "數學A", "weight": 2.0}, {"subject": "自然", "weight": 2.0}]
    assert rows[0][4] == screens_url(115)
    assert db.execute("select array_agg(distinct year order by year), max(source_url) from admission_requirement "
                      "where pathway = 'tw_tech'").fetchone() == ([2026, 2027], rules_page(116))


def test_too_few_programmes_fail_the_job_and_store_nothing(db, httpx_mock):
    httpx_mock.add_response(url=re.compile(".*"), content=RULES, is_reusable=True)
    r = run_job(JctvJob(client=httpx.Client(), today=datetime.date(2027, 1, 1), pause=0), db)
    assert r.status == "failed" and "only 2 programmes" in r.error
    assert db.execute("select count(*) from admission_requirement").fetchone()[0] == 0


def test_a_school_that_is_not_in_the_list_stops_the_job(db, httpx_mock, small):
    unknown = _xlsx([HEADER, MSE, [*CIVIL[:1], "沒有這所大學", *CIVIL[2:]]])
    httpx_mock.add_response(url=rules_url(116), content=unknown, is_reusable=True)
    httpx_mock.add_response(url=screens_url(116), status_code=404, is_reusable=True)
    r = run_job(JctvJob(client=httpx.Client(), today=datetime.date(2027, 1, 1), pause=0), db)
    assert r.status == "failed" and "沒有這所大學" in r.error
