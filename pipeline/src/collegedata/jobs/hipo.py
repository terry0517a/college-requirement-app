import httpx

from collegedata.countries import SUPPORTED
from collegedata.sources import ensure_source

# The university list as its maintainers publish it on GitHub, over https. The search API
# (universities.hipolabs.com) serves the same list but only over plain http, where anyone on the
# network path could change a school's name or website link.
HIPO_URL = "https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json"

UPSERT_SQL = """
insert into institution (country_code, name_en, domain, web_url, source_id, source_url, fetched_at)
values (%s, %s, %s, %s, %s, %s, now())
on conflict (country_code, domain) do update set
    -- A school with a Chinese name is in config/tw_institutions.csv, where its English name was
    -- checked. This list spells some of them wrong ("National Tsinghua University").
    name_en = case when institution.name_zh is null then excluded.name_en else institution.name_en end,
    web_url = excluded.web_url,
    source_id = excluded.source_id,
    source_url = excluded.source_url,
    fetched_at = excluded.fetched_at
where institution.source_id = excluded.source_id
"""


def _safe_web_url(url: str | None) -> str | None:
    # The list is edited by many hands. Keep only http(s) links; drop javascript:, data:, etc.
    if not url:
        return None
    if url.strip().lower().startswith(("http://", "https://")):
        return url
    return None


def upsert_institutions(conn, records: list[dict], source_id: int, source_url: str) -> int:
    count = 0
    for rec in records:
        domains = rec.get("domains") or []
        if not domains:
            continue
        web_pages = rec.get("web_pages") or []
        conn.execute(
            UPSERT_SQL,
            (
                rec["alpha_two_code"],
                rec["name"],
                domains[0],
                _safe_web_url(web_pages[0]) if web_pages else None,
                source_id,
                source_url,
            ),
        )
        count += 1
    return count


class HipoJob:
    name = "hipo"

    def __init__(self, client: httpx.Client | None = None):
        self.client = client

    def run(self, conn) -> int:
        client = self.client or httpx.Client(timeout=60, follow_redirects=True)
        source_id = ensure_source(conn, "hipo")
        resp = client.get(HIPO_URL)
        resp.raise_for_status()
        records = resp.json()
        if not isinstance(records, list):
            raise ValueError(f"unexpected payload from {HIPO_URL}: {type(records).__name__}")
        wanted = [r for r in records if isinstance(r, dict) and r.get("alpha_two_code") in SUPPORTED]
        return upsert_institutions(conn, wanted, source_id, HIPO_URL)
