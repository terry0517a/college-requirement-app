import httpx
import pytest

from collegedata.cac_http import BusyError
from collegedata.jobs.openalex import OpenAlexError
from collegedata.jobs.scorecard import ScorecardHttpError
from collegedata.runner import run_job

class FakeJob:
    name = "fake"
    def __init__(self, rows=None, fail_times=0):
        self.rows, self.fail_times, self.calls = rows, fail_times, 0
    def run(self, conn):
        self.calls += 1
        if self.calls <= self.fail_times:
            raise RuntimeError("boom")
        return self.rows

def _last_log(db):
    return db.execute("select status, rows_written, error from fetch_log where job='fake' order by id desc limit 1").fetchone()

def test_success_writes_log(db):
    r = run_job(FakeJob(rows=10), db)
    assert r.status == "success" and r.rows_written == 10
    assert _last_log(db) == ("success", 10, None)

def test_retries_once_then_succeeds(db):
    job = FakeJob(rows=5, fail_times=1)
    assert run_job(job, db).status == "success" and job.calls == 2

def test_fails_after_second_error(db):
    r = run_job(FakeJob(rows=5, fail_times=2), db)
    assert r.status == "failed" and "boom" in r.error
    assert _last_log(db)[0] == "failed"

def test_row_count_drop_is_failure(db):
    run_job(FakeJob(rows=100), db)
    r = run_job(FakeJob(rows=40), db)
    assert r.status == "failed" and "row count" in r.error

def test_failure_rolls_back_job_writes(db):
    class WritingJob:
        name = "fake"
        def run(self, conn):
            conn.execute("insert into source(code,name,url) values('tmp','t','u')")
            raise RuntimeError("after write")
    run_job(WritingJob(), db)
    assert db.execute("select count(*) from source where code='tmp'").fetchone()[0] == 0

def test_row_count_guard_opt_out(db):
    class NoGuardJob(FakeJob):
        row_count_guard = False
    run_job(NoGuardJob(rows=100), db)
    r = run_job(NoGuardJob(rows=1), db)
    assert r.status == "success" and r.rows_written == 1

def test_error_includes_exception_type(db):
    class SilentJob:
        name = "fake"
        def run(self, conn):
            raise ValueError()
    r = run_job(SilentJob(), db)
    assert r.status == "failed" and r.error and "ValueError" in r.error
    assert "ValueError" in _last_log(db)[2]

def test_row_count_drop_is_not_retried(db):
    run_job(FakeJob(rows=100), db)
    job = FakeJob(rows=40)
    r = run_job(job, db)
    assert r.status == "failed" and "RowCountDropped" in r.error and job.calls == 1

def test_non_retryable_job_runs_once(db):
    class OneShotJob(FakeJob):
        retryable = False
    job = OneShotJob(rows=5, fail_times=1)
    r = run_job(job, db)
    assert r.status == "failed" and "boom" in r.error and job.calls == 1

def test_cac_jobs_are_not_retried():
    from collegedata.jobs.cac_rules import CacRulesJob
    from collegedata.jobs.cac_sieve import CacSieveJob
    assert CacSieveJob.retryable is False and CacRulesJob.retryable is False

def test_keep_writes_failure_keeps_job_writes(db):
    class Progress(RuntimeError):
        keep_writes = True
    class ProgressJob:
        name = "fake"
        retryable = False
        def run(self, conn):
            conn.execute("insert into source(code,name,url) values('tmp','t','u')")
            raise Progress("all units failed")
    r = run_job(ProgressJob(), db)
    assert r.status == "failed" and "Progress: all units failed" in r.error
    assert db.execute("select count(*) from source where code='tmp'").fetchone()[0] == 1


def _http_error(status):
    request = httpx.Request("GET", "https://example.test/")
    return httpx.HTTPStatusError("bad", request=request, response=httpx.Response(status, request=request))


@pytest.mark.parametrize("exc, temporary", [
    (httpx.ConnectTimeout("slow"), True),
    (_http_error(503), True),
    (_http_error(429), True),
    (_http_error(404), False),
    (BusyError("https://example.test/"), True),
    (ScorecardHttpError("HTTP 502 for https://example.test/ page 3"), True),
    (ScorecardHttpError("HTTP 403 for https://example.test/ page 3"), False),
    (ValueError("layout changed"), False),
])
def test_an_outage_is_told_apart_from_a_real_error(db, exc, temporary):
    class Job:
        name = "fake"

        def run(self, conn):
            raise exc

    assert run_job(Job(), db).temporary is temporary


def test_an_outage_is_recognised_behind_an_error_that_hides_it(db):
    class Job:
        name = "fake"

        def run(self, conn):
            try:
                raise httpx.ReadTimeout("slow")
            except httpx.TransportError:
                raise OpenAlexError("ReadTimeout on page 2") from None

    assert run_job(Job(), db).temporary is True
