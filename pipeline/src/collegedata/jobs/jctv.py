"""Weekly job: technical universities that admit senior high school students by GSAT scores.

The Joint Commission publishes one spreadsheet with every programme's rules (weights per subject,
places, second stage) and, after the screening, one PDF with the minimum each programme let
through. The minimum is the weighted GSAT average on a scale of 100, so it is stored together with
the weights of the same year.
"""
import datetime
import logging
import time

import httpx
from psycopg.types.json import Jsonb

from collegedata.cac_http import USER_AGENT
from collegedata.jobs.cac_common import upsert_program
from collegedata.jobs.uac import UnknownSchoolError, _institution_id, load_school_map
from collegedata.parsers.jctv import TechRule, TechScreen, parse_rules, parse_screens
from collegedata.sources import ensure_source

BASE = "https://www.jctv.ntut.edu.tw"
PATHWAY = "tw_tech"
SYSTEM_CODE = "tw_gsat"
YEARS = 3
MIN_PROGRAMS = 300

log = logging.getLogger(__name__)


class JctvDataError(Exception):
    pass


def rules_url(roc: int) -> str:
    return f"{BASE}/downloads/{roc}/caac/{roc}_caac_minute.xlsx"


def screens_url(roc: int) -> str:
    return f"{BASE}/downloads/{roc}/caac/{roc}_repot_01.pdf"  # the site's own spelling


def rules_page(roc: int) -> str:
    """What a reader is sent to: the page that offers the rules, not a 1 MB spreadsheet."""
    return f"{BASE}/caac/contents.php?academicYear={roc}&subId=109"


def newest_year(today: datetime.date) -> int:
    """The ROC year being admitted to: the rules come out in December of the year before."""
    return today.year - 1911 + (1 if today.month == 12 else 0)


class JctvJob:
    name = "jctv"

    def __init__(self, client: httpx.Client | None = None, today: datetime.date | None = None, pause: float = 3):
        self.client = client
        self.today = today
        self.pause = pause
        self._asked = False

    def _get(self, client: httpx.Client, url: str) -> bytes | None:
        if self._asked:
            time.sleep(self.pause)
        self._asked = True
        resp = client.get(url)
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return resp.content

    def run(self, conn) -> int:
        client = self.client or httpx.Client(timeout=90, follow_redirects=True, headers={"User-Agent": USER_AGENT})
        source_id = ensure_source(conn, "jctv")
        newest = newest_year(self.today or datetime.date.today())
        total = 0
        for roc in range(newest, newest - YEARS, -1):
            sheet = self._get(client, rules_url(roc))
            if sheet is None:
                log.warning("jctv: no rules for %s yet", roc)
                continue
            rules = parse_rules(sheet)
            if len(rules) < MIN_PROGRAMS:
                raise JctvDataError(f"only {len(rules)} programmes in the rules of {roc}")
            report = self._get(client, screens_url(roc))
            screens = [] if report is None else parse_screens(report)
            if report is not None and len(screens) < MIN_PROGRAMS:
                raise JctvDataError(f"only {len(screens)} programmes in the screening results of {roc}")
            total += self._store(conn, roc, rules, screens, source_id)
        if total == 0:
            raise JctvDataError("no year has rules")
        return total

    @staticmethod
    def _store(conn, roc: int, rules: list[TechRule], screens: list[TechScreen], source_id: int) -> int:
        school_map = load_school_map()
        missing = sorted({r.school for r in rules} - set(school_map))
        if missing:
            raise UnknownSchoolError(missing)
        cache: dict[str, int] = {}
        by_code = {s.code: s for s in screens}
        year, page = roc + 1911, rules_page(roc)
        unmatched = set(by_code)
        n = 0
        for rule in rules:
            inst_id = _institution_id(conn, cache, rule.school, school_map, source_id, page)
            pid = upsert_program(conn, inst_id, rule.program, source_id, page)
            conn.execute(
                """insert into admission_requirement (program_id, year, pathway, system_code, requirement,
                                                      source_id, source_url, fetched_at)
                   values (%s, %s, %s, %s, %s, %s, %s, now())
                   on conflict (program_id, year, pathway) do update set
                     system_code = excluded.system_code, requirement = excluded.requirement,
                     source_id = excluded.source_id, source_url = excluded.source_url, fetched_at = excluded.fetched_at""",
                (pid, year, PATHWAY, SYSTEM_CODE, Jsonb(rule.requirement), source_id, page))
            n += 1
            screen = by_code.get(rule.code)
            if screen is None:
                continue
            if screen.school != rule.school:
                raise JctvDataError(f"{roc} {rule.code}: {screen.school} in the results, {rule.school} in the rules")
            unmatched.discard(rule.code)
            if screen.min_score is None:
                continue
            # 0 is published for a few programmes a year and kept as it is; the site does not compare with it
            if not 0 <= screen.min_score <= 100 or not rule.requirement["weights"]:
                raise JctvDataError(f"{roc} {rule.code}: minimum {screen.min_score} cannot be right")
            apcs = None if screen.apcs_level is None else {"level": screen.apcs_level, "score": screen.apcs_score}
            conn.execute(
                """insert into admission_stat (program_id, year, pathway, min_score, admitted_count, subjects,
                                               detail, source_id, source_url, fetched_at)
                   values (%s, %s, %s, %s, null, %s, %s, %s, %s, now())
                   on conflict (program_id, year, pathway) do update set
                     min_score = excluded.min_score, subjects = excluded.subjects, detail = excluded.detail,
                     source_id = excluded.source_id, source_url = excluded.source_url, fetched_at = excluded.fetched_at""",
                (pid, year, PATHWAY, screen.min_score,
                 Jsonb([{"subject": s, "weight": w} for s, w in rule.requirement["weights"].items()]),
                 Jsonb({"apcs": apcs}) if apcs else None, source_id, screens_url(roc)))
            n += 1
        for code in sorted(unmatched):
            s = by_code[code]
            log.warning("jctv %s: %s %s %s is in the results but not in the rules", roc, code, s.school, s.program)
        return n
