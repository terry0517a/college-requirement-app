import pathlib
from decimal import Decimal
import pytest
from collegedata.parsers.cac_sieve import parse_sieve_image, map_headers

FIX = pathlib.Path(__file__).with_name("fixtures") / "cac"

@pytest.fixture(scope="module")
def crop():
    return parse_sieve_image((FIX / "115_001_crop.png").read_bytes(), "001")

def test_crop_rows_and_groups(crop):
    assert crop.rows_skipped == 0 and crop.groups == ["一般校系"]
    assert [r.cac_code for r in crop.rows][:4] == ["001012", "001022", "001032", "001042"]
    assert len(crop.rows) >= 10

def test_chinese_literature_row(crop):
    r = next(r for r in crop.rows if r.cac_code == "001012")
    assert (r.name, r.quota, r.gender, r.group) == ("中國文學系", 23, None, "一般校系")
    assert r.thresholds == {"國文": "前標", "英文": "均標", "數學A": "均標", "數學B": "均標", "社會": "均標", "自然": None, "英聽": None}
    assert r.multipliers == {"國文": Decimal("3"), "英文": Decimal("6"), "數學A": None, "數學B": None, "社會": Decimal("8"), "自然": None, "學測科目組合": None}
    assert [(s.order, s.label, s.min_score) for s in r.sieve] == [(1, "社會10", Decimal("10")), (2, "英文10", Decimal("10")), (3, "國文15", Decimal("15"))]
    assert r.overflow_tiebreak is True

def test_gender_split_rows(crop):
    rows = [r for r in crop.rows if r.cac_code == "001082"]
    assert [(r.gender, r.name, r.quota) for r in rows] == [("男", "戲劇學系", 8), ("女", "戲劇學系", 9)]
    assert rows[0].sieve[2].label == "國英數B社43" and rows[1].sieve[2].label == "國英數B社45"
    assert rows[0].sieve[2].subjects == ["國文", "英文", "數學B", "社會"]

def test_listening_and_two_line_sieve(crop):
    foreign = next(r for r in crop.rows if r.cac_code == "001022")
    assert foreign.thresholds["英聽"] == "A" and foreign.multipliers["英文"] == Decimal("2.5")
    psych = next(r for r in crop.rows if r.cac_code == "001132")
    assert psych.sieve[0].subjects == ["英文", "數學A", "自然"] and psych.sieve[0].min_score == Decimal("41")
    assert psych.multipliers["英文"] == Decimal("2.5") and psych.multipliers["數學A"] == Decimal("2.5")

def test_apcs_table_base_fields():
    res = parse_sieve_image((FIX / "115_001_apcs_crop.png").read_bytes(), "001")
    r = next(r for r in res.rows if r.cac_code == "001592")
    assert (r.name, r.quota) == ("資訊工程學系(APCS組)", 4)
    assert "APCS" in r.group

def test_map_headers_requires_base_columns():
    assert map_headers(["校系代碼", "性別要求", "校系名稱"]) is None
    m = map_headers(["校系代碼", "性別要求", "校系名稱", "招生名額", "國文", "英文", "國文", "英文", "篩選順序一", "同級分超額篩選"])
    assert m[4] == ("thresholds", "國文") and m[6] == ("multipliers", "國文") and m[8] == ("sieve", "sieve1") and m[9] == ("base", "overflow")


# ---------------------------------------------------------------- fake-engine tests
import io
import logging

import numpy as np
from PIL import Image, ImageDraw

from collegedata.parsers import cac_sieve
from collegedata.parsers.cac_sieve import RapidOcrEngine

COL_W, ROW_H = 160, 40
CORE = ["國文", "英文", "數學A", "數學B", "社會", "自然"]
BASE = ["校系代碼", "性別要求", "校系名稱", "招生名額", "篩選順序一", "同級分超額篩選"]
HEADER = BASE + CORE + CORE   # 一般校系 tables must carry the six core subjects as thresholds and multipliers


