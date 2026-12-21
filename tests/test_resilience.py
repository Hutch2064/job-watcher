"""Deterministic failure drills for collection, publication and delivery."""

from datetime import datetime, timezone
import hashlib
import json
from types import SimpleNamespace
from urllib.error import HTTPError

import pytest

import digest
import snapshot
import watcher


@pytest.fixture
def clock(monkeypatch):
    now = [0.0]

    def sleep(seconds):
        now[0] += seconds

    monkeypatch.setattr(
        watcher, "time", SimpleNamespace(monotonic=lambda: now[0], sleep=sleep)
    )
    monkeypatch.setattr(watcher, "_schedule", watcher.RequestSchedule(deadline=1800))
    return now


def test_shared_cooldown_scopes_and_time_budget(clock, monkeypatch):
    first = "https://a.wd1.myworkdayjobs.com/jobs"
    second = "https://b.wd5.myworkdayjobs.com/jobs"
    other = "https://boards-api.greenhouse.io/jobs"

    def down(*args, **kwargs):
        raise HTTPError(first, 503, "Unavailable", {"Retry-After": "45"}, None)

    monkeypatch.setattr(watcher.urllib.request, "urlopen", down)
    with pytest.raises(HTTPError):
        watcher.request(first)
    schedule = watcher._schedule
    schedule.wait(other)
    assert clock[0] == 0
    schedule.wait(second)
    assert clock[0] == 45
    schedule.wait(first)
    assert clock[0] == 46
    schedule.pause(second, 900)
    with pytest.raises(watcher.CheckDeferred):
        schedule.wait(first)
    schedule.wait(other)
    assert clock[0] == 46
    clock[0] = 1800
    with pytest.raises(watcher.CheckDeferred):
        schedule.wait(other)


def test_permanent_failure_is_not_retried(monkeypatch, clock):
    def denied(source):
        raise HTTPError("https://example.org", 403, "Forbidden", {}, None)

    monkeypatch.setattr(watcher, "fetch", denied)
    with pytest.raises(HTTPError):
        watcher.fetch_validated({"type": "greenhouse"})
    assert clock[0] == 0


@pytest.fixture
def boards(monkeypatch, tmp_path):
    monkeypatch.setattr(watcher, "ROOT", tmp_path)
    monkeypatch.setattr(
        watcher,
        "SOURCES",
        [{"id": key, "name": key.upper(), "type": "greenhouse"} for key in ("a", "b")],
    )
    attempts = []
    counts = {"a": 1, "b": None}

    def fetch(source):
        key = source["id"]
        attempts.append(key)
        if counts[key] is None:
            raise HTTPError("https://example.org", 429, "Too many requests", {}, None)
        data = {
            "jobs": [
                {
                    "id": i + 1,
                    "title": "Portfolio Construction Analyst",
                    "location": {"name": "Dallas, TX"},
                    "absolute_url": f"https://example.org/jobs/{i}",
                }
                for i in range(counts[key])
            ]
        }
        return data, watcher.normalize(source, data)

    monkeypatch.setattr(watcher, "fetch_validated", fetch)
    return tmp_path / "data", attempts, counts


def read_status(directory):
    return json.loads((directory / "status.json").read_text())


def public_files(directory):
    return [
        (directory / name).read_bytes()
        for name in ("history.csv", "feed.xml", "status.json")
    ]


def test_repair_scans_only_missed_boards_and_preserves_check_time(boards):
    directory, attempts, counts = boards
    watcher.collect(repair=True)  # no same-day data yet
    assert sorted(attempts) == ["a", "b"]
    previous = public_files(directory)
    assert b"429" not in previous[-1] and b"Too many requests" not in previous[-1]
    first = read_status(directory)["sources"][0]
    attempts.clear()
    watcher.collect(repair=True)
    assert attempts == ["b"] and public_files(directory) == previous
    counts["b"] = 2
    attempts.clear()
    watcher.collect(repair=True)
    status = read_status(directory)
    assert attempts == ["b"] and status["repair"] and status["open"] == 3
    assert status["sources"][0] == first and all(s["ok"] for s in status["sources"])
    assert status["new_today"] == 0 and snapshot.verify(directory) == 3
    previous = public_files(directory)
    attempts.clear()
    watcher.collect(repair=True)
    assert attempts == [] and public_files(directory) == previous


def test_same_day_drop_does_not_remove_openings(boards):
    directory, _, counts = boards
    watcher.collect()
    counts.update(a=0, b=1)
    watcher.collect()
    status = read_status(directory)
    assert status["sources"][0]["suspect"] and not status["sources"][0]["ok"]
    assert status["open"] == 2 and status["removed_today"] == 0
    assert not any(
        job["posting_id"].startswith("a:") for job in status["briefing"]["matches"]
    )


def test_failed_validation_preserves_all_published_files(boards, monkeypatch):
    directory, _, counts = boards
    watcher.collect()
    prior = public_files(directory)
    counts["a"] = 2

    def reject(stage):
        assert read_status(stage)["open"] == 2
        raise ValueError("Rejected generation")

    monkeypatch.setattr(watcher, "verify", reject)
    with pytest.raises(ValueError, match="Rejected generation"):
        watcher.collect()
    assert public_files(directory) == prior


def test_mixed_or_corrupt_data_never_pass_validation(boards):
    directory, _, _ = boards
    watcher.collect()
    status = read_status(directory)
    history = (directory / "history.csv").read_bytes()
    with pytest.raises(ValueError, match="checksum"):
        snapshot.validate_history(status, history[:-5])
    duplicate = history + history.splitlines(keepends=True)[-1]
    with pytest.raises(ValueError, match="duplicate"):
        snapshot.validate_history(
            {**status, "history_sha256": hashlib.sha256(duplicate).hexdigest()},
            duplicate,
        )
    with pytest.raises(ValueError, match="totals"):
        snapshot.validate_history({**status, "open": 10}, history)
    with pytest.raises(ValueError, match="disagree"):
        snapshot.validate_history(
            {**status, "briefing": {"matches": [{"posting_id": "unknown"}]}}, history
        )
    (directory / "feed.xml").write_text(
        "<rss><channel><item><link>unverified</link></item></channel></rss>"
    )
    with pytest.raises(ValueError, match="RSS"):
        snapshot.verify(directory)


def test_digest_reads_and_validates_one_confirmed_main_commit(boards, monkeypatch):
    directory, _, _ = boards
    watcher.collect()
    moment = read_status(directory)["run_time"]

    def gh(*args):
        if args[0] == "api":
            return {"sha": "confirmed"}
        assert args[args.index("--branch") + 1] == "main"
        return [
            {
                "createdAt": moment,
                "updatedAt": moment,
                "databaseId": 1,
                "status": "completed",
                "conclusion": "success",
            }
        ]

    def contents(command):
        path = command[-1]
        assert path.endswith("?ref=confirmed")
        return (directory / path.split("?")[0].split("/")[-1]).read_bytes()

    monkeypatch.setattr(digest, "gh_json", gh)
    monkeypatch.setattr(digest.subprocess, "check_output", contents)
    update, reason = digest.remote_update(now=datetime.now(timezone.utc))
    assert not reason and len(update["rows"]) == 1
    (directory / "history.csv").write_bytes(b"truncated")
    with pytest.raises(ValueError, match="checksum"):
        digest.remote_update()


@pytest.mark.parametrize(
    "url",
    [
        "https://[invalid",
        "https://example.org:99999/a",
        "https://exa mple.org",
        "http://example.org",
        "",
    ],
)
def test_unusable_employer_links_are_rejected(url):
    assert not watcher.safe_url(url)
