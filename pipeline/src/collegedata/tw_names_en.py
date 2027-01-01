"""English names of Taiwanese programmes, translated by this site.

No admission body publishes its programme names in English, so the site translates them itself and says
so on the pages that show them. A name is taken apart (「資訊管理學系(人工智慧組)」 is a department, a
subject and a group) and every part is looked up in config/tw_program_terms_en.csv. A name with a part
the table does not know stays Chinese: nothing is guessed.
"""
import csv
import re
from functools import lru_cache
from pathlib import Path

CONFIG = Path(__file__).resolve().parents[2] / "config" / "tw_program_terms_en.csv"

# What a name's parts end with, longest first, and how the part reads with and without a subject.
UNITS = [
    ("國際學士學位學程", "International Bachelor's Program in {}", "International Bachelor's Program"),
    ("學士學位學程", "Bachelor's Program in {}", "Bachelor's Program"),
    ("學位學程", "Bachelor's Program in {}", "Bachelor's Program"),
    ("國際學士班", "International Bachelor's Program in {}", "International Bachelor's Program"),
    ("學士班", "Bachelor's Program in {}", "Bachelor's Program"),
    ("大一大二不分系", "{}, First- and Second-Year Undeclared", "First- and Second-Year Undeclared"),
    ("大一不分系", "{}, First-Year Undeclared", "First-Year Undeclared"),
    ("全校不分系", "{}, University-Wide Undeclared", "University-Wide Undeclared"),
    ("不分系", "{}, Undeclared", "Undeclared"),
    ("學程", "Program in {}", "Program"),
    ("學系", "Department of {}", "Department"),
    ("學院", "College of {}", "College"),
    ("系", "Department of {}", "Department"),
]
_UNIT = re.compile("^(.*?)(" + "|".join(z if z != "系" else "系(?!統|列)" for z, _, _ in UNITS) + ")(.*)$")
_BRACKETS = re.compile(r"[(（《]([^()（）《》]*)[)）》]")
_JOINERS = re.compile(r"[與及暨和、]")
_LETTER = dict(zip("甲乙丙丁戊己庚辛一二三", "ABCDEFGH123"))
_NUMBERED = re.compile(r"^(.*?)(?:組)?第?([A-H甲乙丙丁戊己庚辛一二三]|[1-9])(?:組)?$")
_EDGE = " -–—:：.·・,，"


@lru_cache(maxsize=1)
def _tables() -> dict[str, dict[str, str]]:
    found: dict[str, dict[str, str]] = {"unit": {}, "term": {}, "prefix": {}, "suffix": {}}
    with CONFIG.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            found[row["kind"]][row["zh"]] = row["en"]
    return found


def _joined(one: str, two: str) -> str:
    """Two subjects as one list: "Leisure and Recreation" with "Sports" has one "and".

    "Food and Beverage Management" stays whole: what follows its "and" is more than one word.
    """
    items: list[str] = []
    for part in (one, two):
        listed = re.split(r", | and ", part)
        items += listed if all(" " not in x for x in listed[1:]) else [part]
    return ", ".join(items[:-1]) + " and " + items[-1]


@lru_cache(maxsize=None)
def term(zh: str) -> str | None:
    """A subject in English: known as it stands, two known subjects joined, or a known one with a known start or end."""
    tables = _tables()
    terms, prefixes, suffixes = tables["term"], tables["prefix"], tables["suffix"]
    if zh in terms:
        return terms[zh]
    for m in _JOINERS.finditer(zh):
        left, right = zh[:m.start()], zh[m.end():]
        one, two = term(left) or prefixes.get(left), term(right) or suffixes.get(right)
        if one and two:
            return _joined(one, two)
    for size in range(min(4, len(zh) - 1), 0, -1):
        stem, end = zh[:-size], zh[-size:]
        if end in suffixes and (known := prefixes.get(stem) or term(stem)):
            return f"{known} {suffixes[end]}"
    for size in range(min(4, len(zh) - 1), 0, -1):
        start, rest = zh[:size], zh[size:]
        if start in prefixes and (known := term(rest)):
            return f"{prefixes[start]} {known}"
    return None


def _unit(subject: str, ending: str) -> str | None:
    if whole := _tables()["unit"].get(subject + ending):
        return whole
    _, with_subject, alone = next(u for u in UNITS if u[0] == ending)
    lead = ""
    if ending.endswith(("學程", "學士班")):
        for tail, word in (("全英語", "English-Taught "), ("英語", "English-Taught "), ("雙", "Dual ")):
            if subject.endswith(tail):
                subject, lead = subject[:-len(tail)], word
                break
    if not subject:
        return lead + alone
    known = term(subject)
    return None if known is None else lead + with_subject.format(known)


def _group(text: str) -> str | None:
    """「人工智慧組」, 「公費生A組」, 「桃園校區」, 「主修:會計」."""
    text = text.strip(_EDGE)
    if text.startswith("主修"):
        known = _group(text[2:].strip(_EDGE))
        return known and f"{known} Major"
    if text in ("甲類", "乙類"):
        return f"Category {_LETTER[text[0]]}"
    for tail, word in (("領域", "Field"), ("主修", "Major"), ("專長", "Specialty")):
        if text.endswith(tail) and (known := term(text[:-len(tail)])):
            return f"{known} {word}"
    if known := term(text):
        return known
    if (m := _NUMBERED.match(text)) and (not m[1] or term(m[1])):
        letter = _LETTER.get(m[2], m[2])
        return f"{term(m[1])} Group {letter}" if m[1] else f"Group {letter}"
    if text.endswith("組") and (known := term(text[:-1])):
        return f"{known} Group"
    head, sep, detail = text.partition("組")   # 「社會學組社區實務組」: a group within a group
    if detail.strip(_EDGE) and (one := _group(head + sep)) and (two := _group(detail)):
        return f"{one}, {two}"
    return None


def _parts(text: str) -> tuple[list[str | None], list[str | None]]:
    """(units, groups) of a stretch of a name without brackets, in English; None for a part not known."""
    units: list[str | None] = []
    while text and (m := _UNIT.match(text)):
        units.append(_unit(m[1].strip(_EDGE), m[2]))
        text = m[3].strip(_EDGE)
    return units, [_group(t) for t in re.split(r"[.·・]", text) if t.strip(_EDGE)] if text else []


def english_name(zh: str) -> str | None:
    units: list[str | None] = []
    groups: list[str | None] = []
    for i, piece in enumerate(_BRACKETS.split(zh)):
        found, rest = _parts(piece.strip(_EDGE))
        if i % 2:                      # inside brackets: a department there is a detail as well
            groups += found + rest
        else:
            units += found
            groups += rest
    if not units or None in units or None in groups:
        return None
    return ", ".join(units) + (f" ({', '.join(groups)})" if groups else "")