class FakeOcr:
    """Identifies a cell by the width of its ink block, so each distinct text gets its own width."""

    def __init__(self, blank=()):
        self.widths: dict[str, int] = {}
        self.blank = set(blank)   # texts whose ink the engine cannot read

    def width_for(self, text: str) -> int:
        return self.widths.setdefault(text, 20 + 3 * len(self.widths))

    def recognize(self, line):
        w = int((line < 110).any(axis=0).sum())
        text = next(t for t, x in self.widths.items() if x == w)
        return "" if text in self.blank else text


def make_tables(ocr: FakeOcr, tables: list[tuple[str | None, list[list[str]]]]) -> bytes:
    """Stack tables vertically; each may have a text line (its group marker) in the gap above it."""
    ncol = max(len(rows[0]) for _, rows in tables)
    height = 20 + sum(30 + len(rows) * ROW_H for _, rows in tables) + 40
    img = Image.new("L", (ncol * COL_W + 20, height), 255)
    d = ImageDraw.Draw(img)
    y = 20
    for k, (marker, rows) in enumerate(tables):
        if k > 0 or marker:
            y += 30
        if marker:
            d.rectangle([20, y - 22, 20 + ocr.width_for(marker) - 1, y - 9], fill=0)
        n = len(rows[0])
        for r in range(len(rows) + 1):
            d.line([(10, y + r * ROW_H), (10 + n * COL_W, y + r * ROW_H)], fill=0, width=2)
        for c in range(n + 1):
            d.line([(10 + c * COL_W, y), (10 + c * COL_W, y + len(rows) * ROW_H)], fill=0, width=2)
        for r, row in enumerate(rows):
            for c, text in enumerate(row):
                if text:
                    x0, y0 = 10 + c * COL_W + 12, y + r * ROW_H + 12
                    d.rectangle([x0, y0, x0 + ocr.width_for(text) - 1, y0 + 13], fill=0)
        y += len(rows) * ROW_H
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def make_table(ocr: FakeOcr, rows: list[list[str]]) -> bytes:
    return make_tables(ocr, [(None, rows)])


def _pad(row: list[str], n: int) -> list[str]:
    return row + [""] * (n - len(row))


def parse_rows(*data_rows, header=HEADER, ocr=None):
    ocr = ocr or FakeOcr()
    png = make_table(ocr, [header, *(_pad(r, len(header)) for r in data_rows)])
    return parse_sieve_image(png, "001", ocr=ocr)


GOOD = ["001012", "無", "中國文學系", "23", "社會10", "*"]


def test_fake_engine_happy_path():
    res = parse_rows(GOOD)
    assert res.rows_skipped == 0 and res.rows[0].overflow_tiebreak is True
    assert res.rows[0].name == "中國文學系" and res.groups == ["一般校系"]


def test_unparseable_sieve_cell_skips_row():
    res = parse_rows(GOOD[:4] + ["社會ＸＸ", "*"], GOOD)
    assert res.rows_skipped == 1 and len(res.rows) == 1
    assert any("skip row" in w for w in res.warnings)


@pytest.mark.parametrize("cell,expected", [("", False), ("--", False), ("*", True), ("水", True)])
def test_overflow_values(cell, expected):
    res = parse_rows(GOOD[:5] + [cell])
    assert res.rows_skipped == 0 and res.rows[0].overflow_tiebreak is expected


def test_unrecognised_overflow_skips_row():
    res = parse_rows(GOOD[:5] + ["E"])
    assert res.rows_skipped == 1 and res.rows == []


def test_misread_code_on_first_data_row_is_counted():
    res = parse_rows(["00101", "無", "中國文學系", "23", "社會10", "*"], GOOD)
    assert res.rows_skipped == 1 and [r.cac_code for r in res.rows] == ["001012"]


def test_name_repair_logs(caplog):
    with caplog.at_level(logging.WARNING, logger=cac_sieve.__name__):
        res = parse_rows(["001082", "男", "劇學系", "8", "社會10", ""])
    assert res.rows[0].name == "戲劇學系" and res.rows[0].gender == "男"
    assert "name repaired" in caplog.text


class RaisingOcr(FakeOcr):
    def recognize(self, line):
        raise RuntimeError("boom")


