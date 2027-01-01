"""One row per Taiwanese programme.

Several sources name a programme: all are text except the screening image, which is read by OCR. They spell one programme in several ways, and a misread name once became a
programme of its own, so a programme's years ended up on two or more pages. This job joins them:

1. names with the same key (tw_names.match_key) are one programme;
2. a name stored before a misreading was listed in the parser's table is repaired, and a major in
   《》 (the star-recommendation tables) is written in parentheses like everywhere else;
3. a name only ever read off an image that is one character away from a name a text source vouches
   for is that programme (tw_names.resolve_misread);
4. a programme with nothing stored and no case pointing at it is removed.

Then every programme gets its English name (tw_names_en).

Two programmes are never joined when both hold a result of the same year, unless both rows carry
the same CAC code (the same table row, read twice). Every change is logged. With TW_TIDY_DRY_RUN
set, the job logs what it would do and changes nothing.
"""
import logging
import os
from collections import defaultdict
from dataclasses import dataclass

import psycopg
from psycopg.types.json import Jsonb

from collegedata.fields import classify_tw_program
from collegedata.jobs.cac_common import combine_requirements
from collegedata.parsers.cac_sieve import repair_program_name
from collegedata.tw_names import Vocabulary, match_key, plain_major, resolve_misread
from collegedata.tw_names_en import english_name

APPLY = "tw_apply"
SPELLING = "same programme, spelled differently"
MISREAD = "one character read wrong on the image"

log = logging.getLogger(__name__)

PROGRAMMES_SQL = """
select p.id, p.institution_id, p.name_zh,
       coalesce((select max(q.year) from admission_requirement q
                 where q.program_id = p.id and q.requirement->'sources' ? 'rules_page'), 0),
       exists (select 1 from admission_stat a where a.program_id = p.id and a.pathway <> %(apply)s)
         or exists (select 1 from admission_requirement q where q.program_id = p.id and q.pathway <> %(apply)s)
from program p join institution i on i.id = p.institution_id
where i.country_code = 'TW' and p.name_zh is not null
order by p.id
"""


@dataclass
class Programme:
    id: int
    school: int
    name: str
    rules_year: int   # newest year a rules page describes it, 0 when none does
    placed: bool      # named by another text source: placement (UAC), 繁星推薦, 四技申請入學

    @property
    def vouched(self) -> bool:
        """A text source spells this name."""
        return self.rules_year > 0 or self.placed


def _dry_run_from_env() -> bool:
    return (os.environ.get("TW_TIDY_DRY_RUN") or "").strip().lower() in ("1", "true", "yes", "on")


def translate_names(conn) -> int:
    """Give every Taiwanese programme this site's English name, or none when a part of it is unknown."""
    rows = conn.execute(
        "select p.id, p.name_zh, p.name_en from program p join institution i on i.id = p.institution_id "
        "where i.country_code = 'TW' and p.name_zh is not null").fetchall()
    changes = [(en, pid) for pid, zh, old in rows if (en := english_name(zh)) != old]
    if changes:
        conn.execute("update program p set name_en = n.en from unnest(%s::text[], %s::bigint[]) as n(en, id) where p.id = n.id",
                     ([en for en, _ in changes], [pid for _, pid in changes]))
    log.warning("tw_tidy: %d English names written", len(changes))
    return len(changes)


class TwTidyJob:
    name = "tw_tidy"
    row_count_guard = False   # the number of changes falls to zero once the data is tidy
    retryable = False

    def __init__(self, dry_run: bool | None = None):
        self.dry_run = dry_run

    def run(self, conn) -> int:
        dry = _dry_run_from_env() if self.dry_run is None else self.dry_run
        changed = 0
        with conn.transaction():
            changed = _Tidy(conn).run()
            translate_names(conn)
            if dry:
                log.warning("tw_tidy: dry run, nothing was changed")
                raise psycopg.Rollback()
        return changed


