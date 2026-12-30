import json

import httpx
import pytest

from collegedata.owner_notice import LABEL, TITLE, Waiting, count_waiting, decide, issue_body, sync_issue
from collegedata.sources import ensure_source

REPO = "someone/site"
API = "https://api.github.com"
LIST_URL = f"{API}/repos/{REPO}/issues?state=open&labels={LABEL}&per_page=50"

_n = 0


def _case(db, status, story="這段文字不可以離開資料庫"):
    global _n
    _n += 1
    sid = ensure_source(db, "hipo")
    iid = db.execute(
        "insert into institution(country_code,name_en,domain,source_id,source_url,fetched_at)"
        " values ('TW','Notice U',%s,%s,'https://example.test/',now()) returning id",
        (f"notice{_n}.example.edu.tw", sid)).fetchone()[0]
    db.execute(
        "insert into case_submission(institution_id,apply_year,channel,result,story,status,manage_token_hash,content_hash)"
        " values (%s,115,'tw_apply','admitted',%s,%s,%s,%s)",
        (iid, story, status, f"n{_n}".ljust(64, "0"), f"m{_n}".ljust(64, "0")))


def _report(db, status, message="某校的數字寫錯了"):
    db.execute("insert into error_report(locale, kind, message, status) values ('zh','number',%s,%s)", (message, status))


def test_counts_only_what_waits_for_the_owner(db):
    for status in ("pending", "pending", "published", "hidden"):
        _case(db, status)
    for status in ("new", "done", "new", "new"):
        _report(db, status)
    assert count_waiting(db) == Waiting(cases=2, reports=3)


def test_nothing_waiting_counts_as_zero(db):
    _case(db, "published")
    assert count_waiting(db) == Waiting(cases=0, reports=0)


def test_the_issue_text_has_the_two_numbers_and_nothing_a_visitor_wrote():
    text = issue_body(Waiting(cases=2, reports=3), "https://site.example")
    assert "待審核的案例：2 則" in text
    assert "未處理的回報：3 則" in text
    assert "https://site.example/admin" in text
    assert "<!-- waiting: cases=2 reports=3 -->" in text


def test_without_a_site_address_the_text_points_at_the_admin_pages_in_words():
    text = issue_body(Waiting(cases=1, reports=0), None)
    assert "http" not in text
    assert "/admin" in text


@pytest.mark.parametrize("now,open_body,expected", [
    (Waiting(0, 0), None, "none"),
    (Waiting(1, 0), None, "open"),
    (Waiting(0, 2), None, "open"),
    (Waiting(1, 2), issue_body(Waiting(1, 2), None), "none"),
    # something new arrived since the owner was last told
    (Waiting(2, 2), issue_body(Waiting(1, 2), None), "tell"),
    (Waiting(0, 3), issue_body(Waiting(1, 2), None), "tell"),
    # the owner handled some: correct the numbers without another message
    (Waiting(1, 1), issue_body(Waiting(1, 2), None), "update"),
    (Waiting(0, 0), issue_body(Waiting(1, 2), None), "close"),
    # an issue whose numbers cannot be read is put right
    (Waiting(1, 0), "edited by hand", "update"),
])
def test_decides_when_to_speak(now, open_body, expected):
    assert decide(now, open_body) == expected


def _issue(number, body, title=TITLE, **extra):
    return {"number": number, "title": title, "body": body, **extra}


def _sent(httpx_mock):
    return [(r.method, str(r.url), json.loads(r.content) if r.content else None) for r in httpx_mock.get_requests()]


def test_nothing_waiting_and_no_issue_writes_nothing(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[])
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(0, 0), None) == "none"
    assert _sent(httpx_mock) == [("GET", LIST_URL, None)]


def test_first_thing_waiting_opens_one_issue_for_the_owner(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[])
    httpx_mock.add_response(method="POST", url=f"{API}/repos/{REPO}/issues", json={"number": 7}, status_code=201)
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(1, 2), "https://site.example") == "open"
    method, url, sent = _sent(httpx_mock)[1]
    assert (method, url) == ("POST", f"{API}/repos/{REPO}/issues")
    assert sent == {
        "title": TITLE,
        "body": issue_body(Waiting(1, 2), "https://site.example"),
        "labels": [LABEL],
        "assignees": ["someone"],
    }
    request = httpx_mock.get_requests()[1]
    assert request.headers["authorization"] == "Bearer token"


def test_unchanged_numbers_write_nothing(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[_issue(7, issue_body(Waiting(1, 2), None))])
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(1, 2), None) == "none"
    assert len(httpx_mock.get_requests()) == 1


def test_more_waiting_corrects_the_issue_and_adds_a_comment(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[_issue(7, issue_body(Waiting(1, 2), None))])
    httpx_mock.add_response(method="PATCH", url=f"{API}/repos/{REPO}/issues/7", json={})
    httpx_mock.add_response(method="POST", url=f"{API}/repos/{REPO}/issues/7/comments", json={}, status_code=201)
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(3, 2), None) == "tell"
    sent = _sent(httpx_mock)
    assert sent[1] == ("PATCH", f"{API}/repos/{REPO}/issues/7", {"body": issue_body(Waiting(3, 2), None)})
    assert sent[2][:2] == ("POST", f"{API}/repos/{REPO}/issues/7/comments")
    assert "待審核的案例：3 則" in sent[2][2]["body"]


def test_fewer_waiting_corrects_the_issue_quietly(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[_issue(7, issue_body(Waiting(3, 2), None))])
    httpx_mock.add_response(method="PATCH", url=f"{API}/repos/{REPO}/issues/7", json={})
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(1, 2), None) == "update"
    assert [m for m, _, _ in _sent(httpx_mock)] == ["GET", "PATCH"]


def test_everything_handled_closes_the_issue(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[_issue(7, issue_body(Waiting(3, 2), None))])
    httpx_mock.add_response(method="PATCH", url=f"{API}/repos/{REPO}/issues/7", json={})
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(0, 0), None) == "close"
    method, url, sent = _sent(httpx_mock)[1]
    assert (method, url) == ("PATCH", f"{API}/repos/{REPO}/issues/7")
    assert sent["state"] == "closed"
    assert "<!-- waiting: cases=0 reports=0 -->" in sent["body"]


def test_pull_requests_and_other_issues_with_the_label_are_left_alone(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, json=[
        _issue(3, issue_body(Waiting(9, 9), None), pull_request={"url": "x"}),
        _issue(4, issue_body(Waiting(9, 9), None), title="something else"),
    ])
    httpx_mock.add_response(method="POST", url=f"{API}/repos/{REPO}/issues", json={"number": 8}, status_code=201)
    with httpx.Client() as client:
        assert sync_issue(client, REPO, "token", Waiting(1, 0), None) == "open"


def test_a_refused_request_fails_loudly(httpx_mock):
    httpx_mock.add_response(url=LIST_URL, status_code=403, json={"message": "Resource not accessible by integration"})
    with httpx.Client() as client, pytest.raises(httpx.HTTPStatusError):
        sync_issue(client, REPO, "token", Waiting(1, 0), None)