def test_engine_exception_becomes_warning_not_crash():
    ocr = RaisingOcr()
    res = parse_rows(GOOD, ocr=ocr)
    assert res.rows == [] and any("ocr failed" in w for w in res.warnings)


def test_real_engine_survives_very_wide_line():
    line = np.full((16, 2100), 255, dtype=np.uint8)
    line[:, 10:2000:7] = 0
    assert isinstance(RapidOcrEngine().recognize(line), str)


def test_two_row_header_with_base_columns_on_first_row():
    row1 = ["校系代碼", "性別要求", "校系名稱", "招生名額", "", "篩選順序一"] + [""] * 11
    row2 = ["", "", "", "", "國文", ""] + CORE[1:] + CORE
    ocr = FakeOcr()
    png = make_table(ocr, [row1, row2, _pad(["001012", "無", "中國文學系", "23", "前標", "社會10"], 17)])
    res = parse_sieve_image(png, "001", ocr=ocr)
    assert res.rows_skipped == 0 and res.rows[0].thresholds["國文"] == "前標"


# ---------------------------------------------------------------- final-review fixes

def test_unrecognised_header_counts_its_data_rows():
    bad = ["校系代碼", "性別要求", "招生名額", "篩選順序一"]   # no 校系名稱
    res = parse_rows(GOOD[:2] + GOOD[3:5], GOOD[:2] + GOOD[3:5], GOOD[:2] + GOOD[3:5], header=bad)
    assert res.rows == [] and res.rows_skipped == 3
    assert any("skip table" in w for w in res.warnings)


def test_unreadable_ink_is_not_no_requirement():
    row = GOOD + ["前標"]   # 國文 threshold has ink, but the engine returns ""
    res = parse_rows(row, GOOD, ocr=FakeOcr(blank={"前標"}))
    assert res.rows_skipped == 1 and [r.cac_code for r in res.rows] == ["001012"]
    assert res.rows[0].thresholds["國文"] is None


def test_general_table_without_core_multipliers_is_skipped():
    header = BASE + CORE + CORE[:5]   # 自然 multiplier missing
    res = parse_rows(GOOD, GOOD, header=header)
    assert res.rows == [] and res.rows_skipped == 2
    assert any("core subjects" in w for w in res.warnings)


def test_special_group_needs_no_core_subjects():
    ocr = FakeOcr()
    png = make_tables(ocr, [("【檢定、倍率篩選APCS校系】", [BASE, GOOD])])
    res = parse_sieve_image(png, "001", ocr=ocr)
    assert res.rows_skipped == 0 and res.groups == ["檢定、倍率篩選APCS校系"]
    assert res.rows[0].group == "檢定、倍率篩選APCS校系"


def test_table_without_marker_continues_previous_group():
    ocr = FakeOcr()
    second = ["001022", "無", "外國語文學系", "20", "英文10", ""]
    png = make_tables(ocr, [("【檢定、倍率篩選APCS校系】", [BASE, GOOD]), (None, [BASE, second])])
    res = parse_sieve_image(png, "001", ocr=ocr)
    assert res.groups == ["檢定、倍率篩選APCS校系", "檢定、倍率篩選APCS校系"]
    assert [r.group for r in res.rows] == ["檢定、倍率篩選APCS校系"] * 2
    assert any("continuing" in w for w in res.warnings)


def test_plus_split_subjects_are_validated():
    from collegedata.parsers.cac_sieve import expand_subjects, parse_sieve_cell
    assert expand_subjects("英文+數學A") == ["英文", "數學A"]
    assert expand_subjects("英文+奇怪") == []
    lv = parse_sieve_cell("(英文+奇怪)20")
    assert lv.subjects == [] and lv.label == "(英文+奇怪)20"


def test_sieve_score_above_subject_maximum_skips_row():
    res = parse_rows(GOOD[:4] + ["社會16", "*"], GOOD)
    assert res.rows_skipped == 1 and len(res.rows) == 1
    res = parse_rows(GOOD[:4] + ["(英文+數學A)30", "*"])
    assert res.rows_skipped == 0


def test_raw_cells_logged_at_debug(caplog):
    with caplog.at_level(logging.DEBUG, logger=cac_sieve.__name__):
        parse_rows(GOOD)
    assert "001012" in caplog.text and "中國文學系" in caplog.text


