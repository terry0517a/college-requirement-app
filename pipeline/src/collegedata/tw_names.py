"""Names of Taiwanese programmes: one key per programme, and the one-character misreading rule.

The sources spell one programme in several ways (台 or 臺, with or without brackets around the
group, "." or "・" between campus and group), and a screening image is read by OCR, which now and
then gets one character wrong. Nothing here decides what a programme is called on the site: the
key only answers "are these two names of one school the same programme?".
"""
import re
import unicodedata
from typing import Iterable

# Variant characters the official texts themselves mix (CAC writes 臺, UAC often 台; one rules
# page spells 導覽 as 導覧).
_VARIANTS = str.maketrans({"台": "臺", "覧": "覽"})
_DASHES = re.compile(r"[\u2010-\u2015\u2212_]")
_DROPPED = re.compile(r"[\s・·‧.•∙･()\[\]{}「」『』《》〈〉【】〔〕、,;:/]")

# Characters that tell two real programmes of one department apart. A pair of them is never a
# misreading: 甲組 and 乙組, A組 and B組, (男) and (女) differ in exactly one character.
_MARKERS = frozenset("甲乙丙丁戊己庚辛壬癸一二三四五六七八九十男女")


# The majors (instruments) a music department is split into: one programme each, all under one CAC code.
MAJORS = frozenset({
    "鋼琴", "聲樂", "小提琴", "中提琴", "大提琴", "低音提琴", "豎琴", "古典吉他", "長笛", "直笛", "雙簧管",
    "單簧管/豎笛", "低音管", "薩克斯管", "法國號", "小號", "長號", "上低音號", "低音號", "擊樂", "理論作曲",
    "南胡", "箏", "琵琶", "笛",
})


def major_name(value: str) -> str:
    """An instrument as programme names carry it: without parentheses of its own."""
    return value.replace("(", "/").replace(")", "").strip("/")


def with_major(name: str, major: str | None) -> str:
    return f"{name}({major})" if major else name


def plain_major(name: str) -> str:
    """音樂學系《鋼琴》, as the star-recommendation tables write a major, spelled 音樂學系(鋼琴)."""
    return re.sub(r"《(.+)》$", lambda m: f"({major_name(m.group(1))})", name)


def match_key(name: str) -> str:
    """Two names of one school with the same key are the same programme."""
    s = unicodedata.normalize("NFKC", name).translate(_VARIANTS)
    return _DROPPED.sub("", _DASHES.sub("-", s)).upper()


def _is_marker(ch: str) -> bool:
    return ch in _MARKERS or (ch.isascii() and ch.isalnum())


_MAJOR_KEYS = sorted((match_key(m) for m in MAJORS), key=len, reverse=True)


def _major(key: str) -> str | None:
    """The instrument a key ends with; the longest one, so 上低音號 is not taken for 低音號."""
    return next((m for m in _MAJOR_KEYS if key.endswith(m)), None)


class Vocabulary:
    """Every pair of neighbouring characters seen in names a text source vouches for."""

    def __init__(self, names: Iterable[str]):
        self._pairs: set[str] = set()
        for name in names:
            key = match_key(name)
            self._pairs.update(key[i:i + 2] for i in range(len(key) - 1))

    def knows(self, pair: str) -> bool:
        return pair in self._pairs


def resolve_misread(key: str, anchors: Iterable[str], vocab: Vocabulary) -> str | None:
    """The anchor key that `key` is a one-character misreading of, or None.

    All of these must hold: exactly one anchor has the same length and differs in exactly one
    character; that character sits in a pair of neighbours no vouched name of any school contains
    (so the name as read is not made of ordinary words); the two characters are not group markers;
    and the names do not end in two different instruments (長號 and 小號, 直笛 and 長笛).
    地理學系 next to 地質學系 is a real department and stays; 土不工程學系 is 土木工程學系.
    """
    hits: list[tuple[str, int]] = []
    for anchor in anchors:
        if len(anchor) != len(key) or anchor == key:
            continue
        diff = [i for i, (a, b) in enumerate(zip(key, anchor)) if a != b]
        if len(diff) == 1:
            hits.append((anchor, diff[0]))
    if len(hits) != 1:
        return None
    anchor, i = hits[0]
    if _is_marker(key[i]) and _is_marker(anchor[i]):
        return None
    ours, theirs = _major(key), _major(anchor)
    if ours and theirs and ours != theirs:
        return None
    around = [key[j:j + 2] for j in (i - 1, i) if j >= 0 and j + 2 <= len(key)]
    if not any(not vocab.knows(pair) for pair in around):
        return None
    return anchor
