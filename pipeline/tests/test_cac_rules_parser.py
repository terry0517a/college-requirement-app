import pathlib
from decimal import Decimal
import pytest
from collegedata.parsers.cac_rules import find_system_url, parse_total_gsd, parse_code_list, parse_rules_page

FIX = pathlib.Path(__file__).with_name("fixtures") / "cac"
SYS = "https://www.cac.edu.tw/apply115/system/ColQry_115xappLyfOrStu_Azd5gP29/"

def test_find_system_url():
    assert find_system_url((FIX / "115_query.html").read_text(encoding="utf-8"), 115) == SYS
    assert find_system_url("<html>no link</html>", 116) is None

def test_parse_total_gsd():
    lst = parse_total_gsd((FIX / "115_TotalGsdShow.htm").read_text(encoding="utf-8"))
    assert len(lst) == 64 and lst[0] == ("001", "國立臺灣大學", 73) and lst[-1] == ("153", "國立金門大學", 25)

def test_parse_code_list():
    codes = parse_code_list((FIX / "115_ShowGsd_code001.html").read_text(encoding="utf-8"))
    assert len(codes) == 73 and codes[0] == "001012" and "001582" in codes

def test_parse_rules_page_ntu_csie():
    p = parse_rules_page((FIX / "115_001582.htm").read_text(encoding="utf-8"))
    assert (p.cac_code, p.school, p.name, p.quota, p.gender, p.expected_candidates, p.fee) == ("001582", "國立臺灣大學", "資訊工程學系", 57, None, 143, 1500)
    assert p.thresholds == {"國文": None, "英文": "頂標", "數學A": "頂標", "數學B": None, "社會": None, "自然": "頂標", "英聽": None}
    assert p.multipliers["英文"] == Decimal("10") and p.multipliers["數學A"] == Decimal("2.5") and p.multipliers["國文"] is None
    assert p.gsat_weights == {"英文": Decimal("1.25"), "數學A": Decimal("2.00"), "自然": Decimal("1.00")}
    assert p.stage1_pct == 20
    assert [(i.name, i.threshold, i.pct) for i in p.items] == [("審查資料", "70分", 50), ("數學筆試", None, 30)]
    assert p.tiebreak_order == ["審查資料", "數學筆試", "學科能力測驗成績", "學測數學A級分"]
    assert p.review_items.startswith("修課紀錄(A)、課程學習成果(B、C、D)")
    assert p.exam_date == "115.5.17" and p.website == "http://www.csie.ntu.edu.tw"
    assert p.overflow_rule == "一、學測英文、數學A、自然之級分總和"

def test_parse_rules_page_rejects_other_html():
    with pytest.raises(ValueError):
        parse_rules_page("<html><table><tr><td>流量過大</td></tr></table></html>")


def _page(g3=None, overflow="一、甲", note="x", quota="5", extra_rows=""):
    cells = "".join(f'<td class="g3">{c}</td>' for c in (g3 or []))
    return (
        '<table><tr><td><div class="colname">某大學</div><div class="gsdname">某系</div></td></tr>'
        f'<tr><td class="Lb">校系代碼</td><td class="Rb">009999</td>{cells}<td class="Rb">一、審查資料</td></tr>'
        f'<tr><td class="Lb">招生名額</td><td class="Rb">{quota}</td></tr>'
        f'{extra_rows}'
        f'<tr><td class="Lb Rb">同級分(分數)超額篩選方式</td><td class="Rb">{overflow}</td></tr>'
        f'<tr><td class="Lb">備註</td><td class="Rb">{note}</td></tr></table>'
    )


G3_OK = ["英文<br>數學A<br>自然<br>國文", "頂標<br>--<br>均標<br>前標", "10<br>2.5<br>10<br>3",
         "*1.00<br>--<br>*2.00<br>*1.50", "20%", "審查資料", "70分", "50%"]


def test_no_g3_gives_empty_stages():
    p = parse_rules_page(_page())
    assert p.items == [] and p.gsat_weights == {} and p.stage1_pct is None
    assert all(v is None for v in p.thresholds.values()) and all(v is None for v in p.multipliers.values())


def test_partial_g3_raises():
    with pytest.raises(ValueError, match="unexpected g3 cell count: 3"):
        parse_rules_page(_page(g3=["a", "b", "c"]))


def test_four_subjects_and_no_items():
    p = parse_rules_page(_page(g3=G3_OK[:5] + ["", "", ""]))
    assert p.thresholds["國文"] == "前標" and p.thresholds["數學A"] is None and p.thresholds["自然"] == "均標"
    assert p.multipliers["國文"] == Decimal("3")
    assert p.gsat_weights == {"英文": Decimal("1.00"), "自然": Decimal("2.00"), "國文": Decimal("1.50")}
    assert p.items == []


