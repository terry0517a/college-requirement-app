from contextlib import contextmanager

from collegedata import cli
from collegedata.owner_notice import LABEL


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
