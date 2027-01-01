import httpx

from collegedata.jobs import moe
from collegedata.jobs.hipo import upsert_institutions
from collegedata.jobs.moe import DATASET_API, DATASET_PAGE, DIRECTORY_URL, MoeJob, parse_fees, parse_places
from collegedata.runner import run_job
from collegedata.sources import ensure_source

PLACES = """\ufeff學年度,代碼,學校名稱,公/私立,縣市名稱,地址,電話,網址,體系別
114,0002,國立清華大學,公立,[18]新竹縣,x,x,http://www.nthu.edu.tw,[1]一般
115,0002,國立清華大學,公立,[18]新竹市,x,x,http://www.nthu.edu.tw,[1]一般
115,1085,馬偕學校財團法人馬偕醫學大學,私立,[01]新北市,x,x,http://www.mmc.edu.tw,[1]一般
"""
P = "日間學制學士班學雜費收費基準-"
FEES = f"""\ufeff學年度,設立別,學校類別,學校統計處代碼,學校名稱,{P}醫學系,{P}工學院,{P}文法學院,日間學制副學士學雜費收費基準(五專後2年、二專)-護理類
113,公立,一般大學,0002,國立清華大學,0,"27,000","24,000",0
114,公立,一般大學,0002,國立清華大學,"71,159","28,630","24,370","9,999"
113,私立,一般大學,1195,馬偕學校財團法人馬偕醫學院,"59,317",0,0,0
114,私立,一般大學,9999,某大學,1,0,0,0
"""
CSV_URL = "https://udb.moe.edu.tw/download/fees.csv"


def test_the_newest_year_says_where_a_school_is():
    assert parse_places(PLACES.encode()) == {"國立清華大學": "新竹市", "馬偕醫學大學": "新北市"}


def test_fees_are_per_kind_of_college_and_only_for_bachelor_students():
    fees = parse_fees(FEES.encode())
    assert fees["國立清華大學", 114] == {"醫學系": 71159, "工學院": 28630, "文法學院": 24370}
    assert ("某大學", 114) not in fees   # 1 dollar is not a fee


def _listing(url):
    return {"result": {"distribution": [{"resourceFormat": "CSV", "resourceDownloadUrl": url}]}}


def _seed(db):
    src = ensure_source(db, "hipo")
    upsert_institutions(db, [{"alpha_two_code": "TW", "name": n, "domains": [d], "web_pages": []} for n, d in
                             (("National Tsinghua University", "nthu.edu.tw"), ("Mackay Medical College", "mmc.edu.tw"))], src, "u")
    db.execute("update institution set name_zh = '國立清華大學' where domain = 'nthu.edu.tw'")
    db.execute("update institution set name_zh = '馬偕醫學院' where domain = 'mmc.edu.tw'")


def _run(db, httpx_mock, monkeypatch, url=CSV_URL):
    monkeypatch.setattr(moe, "MIN_SCHOOLS", 2)
    httpx_mock.add_response(url=DIRECTORY_URL, text=PLACES, is_reusable=True)
    for d in moe.FEE_DATASETS:
        httpx_mock.add_response(url=DATASET_API.format(d), json=_listing(url), is_reusable=True, is_optional=True)
    httpx_mock.add_response(url=CSV_URL, text=FEES, is_reusable=True, is_optional=True)
    return run_job(MoeJob(client=httpx.Client(), pause=0), db)


def test_stores_places_fees_and_checked_names(db, httpx_mock, monkeypatch):
    _seed(db)
    assert _run(db, httpx_mock, monkeypatch).status == "success"
    assert db.execute("select name_zh, name_en, city, place_source_url from institution where domain = 'nthu.edu.tw'").fetchone() == \
        ("國立清華大學", "National Tsing Hua University", "新竹市", "https://data.gov.tw/dataset/6091")
    assert db.execute("select name_zh, name_en, city from institution where domain = 'mmc.edu.tw'").fetchone() == \
        ("馬偕醫學大學", "MacKay Medical University", "新北市")
    rows = db.execute("""select i.domain, t.year, t.college, t.amount, t.currency, t.source_url from tuition_standard t
                         join institution i on i.id = t.institution_id order by 1, 2, 4""").fetchall()
    assert rows[0] == ("mmc.edu.tw", 2024, "醫學系", 59317, "TWD", DATASET_PAGE.format(25636))  # listed under its former name
    assert [r[1:4] for r in rows[1:]] == [(2024, "文法學院", 24000), (2024, "工學院", 27000), (2025, "文法學院", 24370),
                                          (2025, "工學院", 28630), (2025, "醫學系", 71159)]


def test_a_file_offered_from_elsewhere_is_not_fetched(db, httpx_mock, monkeypatch):
    _seed(db)
    r = _run(db, httpx_mock, monkeypatch, url="https://example.com/fees.csv")
    assert r.status == "failed" and "no CSV file of the ministry" in r.error