def test_misaligned_cells_raise():
    bad = list(G3_OK)
    bad[1] = "頂標<br>頂標"
    with pytest.raises(ValueError, match="misaligned first-stage cells"):
        parse_rules_page(_page(g3=bad))
    bad = list(G3_OK)
    bad[5] = "審查資料<br>筆試"
    with pytest.raises(ValueError, match="misaligned second-stage cells"):
        parse_rules_page(_page(g3=bad))


def test_blank_line_keeps_alignment():
    g = list(G3_OK)
    g[1] = "頂標<br><br>均標<br>前標"
    p = parse_rules_page(_page(g3=g))
    assert p.thresholds["數學A"] is None and p.thresholds["自然"] == "均標"


def test_multiline_overflow_and_website_line():
    p = parse_rules_page(_page(overflow="一、甲<br>二、乙", note="1.電話<br>2.網址:http://a.b.c。<br>3.其他"))
    assert p.overflow_rule == "一、甲\n二、乙" and p.website == "http://a.b.c"


def test_numeric_and_name_guards():
    row = '<tr><td class="Lb">指定項目甄試費</td><td class="Rb">1,500</td></tr>'
    assert parse_rules_page(_page(extra_rows=row)).fee == 1500
    with pytest.raises(ValueError, match="quota not numeric"):
        parse_rules_page(_page(quota="若干"))
    with pytest.raises(ValueError, match="not a rules page"):
        parse_rules_page(_page().replace("某大學", ""))


def test_review_items_stops_at_description():
    row = ('<tr><td>審查<br>資料</td><td><div><div>項目：</div><div>甲、乙</div></div>'
           '<div><div>說明：</div><div>丙</div></div></td></tr>')
    assert parse_rules_page(_page(extra_rows=row)).review_items == "甲、乙"


def test_parse_rules_page_with_unused_skills_test_columns():
    # 國立臺北藝術大學: five extra cells for a skills test that this programme does not use.
    p = parse_rules_page((FIX / "116_028012.htm").read_text(encoding="utf-8"))
    assert (p.cac_code, p.school, p.quota) == ("028012", "國立臺北藝術大學", 4)
    assert p.thresholds["國文"] == "均標" and p.thresholds["英聽"] == "B級"
    assert p.multipliers["國文"] == Decimal("13") and p.multipliers["英文"] == Decimal("15")
    assert p.stage1_pct == 0
    assert [(i.name, i.threshold, i.pct) for i in p.items] == [("審查資料", None, 30), ("面試", None, 70)]
    assert p.extra == {}
    assert p.tiebreak_order and all("--" not in t for t in p.tiebreak_order)


def test_parse_rules_page_with_apcs_columns():
    # APCS group: three extra cells (subject, level, multiplier).
    p = parse_rules_page((FIX / "116_150152.htm").read_text(encoding="utf-8"))
    assert (p.cac_code, p.school, p.quota) == ("150152", "國立宜蘭大學", 4)
    assert p.thresholds["數學A"] == "後標" and p.multipliers["數學A"] == Decimal("5")
    assert [(i.name, i.threshold, i.pct) for i in p.items] == [("審查資料", "60分", 40), ("口試", "60分", 30)]
    assert p.extra == {"APCS 程式識讀": "3級，倍率 10", "APCS 程式實作": "2級，倍率 10"}
    assert p.tiebreak_order[0].startswith("學測國英數A自")


def test_skills_test_that_counts_becomes_a_stage2_item_and_an_extra():
    skills = ["主修", "前標", "3", "*1.00", "40%"]
    p = parse_rules_page(_page(g3=["國文", "均標", "3", "*1.00", "20%", "面試", "--", "40%", *skills]))
    assert [(i.name, i.pct) for i in p.items] == [("面試", 40), ("術科考試", 40)]
    assert p.extra == {"術科 主修": "前標，倍率 3"}


def test_unknown_extra_column_count_is_still_rejected():
    with pytest.raises(ValueError, match="g3 cell count"):
        parse_rules_page(_page(g3=["國文", "均標", "3", "*1.00", "20%", "面試", "--", "40%", "x"]))


def test_parse_listing_names_reads_the_name_before_each_code():
    from collegedata.parsers.cac_rules import parse_listing_names
    html = ("<tr><td title='校系名稱及代碼'><b>國立臺灣藝術大學      <br>中國音樂學系擦弦組（一）–胡琴     "
            "<font color=#FF0000>(056092)</font></b></td><td>6</td></tr>"
            "<tr><td><b>國立臺灣藝術大學 <br>音樂學系 <font color=#FF0000>(056052)</font></b></td></tr>")
    assert parse_listing_names(html) == ["中國音樂學系擦弦組（一）–胡琴", "音樂學系"]


