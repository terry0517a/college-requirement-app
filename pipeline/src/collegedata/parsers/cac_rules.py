"""Parsers for the CAC 校系分則查詢系統 pages (discovery, code lists, department detail)."""
from __future__ import annotations

import html as htmllib
import re
from dataclasses import dataclass, field, replace
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from urllib.parse import urljoin

SUBJECTS = ("國文", "英文", "數學A", "數學B", "社會", "自然", "英聽")
_NUMERALS = "一二三四五六七八九十"


@dataclass
class Stage2Item:
    name: str
    threshold: str | None
    pct: int | None


@dataclass
class Combo:
    """A first-stage line on several subjects taken together, e.g. 國英數A自 (their summed levels)."""
    label: str
    threshold: str | None
    multiplier: Decimal | None


@dataclass
class Major:
    """A row of a music page's table of instruments (主修樂器)."""
    name: str
    quota: int
    multiplier: Decimal | None


@dataclass
class RulesPage:
    cac_code: str
    school: str
    name: str
    quota: int
    gender: str | None
    expected_candidates: int | None
    fee: int | None
    thresholds: dict[str, str | None]
    multipliers: dict[str, Decimal | None]
    gsat_weights: dict[str, Decimal]
    stage1_pct: int | None
    items: list[Stage2Item]
    tiebreak_order: list[str]
    review_items: str | None
    exam_date: str | None
    website: str | None
    overflow_rule: str | None
    extra: dict[str, str] = field(default_factory=dict)
    combos: list[Combo] = field(default_factory=list)
    majors: list[Major] = field(default_factory=list)
    major: str | None = None   # set on the pages by_major returns


def find_system_url(query_html: str, roc: int) -> str | None:
    m = re.search(r'href="\./system/(ColQry_[^/"]+)/', query_html)
    if not m:
        return None
    return urljoin(f"https://www.cac.edu.tw/apply{roc}/query.php", f"./system/{m.group(1)}/")


def parse_total_gsd(html: str) -> list[tuple[str, str, int]]:
    return [(c, n.strip(), int(k)) for c, n, k in re.findall(r"\((\d{3})\)([^<\-]+?)\s*-(\d+)系", html)]


def parse_code_list(html: str) -> list[str]:
    return list(dict.fromkeys(re.findall(r"html/\d{3}_(\d{6})\.htm", html)))


def parse_listing_names(html: str) -> list[str]:
    """Programme names of a school's listing page, as printed before each red (code)."""
    return [n.strip() for n in re.findall(r"<br>\s*([^<>]+?)\s*<font[^>]*>\(\d{6}\)", html)]


