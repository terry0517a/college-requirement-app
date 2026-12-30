import argparse
import sys

from collegedata import owner_notice
from collegedata.db import connect
from collegedata.runner import REGISTRY, run_job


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

    with connect() as conn:
        result = run_job(REGISTRY[args.job_name](), conn)
        conn.commit()
    if result.status == "failed":
        print(result.error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