# ---------------------------------------------------------------- v5-model confusions (113/114 台大)

def test_header_she_zeng_maps_to_social():
    m = map_headers(["校系代碼", "校系名稱", "招生名額", "社曾", "社曾"])
    assert m[3] == ("thresholds", "社會") and m[4] == ("multipliers", "社會")


def test_header_subject_combination_with_its_first_glyph_misread():
    m = map_headers(["校系代碼", "校系名稱", "招生名額", "國文", "經測科目組合"])
    assert m[4] == ("multipliers", "學測科目組合")


def test_header_math_a_read_as_he_maps_to_math_a():
    # 115/002, 004-009, 011 (GitHub runner): the A of 數學A read as 合, cut-off 篩/選 glyphs prefix it
    m = map_headers(["校系代碼", "校系名稱", "招生名額", "數學合", "定標數學B", "?數學合", "篩選倍數學B"])
    assert m[3] == ("thresholds", "數學A") and m[5] == ("multipliers", "數學A")
    assert m[4] == ("thresholds", "數學B") and m[6] == ("multipliers", "數學B")


def test_she_zeng_not_rewritten_in_data_cells():
    assert cac_sieve.expand_subjects("社曾") == []


@pytest.mark.parametrize("marker,group", [
    ("(一般校系】", "一般校系"), ("(檢定、倍率篩選APCS校系)", "檢定、倍率篩選APCS校系"),
    ("（一般校系）", "一般校系"), ("[一般校系]", "一般校系"), ("【一般校系】", "一般校系"),
])
def test_bracket_lookalikes_recognised_as_group_marker(marker, group):
    ocr = FakeOcr()
    png = make_tables(ocr, [(marker, [HEADER, _pad(GOOD, len(HEADER))])])
    res = parse_sieve_image(png, "001", ocr=ocr)
    assert res.groups == [group] and res.rows_skipped == 0


def test_division_sign_is_overflow_star():
    res = parse_rows(GOOD[:5] + ["÷"])
    assert res.rows_skipped == 0 and res.rows[0].overflow_tiebreak is True


def test_repeated_dots_collapse_in_numbers():
    assert cac_sieve.parse_multiplier("2..5") == Decimal("2.5")
    lv = cac_sieve.parse_sieve_cell("英文12..5")
    assert lv.min_score == Decimal("12.5")


def test_real_engine_rejects_wrong_model_checksum(monkeypatch):
    monkeypatch.setattr(RapidOcrEngine, "MODEL_SHA256", "0" * 64)
    with pytest.raises(RuntimeError):
        RapidOcrEngine()


# ---------------------------------------------------------------- 113 / 114 golden crops (values read from the images)

def _th(chi, eng, ma, mb, soc, nat=None, lis=None):
    return {"國文": chi, "英文": eng, "數學A": ma, "數學B": mb, "社會": soc, "自然": nat, "英聽": lis}


def _mu(chi=None, eng=None, ma=None, mb=None, soc=None, nat=None, combo=None):
    vals = (chi, eng, ma, mb, soc, nat, combo)
    return {k: None if v is None else Decimal(v) for k, v in zip(cac_sieve.MULTIPLIER_KEYS, vals)}


