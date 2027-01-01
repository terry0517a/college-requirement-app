import csv
import re

import pytest

from collegedata.tw_names_en import CONFIG, english_name


@pytest.mark.parametrize("zh, en", [
    ("資訊工程學系", "Department of Computer Science and Information Engineering"),
    ("法律學系", "Department of Law"),
    ("化學系", "Department of Chemistry"),
    ("社會學系", "Department of Sociology"),          # 社會 alone is a group of subjects
    ("文學院學士班", "College of Liberal Arts, Bachelor's Program"),
    ("機械與機電工程學系", "Department of Mechanical and Mechatronic Engineering"),
    ("國際企業管理學士學位學程", "Bachelor's Program in International Business Management"),
])
def test_a_department_or_programme(zh, en):
    assert english_name(zh) == en


@pytest.mark.parametrize("zh, en", [
    ("電機工程學系甲組", "Department of Electrical Engineering (Group A)"),
    ("資訊管理學系(人工智慧組)(桃園校區)", "Department of Information Management (Artificial Intelligence Group, Taoyuan Campus)"),
    ("護理學系(公費生A組)", "Department of Nursing (Government-Funded Group A)"),
    ("音樂學系《鋼琴》", "Department of Music (Piano)"),
    ("社會學系社會學組社區實務組", "Department of Sociology (Sociology Group, Community Practice Group)"),
])
def test_groups_and_campuses_follow_in_brackets(zh, en):
    assert english_name(zh) == en


def test_known_subjects_joined_by_and():
    assert english_name("餐飲管理及廚藝系") == "Department of Food and Beverage Management and Culinary Arts"
    assert english_name("休閒遊憩與運動學系") == "Department of Leisure, Recreation and Sports"


@pytest.mark.parametrize("zh", [
    "地球科經粤系",                 # a misreading
    "資訊管理學系(甲乙丙丁戊組)",     # one part unknown: the whole name stays Chinese
    "嘉星招生甲組(工)",             # a school's own name for a joint admission
    "",
])
def test_a_name_with_an_unknown_part_is_not_translated(zh):
    assert english_name(zh) is None


def test_the_table_is_clean():
    with CONFIG.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len({(r["kind"], r["zh"]) for r in rows}) == len(rows)
    for r in rows:
        assert r["kind"] in {"unit", "term", "prefix", "suffix"} and r["zh"].strip() and r["en"] == r["en"].strip() != ""
        assert not re.search(r"[一-鿿]", r["en"]), r
