import psycopg
import pytest

from collegedata import db


def test_connect_enables_tcp_keepalives(monkeypatch):
    seen = {}
    monkeypatch.setattr(db.psycopg, "connect", lambda url, **kw: seen.update(url=url, **kw))
    db.connect("postgresql://h/d")
    assert seen == {"url": "postgresql://h/d", "keepalives": 1, "keepalives_idle": 30,
                    "keepalives_interval": 10, "keepalives_count": 5}


def test_connect_tries_again_when_the_database_is_out_of_reach_for_a_moment(monkeypatch):
    waits, answers = [], [psycopg.OperationalError("down"), psycopg.OperationalError("down"), "connection"]

    def connect(url, **kw):
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a

    monkeypatch.setattr(db.psycopg, "connect", connect)
    assert db.connect("postgresql://h/d", sleep=waits.append) == "connection"
    assert waits == [5, 20]


def test_connect_gives_up_after_the_last_wait(monkeypatch):
    waits = []

    def connect(url, **kw):
        raise psycopg.OperationalError("down")

    monkeypatch.setattr(db.psycopg, "connect", connect)
    with pytest.raises(psycopg.OperationalError):
        db.connect("postgresql://h/d", sleep=waits.append)
    assert waits == [5, 20, 60]
