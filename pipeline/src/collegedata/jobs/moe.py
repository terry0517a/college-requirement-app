"""Weekly job: the Ministry of Education's open data on Taiwanese schools - where they are, what they charge."""
import csv
import io
import logging
import re
import time
from urllib.parse import urlsplit

import httpx

from collegedata.cac_http import USER_AGENT
from collegedata.jobs.uac import load_school_map
from collegedata.parsers.jctv import school_name
from collegedata.sources import ensure_source

DIRECTORY_URL = "https://stats.moe.gov.tw/files/opendata/u1_new.csv"
DIRECTORY_PAGE = "https://data.gov.tw/dataset/6091"
# The fee file moves to a new address every year; the open data portal says where it is now.
FEE_DATASETS = (24726, 25636)   # general universities, technical universities (one file for both)
DATASET_API = "https://data.gov.tw/api/v2/rest/dataset/{}"
DATASET_PAGE = "https://data.gov.tw/dataset/{}"
FEE_PREFIX = "日間學制學士班學雜費收費基準-"
YEARS = 3
MIN_SCHOOLS = 100
FEE_RANGE = (5_000, 200_000)    # per semester, in TWD

log = logging.getLogger(__name__)


class MoeDataError(Exception):
    pass


def _rows(data: bytes) -> list[dict[str, str]]:
    return [{(k or "").strip(): (v or "").strip() for k, v in r.items() if isinstance(v, str)}
            for r in csv.DictReader(io.StringIO(data.decode("utf-8-sig")))]


def parse_places(data: bytes) -> dict[str, str]:
    """School name -> city or county, from the newest year of the directory."""
    rows = [r for r in _rows(data) if r.get("學年度", "").isdigit()]
    if not rows:
        raise MoeDataError("the school directory is empty")
    newest = max(int(r["學年度"]) for r in rows)
    out = {}
    for r in rows:
        city = re.sub(r"^\[\d+\]", "", r.get("縣市名稱", ""))
        if int(r["學年度"]) == newest and re.fullmatch(r"\w{2}[市縣]", city):
            out[school_name(r["學校名稱"])] = city.replace("台", "臺")
    return out


def parse_fees(data: bytes) -> dict[tuple[str, int], dict[str, int]]:
    """(school name, ROC year) -> {kind of college: fee per semester for day-time bachelor students}."""
    out: dict[tuple[str, int], dict[str, int]] = {}
    for r in _rows(data):
        if not r.get("學年度", "").isdigit():
            continue
        fees = {}
        for column, value in r.items():
            if column.startswith(FEE_PREFIX):
                amount = int(value.replace(",", "") or 0) if re.fullmatch(r"[\d,]*", value) else 0
                if FEE_RANGE[0] <= amount <= FEE_RANGE[1]:
                    fees[column.removeprefix(FEE_PREFIX)] = amount
                elif amount:
                    log.warning("moe: implausible fee %s for %s %s; left out", value, r.get("學校名稱"), column)
        if fees:
            out[school_name(r["學校名稱"]), int(r["學年度"])] = fees
    return out


class MoeJob:
    name = "moe"

    def __init__(self, client: httpx.Client | None = None, pause: float = 2):
        self.client = client
        self.pause = pause
        self._asked = False

    def _get(self, client: httpx.Client, url: str) -> httpx.Response:
        if self._asked:
            time.sleep(self.pause)
        self._asked = True
        resp = client.get(url)
        resp.raise_for_status()
        return resp

    def _fee_file(self, client: httpx.Client, dataset: int) -> str:
        listing = self._get(client, DATASET_API.format(dataset)).json()
        for d in (listing.get("result") or {}).get("distribution") or []:
            url = d.get("resourceDownloadUrl") or ""
            host = urlsplit(url).hostname or ""
            if d.get("resourceFormat") == "CSV" and url.startswith("https://") and host.endswith(".moe.edu.tw"):
                return url
        raise MoeDataError(f"dataset {dataset} lists no CSV file of the ministry")

    def run(self, conn) -> int:
        client = self.client or httpx.Client(timeout=60, follow_redirects=True, headers={"User-Agent": USER_AGENT})
        source_id = ensure_source(conn, "moe")
        places = parse_places(self._get(client, DIRECTORY_URL).content)
        if len(places) < MIN_SCHOOLS:
            raise MoeDataError(f"only {len(places)} schools in the directory")
        fees: dict[tuple[str, int], tuple[int, dict[str, int]]] = {}
        for dataset in FEE_DATASETS:
            for key, value in parse_fees(self._get(client, self._fee_file(client, dataset)).content).items():
                fees[key] = (dataset, value)
        if len({school for school, _ in fees}) < MIN_SCHOOLS:
            raise MoeDataError(f"only {len({s for s, _ in fees})} schools in the fee table")
        return self._store(conn, places, fees, source_id)

    @staticmethod
    def _store(conn, places, fees, source_id: int) -> int:
        known = load_school_map()
        rows = conn.execute("select id, domain, name_zh from institution where country_code = 'TW' "
                            "and name_zh is not null").fetchall()
        n = 0
        for inst_id, domain, name in rows:
            # a school that was renamed can still be listed under its former name
            listed = next(((zh, en) for zh, (en, d) in known.items() if d == domain), None)
            if listed:   # the present name, and the English name that was checked (see jobs/hipo.py)
                conn.execute("update institution set name_zh = %s, name_en = %s where id = %s", (*listed, inst_id))
            names = list(dict.fromkeys([name, *(zh for zh, (_, d) in known.items() if d == domain)]))
            city = next((places[z] for z in names if z in places), None)
            if city:
                conn.execute("""update institution set city = %s, place_source_id = %s, place_source_url = %s,
                                       place_fetched_at = now() where id = %s""", (city, source_id, DIRECTORY_PAGE, inst_id))
                n += 1
            else:
                log.warning("moe: %s is not in the directory", name)
            years = sorted({y for z, y in fees if z in names}, reverse=True)[:YEARS]
            if not years:
                log.warning("moe: no fees for %s", name)
            conn.execute("delete from tuition_standard where institution_id = %s", (inst_id,))
            for year in years:
                dataset, by_college = next(fees[z, year] for z in names if (z, year) in fees)
                for college, amount in by_college.items():
                    conn.execute(
                        """insert into tuition_standard (institution_id, year, college, amount, source_id, source_url, fetched_at)
                           values (%s, %s, %s, %s, %s, %s, now())""",
                        (inst_id, year + 1911, college, amount, source_id, DATASET_PAGE.format(dataset)))
                    n += 1
        return n