def _official(name):
    return parse_rules_page((FIX / name).read_text(encoding="utf-8"))

def test_a_combined_subject_multiplier_is_kept():
    # 清華 工學院學士班 (116): the only screening multiplier is on 國文+英文+數學A+自然 together
    p = _official("116_011352.htm")
    assert (p.school, p.name) == ("國立清華大學", "工學院學士班")
    assert [(c.label, c.threshold, c.multiplier) for c in p.combos] == [("國英數A自", None, Decimal("3"))]
    assert all(v is None for v in p.multipliers.values())
    assert p.thresholds["自然"] == "頂標" and p.gsat_weights["英文"] == Decimal("1.25")

def test_combined_and_single_subject_multipliers_side_by_side():
    # 成大 會計學系 (116): 英文 ×3, 數學A ×5, then 國英數A社 ×10
    p = _official("116_004322.htm")
    assert p.multipliers["英文"] == Decimal("3") and p.multipliers["數學A"] == Decimal("5")
    assert [(c.label, c.multiplier) for c in p.combos] == [("國英數A社", Decimal("10"))]

def test_a_combination_of_three_subjects():
    p = _official("116_005042.htm")      # 東吳 政治學系 (116)
    assert [(c.label, c.multiplier) for c in p.combos] == [("國英社", Decimal("3"))]
    assert "國英社" not in p.gsat_weights and p.gsat_weights["社會"] == Decimal("2.00")

def test_a_page_without_a_combination_has_none():
    assert _official("115_001582.htm").combos == []


def test_a_music_page_is_split_into_its_instruments():
    # 國立臺灣藝術大學 音樂學系 (116): one page, 19 instruments, each with its own places and multiplier
    from collegedata.parsers.cac_rules import by_major
    p = _official("116_056052.htm")
    assert (p.school, p.name, p.quota, p.major) == ("國立臺灣藝術大學", "音樂學系", 47, None)
    assert p.extra == {}                              # ◎ only points to the table of instruments
    assert [(i.name, i.pct) for i in p.items] == [("審查資料", 10), ("術科考試", 85)]
    assert p.tiebreak_order and all("鋼琴" not in t for t in p.tiebreak_order)
    pages = by_major(p)
    assert len(pages) == 19 and sum(x.quota for x in pages) == 47
    piano, clarinet = pages[0], next(x for x in pages if x.major.startswith("單簧管"))
    assert (piano.major, piano.quota, piano.extra) == ("鋼琴", 10, {"術科 主修": "倍率 15"})
    assert (clarinet.major, clarinet.quota) == ("單簧管(豎笛)", 1)
    assert piano.gsat_weights == p.gsat_weights and piano.items == p.items and piano.cac_code == "056052"
    assert piano.expected_candidates is None          # the page gives one number for all instruments


SKILLS = ["主修<br>樂理", "均標<br>--", "◎<br>--", "*14.00<br>*1.00", "75%"]
STAGES = ["國文", "後標", "--", "*1.00", "15%", "審查資料", "--", "10%"]


def _music(majors, header="主修樂器"):
    return parse_rules_page(_page(g3=[*STAGES, *SKILLS, *majors], extra_rows=f"<tr><td>{header}</td></tr>"))


def test_an_instrument_keeps_the_level_of_the_skills_test():
    from collegedata.parsers.cac_rules import by_major
    # 臺師大 (116): 主修 asks for 均標, and piano multiplies by 2.5
    pages = by_major(_music(["鋼琴<br>聲樂", "3<br>2", "2.5<br>--"]))
    assert [(x.major, x.quota, x.extra) for x in pages] == [
        ("鋼琴", 3, {"術科 主修": "均標，倍率 2.5"}), ("聲樂", 2, {"術科 主修": "均標"})]


def test_a_page_without_instruments_is_one_programme():
    from collegedata.parsers.cac_rules import by_major
    p = _official("115_001582.htm")
    assert by_major(p) == [p]


@pytest.mark.parametrize("majors", [["鋼琴<br>聲樂", "3", "15<br>15"], ["鋼琴", "若干", "15"], ["--", "3", "15"]])
def test_an_instrument_table_that_does_not_line_up_is_rejected(majors):
    with pytest.raises(ValueError, match="instrument"):
        _music(majors)


def test_sixteen_cells_without_the_instrument_heading_are_rejected():
    with pytest.raises(ValueError, match="g3 cell count"):
        _music(["鋼琴", "3", "15"], header="別的表格")
