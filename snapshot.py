"""Check one consistent generation of the public data before use."""

from collections import Counter
import csv
from datetime import datetime
import hashlib
import io
import json
from pathlib import Path
from xml.etree import ElementTree

from matching import fresh_sources, select_jobs, safe_url


def validate_history(status, history):
    """Return verified rows. Validate across files as well as within each file."""
    if hashlib.sha256(history).hexdigest() != status.get("history_sha256"):
        raise ValueError("Snapshot checksum mismatch")
    day = (
        datetime.fromisoformat(status["run_time"].replace("Z", "+00:00"))
        .date()
        .isoformat()
    )
    fresh = fresh_sources(status)
    boards = {item["id"]: item for item in status["sources"]}
    if (
        not fresh
        or len(boards) != len(status["sources"])
        or status["successful_dates"][-1] != day
        or any(item.get("ok") and key not in fresh for key, item in boards.items())
    ):
        raise ValueError("Missing, duplicate or inconsistent source checks")
    counts = Counter()
    seen = set()
    new = removed = 0
    rows = list(
        csv.DictReader(io.StringIO(history.decode("utf-8"), newline=""), strict=True)
    )
    for row in rows:
        key, source = row["posting_id"], row["source"]
        if (
            None in row
            or None in row.values()
            or key in seen
            or source not in boards
            or not row["source_id"]
            or key != source + ":" + row["source_id"]
            or not row["title"].strip()
            or not row["first_seen"] <= row["last_seen"] <= day
        ):
            raise ValueError("Invalid or duplicate posting in snapshot")
        seen.add(key)
        if row["status"] == "open" and not row["removed_date"]:
            if source in fresh and not safe_url(row["url"]):
                raise ValueError("Missing or malformed application link")
            counts[source] += 1
            if source in fresh and row["last_seen"] != day:
                raise ValueError("Unconfirmed posting counted on a fresh board")
        elif (
            row["status"] == "removed" and row["last_seen"] < row["removed_date"] <= day
        ):
            removed += int(row["removed_date"] == day)
        else:
            raise ValueError("Inconsistent posting status")
        new += int(row["first_seen"] == day and row["first_run"] == "false")
    if any(counts[key] != boards[key]["count"] for key in fresh):
        raise ValueError("Source totals do not match history")
    if (sum(counts.values()), new, removed) != (
        status["open"],
        status["new_today"],
        status["removed_today"],
    ):
        raise ValueError("Snapshot totals do not match history")
    ranked = select_jobs(rows, status, limit=None)
    expected = [
        {key: job[key] for key in ("posting_id", "score", "route", "breakdown")}
        for job in ranked
    ]
    if status["briefing"]["matches"] != expected:
        raise ValueError("Site and digest disagree on eligible matches")
    return rows


def verify(directory):
    status = json.loads((directory / "status.json").read_bytes())
    rows = validate_history(status, (directory / "history.csv").read_bytes())
    fresh = fresh_sources(status)
    available = sorted(
        (
            r
            for r in rows
            if r["source"] in fresh
            and r["status"] == "open"
            and r["first_run"] == "false"
            and r["in_role"] == "true"
        ),
        key=lambda r: (r["first_seen"], r["posting_id"]),
        reverse=True,
    )[:100]
    feed = ElementTree.parse(directory / "feed.xml")
    actual = [
        (item.findtext("guid"), item.findtext("link"))
        for item in feed.findall("./channel/item")
    ]
    expected = [(r["posting_id"], r["url"]) for r in available]
    if (
        feed.getroot().tag != "rss"
        or feed.find("./channel") is None
        or actual != expected
    ):
        raise ValueError("RSS does not match the verified postings")
    return len(rows)


if __name__ == "__main__":
    print(
        "Validated",
        verify(Path(__file__).resolve().parent / "data"),
        "historical postings",
    )