GOLDEN = {
    "114": [
        ("001012", None, "中國文學系", 23, _th("前標", "均標", "均標", "均標", "均標"), _mu(chi="3", eng="6", soc="8"),
         ["社會13", "英文12", "國文15"], True),
        ("001022", None, "外國語文學系", 49, _th("前標", "頂標", "均標", "均標", "前標", None, "A"), _mu(eng="2.5"),
         ["英文15"], True),
        ("001072", None, "日本語文學系", 25, _th("前標", "前標", "均標", "均標", "前標"),
         _mu(chi="3", eng="3", soc="4", combo="5"), ["國英社41", "社會14", "(國文+英文)27"], True),
        ("001082", "男", "戲劇學系", 8, _th("前標", "前標", None, "均標", "均標"),
         _mu(chi="5", eng="3", mb="10", soc="15", combo="8"),
         ["社會10", "數學B6", "國英數B社41", "國文12", "英文13"], False),
    ],
    "113": [
        ("001012", None, "中國文學系", 23, _th("前標", "均標", "均標", "均標", "均標"), _mu(chi="3", eng="6", soc="8"),
         ["社會12", "英文10", "國文15"], True),
        ("001032", None, "歷史學系", 23, _th("前標", "前標", None, "均標", "前標"), _mu(chi="6", eng="4", soc="3"),
         ["國文13", "英文13", "社會15"], True),
        ("001052", None, "人類學系", 13, _th(None, "均標", None, None, "均標"), _mu(eng="5", combo="2.5"),
         ["英文14", "國英數B社53"], True),
        ("001082", "女", "戲劇學系", 9, _th("前標", "前標", None, "均標", "均標"),
         _mu(chi="5", eng="3", mb="10", soc="15", combo="8"),
         ["社會10", "數學B6", "國英數B社45", "國文13", "英文14"], False),
    ],
}


@pytest.mark.parametrize("year", ["114", "113"])
def test_older_year_crop_golden(year):
    res = parse_sieve_image((FIX / f"{year}_001_crop.png").read_bytes(), "001")
    assert res.rows_skipped == 0 and res.groups == ["一般校系"], res.warnings
    for code, gender, name, quota, th, mu, sieve, overflow in GOLDEN[year]:
        r = next(r for r in res.rows if r.cac_code == code and r.gender == gender)
        assert (r.name, r.quota, r.group) == (name, quota, "一般校系")
        assert r.thresholds == th and r.multipliers == mu, r.raw_cells
        assert [s.label for s in r.sieve] == sieve, r.raw_cells
        assert [s.order for s in r.sieve] == list(range(1, len(sieve) + 1))
        assert r.overflow_tiebreak is overflow


def test_dot_inside_quota_is_noise():
    assert cac_sieve.parse_quota("1.1") == 11 and cac_sieve.parse_quota("23.") == 23


def test_113_single_glyph_confusions():
    assert cac_sieve.parse_listening("合") == "A"
    assert cac_sieve.parse_multiplier("u") == Decimal("5")
    lv = cac_sieve.parse_sieve_cell("社曾12")
    assert lv.label == "社會12" and lv.subjects == ["社會"]
    res = parse_rows(["001032", "海", "歴史學系", "23", "國文13", "r"])
    assert res.rows_skipped == 0
    r = res.rows[0]
    assert (r.gender, r.name, r.overflow_tiebreak) == (None, "歷史學系", True)


def test_sieve_cell_repairs_the_glyphs_left_in_the_stored_results():
    # A and B in lower case, 會 read as 盲, 數 as 敷, 觀 as its Japanese form
    for read, label, subjects, score in [
        ("數學b8", "數學B8", ["數學B"], 8),
        ("(國文+英文+社盲)29", "(國文+英文+社會)29", ["國文", "英文", "社會"], 29),
        ("數b社23", "數B社23", ["數學B", "社會"], 23),
        ("英數a24", "英數A24", ["英文", "數學A"], 24),
        ("英敷B社30", "英數B社30", ["英文", "數學B", "社會"], 30),
        ("(APCS観念題+APCS實作題)5", "(APCS觀念題+APCS實作題)5", [], 5),
    ]:
        lv = cac_sieve.parse_sieve_cell(read)
        assert (lv.label, lv.subjects, lv.min_score) == (label, subjects, score)


def test_square_blob_in_overflow_column_is_star_even_if_read_as_dash():
    class DashOcr(FakeOcr):
        def recognize(self, line):
            if (line < 110).any(axis=0).sum() == 14:   # the square blob drawn below
                return "-"
            return super().recognize(line)
    ocr = DashOcr()
    png = make_table(ocr, [HEADER, _pad(GOOD[:5], len(HEADER))])
    img = Image.open(io.BytesIO(png)).convert("L")
    ImageDraw.Draw(img).rectangle([10 + 5 * COL_W + 12, 20 + ROW_H + 12, 10 + 5 * COL_W + 25, 20 + ROW_H + 25], fill=0)
    buf = io.BytesIO(); img.save(buf, "PNG")
    res = parse_sieve_image(buf.getvalue(), "001", ocr=ocr)
    assert res.rows_skipped == 0 and res.rows[0].overflow_tiebreak is True


