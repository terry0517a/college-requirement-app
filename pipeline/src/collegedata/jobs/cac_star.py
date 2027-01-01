"""Weekly job: the star programme (繁星推薦) results, three newest years, from CAC's text PDFs."""
import datetime
import logging
import os
import re
import time
from datetime import timedelta

from psycopg.types.json import Jsonb

from collegedata.cac_http import CacFetcher, make_client
from collegedata.jobs.cac_common import BASE, Budget, UnitQualityError, finish, pending_units, run_units, upsert_program
from collegedata.jobs.uac import UnknownSchoolError, _institution_id, load_school_map
from collegedata.parsers.cac_star import StarRow, parse_star_pdf
from collegedata.sources import ensure_source
from collegedata.tw_names import plain_major

PATHWAY = "tw_star"
# Departments of group 8 (medicine, dentistry) hold interviews after the ranking, so their table
# says who passed the screening, not who was admitted.
GROUPS = {"one2seven": "admitted", "eight": "screened"}
MIN_SCHOOLS = {"one2seven": 40, "eight": 5}
DEFAULT_MAX_SCHOOLS = 80
DEFAULT_TIME_BUDGET_MINUTES = 60

log = logging.getLogger(__name__)


def target_years(today: datetime.date) -> list[int]:
    """Results come out in March."""
    cur = today.year - 1911 if today.month >= 4 else today.year - 1912
    return [cur, cur - 1, cur - 2]


def group_url(roc: int, group: str) -> str:
    return f"{BASE}/cacportal/star_his_report/{roc}/{roc}_result_standard/{group}/"


def list_url(roc: int, group: str) -> str:
    return group_url(roc, group) + "collegeList_1.php"


def pdf_url(roc: int, group: str, code: str) -> str:
    return f"{group_url(roc, group)}{code}/{roc}Standard_{code}.pdf"


def parse_codes(html: str, roc: int) -> list[str]:
    return list(dict.fromkeys(re.findall(rf'(?:\./)?(\d{{3}})/{roc}Standard_\1\.pdf', html)))


class CacStarJob:
    name = "cac_star"
    row_count_guard = False   # a run with nothing left to fetch writes nothing

    def __init__(self, fetcher: CacFetcher | None = None, today: datetime.date | None = None, budget: Budget | None = None):
        self.fetcher = fetcher or CacFetcher(make_client())
        self.today = today
        self.budget = budget

    def run(self, conn) -> int:
        if self.budget is None:
            self.budget = Budget(int(os.environ.get("CAC_MAX_SCHOOLS") or DEFAULT_MAX_SCHOOLS),
                                 timedelta(minutes=DEFAULT_TIME_BUDGET_MINUTES), time.monotonic())
        source_id = ensure_source(conn, "cac")
        school_map = load_school_map()
        cache: dict[str, int] = {}
        groups: dict[tuple[int, str], list[str]] = {}
        units = []
        for i, roc in enumerate(target_years(self.today or datetime.date.today())):
            for group in GROUPS:
                resp = self.fetcher.get(list_url(roc, group))
                if resp.status_code == 404 and i > 0:
                    log.warning("CAC star: no %s list for %s", group, roc)
                    continue
                resp.raise_for_status()
                codes = parse_codes(resp.text, roc)
                if len(codes) < MIN_SCHOOLS[group]:
                    raise ValueError(f"only {len(codes)} schools in {list_url(roc, group)} (format change?)")
                for code in codes:
                    groups.setdefault((roc, code), []).append(group)
        units = [(roc, code, pdf_url(roc, g[0], code)) for (roc, code), g in groups.items()]
        stats = run_units(conn, self.name, pending_units(conn, self.name, units),
                          lambda r, c: self._process(conn, r, c, groups[r, c], school_map, cache, source_id),
                          self.budget, cache, "CAC star")
        finish(stats.attempted, stats.succeeded, self.name)
        return stats.written

    def _process(self, conn, roc, code, groups, school_map, cache, source_id) -> tuple[int, int]:
        written = 0
        for group in groups:
            url = pdf_url(roc, group, code)
            stated, school, rows = parse_star_pdf(self.fetcher.download(url))
            if stated != code:
                raise UnitQualityError(f"{url} is about school {stated}")
            if school not in school_map:
                raise UnknownSchoolError([school])
            if not rows:
                raise UnitQualityError(f"no rows in {url}")
            inst_id = _institution_id(conn, cache, school, school_map, source_id, url)
            for row in rows:
                self._store(conn, upsert_program(conn, inst_id, plain_major(row.name), source_id, url), roc + 1911,
                            GROUPS[group], row, source_id, url)
                written += 1
        return written, 0

    @staticmethod
    def _store(conn, program_id: int, year: int, counts: str, row: StarRow, source_id: int, url: str) -> None:
        detail = {"code": row.code, "quota": row.quota, "counts": counts, "thresholds": row.thresholds,
                  "skills": row.skills, "rounds": row.rounds}
        conn.execute(
            """insert into admission_stat (program_id, year, pathway, min_score, admitted_count, subjects, detail,
                                           source_id, source_url, fetched_at)
               values (%s, %s, %s, null, %s, '[]', %s, %s, %s, now())
               on conflict (program_id, year, pathway) do update set
                 admitted_count = excluded.admitted_count, detail = excluded.detail,
                 source_id = excluded.source_id, source_url = excluded.source_url, fetched_at = excluded.fetched_at""",
            (program_id, year, PATHWAY, row.admitted, Jsonb(detail), source_id, url))
