import datetime
import logging
import re
from collections import Counter

import httpx

from psycopg.types.json import Jsonb

from collegedata.cac_http import CacFetcher, make_client
from collegedata.jobs.cac_common import (
    BASE, Budget, UnitQualityError, finish, merge_requirement, pending_units, run_units, upsert_program,
)
from collegedata.jobs.cac_rules import query_url
from collegedata.jobs.uac import UnknownSchoolError, _institution_id, load_school_map
from collegedata.parsers.cac_rules import find_system_url, parse_listing_names
from collegedata.parsers.cac_sieve import SieveRow, normalize_program_name, parse_sieve_image
from collegedata.sources import ensure_source
from collegedata.tw_names import Vocabulary, match_key, resolve_misread

PATHWAY = "tw_apply"
# Up to CLEAN_SKIP_RATIO of unreadable rows an image counts as clean and every parsed row is written
# (except rows that share one name, which would overwrite one another).
# Above it, up to MAX_SKIP_RATIO, the image is noisy: a row is written only when a text source vouches
# for its name (see _vouched), so a misread name can never create a programme.
# In either case a name that is one character away from a programme a text source vouches for at this
# school is written to that programme (tw_names.resolve_misread).
CLEAN_SKIP_RATIO = 0.05
MAX_SKIP_RATIO = 0.5
TIEBREAK = "同級分超額篩選"
LIST_YEARS_AHEAD = 2

log = logging.getLogger(__name__)


def target_years(today: datetime.date) -> list[int]:
    cur = today.year - 1911 if today >= datetime.date(today.year, 5, 1) else today.year - 1912
    return [cur, cur - 1, cur - 2]


def college_list_url(roc: int) -> str:
    return f"{BASE}/cacportal/apply_his_report/{roc}/{roc}_sieve_standard/collegeList.htm"


def image_url(roc: int, school_code: str) -> str:
    return f"{BASE}/cacportal/apply_his_report/{roc}/{roc}_sieve_standard/report/pict/{school_code}.png"


def parse_college_list(html: str) -> list[tuple[str, str]]:
    return [(m.group(2), m.group(3).strip())
            for m in re.finditer(r'report/(\d{3})\.htm">\((\d{3})\)([^<]+)<', html)]


KNOWN_NAMES_SQL = """
select p.name_zh from program p
where p.institution_id = %s and p.name_zh is not null and (
    exists (select 1 from admission_requirement q
            where q.program_id = p.id and q.requirement->'sources' ? 'rules_page')
    or exists (select 1 from admission_stat a where a.program_id = p.id and a.pathway <> %s))
"""


# Every text-sourced programme name of any school: the parenthesised groups in them, e.g. "(APCS組)",
# are the only suffixes a noisy image may attach to a known base name.
ALL_KNOWN_NAMES_SQL = """
select distinct p.name_zh from program p
where p.name_zh is not null and (
    exists (select 1 from admission_requirement q
            where q.program_id = p.id and q.requirement->'sources' ? 'rules_page')
    or exists (select 1 from admission_stat a where a.program_id = p.id and a.pathway <> %s))
"""
_GROUP = re.compile(r"\([^()]*\)")


def _split(name: str) -> tuple[str, list[str]] | None:
    """Base name and its trailing parenthesised groups; None when the name is not base + groups."""
    base, paren, rest = name.partition("(")
    groups = _GROUP.findall(paren + rest)
    if not base or not groups or "".join(groups) != paren + rest:
        return None
    return base, groups


def _vouched(name: str, known: set[str], bases: set[str], suffixes: set[str]) -> bool:
    """True when the name is a known programme of the school, or a known base name of the school
    followed only by suffixes some text source already uses. Only the combination can be new."""
    if name in known:
        return True
    parts = _split(name)
    return parts is not None and parts[0] in bases and all(g in suffixes for g in parts[1])


# The column that splits one programme into several rows (a music department has one row per
# instrument, all with the same code and name). Its value becomes part of the programme name.
MAJOR_HEADER = "主修"
# Majors a noisy image may attach to a known programme: a value outside this list is treated as misread.
KNOWN_MAJORS = frozenset({
    "鋼琴", "聲樂", "小提琴", "中提琴", "大提琴", "低音提琴", "豎琴", "古典吉他", "長笛", "直笛", "雙簧管",
    "單簧管/豎笛", "低音管", "薩克斯管", "法國號", "小號", "長號", "上低音號", "低音號", "擊樂", "理論作曲",
    "南胡", "箏", "琵琶", "笛",
})
# Whole-value misreadings of 琴 seen on the 113 to 115 images of eight schools (PP-OCRv5).
MAJOR_REPAIRS = {"鋼季": "鋼琴", "小提季": "小提琴", "中提零": "中提琴", "大提季": "大提琴", "低音提季": "低音提琴",
                 "豎<": "豎琴", "筝": "箏"}


