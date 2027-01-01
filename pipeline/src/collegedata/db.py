import os
import time

import psycopg

# Jobs hold one transaction open while downloading and parsing files, so the
# connection can sit idle for minutes; keepalives stop the pooler or a NAT from
# dropping it.
KEEPALIVES = {"keepalives": 1, "keepalives_idle": 30, "keepalives_interval": 10, "keepalives_count": 5}


# Seconds to wait before the second, third and fourth try when the database is out of reach.
CONNECT_WAITS = (5, 20, 60)


def connect(url: str | None = None, sleep=time.sleep) -> psycopg.Connection:
    url = url or os.environ["DATABASE_URL"]
    for wait in CONNECT_WAITS:
        try:
            return psycopg.connect(url, **KEEPALIVES)
        except psycopg.OperationalError:
            sleep(wait)
    return psycopg.connect(url, **KEEPALIVES)
