from contextlib import contextmanager

import psycopg

from collegedata import cli
from collegedata.owner_notice import LABEL
from collegedata.runner import FetchResult


def test_an_unknown_job_is_refused(capsys):
    assert cli.main(["run", "no_such_job"]) == 1
    assert "unknown job" in capsys.readouterr().err


def test_owner_notice_counts_in_the_database_and_asks_github(db, monkeypatch, httpx_mock, capsys):
    @contextmanager
    def connect():
        yield db

    monkeypatch.setattr(cli, "connect", connect)
    monkeypatch.setenv("GITHUB_REPOSITORY", "someone/site")
    monkeypatch.setenv("GITHUB_TOKEN", "token")
    monkeypatch.delenv("SITE_URL", raising=False)
    httpx_mock.add_response(
        url=f"https://api.github.com/repos/someone/site/issues?state=open&labels={LABEL}&per_page=50", json=[])
    assert cli.main(["owner-notice"]) == 0
    assert "cases=0 reports=0 action=none" in capsys.readouterr().out


class _Conn:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def commit(self):
        pass


def _run(monkeypatch, outcomes):
    waits = []
    monkeypatch.setattr(cli, "connect", _Conn)
    monkeypatch.setattr(cli.time, "sleep", waits.append)
    monkeypatch.setitem(cli.REGISTRY, "some_job", object)

    def run_job(job, conn):
        o = outcomes.pop(0)
        if isinstance(o, Exception):
            raise o
        return o

    monkeypatch.setattr(cli, "run_job", run_job)
    return cli.main(["run", "some_job"]), waits


def test_a_job_that_meets_a_temporary_outage_is_run_once_more_later(monkeypatch):
    down, ok = FetchResult("failed", None, "ConnectTimeout: ", temporary=True), FetchResult("success", 3, None)
    assert _run(monkeypatch, [down, ok]) == (0, [cli.RETRY_WAIT_S])
    assert _run(monkeypatch, [psycopg.OperationalError("gone"), ok]) == (0, [cli.RETRY_WAIT_S])


def test_an_outage_that_lasts_still_fails_the_run(monkeypatch, capsys):
    down = FetchResult("failed", None, "ConnectTimeout: late", temporary=True)
    assert _run(monkeypatch, [down, down]) == (1, [cli.RETRY_WAIT_S])
    assert "ConnectTimeout: late" in capsys.readouterr().err


def test_a_real_error_fails_at_once(monkeypatch):
    assert _run(monkeypatch, [FetchResult("failed", None, "ValueError: layout changed")]) == (1, [])
