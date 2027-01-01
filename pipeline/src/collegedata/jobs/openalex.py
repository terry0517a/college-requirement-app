"""Weekly OpenAlex job: what each school publishes research on.

One list of every US and Taiwanese institution with enough publications (about 2,300, 12 requests)
is read first and matched to our schools by name and website. Searching school by school cost ten
times the allowance per request, so most schools were not reached for months, and it took the
first namesake it found.
"""
import logging
import os
import re
import time
import unicodedata
from collections import Counter, defaultdict

import httpx

from collegedata.sources import ensure_source

OPENALEX_URL = "https://api.openalex.org/institutions"
LIST_FILTER = "country_code:tw|us,type:education,works_count:>99"
LIST_FIELDS = "id,display_name,display_name_alternatives,ror,works_count,homepage_url,country_code,geo,topics"
PER_PAGE = 200
TOP_N = 10
# A run that links far fewer schools than are linked now means the list or the matching broke.
MIN_LINKED_FOR_CHECK = 50
MIN_LINKED_RATIO = 0.5

log = logging.getLogger(__name__)

US_STATES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado",
    "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia",
    "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky",
    "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire",
    "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota",
    "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island",
    "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont",
    "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}

INSERT_STRENGTH_SQL = """
insert into strength (institution_id, topic_id, topic_name, field_name, works_count,
                      cited_by_count, rank, source_id, source_url, fetched_at)
values (%s, %s, %s, %s, %s, 0, %s, %s, %s, now())
"""


class OpenAlexError(Exception):
    """A request failed; the message never carries the API key."""


class OpenAlexDataError(Exception):
    """The list arrived but cannot be right."""


# --- which school is which ---------------------------------------------------------------------

_SMALL_WORDS = {"the", "at", "of", "in", "and"}


def name_key(name: str) -> str:
    """A name without accents, punctuation and the small words that come and go between lists."""
    n = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    n = n.replace("&", " and ").replace("'", "")
    n = re.sub(r"\bst\b\.?", "saint", n)
    return " ".join(w for w in re.sub(r"[^a-z0-9]+", " ", n).split() if w not in _SMALL_WORDS)


def _without_campus(name: str) -> str | None:
    """'University of Oklahoma-Norman Campus' -> 'University of Oklahoma'; None without such an ending."""
    m = (re.match(r"(.+?)\s*-\s*[^-]*\bCampus(?:\s+Immersion)?$", name) or re.match(r"(.+?) Main Campus$", name)
         or re.match(r"(.+ University) at \w+$", name))
    return m.group(1) if m else None


def _host(url: str | None) -> str | None:
    if not url:
        return None
    host = re.split(r"[/?#:]", re.sub(r"^https?://", "", url.strip().lower()))[0]
    return re.sub(r"^www\d*\.", "", host) or None


def _site(host: str | None) -> str | None:
    """The domain a school registered: 'eng.cycu.edu.tw' -> 'cycu.edu.tw', 'online.nyu.edu' -> 'nyu.edu'."""
    if not host:
        return None
    parts = host.split(".")
    return ".".join(parts[-3:] if host.endswith(".edu.tw") else parts[-2:])


def _only(records: list[dict]) -> dict | None:
    return records[0] if len({r["id"] for r in records}) == 1 else None


def match_institutions(institutions: list[dict], records: list[dict]) -> dict[int, dict]:
    """Our institution id -> its OpenAlex record, for the schools that can be told apart.

    In order of certainty: same name on the same website; the same web address; the same name in the
    same US state (a school that changed its website). Sharing only a registered domain is not
    enough: a campus would be given the research of the whole university.
    """
    by_name: dict[tuple, list[dict]] = defaultdict(list)
    by_host: dict[tuple, list[dict]] = defaultdict(list)
    by_site: dict[tuple, list[dict]] = defaultdict(list)
    for rec in records:
        country, host = rec.get("country_code"), _host(rec.get("homepage_url"))
        for key in {name_key(n) for n in [rec["display_name"], *(rec.get("display_name_alternatives") or [])]} - {""}:
            by_name[country, key].append(rec)
        if host:
            by_host[country, host].append(rec)
            by_site[country, _site(host)].append(rec)

    hosts = {i["id"]: _host(i["domain"].split("#")[0]) or _host(i["web_url"]) for i in institutions}
    shared = Counter((i["country"], hosts[i["id"]]) for i in institutions)

    def same_name_and_site(i: dict, name: str | None) -> dict | None:
        site = _site(hosts[i["id"]])
        return _only([r for r in by_name.get((i["country"], name_key(name or "")), [])
                      if _site(_host(r.get("homepage_url"))) == site]) if name and site else None

    def main_campus(i: dict) -> dict | None:
        # 'Purdue University-Main Campus' is listed as 'Purdue University West Lafayette'.
        base = re.match(r"(.+?)\s*-\s*Main Campus$", i["name"])
        key = name_key(base.group(1)) if base else None
        named = [r for r in by_site.get((i["country"], _site(hosts[i["id"]])), [])
                 if key and name_key(r["display_name"]).startswith(key + " ") and not r["display_name"].endswith("System")]
        return max(named, key=lambda r: r["works_count"], default=None)

    def same_host(i: dict) -> dict | None:
        key = (i["country"], hosts[i["id"]])
        return _only(by_host.get(key, [])) if shared[key] == 1 and by_host.get(key) else None

    def same_site_in_taiwan(i: dict) -> dict | None:
        found = by_site.get((i["country"], _site(hosts[i["id"]])), []) if i["country"] == "TW" else []
        return _only(found) if found else None

    def same_name_and_state(i: dict) -> dict | None:
        state = US_STATES.get(i.get("region") or "")
        return _only([r for r in by_name.get((i["country"], name_key(i["name"])), [])
                      if state and (r.get("geo") or {}).get("region") == state])

    taken: dict[str, int] = {}
    found: dict[int, dict] = {}
    for rule in (lambda i: same_name_and_site(i, i["name"]), lambda i: same_name_and_site(i, _without_campus(i["name"])),
                 main_campus, same_host, same_site_in_taiwan, same_name_and_state):
        for i in institutions:
            rec = rule(i) if i["id"] not in found else None
            if rec is not None and rec["id"] not in taken:
                found[i["id"]] = rec
                taken[rec["id"]] = i["id"]
    return found