def row_major(r: SieveRow) -> str | None:
    """The row's major (instrument), without parentheses, or None when the table has no such column."""
    for header, value in r.extra.items():
        if MAJOR_HEADER in header and value and value != "?":
            value = MAJOR_REPAIRS.get(value, value)
            return value.replace("(", "/").replace(")", "").strip("/")
    return None


def plain_name(r: SieveRow, official: dict[str, str] | None = None) -> str:
    """The row's programme name without its major. A name on the school's official list of that year
    is spelled as the list spells it (the image differs in dashes and brackets at most)."""
    listed = (official or {}).get(match_key(r.name))
    return normalize_program_name(listed or r.name, r.gender)


def with_major(name: str, major: str | None) -> str:
    return f"{name}({major})" if major else name


def program_name(r: SieveRow, official: dict[str, str] | None = None) -> str:
    """The programme name a row is written under."""
    return with_major(plain_name(r, official), row_major(r))


def requirement_from_row(r: SieveRow, image_url: str, partial: bool = False) -> dict:
    return {
        **({"sieve_partial": True} if partial else {}),
        "cac_code": r.cac_code,
        "group": r.group,
        "gender": r.gender,
        "quota": r.quota,
        "thresholds": r.thresholds,
        "multipliers": {k: (str(v) if v is not None else None) for k, v in r.multipliers.items()},
        "extra": {k: MAJOR_REPAIRS.get(v, v) if MAJOR_HEADER in k else v for k, v in r.extra.items()},
        "sources": {"sieve_image": image_url},
    }


def sieve_json(r: SieveRow) -> list[dict]:
    return [{"order": lv.order, "label": lv.label, "subjects": lv.subjects, "min_score": str(lv.min_score)}
            for lv in r.sieve]


