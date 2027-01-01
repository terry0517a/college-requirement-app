import argparse
import sys
import time

import psycopg

from collegedata import owner_notice
from collegedata.db import connect
from collegedata.runner import REGISTRY, FetchResult, run_job

# A source (or the database) that is out of reach for a moment is no reason to report a failure:
# the job is run once more after this wait, in a new connection.
RETRY_WAIT_S = 600


def _run_once(job_name: str) -> FetchResult:
    with connect() as conn:
        result = run_job(REGISTRY[job_name](), conn)
        conn.commit()
    return result


def _run(job_name: str) -> FetchResult:
    try:
        result = _run_once(job_name)
        reason = result.error
        if result.status == "success" or not result.temporary:
            return result
    except psycopg.OperationalError as exc:
        reason = type(exc).__name__
    print(f"{job_name}: out of reach ({reason}); one more try in {RETRY_WAIT_S // 60} minutes", file=sys.stderr, flush=True)
    time.sleep(RETRY_WAIT_S)
    return _run_once(job_name)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="collegedata")
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="run a pipeline job")
    run.add_argument("job_name")
    sub.add_parser("owner-notice", help="tell the owner what waits in the admin pages (one GitHub issue, numbers only)")
    args = parser.parse_args(argv)

    if args.command == "owner-notice":
        with connect() as conn:
            owner_notice.run(conn)
        return 0

    if args.job_name not in REGISTRY:
        print(f"unknown job: {args.job_name}", file=sys.stderr)
        return 1

    result = _run(args.job_name)
    if result.status == "failed":
        print(result.error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