def test_real_engine_rejects_wrong_dict_checksum(monkeypatch):
    monkeypatch.setattr(RapidOcrEngine, "KEYS_SHA256", "0" * 64)
    with pytest.raises(RuntimeError, match="ppocrv5_dict"):
        RapidOcrEngine()


def test_single_glyph_substitutions_are_logged(caplog):
    with caplog.at_level(logging.WARNING, logger=cac_sieve.__name__):
        cac_sieve.parse_listening("合")
        cac_sieve.parse_multiplier("u")
    assert "英聽: '合' -> 'A'" in caplog.text and "multiplier: 'u' -> '5'" in caplog.text
    caplog.clear()
    with caplog.at_level(logging.WARNING, logger=cac_sieve.__name__):
        cac_sieve.parse_listening("A")
        cac_sieve.parse_multiplier("5")
    assert "substitution" not in caplog.text


@pytest.fixture(scope="module")
def music():
    return parse_sieve_image((FIX / "115_002_music_crop.png").read_bytes(), "002")

def test_music_rows_keep_subject_and_skills_test_values_apart(music):
    # Each row stacks the subject line (國文 後標, 英文 後標) over the skills-test line (主修 均標, 倍率 2.5).
    assert music.rows_skipped == 0 and music.groups == ["音樂校系"]
    piano, voice = music.rows
    assert (piano.cac_code, piano.name, piano.quota) == ("002532", "音樂學系", 19)
    assert piano.thresholds["國文"] == "後標" and piano.thresholds["英文"] == "後標"
    assert all(v is None for v in piano.multipliers.values())  # 2.5 is the 主修 multiplier, not 國文's
    assert {k: v for k, v in piano.extra.items() if v} == {"主修樂器": "鋼琴", "術科主修檢定": "均標", "術科主修倍率": "2.5"}
    assert [(s.label, s.min_score) for s in piano.sieve] == [("主修84.36", Decimal("84.36"))]
    assert (voice.quota, voice.extra["主修樂器"], voice.extra["術科主修倍率"]) == (8, "聲樂", "5")

def test_stacked_skills_only_for_a_label_under_a_subject():
    from collegedata.parsers.cac_sieve import stacked_skills
    assert stacked_skills(["校系代碼", "主修樂器", "國文主修", "英文副修", "數學A樂理", "自然英聽", "主修"]) == {2: "主修", 3: "副修", 4: "樂理"}


def test_known_misreadings_inside_a_programme_name_are_repaired():
    from collegedata.parsers.cac_sieve import _repair_name
    assert _repair_name("學習科學學土學位學程") == "學習科學學士學位學程"
    assert _repair_name("社曾教育學系") == "社會教育學系"
    assert _repair_name("営養科學學土學位學程") == "營養科學學士學位學程"
    assert _repair_name("土木工程學系") == "土木工程學系"
    assert _repair_name("曾計與資訊管理學系") == "會計與資訊管理學系"
    assert _repair_name("社會與區域髮展學系") == "社會與區域發展學系"
    assert _repair_name("觀光休間學系") == "觀光休閒學系"
    assert _repair_name("工學院學土班") == "工學院學士班"
    assert _repair_name("數位内容科技學系") == "數位內容科技學系"
    assert _repair_name("會計學系") == "會計學系"


