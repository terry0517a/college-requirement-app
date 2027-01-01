"""Admission of technical universities by GSAT scores (科技校院四年制申請入學)."""
import io
import re
from dataclasses import dataclass

import pdfplumber

from collegedata.parsers.cac_sieve import normalize_program_name
from collegedata.parsers.xlsx import read_sheet

SUBJECTS = ("國文", "英文", "數學A", "數學B", "社會", "自然")
MAX_LEVEL = 15
REQUIRED = ("學校", "志願代碼", "系（組）、學程名稱", "招生名額", *(f"{s}權重" for s in SUBJECTS))
GSAT_AVERAGE = "學科能力測驗加權平均成績"
EMPTY = {"", "-", "--", "---", "無"}


class JctvFormatError(ValueError):
    pass


@dataclass
class TechRule:
    code: str
    school: str
    program: str
    requirement: dict


@dataclass
class TechScreen:
    code: str
    school: str
    program: str
    min_score: float | None
    apcs_level: float | None
    apcs_score: float | None


def school_name(raw: str) -> str:
    """'嘉藥學校財團法人嘉南藥理大學' -> '嘉南藥理大學'."""
    return re.sub(r"^.*財團法人", "", re.sub(r"\s+", "", raw))


def _num(raw: str | None) -> float | None:
    s = re.sub(r"[\s,]", "", raw or "")
    return None if s in EMPTY else float(s)


def _int(raw: str | None) -> int | None:
    n = _num(raw)
    return None if n is None else int(n)


def _rule(row: dict[str, str]) -> TechRule:
    weights = {s: w for s in SUBJECTS if (w := _num(row[f"{s}權重"]))}
    items, tiebreak, average = [], [], None
    for n in range(1, 8):
        item = row.get(f"同分參酌順序{n}評分項目", "")
        if item in EMPTY:
            continue
        name = item.replace("學科能力測驗成績", "學測級分")
        tiebreak.append("學測加權平均" if item == GSAT_AVERAGE else name)
        share = _num(row.get(f"同分參酌順序{n}評分項目之占總成績比例"))
        if share is None:
            continue
        if item == GSAT_AVERAGE:
            average = share
        else:
            items.append({"name": name, "pct": share})
    return TechRule(row["志願代碼"], school_name(row["學校"]), normalize_program_name(row["系（組）、學程名稱"], None), {
        "code": row["志願代碼"],
        "weights": weights,
        "quota": _int(row["招生名額"]),
        "interviews": _int(row.get("預計複試人數")),
        "fee": _int(row.get("第二階段複試費")),
        "gender": None if row.get("性別要求", "") in EMPTY | {"未要求"} else row["性別要求"],
        "gsat_pct": average,
        "items": items,
        "tiebreak": tiebreak,
    })


def parse_rules(data: bytes) -> list[TechRule]:
    rows = read_sheet(data)
    missing = [c for c in REQUIRED if not rows or c not in rows[0]]
    if missing:
        raise JctvFormatError(f"columns missing from the rules sheet: {', '.join(missing)}")
    return [_rule(r) for r in rows if r["志願代碼"]]


def parse_screens(data: bytes) -> list[TechScreen]:
    """The first-stage minimum of each programme: the weighted GSAT average on a scale of 100."""
    out = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for cells in table:
                    c = [re.sub(r"\s+", "", x or "") for x in cells]
                    if not re.fullmatch(r"\d{6}", c[0]):
                        continue
                    if len(c) != 6:
                        raise JctvFormatError(f"row {c[0]} has {len(c)} columns, not 6")
                    out.append(TechScreen(c[0], school_name(c[1]), normalize_program_name(c[2], None), _num(c[3]), _num(c[4]), _num(c[5])))
    return out
