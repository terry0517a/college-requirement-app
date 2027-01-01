import pytest

from collegedata.tw_names import Vocabulary, match_key, plain_major, resolve_misread


@pytest.mark.parametrize("a, b", [
    ("國際企業與貿易學士學位學程(全英語授課・台北校區)", "國際企業與貿易學士學位學程(全英語授課.臺北校區)"),
    ("資訊工程學系(APCS組·桃園校區)", "資訊工程學系(APCS組・桃園校區)"),
    ("心理學系(工商與社會心理組)", "心理學系工商與社會心理組"),
    ("資訊工程學系（APCS組）", "資訊工程學系APCS組"),
    ("薪火招生F組(口衛、公衛與醫管資學系)", "薪火招生F組(口衛公衛與醫管資學系)"),
    ("嬰幼兒保育學系(台北校區.青年儲蓄帳戶組)", "嬰幼兒保育學系(台北校區)(青年儲蓄帳戶組)"),
    ("展翅d組", "展翅D組"),
    ("資訊傳播學系(數位媒體設計_創作組)", "資訊傳播學系(數位媒體設計-創作組)"),
    ("資訊傳播學系(數位媒體設計–創作組)", "資訊傳播學系(數位媒體設計-創作組)"),
    ("音樂 學系", "音樂學系"),
])
def test_spellings_of_one_programme_share_a_key(a, b):
    assert match_key(a) == match_key(b)


@pytest.mark.parametrize("a, b", [
    ("電機工程學系甲組", "電機工程學系乙組"),
    ("醫學系", "醫學系(公費生)"),
    ("音樂學系", "音樂學系(箏)"),
    ("戲劇學系(男)", "戲劇學系(女)"),
    ("會計學系", "統計學系"),
    ("企業管理學系(臺北校區)", "企業管理學系(高雄校區)"),
])
def test_different_programmes_keep_different_keys(a, b):
    assert match_key(a) != match_key(b)


VOUCHED = [
    "土木工程學系", "會計學系", "統計學系", "地理學系", "地質學系", "電機工程學系", "電子工程學系",
    "外國語文學系應用外語組", "應用英語學系", "森林學系木材科學組", "東南亞語文學系越文組",
    "光電與材料科技學系", "休閒產業管理學系精品咖啡烘培經營組", "烘焙管理學系",
    "資訊管理學系A組", "資訊管理學系B組", "數學系甲組",
]


def _resolve(name, anchors):
    vocab = Vocabulary(VOUCHED)
    hit = resolve_misread(match_key(name), [match_key(a) for a in anchors], vocab)
    return next((a for a in anchors if match_key(a) == hit), None)


@pytest.mark.parametrize("misread, right", [
    ("土不工程學系", "土木工程學系"),
    ("森林學系不材科學組", "森林學系木材科學組"),
    ("東南王語文學系越文組", "東南亞語文學系越文組"),
    ("光霍與材料科技學系", "光電與材料科技學系"),
    # the official text has the odd spelling; the image differs from it by one character
    ("休閒產業管理學系精品咖啡烘焙經營組", "休閒產業管理學系精品咖啡烘培經營組"),
])
def test_one_misread_character_maps_to_the_vouched_name(misread, right):
    assert _resolve(misread, VOUCHED) == right


@pytest.mark.parametrize("name", [
    "地理學系",                    # a real department one character from 地質學系
    "電子工程學系",                # ... and from 電機工程學系
    "外國語文學系應用英語組",      # every part is ordinary vocabulary
])
def test_a_real_name_made_of_known_words_is_never_remapped(name):
    assert _resolve(name, [a for a in VOUCHED if a != name]) is None


def test_two_candidates_one_character_away_give_no_answer():
    assert _resolve("育計學系", VOUCHED) is None          # 會計學系 or 統計學系
    assert _resolve("育計學系", ["會計學系", "土木工程學系"]) == "會計學系"


def test_group_letters_and_ordinals_are_never_a_misreading():
    assert _resolve("資訊管理學系C組", ["資訊管理學系A組"]) is None
    assert _resolve("數學系戊組", ["數學系甲組"]) is None


def test_names_of_different_length_or_two_characters_apart_do_not_match():
    assert _resolve("土不工程系", VOUCHED) is None
    assert _resolve("土不工稈學系", VOUCHED) is None


@pytest.mark.parametrize("name,vouched", [("音樂學系(長號)", "音樂學系(小號)"), ("音樂學系(直笛)", "音樂學系(長笛)"),
                                          ("音樂學系(中提琴)", "音樂學系(大提琴)")])
def test_two_real_instruments_are_never_a_misreading_of_one_another(name, vouched):
    assert _resolve(name, [vouched]) is None


def test_a_misread_instrument_still_maps_to_the_real_one():
    assert _resolve("音樂學系(中提零)", ["音樂學系(中提琴)"]) == "音樂學系(中提琴)"


def test_a_major_in_the_star_tables_brackets_is_spelled_as_everywhere_else():
    assert plain_major("音樂學系《單簧管(豎笛)》") == "音樂學系(單簧管/豎笛)"
    assert plain_major("音樂學系(臺北校區)《鋼琴》") == "音樂學系(臺北校區)(鋼琴)"
    assert plain_major("音樂學系(鋼琴)") == "音樂學系(鋼琴)"
    assert match_key("音樂學系《鋼琴》") == match_key("音樂學系(鋼琴)")