@pytest.mark.parametrize("read, right", [
    ("観光學院學士班(餐旅烘焙組)", "觀光學院學士班(餐旅烘焙組)"),          # 114 中華: 觀 as its Japanese form
    ("紫荆不分系學土學位程", "紫荊不分系學士學位學程"),                    # 113 中正: 荊 as 荆, 士 as 土, 學 dropped
    ("光霍與材料科技學系", "光電與材料科技學系"),                          # 113 海洋, 中山, 中華
    ("觀光學院學士班(觀光曾展組)", "觀光學院學士班(觀光會展組)"),          # 114 中華
    ("自然生物科技學系生技療癫組", "自然生物科技學系生技療癒組"),          # 113 南華
    ("護理學系銀鬆智慧照護組", "護理學系銀髮智慧照護組"),                  # 113 亞洲
    ("地球科粤系", "地球科學系"),                                          # 114 成大
    ("育計學系", "會計學系"),                                              # 113 成大
    ("育計資訊學系", "會計資訊學系"),                                      # 113 真理
    ("地球科經粤系", "地球科學學系"),
])
def test_misreadings_seen_on_the_113_to_115_images_are_put_right(read, right):
    from collegedata.parsers.cac_sieve import repair_program_name
    assert repair_program_name(read) == right


@pytest.mark.parametrize("name", ["幼兒教育學系", "體育學系", "教育學系課程與教學組", "電機工程學系", "會計學系"])
def test_correct_names_pass_through_the_repairs_unchanged(name):
    from collegedata.parsers.cac_sieve import repair_program_name
    assert repair_program_name(name) == name

@pytest.fixture(scope="module")
def art_pe():
    return parse_sieve_image((FIX / "115_022_art_pe_crop.png").read_bytes(), "022")

def test_art_and_pe_tables_give_each_programme_two_lines(art_pe):
    # The code, name, quota and screening cells span both lines; the subjects are on the upper line, the
    # skills tests (素描 and so on) on the lower one.
    assert art_pe.rows_skipped == 0 and art_pe.groups == ["美術校系", "體育校系"]
    art, design, pe = art_pe.rows
    assert [(r.cac_code, r.name, r.quota) for r in art_pe.rows] == [
        ("022222", "美術學系", 17), ("022232", "視覺設計學系", 15), ("022242", "體育學系", 9)]
    assert all(v is None for v in art.thresholds.values())
    assert {k: v for k, v in art.multipliers.items() if v is not None} == {"學測科目組合": Decimal("5")}
    assert {k: v for k, v in art.extra.items() if v} == {"術科素描倍率": "15"}
    assert [(s.order, s.label, s.subjects, s.min_score) for s in art.sieve] == [
        (1, "素描39", [], Decimal("39")), (2, "國英18", ["國文", "英文"], Decimal("18"))]
    assert {k: v for k, v in design.extra.items() if v} == {"術科素描倍率": "6", "術科彩繪技法倍率": "6", "術科創意表現倍率": "6"}
    assert [s.label for s in design.sieve] == ["國英19", "(素描+彩繪技法+創意表現)174"]
    assert {k: v for k, v in pe.thresholds.items() if v} == {"國文": "均標"}
    assert {k: v for k, v in pe.multipliers.items() if v is not None} == {"國文": 6, "英文": 6, "數學B": 6}
    assert {k: v for k, v in pe.extra.items() if v} == {"術科體育百分等級檢定": "底標", "術科體育百分等級倍率": "15"}
    assert [(s.label, s.subjects, s.min_score) for s in pe.sieve] == [
        ("體育百分等級14.19", [], Decimal("14.19")), ("(國文+英文+數學B)21", ["國文", "英文", "數學B"], Decimal("21"))]
    assert all(r.overflow_tiebreak for r in art_pe.rows)

def _two(name: str, code: str):
    return parse_sieve_image((FIX / name).read_bytes(), code)

def test_pe_table_of_114_reads_subjects_written_in_lower_case():
    r = _two("114_039_pe_crop.png", "039")
    assert r.rows_skipped == 0
    assert [(x.cac_code, x.gender, x.name, x.quota, [s.label for s in x.sieve]) for x in r.rows] == [
        ("039042", None, "運動保健學系(體育術科組)", 6, ["國英自21"]),
        ("039052", None, "體育推廣學系(一般組)", 13, ["國英社25"]),
        ("039062", None, "體育推廣學系(拔河組)", 5, ["國英社4"]),
        ("039072", "女", "體育推廣學系(女子啦啦舞組)", 5, ["國英社13"]),
        ("039082", None, "適應體育學系", 21, ["國英13", "國文9", "英文5"])]
    assert {k: v for k, v in r.rows[0].thresholds.items() if v} == {"英文": "底標", "數學A": "底標", "數學B": "底標"}
    assert {k: v for k, v in r.rows[0].extra.items() if v} == {"術科體育百分等級檢定": "後標"}

