"""Star programme (繁星推薦) results: one text PDF per school and group of departments."""
import io
import re
from dataclasses import dataclass, field

import pdfplumber

from collegedata.parsers.cac_sieve import normalize_program_name

SUBJECTS = ("國文", "英文", "數學A", "數學B", "社會", "自然", "英聽")
STANDARDS = {"頂標", "前標", "均標", "後標", "底標", "A級", "B級", "C級", "F級"}
SCHOOL = re.compile(r"校名：\((\d{3})\)(\S+)")
COLUMNS = 15
EXTRA_PLACES = "【外加】"   # places reserved for indigenous and offshore-island students


class StarFormatError(ValueError):
    pass


@dataclass
class StarRow:
    code: str
    name: str
    quota: int | None
    admitted: int | None
    thresholds: dict[str, dict] = field(default_factory=dict)
    skills: dict[str, dict] = field(default_factory=dict)
    rounds: list[dict] = field(default_factory=list)


def _lines(cell: str | None) -> list[str | None]:
    return [None if v.strip() in ("--", "") else v.strip() for v in (cell or "").split("\n")]


def _int(cell: str | None) -> int | None:
    s = (cell or "").strip()
    return int(s) if s.isdigit() else None


def _value(raw: str | None) -> tuple[str | None, bool]:
    """A cut-off and whether it decided the extra places for equal scores (marked with a star)."""
    if raw is None:
        return None, False
    value = raw.replace("＊", "").replace("*", "").strip()
    if not re.fullmatch(r"\d+(\.\d+)?%?", value):
        raise StarFormatError(f"unexpected cut-off {raw!r}")
    return value, value != raw


def _round(number: int, admitted: str | None, items: list[str | None], cutoffs: str | None, code: str) -> dict | None:
    count, values = _int(admitted), _lines(cutoffs)
    if count is None and not any(values):
        return None
    if len(values) != len(items):
        raise StarFormatError(f"{code}: {len(items)} criteria but {len(values)} cut-offs")
    criteria = []
    for item, raw in zip(items, values):
        value, tie = _value(raw)
        if item is not None:
            criteria.append({"item": item, "value": value, **({"tie": True} if tie else {})})
    return {"round": number, "admitted": count, "criteria": criteria}


def _row(c: list[str | None]) -> StarRow:
    code = (c[0] or "").strip()
    row = StarRow(code, normalize_program_name(c[1] or "", None), _int(c[2]), _int(c[3]))
    subjects, standards, levels = (c[4] or "").split("\n"), _lines(c[5]), _lines(c[6])
    if tuple(subjects) != SUBJECTS or len(standards) != len(SUBJECTS) or len(levels) not in (6, 7):
        raise StarFormatError(f"{code}: unexpected subject cells")
    for subject, standard, level in zip(subjects, standards, [*levels, None][:7]):
        if standard is None:
            continue
        if standard not in STANDARDS:
            raise StarFormatError(f"{code}: unknown standard {standard!r}")
        grade = re.fullmatch(r"(\d+)級分", level or "")
        row.thresholds[subject] = {"standard": standard, **({"level": int(grade.group(1))} if grade else {})}
    # A skills test whose name wraps ("體育(百\n分等級)") is one test, not two.
    skills, bars, points = _lines(c[7]), _lines(c[8]), _lines(c[9])
    if len(skills) != len(bars):
        skills = ["".join(s or "" for s in skills)] if len(bars) == 1 else []
    for n, (skill, bar) in enumerate(zip(skills, bars)):
        if skill and bar:
            row.skills[skill] = {"standard": bar, **({"points": points[n]} if n < len(points) and points[n] else {})}
    items = _lines(c[10])
    for number, (admitted, cutoffs) in enumerate(((c[11], c[12]), (c[13], c[14])), start=1):
        rnd = _round(number, admitted, items, cutoffs, code)
        if rnd:
            row.rounds.append(rnd)
    return row


def parse_star_pdf(data: bytes) -> tuple[str, str, list[StarRow]]:
    """(school code, school name, rows). Rows for reserved extra places are left out."""
    rows: list[StarRow] = []
    school = None
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            school = school or SCHOOL.search(page.extract_text() or "")
            for table in page.extract_tables():
                for cells in table:
                    if not re.fullmatch(r"\d{5}", (cells[0] or "").strip()):
                        continue
                    if len(cells) != COLUMNS:
                        raise StarFormatError(f"row {cells[0]} has {len(cells)} columns, not {COLUMNS}")
                    if EXTRA_PLACES in re.sub(r"\s", "", cells[1] or ""):
                        continue
                    rows.append(_row(cells))
    if school is None:
        raise StarFormatError("no school name in the file")
    return school.group(1), school.group(2), rows