# --- the run -----------------------------------------------------------------------------------

class OpenAlexJob:
    name = "openalex"

    def __init__(self, client: httpx.Client | None = None, api_key: str | None = None, pause: float = 1):
        self.client = client
        self.api_key = api_key if api_key is not None else os.environ.get("OPENALEX_API_KEY")
        self.pause = pause

    def _list(self, client: httpx.Client) -> list[dict]:
        """The whole list, or an error: half a list would unlink the other half of the schools."""
        records: dict[str, dict] = {}
        total, page, read = None, 1, 0
        while total is None or read < total:
            if page > 1:
                time.sleep(self.pause)
            params = {"filter": LIST_FILTER, "select": LIST_FIELDS, "sort": "works_count:desc",
                      "per-page": PER_PAGE, "page": page}
            if self.api_key:
                params["api_key"] = self.api_key
            try:
                resp = client.get(OPENALEX_URL, params=params)
            except httpx.TransportError as exc:
                raise OpenAlexError(f"{type(exc).__name__} on page {page}") from None
            if not resp.is_success:
                raise OpenAlexError(f"HTTP {resp.status_code} on page {page}")
            data = resp.json()
            results = data.get("results") or []
            total = data["meta"]["count"]
            if not results and read < total:
                raise OpenAlexError(f"page {page} is empty, {read} of {total} read")
            records.update((r["id"], r) for r in results)
            read += len(results)
            page += 1
        return list(records.values())

    def run(self, conn) -> int:
        records = self._list(self.client or httpx.Client(timeout=60))
        source_id = ensure_source(conn, "openalex")
        # Only institutions with at least one program are shown on the site.
        rows = conn.execute("""select id, country_code, name_en, domain, web_url, region, openalex_id from institution i
                               where exists (select 1 from program p where p.institution_id = i.id) order by id""").fetchall()
        institutions = [dict(zip(("id", "country", "name", "domain", "web_url", "region"), r)) for r in rows]
        linked_before = sum(r[6] is not None for r in rows)
        matches = match_institutions(institutions, records)
        if linked_before >= MIN_LINKED_FOR_CHECK and len(matches) < linked_before * MIN_LINKED_RATIO:
            raise OpenAlexDataError(f"matched only {len(matches)} schools, {linked_before} are linked now")
        for country in sorted({i["country"] for i in institutions}):
            mine = [i for i in institutions if i["country"] == country]
            log.info("OpenAlex: %s %d of %d schools matched", country, sum(i["id"] in matches for i in mine), len(mine))

        ids = [i["id"] for i in institutions]
        with conn.transaction():
            conn.execute("""update institution set openalex_id = null, ror_id = null, openalex_checked_at = now()
                            where id = any(%s) or openalex_id = any(%s)""",
                         (ids, [r["id"] for r in matches.values()]))
            conn.execute("delete from strength where institution_id = any(%s)", (ids,))
            return self._write(conn, matches, source_id)

    @staticmethod
    def _write(conn, matches: dict[int, dict], source_id: int) -> int:
        links, topics = [], []
        for inst_id, rec in matches.items():
            links.append((rec["id"], rec.get("ror"), inst_id))
            best = sorted(rec.get("topics") or [], key=lambda t: t["count"], reverse=True)[:TOP_N]
            topics += [(inst_id, t["id"], t["display_name"], (t.get("field") or {}).get("display_name") or "Unknown",
                        t["count"], rank, source_id, rec["id"]) for rank, t in enumerate(best, start=1)]
        with conn.cursor() as cur:
            cur.executemany("update institution set openalex_id = %s, ror_id = %s where id = %s", links)
            cur.executemany(INSERT_STRENGTH_SQL, topics)
        return len(topics)