class _Cells(HTMLParser):
    """Collects every <td> as (class tokens, inner HTML); tolerant of sloppy markup."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.cells: list[tuple[set[str], str]] = []
        self._classes: set[str] = set()
        self._buf: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "td":
            self._flush()
            self._classes = set(dict(attrs).get("class", "").split())
            self._buf = []
        elif self._buf is not None:
            self._buf.append(self.get_starttag_text())

    def handle_startendtag(self, tag, attrs):
        if self._buf is not None:
            self._buf.append(self.get_starttag_text())

    def handle_endtag(self, tag):
        if tag in ("td", "tr", "table"):
            self._flush()
        elif self._buf is not None:
            self._buf.append(f"</{tag}>")

    def handle_data(self, data):
        if self._buf is not None:
            self._buf.append(data)

    def handle_entityref(self, name):
        if self._buf is not None:
            self._buf.append(f"&{name};")

    def handle_charref(self, name):
        if self._buf is not None:
            self._buf.append(f"&#{name};")

    def _flush(self):
        if self._buf is not None:
            self.cells.append((self._classes, "".join(self._buf)))
            self._buf = None

    def close(self):
        super().close()
        self._flush()


def _text(inner: str) -> str:
    return htmllib.unescape(re.sub(r"<[^>]+>", "", inner)).strip()


def _lines(inner: str, keep_blank: bool = False) -> list[str]:
    """Split on <br>. keep_blank preserves blank lines (positional zips); trailing blanks are dropped."""
    parts = re.split(r"<br\s*/?>", inner, flags=re.I)
    out = [re.sub(r"\s+", " ", _text(p)) for p in parts]
    if keep_blank:
        while out and not out[-1]:
            out.pop()
        return out
    return [t for t in out if t]


def _multiline(inner: str) -> str:
    return "\n".join(_lines(inner))


def _compact(inner: str) -> str:
    return re.sub(r"\s+", "", _text(inner))


def _int(s: str | None) -> int | None:
    m = re.search(r"\d+", (s or "").replace(",", ""))
    return int(m.group()) if m else None


def _dec(s: str) -> Decimal | None:
    try:
        return Decimal(s.lstrip("*").strip())
    except InvalidOperation:
        return None


def _div_text(html: str, cls: str) -> str:
    m = re.search(rf'<div class="?{cls}"?[^>]*>(.*?)</div>', html, re.S)
    return _text(m.group(1)) if m else ""


_APCS_CELLS, _SKILLS_CELLS, _MAJOR_CELLS = 3, 5, 3
_SEE_MAJORS = "◎"   # in place of a multiplier: "see the table of instruments"
_SKILLS_MAJOR = "術科 主修"


def _majors(cells: list[str]) -> list[Major]:
    names, quotas, mults = (_lines(inner, keep_blank=True) for inner in cells)
    if not (len(names) == len(quotas) == len(mults)):
        raise ValueError("misaligned instrument table")
    if any(n in ("", "--") for n in names) or not all(q.isdigit() for q in quotas):
        raise ValueError(f"unreadable instrument table: {names} {quotas}")
    return [Major(n, int(q), _dec(m) if m not in ("", "--") else None) for n, q, m in zip(names, quotas, mults)]


def by_major(page: RulesPage) -> list[RulesPage]:
    """A music department's page, one copy per instrument with the places and the multiplier of that
    instrument; any other page as it is."""
    if not page.majors:
        return [page]
    pages = []
    for m in page.majors:
        parts = [page.extra[_SKILLS_MAJOR]] if _SKILLS_MAJOR in page.extra else []
        if m.multiplier is not None:
            parts.append(f"倍率 {m.multiplier}")
        extra = {**page.extra, **({_SKILLS_MAJOR: "，".join(parts)} if parts else {})}
        # the number invited to the second stage is one figure for all instruments together
        pages.append(replace(page, major=m.name, quota=m.quota, extra=extra, expected_candidates=None))
    return pages


def _at(lines: list[str], k: int) -> str | None:
    v = lines[k] if k < len(lines) else ""
    return None if v in ("", "--") else v


def _labeled(cells: list[tuple[set[str], str]]) -> dict[str, str]:
    """Label cell (class Lb) text -> inner HTML of the next cell."""
    out: dict[str, str] = {}
    for i, (cls, inner) in enumerate(cells[:-1]):
        if "Lb" in cls:
            out.setdefault(_compact(inner), cells[i + 1][1])
    return out


def parse_rules_page(html: str) -> RulesPage:
    p = _Cells()
    p.feed(html)
    p.close()
    labeled = _labeled(p.cells)
    if "校系代碼" not in labeled:
        raise ValueError("not a rules page")

    def val(label: str) -> str | None:
        return _text(labeled[label]) if label in labeled else None

    if "招生名額" not in labeled:
        raise ValueError("not a rules page")
    raw_quota = _text(labeled["招生名額"]).replace(",", "")
    if not raw_quota.isdigit():
        raise ValueError(f"quota not numeric: {raw_quota!r}")
    quota = int(raw_quota)
    gender = val("性別要求")
    if gender in (None, "", "無"):
        gender = None

    g3 = [(i, inner) for i, (cls, inner) in enumerate(p.cells) if "g3" in cls]
    # 8 cells, plus 3 for an APCS group (subject, level, multiplier) or 5 for a skills test
    # (item, level, multiplier, scoring, share of the total). A music department has a second table
    # under the skills test: instrument, places, multiplier.
    majors: list[Major] = []
    if len(g3) == 8 + _SKILLS_CELLS + _MAJOR_CELLS and any(_compact(inner) == "主修樂器" for _, inner in p.cells):
        majors = _majors([inner for _, inner in g3[-_MAJOR_CELLS:]])
        g3 = g3[:-_MAJOR_CELLS]
    if g3 and len(g3) not in (8, 8 + _APCS_CELLS, 8 + _SKILLS_CELLS):
        raise ValueError(f"unexpected g3 cell count: {len(g3)}")

    thresholds: dict[str, str | None] = {s: None for s in SUBJECTS}
    multipliers: dict[str, Decimal | None] = {s: None for s in SUBJECTS}
    gsat_weights: dict[str, Decimal] = {}
    items: list[Stage2Item] = []
    tiebreak: list[str] = []
    stage1_pct = None
    extra: dict[str, str] = {}
    combos: list[Combo] = []
    if g3:
        subjects, thr_lines, mul_lines, wts, pct_cell, names, item_thr, item_pct = (
            _lines(inner, keep_blank=True) for _, inner in g3[:8]
        )
        if not (len(subjects) == len(thr_lines) == len(mul_lines) == len(wts)):
            raise ValueError("misaligned first-stage cells")
        for k, subj in enumerate(subjects):
            level = thr_lines[k] if thr_lines[k] not in ("", "--") else None
            multiplier = _dec(mul_lines[k]) if mul_lines[k] not in ("", "--") else None
            if subj not in thresholds:
                # not one subject but several taken together; the line still screens applicants
                if subj not in ("", "--") and (level is not None or multiplier is not None):
                    combos.append(Combo(subj, level, multiplier))
                continue
            if level is not None:
                thresholds[subj] = level
            multipliers[subj] = multiplier
            if wts[k].startswith("*"):
                w = _dec(wts[k])
                if w is not None:
                    gsat_weights[subj] = w
        stage1_pct = _int(" ".join(pct_cell))
        if names:
            if not (len(names) == len(item_thr) == len(item_pct)):
                raise ValueError("misaligned second-stage cells")
            items = [
                Stage2Item(name=n, threshold=item_thr[k] if item_thr[k] not in ("", "--") else None,
                           pct=_int(item_pct[k]))
                for k, n in enumerate(names)
            ]
        more = [_lines(inner, keep_blank=True) for _, inner in g3[8:]]
        if more:
            label = "APCS" if len(more) == _APCS_CELLS else "術科"
            for k, name in enumerate(more[0]):
                level, mult = _at(more[1], k), _at(more[2], k)
                if mult == _SEE_MAJORS:
                    mult = None
                parts = [level] if level else []
                if mult:
                    parts.append(f"倍率 {mult}")
                if name not in ("", "--") and parts:
                    extra[f"{label} {name}"] = "，".join(parts)
            if len(more) == _SKILLS_CELLS:
                skills_pct = _int(" ".join(more[4]))
                if skills_pct:
                    items.append(Stage2Item(name="術科考試", threshold=None, pct=skills_pct))
        if g3[-1][0] + 1 < len(p.cells):
            tiebreak = [re.sub(rf"^[{_NUMERALS}]、\s*", "", ln) for ln in _lines(p.cells[g3[-1][0] + 1][1])]

    review = None
    for i, (cls, inner) in enumerate(p.cells[:-1]):
        if "g3" not in cls and _compact(inner) == "審查資料":
            m = re.search(r"項目：(.*)", p.cells[i + 1][1], re.S)
            if m:
                review = re.split(r"※|說明：", _text(m.group(1)))[0].strip() or None
            break

    exam = " ".join(_lines(labeled["指定項目甄試日期"])) if "指定項目甄試日期" in labeled else None
    website = None
    for line in _lines(labeled.get("備註", "")):
        wm = re.search(r"https?://\S+", line)
        if wm:
            website = wm.group().rstrip("。")
            break
    school, dept = _div_text(html, "colname"), _div_text(html, "gsdname")
    if not school or not dept:
        raise ValueError("not a rules page")

    return RulesPage(
        cac_code=_text(labeled["校系代碼"]),
        school=school,
        name=dept,
        quota=quota,
        gender=gender,
        expected_candidates=_int(val("預計甄試人數")),
        fee=_int(val("指定項目甄試費")),
        thresholds=thresholds,
        multipliers=multipliers,
        gsat_weights=gsat_weights,
        stage1_pct=stage1_pct,
        items=items,
        tiebreak_order=tiebreak,
        review_items=review,
        exam_date=exam or None,
        website=website,
        overflow_rule=_multiline(labeled["同級分(分數)超額篩選方式"]) or None if "同級分(分數)超額篩選方式" in labeled else None,
        extra=extra,
        combos=combos,
        majors=majors,
    )