def test_art_table_of_113_repairs_the_names_of_the_skills_tests():
    r = _two("113_056_art_crop.png", "056")
    assert r.rows_skipped == 0
    assert [(x.gender, x.name, x.quota, [s.label for s in x.sieve]) for x in r.rows] == [
        (None, "美術學系", 11, ["(素描+彩繪技法+美術鑑賞)242", "(國文+英文)16"]),
        (None, "書畫藝術學系", 14, ["水墨書畫84"]),
        ("男", "雕塑學系", 7, ["美術鑑賞36", "創意表現39", "素描90"]),
        ("女", "雕塑學系", 6, ["美術鑑賞34", "創意表現42", "素描93"])]

def test_music_table_reads_the_listening_grade_below_the_science_column():
    r = _two("113_056_music_crop.png", "056")
    assert r.rows_skipped == 0
    assert [(x.extra["主修樂器"], x.quota, x.thresholds["自然"], x.thresholds["英聽"], [s.label for s in x.sieve]) for x in r.rows] == [
        ("鋼琴", 12, None, "C", ["主修70.14"]), ("聲樂", 7, None, "C", ["主修83.43"]), ("小提琴", 7, None, "C", ["主修75.79"])]

def test_a_skills_test_name_that_was_misread_is_not_published():
    with pytest.raises(ValueError):
        cac_sieve.check_two_line_labels([cac_sieve.parse_sieve_cell("(素描+彩技去)12")])
    cac_sieve.check_two_line_labels([cac_sieve.parse_sieve_cell("(素描+彩繪技法)12"), cac_sieve.parse_sieve_cell("國英12")])

@pytest.mark.parametrize("read, right", [
    ("美術鑑宜36", "美術鑑賞36"),                            # header and steps, 114 臺灣藝術大學
    ("彩缝技法69", "彩繪技法69"),                            # 114, school 100
    ("體商百分等級12.64", "體育百分等級12.64"),              # 113, three schools
    ("(素描+彩缝技法+美術鑑宜)242", "(素描+彩繪技法+美術鑑賞)242"),
    ("國英數B24", "國英數B24"),
])
def test_a_skills_test_with_one_character_misread_gets_its_name_back(read, right):
    level = cac_sieve.parse_sieve_cell(read)
    cac_sieve.check_two_line_labels([level, None])
    assert level.label == right

def test_skills_test_names_are_only_repaired_when_one_character_is_off():
    assert cac_sieve.skill_name("美術鑑宜") == "美術鑑賞"
    assert cac_sieve.skill_name("英聽") == "英聽"
    for other in ("素苗", "彩技去", "水墨技法", "術科", ""):   # two characters alone say too little
        assert cac_sieve.skill_name(other) == other

def test_a_closing_bracket_lost_by_the_reader_is_put_back():
    level = cac_sieve.parse_sieve_cell("(國文+英文15")          # 114 臺灣藝術大學
    assert (level.label, level.subjects, level.min_score) == ("(國文+英文)15", ["國文", "英文"], Decimal("15"))
    assert cac_sieve.parse_sieve_cell("(國文+英文)16").label == "(國文+英文)16"

def test_a_lone_quota_of_five_read_as_u():
    assert cac_sieve.parse_quota("u") == 5

def _ink(*strokes: int) -> np.ndarray:
    cell = np.full((40, 60), 190, np.uint8)
    for x in strokes:
        cell[12:27, x:x + 3] = 20
    return cell

@pytest.mark.parametrize("read, strokes, quota", [
    ("1", (20, 30), "11"), ("111", (20, 30), "11"), ("1.1", (20, 30), "11"), ("1", (20,), "1"),
    ("12", (20, 30), "12"), ("", (), "")])
def test_a_quota_of_ones_is_counted_on_the_image(read, strokes, quota):
    assert cac_sieve.count_ones(read, _ink(*strokes), 0, 39, 0, 59) == quota