class CacSieveJob:
    name = "cac_sieve"
    row_count_guard = False
    retryable = False  # a retry would re-download images; failed units are retried next run

    def __init__(self, client=None, today=None, parse=parse_sieve_image, budget=None, fetcher=None):
        self.fetcher = fetcher or CacFetcher(client or make_client())
        self.today = today
        self.parse = parse
        self.budget = budget
        self._suffixes: set[str] | None = None
        self._vocabulary: Vocabulary | None = None
        self._systems: dict[int, str | None] = {}
        self._listings: dict[tuple[int, str], dict[str, str]] = {}

    def _vouched_names(self, conn) -> tuple[set[str], Vocabulary]:
        """What the text sources of every school say, read once per run: the parenthesised groups in
        their names, and the pairs of neighbouring characters those names are made of."""
        if self._suffixes is None or self._vocabulary is None:
            names = [n for (n,) in conn.execute(ALL_KNOWN_NAMES_SQL, (PATHWAY,))]
            self._suffixes = {g for n in names for g in _GROUP.findall(n)}
            self._vocabulary = Vocabulary(names)
        return self._suffixes, self._vocabulary

    def _official_names(self, roc: int, code: str) -> dict[str, str]:
        """The school's programme names on CAC's own listings, keyed by match_key: the image's year and
        the LIST_YEARS_AHEAD years after it, since CAC takes a listing offline after about two years
        and most names outlive a year. A listing is text, so it vouches for a name the image shows."""
        names: dict[str, str] = {}
        for year in range(roc + LIST_YEARS_AHEAD, roc - 1, -1):  # the image's own year wins
            names.update(self._listing(year, code))
        return names

    def _listing(self, roc: int, code: str) -> dict[str, str]:
        """One year's listing of a school. Empty when it is gone or cannot be read."""
        if (roc, code) in self._listings:
            return self._listings[roc, code]
        try:
            if roc not in self._systems:
                resp = self.fetcher.get(query_url(roc))
                self._systems[roc] = find_system_url(resp.text, roc) if resp.status_code == 200 else None
            system = self._systems[roc]
            if system is None:
                return {}
            listing = self.fetcher.post(
                system + "ShowGsd.php",
                data={"TxtGsdCode": code, "SubTxtGsdCode": "依校系代碼查詢", "action": "SubTxtGsdCode"})
            if listing.status_code != 200:
                return {}
            names = [normalize_program_name(n, None) for n in parse_listing_names(listing.text)]
        except httpx.HTTPError as e:
            log.warning("CAC sieve %s/%s: official programme list not read: %s", roc, code, e)
            return {}
        self._listings[roc, code] = {match_key(n): n for n in names}
        return self._listings[roc, code]

    def run(self, conn) -> int:
        if self.budget is None:  # once per job instance, never per attempt
            self.budget = Budget.from_env()
        source_id = ensure_source(conn, "cac")
        school_map = load_school_map()
        cache: dict[str, int] = {}
        names: dict[tuple[int, str], str] = {}
        units: list[tuple[int, str, str]] = []
        for i, roc in enumerate(target_years(self.today or datetime.date.today())):
            list_url = college_list_url(roc)
            resp = self.fetcher.get(list_url)
            if resp.status_code == 404 and i > 0:
                log.warning("CAC sieve: %s returned 404 for ROC year %s; skipping", list_url, roc)
                continue
            resp.raise_for_status()
            schools = parse_college_list(resp.text)
            if not schools:
                raise ValueError(f"no schools found in {list_url} (format change?)")
            missing = sorted({n for _, n in schools if n not in school_map})
            if missing:
                raise UnknownSchoolError(missing)
            for c, n in schools:
                names[(roc, c)] = n
                units.append((roc, c, image_url(roc, c)))
        stats = run_units(
            conn, self.name, pending_units(conn, self.name, units),
            lambda r, c: self._process(conn, r, c, names[(r, c)], image_url(r, c), school_map, cache, source_id),
            self.budget, cache, "CAC sieve",
        )
        finish(stats.attempted, stats.succeeded, self.name)
        return stats.written

    def _process(self, conn, roc, code, school_zh, url, school_map, cache, source_id) -> tuple[int, int]:
        png = self.fetcher.download(url)
        res = self.parse(png, code)
        for w in res.warnings:
            log.warning("CAC sieve %s/%s: %s", roc, code, w)
        total = len(res.rows) + res.rows_skipped
        if total == 0:
            raise UnitQualityError("no rows parsed")
        ratio = res.rows_skipped / total
        if ratio > MAX_SKIP_RATIO:
            raise UnitQualityError(f"{res.rows_skipped}/{total} rows skipped", res.rows_skipped)
        partial = ratio > CLEAN_SKIP_RATIO
        year = roc + 1911
        skipped = res.rows_skipped
        official = self._official_names(roc, code) if partial else {}
        inst_id = _institution_id(conn, cache, school_zh, school_map, source_id, url)
        known = {n for (n,) in conn.execute(KNOWN_NAMES_SQL, (inst_id, PATHWAY))}
        bases = known | {n.partition("(")[0] for n in known}
        suffixes, vocabulary = self._vouched_names(conn)
        plains = [plain_name(r, official) for r in res.rows]
        majors = [row_major(r) for r in res.rows]
        # A name no text source of this school knows, one character from one it does know, is that
        # programme read wrong, unless the right name is itself a row of this image.
        anchors = {match_key(n): n for n in known}
        taken = Counter(match_key(with_major(n, m)) for n, m in zip(plains, majors))
        for i, (r, n) in enumerate(zip(res.rows, plains)):
            if match_key(n) in anchors or match_key(r.name) in official:
                continue
            hit = resolve_misread(match_key(n), anchors, vocabulary)
            if hit is None or taken[match_key(with_major(anchors[hit], majors[i]))]:
                continue
            log.warning("CAC sieve %s/%s: %r taken as %r (one character read wrong)", roc, code, n, anchors[hit])
            taken[match_key(with_major(anchors[hit], majors[i]))] += 1
            plains[i] = anchors[hit]
        named = [(r, with_major(n, m)) for r, n, m in zip(res.rows, plains, majors)]
        seen = Counter(n for _, n in named)
        rows = []
        for (r, n), plain, major in zip(named, plains, majors):
            listed = match_key(r.name) in official
            if partial and not ((listed or _vouched(plain, known, bases, suffixes))
                                and (major is None or major in KNOWN_MAJORS)):
                log.warning("CAC sieve %s/%s: noisy image, unknown name not written: %r", roc, code, n)
            elif seen[n] > 1:  # rows that share a name would overwrite one another
                log.warning("CAC sieve %s/%s: repeated name not written: %r", roc, code, n)
            else:
                rows.append((r, n))
        skipped += len(named) - len(rows)
        if partial and not rows:
            raise UnitQualityError(
                f"{res.rows_skipped}/{total} rows skipped and no row matches a known programme",
                res.rows_skipped)
        count = 0
        for r, n in rows:
            pid = upsert_program(conn, inst_id, n, source_id, url)
            merge_requirement(conn, pid, year, requirement_from_row(r, url, partial), source_id, url)
            conn.execute(
                """insert into admission_stat (program_id, year, pathway, min_score, admitted_count,
                                               subjects, sieve, tiebreak, source_id, source_url, fetched_at)
                   values (%s, %s, %s, NULL, NULL, '[]'::jsonb, %s, %s, %s, %s, now())
                   on conflict (program_id, year, pathway) do update set
                       sieve = excluded.sieve, tiebreak = excluded.tiebreak,
                       source_id = excluded.source_id, source_url = excluded.source_url,
                       fetched_at = excluded.fetched_at""",
                (pid, year, PATHWAY, Jsonb(sieve_json(r)), TIEBREAK if r.overflow_tiebreak else None, source_id, url),
            )
            count += 1
        return count, skipped
