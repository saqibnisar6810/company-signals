"""Lists company job boards seen in Common Crawl, one link per line, for `discover`.

Reads Common Crawl's columnar URL index (Parquet files on data.commoncrawl.org) with DuckDB.
The index is sorted by SURT key, so a key-range filter lets DuckDB fetch only the few row
groups that hold the job board hosts, instead of the whole crawl. Redirects count too:
boards.greenhouse.io now redirects to job-boards.greenhouse.io, but the board name is the same.

Usage: python3 cc_boards.py [number_of_crawls] [skip] > boards.txt
(skip = how many readable crawls to pass over first, so weekly runs rotate through recent crawls)
"""
import gzip
import json
import sys
import urllib.request

import duckdb

DATA = "https://data.commoncrawl.org/"
UA = {"User-Agent": "company-signals-jobs-index/0.1"}
# SURT host prefixes of the job board hosts; the range ends at the next character after "/".
HOSTS = [
    "io,greenhouse,boards)/",
    "io,greenhouse,job-boards)/",
    "co,lever,jobs)/",
    "co,lever,eu,jobs)/",
    "com,ashbyhq,jobs)/",
]


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def crawls() -> list[str]:
    infos = json.loads(get("https://index.commoncrawl.org/collinfo.json"))
    return [c["id"] for c in infos]


def files(crawl: str) -> list[str]:
    raw = gzip.decompress(get(f"{DATA}crawl-data/{crawl}/cc-index-table.paths.gz")).decode()
    return [DATA + p for p in raw.split() if "/subset=warc/" in p]


def main() -> None:
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    skip = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    misses = 0
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs;")
    con.execute("SET http_retries = 8; SET http_retry_wait_ms = 2000; SET http_timeout = 120000;")
    where = " OR ".join(f"(url_surtkey >= '{h}' AND url_surtkey < '{h[:-1]}0')" for h in HOSTS)
    seen: set[str] = set()
    done = 0
    for crawl in crawls():
        if done >= n:
            break
        try:
            paths = files(crawl)
        except Exception as e:  # some crawls have no columnar index; S3 answers 403 for a missing file
            print(f"{crawl}: skipped ({e})", file=sys.stderr)
            misses += 1
            if misses >= 3:  # more likely we are being turned away; stop rather than keep knocking
                print("Stopping after 3 unreadable crawls in a row", file=sys.stderr)
                break
            continue
        misses = 0
        if skip > 0:
            skip -= 1
            continue
        print(f"{crawl}: {len(paths)} index files", file=sys.stderr)
        try:
            rows = con.execute(
            f"""
            SELECT DISTINCT url_host_name,
                   split_part(url_path, '/', 2) AS seg,
                   regexp_extract(coalesce(url_query, ''), 'for=([^&]+)', 1) AS for_param
            FROM read_parquet(?)
            WHERE {where}
            """,
            [paths],
            ).fetchall()
        except Exception as e:
            print(f"{crawl}: query failed ({e})", file=sys.stderr)
            continue
        before = len(seen)
        for host, seg, for_param in rows:
            link = f"https://{host}/embed/job_board?for={for_param}" if seg == "embed" and for_param else f"https://{host}/{seg}" if seg else None
            if link and link not in seen:
                seen.add(link)
                print(link, flush=True)  # written as we go, so a later failure keeps what was found
        done += 1
        print(f"{crawl}: {len(rows)} rows, {len(seen) - before} new board links", file=sys.stderr)


if __name__ == "__main__":
    main()
