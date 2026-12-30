"""Tells the owner, through one GitHub issue, that something waits in the admin pages.

Cases that hold free text and reports of mistakes are not public until the owner has dealt
with them, and nothing else tells the owner they have arrived. Only two numbers leave the
database: the repository is public, so the issue never carries what a visitor wrote.
"""
import os
import re
from dataclasses import dataclass
from typing import Literal

import httpx

TITLE = "[admin] 有內容等你處理"
LABEL = "owner-todo"
API = "https://api.github.com"
_MARK = re.compile(r"<!-- waiting: cases=(\d+) reports=(\d+) -->")

Action = Literal["none", "open", "tell", "update", "close"]


@dataclass(frozen=True)
class Waiting:
    cases: int
    reports: int

    @property
    def total(self) -> int:
        return self.cases + self.reports


def count_waiting(conn) -> Waiting:
    cases = conn.execute("select count(*) from case_submission where status = 'pending'").fetchone()[0]
    reports = conn.execute("select count(*) from error_report where status = 'new'").fetchone()[0]
    return Waiting(cases=cases, reports=reports)


def _numbers(w: Waiting) -> str:
    return f"- 待審核的案例：{w.cases} 則\n- 未處理的回報：{w.reports} 則"


def issue_body(w: Waiting, site_url: str | None) -> str:
    where = f"{site_url.rstrip('/')}/admin" if site_url else "網站的 /admin 頁面"
    state = _numbers(w) if w.total else "目前沒有等你處理的內容。"
    return (
        f"{state}\n\n"
        f"請登入後台處理：{where}\n\n"
        "這則 Issue 由每日排程自動維護：有新內容時會留言通知，全部處理完會自動關閉。"
        "這裡只有數字，不會出現任何投稿或回報的內容。\n\n"
        f"<!-- waiting: cases={w.cases} reports={w.reports} -->"
    )


def decide(now: Waiting, open_body: str | None) -> Action:
    """What to do with the issue; open_body is the open issue's text, or None when there is none."""
    if open_body is None:
        return "open" if now.total else "none"
    if now.total == 0:
        return "close"
    told = _MARK.search(open_body)
    if told is None:
        return "update"
    before = Waiting(cases=int(told.group(1)), reports=int(told.group(2)))
    if now == before:
        return "none"
    # A comment sends the owner a message, so it is kept for news: more of either kind than before.
    return "tell" if now.cases > before.cases or now.reports > before.reports else "update"


def sync_issue(client: httpx.Client, repo: str, token: str, now: Waiting, site_url: str | None) -> Action:
    """Brings the one issue in line with what waits now. Returns what it did."""
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    def call(method: str, path: str, **kwargs):
        response = client.request(method, f"{API}/repos/{repo}{path}", headers=headers, timeout=30, **kwargs)
        response.raise_for_status()
        return response.json()

    listed = call("GET", "/issues", params={"state": "open", "labels": LABEL, "per_page": 50})
    # The issues list also returns pull requests; the label alone could be on something else.
    ours = next((i for i in listed if i.get("title") == TITLE and "pull_request" not in i), None)
    action = decide(now, ours.get("body") or "" if ours else None)
    body = issue_body(now, site_url)

    if action == "open":
        owner = repo.split("/")[0]
        call("POST", "/issues", json={"title": TITLE, "body": body, "labels": [LABEL], "assignees": [owner]})
    elif action == "close":
        call("PATCH", f"/issues/{ours['number']}", json={"body": body, "state": "closed"})
    elif action in ("tell", "update"):
        call("PATCH", f"/issues/{ours['number']}", json={"body": body})
        if action == "tell":
            call("POST", f"/issues/{ours['number']}/comments", json={"body": f"有新的內容等你處理：\n\n{_numbers(now)}"})
    return action


def run(conn, env=os.environ) -> Action:
    now = count_waiting(conn)
    with httpx.Client() as client:
        action = sync_issue(client, env["GITHUB_REPOSITORY"], env["GITHUB_TOKEN"], now, env.get("SITE_URL") or None)
    print(f"owner notice: cases={now.cases} reports={now.reports} action={action}")
    return action