class _Tidy:
    def __init__(self, conn):
        self.conn = conn
        self.schools = dict(conn.execute("select id, name_zh from institution where country_code = 'TW'").fetchall())
        self.programmes = [Programme(*r) for r in conn.execute(PROGRAMMES_SQL, {"apply": APPLY}).fetchall()]
        ids = [p.id for p in self.programmes]
        # (year, pathway) -> CAC code of the requirement, and (year, pathway) of the results
        self.codes: dict[int, dict[tuple[int, str], str | None]] = defaultdict(dict)
        self.results: dict[int, set[tuple[int, str]]] = defaultdict(set)
        for pid, year, pathway, code in conn.execute(
                "select program_id, year, pathway, requirement->>'cac_code' from admission_requirement "
                "where program_id = any(%s)", (ids,)).fetchall():
            self.codes[pid][(year, pathway)] = code
        for pid, year, pathway in conn.execute(
                "select program_id, year, pathway from admission_stat where program_id = any(%s)", (ids,)).fetchall():
            self.results[pid].add((year, pathway))
        self.with_case = {r[0] for r in conn.execute(
            "select distinct program_id from case_submission where program_id is not null").fetchall()}
        self.vocabulary = Vocabulary(p.name for p in self.programmes if p.vouched)
        self.joined = self.renamed = self.removed = 0

    # ------------------------------------------------------------------ plan

    def run(self) -> int:
        by_school: dict[int, list[Programme]] = defaultdict(list)
        for p in self.programmes:
            by_school[p.school].append(p)
        for school in sorted(by_school):
            self._school(by_school[school])
        log.warning("tw_tidy: %d joined, %d renamed, %d removed", self.joined, self.renamed, self.removed)
        return self.joined + self.renamed + self.removed

    def _years(self, p: Programme) -> set[tuple[int, str]]:
        return set(self.codes[p.id]) | self.results[p.id]

    def _rank(self, p: Programme):
        """The programme that is kept: one spelled as the other sources do, then rules page, then
        placement results, then the newest image."""
        newest = max((y for y, _ in self._years(p)), default=0)
        return (plain_major(p.name) == p.name, p.rules_year, p.placed, newest, -p.id)

    def _school(self, members: list[Programme]) -> None:
        repaired = {p.id: plain_major(p.name if p.vouched else repair_program_name(p.name)) for p in members}
        groups: dict[str, list[Programme]] = defaultdict(list)
        for p in members:
            groups[match_key(repaired[p.id])].append(p)
        # 1. one key, one programme: the best-vouched spelling keeps its row
        kept: dict[str, Programme] = {}
        alive: dict[str, list[Programme]] = {}
        for key, group in groups.items():
            keep = kept[key] = max(group, key=self._rank)
            others = [p for p in sorted(group, key=lambda p: p.id) if p is not keep]
            alive[key] = [keep] + [p for p in others if not self._join(p, keep, SPELLING)]
        # 2. a name no text source knows, one character from a name a text source vouches for
        anchors = {key: keep for key, keep in kept.items() if keep.vouched}
        for key, group in alive.items():
            if kept[key].vouched:
                continue
            hit = resolve_misread(key, anchors, self.vocabulary)
            if hit is not None:
                alive[key] = [p for p in group if not self._join(p, anchors[hit], MISREAD)]
        # 3. what is left under a misreading the parser has since learned gets the repaired name
        for key, group in alive.items():
            keep, wanted = kept[key], repaired[kept[key].id]
            if keep in group and wanted != keep.name and all(p.name != wanted for p in group):
                self._rename(keep, wanted)
        # 4. nothing stored and no case: the page would be empty
        for group in alive.values():
            for p in group:
                if not self._years(p) and p.id not in self.with_case:
                    self._remove(p)

    def _blocked(self, a: Programme, b: Programme) -> str | None:
        """Why the two cannot be one programme, judged by the years both hold."""
        for year, pathway in sorted(self._years(a) & self._years(b)):
            if pathway != APPLY:
                return f"both have a {pathway} result for {year}"
            one, two = self.codes[a.id].get((year, pathway)), self.codes[b.id].get((year, pathway))
            if not one or one != two:
                return f"both have {year} rows, with CAC codes {one} and {two}"
        return None

    # --------------------------------------------------------------- changes

    def _label(self, p: Programme) -> str:
        return f"{self.schools.get(p.school)}「{p.name}」(#{p.id})"

    def _join(self, gone: Programme, kept: Programme, why: str) -> bool:
        reason = self._blocked(gone, kept)
        if reason is not None:
            log.warning("tw_tidy: %s not joined with「%s」(#%d): %s", self._label(gone), kept.name, kept.id, reason)
            return False
        log.warning("tw_tidy: %s joins「%s」(#%d): %s", self._label(gone), kept.name, kept.id, why)
        self._move_requirements(gone.id, kept.id)
        self._move_results(gone.id, kept.id)
        self.conn.execute("update case_submission set program_id = %s where program_id = %s", (kept.id, gone.id))
        self.conn.execute("delete from program where id = %s", (gone.id,))
        self.codes[kept.id].update(self.codes.pop(gone.id, {}))
        self.results[kept.id] |= self.results.pop(gone.id, set())
        if gone.id in self.with_case:
            self.with_case.add(kept.id)
        self.joined += 1
        return True

    def _move_requirements(self, gone: int, kept: int) -> None:
        rows = self.conn.execute(
            "select id, year, pathway, requirement, fetched_at, source_id, source_url "
            "from admission_requirement where program_id = %s", (gone,)).fetchall()
        for rid, year, pathway, requirement, at, source_id, source_url in rows:
            there = self.conn.execute(
                "select id, requirement, fetched_at, source_id, source_url from admission_requirement "
                "where program_id = %s and year = %s and pathway = %s", (kept, year, pathway)).fetchone()
            if there is None:
                self.conn.execute("update admission_requirement set program_id = %s where id = %s", (kept, rid))
                continue
            # the same table row read twice: the later reading goes on top of the earlier one
            moved_is_newer = at > there[2]
            older, newer = (there[1], requirement) if moved_is_newer else (requirement, there[1])
            stamp = (at, source_id, source_url) if moved_is_newer else there[2:]
            self.conn.execute(
                "update admission_requirement set requirement = %s, fetched_at = %s, source_id = %s, source_url = %s "
                "where id = %s", (Jsonb(combine_requirements(older, newer)), *stamp, there[0]))
            self.conn.execute("delete from admission_requirement where id = %s", (rid,))

    def _move_results(self, gone: int, kept: int) -> None:
        rows = self.conn.execute(
            "select id, year, pathway, fetched_at from admission_stat where program_id = %s", (gone,)).fetchall()
        for aid, year, pathway, at in rows:
            there = self.conn.execute(
                "select id, fetched_at from admission_stat where program_id = %s and year = %s and pathway = %s",
                (kept, year, pathway)).fetchone()
            if there is not None and at <= there[1]:
                self.conn.execute("delete from admission_stat where id = %s", (aid,))
                continue
            if there is not None:
                self.conn.execute("delete from admission_stat where id = %s", (there[0],))
            self.conn.execute("update admission_stat set program_id = %s where id = %s", (kept, aid))

    def _rename(self, p: Programme, name: str) -> None:
        log.warning("tw_tidy: %s renamed「%s」", self._label(p), name)
        self.conn.execute("update program set name_zh = %s, field_code = %s where id = %s",
                          (name, classify_tw_program(name), p.id))
        p.name = name
        self.renamed += 1

    def _remove(self, p: Programme) -> None:
        log.warning("tw_tidy: %s removed: nothing is stored for it", self._label(p))
        self.conn.execute("delete from program where id = %s", (p.id,))
        self.removed += 1
