"""Rank early-career investment roles and prepare a private daily digest.

``cloud_digest.py`` sends this deterministic content through Resend in GitHub
Actions. Delivery receipts are retained in a separate private repository.
"""

from __future__ import annotations

import argparse
import csv
import fcntl
import hashlib
from html import escape
import io
import json
import os
from pathlib import Path
import re
import subprocess
from datetime import datetime, timezone
from urllib.parse import urlencode

from matching import (
    MAXIMUM_JOBS,
    location_eligibility,
    rank_job,
    select_jobs,
    fresh_sources,
)

ROOT = Path(__file__).resolve().parent
REPOSITORY = "Hutch2064/job-watcher"
SITE = "https://hutch2064.github.io/job-watcher/"
DEFAULT_STATE = ROOT / ".digest-local"
VERSION = 4


def moment(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def digest_subject(day, edition="daily", jobs=None):
    if edition not in {"daily", "correction"}:
        raise ValueError("Unknown digest edition")
    if edition == "correction":
        return f"Fieldnote | Corrected investment shortlist - {day}"
    if jobs is None:  # An outbox reserved before the subject upgrade.
        return f"Fieldnote | Investment shortlist - {day}"
    new = sum(not job.get("previously_sent") for job in jobs)
    returning = len(jobs) - new
    counts = []
    if new:
        counts.append(f"{new} new investment {'match' if new == 1 else 'matches'}")
    if returning:
        counts.append(f"{returning} still open")
    summary = " · ".join(counts) or "No confirmed matches"
    return f"Fieldnote | {summary} - {day}"


def report_context(update, state, jobs):
    """Compare with the last actual delivery. A missing check is not a removal."""
    status = update["status"]
    day = status["run_time"][:10]
    fresh = fresh_sources(status)
    active = [source for source in status["sources"] if not source.get("inactive")]
    checked = len(fresh)
    coverage = f"{checked} of {len(active)} active boards checked successfully."
    if checked < len(active):
        coverage += " Results exclude unconfirmed boards."
    incomplete = [
        s.get("name", s["id"])
        for s in active
        if s.get("id") in fresh and s.get("warning")
    ]
    if incomplete:
        affected = (
            ", ".join(incomplete)
            if len(incomplete) <= 2
            else f"{len(incomplete)} boards"
        )
        coverage += f" Some job details were unavailable at {affected}."
    ids = {job["posting_id"] for job in jobs}
    receipts = {**state["sent_dates"], **state.get("corrections", {})}
    previous = max((date for date in receipts if date < day), default=None)
    prior_ids = receipts.get(previous, {}).get("job_ids", [])
    by_id = {row["posting_id"]: row for row in update["rows"]}
    changes = []
    for key in prior_ids:
        if key in ids:
            continue
        row = by_id.get(key)
        if not row:
            changes.append("One previous listing could not be verified.")
            continue
        if row.get("status") == "removed" and row.get("removed_date"):
            change = f"Removed from the board on {row['removed_date']}"
        elif row.get("source") not in fresh or row.get("last_seen") != day:
            change = "Could not verify this time"
        else:
            change = "Still listed, outside this shortlist"
        changes.append(f"{change} — {row['employer']} · {row['title']}")
    recent = sum(
        row.get("status") == "open"
        and row.get("source") in fresh
        and row.get("last_seen") == day
        and row.get("first_run") == "false"
        and row.get("in_role") == "true"
        and row.get("experience") != "experienced"
        and 0
        <= (
            datetime.fromisoformat(day) - datetime.fromisoformat(row["first_seen"])
        ).days
        < 7
        for row in update["rows"]
    )
    return {
        "coverage": coverage,
        "changes": changes,
        "previous": previous,
        "recent": recent,
    }


def job_evidence(job, day):
    """Build shared copy for the HTML and plain-text alternatives."""
    first_seen = job["first_seen"]
    age = (datetime.fromisoformat(day) - datetime.fromisoformat(first_seen)).days
    age_label = "today" if not age else f"{age} {'day' if age == 1 else 'days'} ago"
    dates = f"First seen {age_label} ({first_seen})"
    if job.get("posted_date"):
        dates += f" · Employer date {job['posted_date']}"
    evidence = (job.get("experience_reason") or job["experience_label"]).rstrip(".")
    evidence = evidence[:1].upper() + evidence[1:]
    cover = {
        "required": "Cover letter required",
        "optional": "Cover letter optional",
        "review": "Check cover letter instructions",
        "not_listed": "No cover letter field found",
    }.get(job.get("cover_letter"), "Check cover letter requirements")
    if job["geography"]["kind"] == "remote":
        cover += " · Confirm remote eligibility in Texas"
    elif re.search(r"\s[|/]\s|;", job.get("location", "")):
        cover += " · Confirm the Texas office is available"
    breakdown = job["breakdown"]
    points = f"Role {breakdown['role']}/50 · Experience {breakdown['experience']}/35 · Duties {breakdown['duties']}/10 · Recency {breakdown['recency']}/5"
    return dates, evidence, cover, points


def email_content(jobs, day, source_time, *, edition="daily", context=None):
    e = escape
    count = len(jobs)
    subject = digest_subject(day, edition, jobs)
    date_label = datetime.fromisoformat(day).strftime("%B %-d, %Y")
    words = "Zero One Two Three Four Five Six Seven Eight Nine Ten".split()
    intro = (
        f"{words[count]} {'role' if count == 1 else 'roles'} worth a closer look."
        if count
        else "No qualifying matches confirmed."
    )
    new = [job for job in jobs if not job.get("previously_sent")]
    summary = f"{len(new)} new to your digest"
    if count > len(new):
        summary += f" · {count-len(new)} previously emailed and still open"
    if not jobs:
        summary = "No verified opening met the location, experience and role filters in this update."
    spotlight = new or jobs
    preheader = summary
    if spotlight:
        lead = spotlight[0]
        preheader = (
            f"{lead['employer']} · {lead['title']} · {lead['score']}/100 fit. {summary}"
        )
    notes = []
    if edition == "correction":
        notes.append("This replaces today's earlier empty shortlist.")
    if context:
        notes.append(context["coverage"])
    text = [
        f"FIELDNOTE / INVESTMENT BRIEFING\n{date_label} · Texas or remote · Early career\n\nAidan, {intro.lower()}\n{summary}",
        *notes,
    ]
    sections = []
    # Keep ranking intact while letting readers jump straight to unseen roles.
    if new and len(new) < count:
        text.append("\nNEW TO YOUR DIGEST")
        highlights = []
        for index, job in enumerate(jobs, 1):
            if job.get("previously_sent"):
                continue
            label = f"{index:02d} · {job['employer']} — {job['title']}"
            text.append(f"{label}\n{job['url']}")
            highlights.append(
                f'<a href="{e(job["url"],quote=True)}" style="display:block;font-size:14px;line-height:21px;margin:10px 0 0;color:#135d46;font-weight:bold">{e(label)}</a>'
            )
        sections.append(
            f'<tr><td class="pad" bgcolor="#f2f7f1" style="padding:20px 32px;border-top:1px solid #dce5df"><strong style="color:#355347;font-size:12px;letter-spacing:1px">NEW TO YOUR DIGEST</strong>{"".join(highlights)}</td></tr>'
        )
    for index, job in enumerate(jobs, 1):
        dates, evidence, cover, points = job_evidence(job, day)
        freshness = (
            "Previously emailed · Still open"
            if job.get("previously_sent")
            else "New to your digest"
        )
        location = job.get("location") or job["geography"]["label"]
        duty = (
            job.get("duty_excerpt")
            or "Review the employer posting for responsibilities."
        )
        facts = [
            (label, job["evidence"][field])
            for field, label in (
                ("deadline", "Apply by"),
                ("education", "Education"),
                ("skills", "Skills"),
                ("schedule", "Schedule"),
                ("authorization", "Work eligibility"),
                ("compensation", "Pay"),
            )
            if job.get("evidence", {}).get(field)
        ]
        fact_text = "\n".join(f"{label} — {value}" for label, value in facts)
        fact_html = "".join(
            f'<p style="margin:5px 0 0;font-size:14px"><strong>{label}</strong> &nbsp;{e(value)}</p>'
            for label, value in facts
        )
        tracking = SITE + "browse.html?" + urlencode({"job": job["posting_id"]})
        url = e(job["url"], quote=True)
        sections.append(f"""
<tr><td class="pad" style="padding:26px 32px;border-top:1px solid #dce5df">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:13px;color:#116349;font-weight:bold;line-height:20px">{index:02d} &nbsp; {e(freshness)}</td>
<td align="right" style="font-size:14px;color:#104c3b;white-space:nowrap;font-weight:bold">{job["score"]}/100 fit</td></tr></table>
<p style="margin:19px 0 6px;color:#415c51;font-size:15px;font-weight:bold">{e(job["employer"])}</p>
<h2 style="margin:0 0 6px;font-size:22px;line-height:28px"><a href="{url}" style="color:#142f26;text-decoration:none">{e(job["title"])}</a></h2>
<p style="margin:0 0 5px;font-size:15px;color:#344f43;line-height:22px">{e(location)}</p>
<p style="margin:0 0 18px;font-size:13px;line-height:20px;color:#5a6d64">{e(dates)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="#f1f6f2" style="padding:16px;border-radius:9px;font-size:15px;line-height:23px;color:#304e41">
<strong>{e(job["route"])}</strong><br>{e(duty)}
<p style="margin:12px 0 0;font-size:14px"><strong>Experience</strong> &nbsp;{e(evidence)}</p>{fact_html}
<p style="margin:5px 0 0;font-size:14px"><strong>Application</strong> &nbsp;{e(cover)}</p>
</td></tr></table>
<p style="margin:11px 0 20px;font-size:12px;line-height:18px;color:#53675e">{e(points)}</p>
<a href="{url}" style="display:inline-block;background:#12553f;border-radius:7px;padding:13px 17px;font-size:14px;font-weight:bold;text-decoration:none;color:#ffffff">View role &amp; apply &rarr;</a>
<a href="{e(tracking)}" style="display:inline-block;color:#14553f;padding:13px 10px;font-weight:bold;font-size:14px">Track in Fieldnote</a>
</td></tr>""")
        text.append(f"""
{index}. {job['title']}
{job['employer']} | {location}
{freshness} · {job['score']}/100 fit
{dates}

{job['route']}
{duty}
Experience — {evidence}
{fact_text}
Application — {cover}
{points}

View role & apply: {job['url']}
Track in Fieldnote: {tracking}""")
    if context and context["changes"]:
        heading = f"Changes since {context['previous']}"
        text.extend(["\n" + heading, *context["changes"]])
        sections.append(
            f"""<tr><td class="pad" style="padding:22px 32px;background:#fff9ed;border-top:1px solid #ede2ca;color:#554b36;font-size:14px;line-height:21px">
<strong>{e(heading)}</strong>{''.join('<p style="margin:8px 0 0">'+e(item)+'</p>' for item in context['changes'])}</td></tr>"""
        )
    links = [
        ("View current matches", "browse.html?mode=matches"),
        ("Your shortlist", "browse.html?mode=shortlist"),
    ]
    if context:
        n = context["recent"]
        if n:
            links.append(
                (
                    f"{n} recent investment {'role' if n==1 else 'roles'} worldwide · early career or needs review",
                    "browse.html?days=7",
                )
            )
    links.extend(
        [
            ("Board coverage", "index.html#coverage"),
            ("Scoring guide", "methods.html#scoring"),
        ]
    )
    disclaimer = f"Checked {source_time[:10]} at {source_time[11:16]} UTC. Scores rank relevance only. Confirm eligibility, location and requirements with the employer."
    text.extend(["", *[f"{label}: {SITE}{path}" for label, path in links], disclaimer])
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="fieldnote-job-count" content="{count}"><meta name="fieldnote-job-limit" content="{MAXIMUM_JOBS}">
<title>{e(subject)}</title>
<style>@media(max-width:520px){{.pad{{padding:21px 17px!important}}.outer{{padding:8px!important}}h1{{font-size:27px!important;line-height:32px!important}}}}</style></head>
<body style="margin:0;background:#f4f5f0;color:#162e25;font-family:Arial,Helvetica,sans-serif;overflow-wrap:anywhere">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">{e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f5f0"><tr><td class="outer" align="center" style="padding:28px 12px">
<table role="presentation" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:620px;border:1px solid #dbe2dc;border-radius:14px;table-layout:fixed">
<tr><td class="pad" bgcolor="#113f33" style="padding:24px 32px;border-radius:14px 14px 0 0;border-bottom:3px solid #dfb471;color:white">
<p style="margin:0;font:bold 27px Georgia,serif">Fieldnote<span style="color:#f1ca81">.</span></p>
<p style="margin:8px 0 0;font-size:13px;line-height:19px;color:#d6e7d9">Investment briefing &nbsp; / &nbsp; {date_label}</p></td></tr>
<tr><td class="pad" style="padding:27px 32px">
<p style="margin:0 0 10px;color:#146349;font-size:12px;font-weight:bold;letter-spacing:1px">EARLY CAREER &nbsp; / &nbsp; TEXAS OR REMOTE</p>
<h1 style="margin:0 0 10px;font:normal 32px/38px Georgia,serif;color:#163e32">{intro}</h1>
<p style="margin:0;font-size:15px;line-height:23px;color:#234239;font-weight:bold">{e(summary)}</p>
{''.join('<p style="margin:9px 0 0;font-size:14px;line-height:21px;color:#53675e">'+e(note)+'</p>' for note in notes)}
</td></tr>
{''.join(sections)}
<tr><td class="pad" bgcolor="#f5f8f4" style="padding:20px 32px;border-radius:0 0 14px 14px;border-top:1px solid #dce5df">
{''.join(f'<a style="display:inline-block;margin:0 16px 10px 0;font-size:14px;line-height:21px;color:#12553f" href="{SITE}{e(path)}">{e(label)}</a>' for label,path in links)}
<p style="margin:6px 0 0;font-size:12px;line-height:18px;color:#52675e">{e(disclaimer)}</p>
</td></tr></table></td></tr></table></body></html>"""
    return subject, html, "\n".join(text)


def gh_json(*args):
    return json.loads(subprocess.check_output(["gh", *args], text=True))


def remote_update(now=None, sent_dates=()):
    now = now or datetime.now(timezone.utc)
    runs = gh_json(
        "run",
        "list",
        "--repo",
        REPOSITORY,
        "--workflow",
        "daily.yml",
        "--limit",
        "30",
        "--json",
        "databaseId,createdAt,updatedAt,status,conclusion",
    )
    commit = gh_json("api", f"repos/{REPOSITORY}/commits/main")["sha"]

    def contents(name):
        return subprocess.check_output(
            [
                "gh",
                "api",
                "-H",
                "Accept: application/vnd.github.raw+json",
                f"repos/{REPOSITORY}/contents/{name}?ref={commit}",
            ],
            text=True,
        )

    status = json.loads(contents("data/status.json"))
    collected = moment(status["run_time"])
    matching = [
        run
        for run in runs
        if run["status"] == "completed"
        and run["conclusion"] == "success"
        and moment(run["createdAt"]) <= collected <= moment(run["updatedAt"])
    ]
    if not matching:
        return None, "The latest data has no confirmed successful daily workflow yet"
    if (now - collected).total_seconds() > 36 * 3600 or collected > now:
        return (
            None,
            "The latest completed daily update is too old or has an invalid timestamp",
        )
    if status["run_time"][:10] in sent_dates:
        return None, "This UTC update day has already been emailed"
    history = contents("data/history.csv")
    if (
        status.get("history_sha256")
        and hashlib.sha256(history.encode()).hexdigest() != status["history_sha256"]
    ):
        return None, "Snapshot files do not match"
    rows = list(csv.DictReader(io.StringIO(history)))
    return {
        "status": status,
        "rows": rows,
        "commit": commit,
        "workflow_run_id": matching[0]["databaseId"],
    }, ""


def read_state(directory):
    path = directory / "state.json"
    return (
        json.loads(path.read_text())
        if path.exists()
        else {"sent_dates": {}, "sent_job_ids": [], "pending": None}
    )


def write_private(path, text):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text)
    temporary.chmod(0o600)
    temporary.replace(path)


def write_state(directory, state):
    write_private(directory / "state.json", json.dumps(state, indent=2) + "\n")


def delivery_receipts(state, edition="daily"):
    if edition == "daily":
        return state["sent_dates"]
    if edition == "correction":
        return state.get("corrections", {})
    raise ValueError("Unknown digest edition")


def validate_empty_correction(directory, day):
    """Allow one explicit replacement of a proven empty digest, preserving it."""
    state = read_state(directory)
    if day in state.get("corrections", {}):
        raise ValueError("This update already has a corrected digest")
    previous = state["sent_dates"].get(day)
    if not previous:
        raise ValueError(
            "An empty digest must already have been delivered before correcting it"
        )
    count = previous.get("job_count")
    if count is None:
        # Older receipts did not save counts. The private selection is evidence
        # only when it matches that exact original receipt and update date.
        path = directory / "selection.json"
        selection = json.loads(path.read_text()) if path.is_file() else {}
        if (
            selection.get("digest_id") != previous["digest_id"]
            or selection.get("day") != day
        ):
            raise ValueError("No matching evidence that the original digest was empty")
        count = len(selection["jobs"])
    if count != 0:
        raise ValueError("Refusing to replace a digest that already contained jobs")


def prepare(directory, recipient, update, *, edition="daily"):
    state = read_state(directory)
    if state.get("pending"):
        pending = state["pending"]
        if pending["recipient"] != recipient:
            raise ValueError(
                "Resolve the existing recipient reservation before changing recipients"
            )
        return {
            "action": "reconcile",
            "subject": pending["subject"],
            "digest_id": pending["digest_id"],
            "status": pending["status"],
            "payload_path": str(directory / "delivery.json"),
        }
    status = update["status"]
    day = status["run_time"][:10]
    if day in delivery_receipts(state, edition):
        return {
            "action": "skip",
            "reason": "This UTC update day has already been emailed",
            "day": day,
        }
    if edition == "correction":
        validate_empty_correction(directory, day)
    jobs = select_jobs(
        update["rows"], status, state["sent_job_ids"], include_previous=True
    )
    if edition == "correction" and not jobs:
        return {
            "action": "skip",
            "reason": "No qualifying jobs are available for a correction",
            "day": day,
        }
    subject, html, plain = email_content(
        jobs,
        day,
        status["run_time"],
        edition=edition,
        context=report_context(update, state, jobs),
    )
    digest_id = hashlib.sha256(
        (
            day + str(update["workflow_run_id"]) + recipient + subject + html + plain
        ).encode()
    ).hexdigest()[:24]
    delivery = {
        "to": recipient,
        "subject": subject,
        "payload": {
            "mime_type": "multipart/alternative",
            "parts": [
                {
                    "mime_type": "text/plain",
                    "charset": "utf-8",
                    "body": {"content": plain},
                },
                {
                    "mime_type": "text/html",
                    "charset": "utf-8",
                    "body": {"content": html},
                },
            ],
        },
    }
    write_private(directory / "delivery.json", json.dumps(delivery, indent=2) + "\n")
    write_private(directory / "preview.html", html)
    write_private(
        directory / "selection.json",
        json.dumps(
            {
                "version": VERSION,
                "counted_subject": True,
                "edition": edition,
                "day": day,
                "digest_id": digest_id,
                "workflow_run_id": update["workflow_run_id"],
                "commit": update["commit"],
                "jobs": jobs,
            },
            indent=2,
        )
        + "\n",
    )
    state["pending"] = {
        "digest_id": digest_id,
        "edition": edition,
        "day": day,
        "workflow_run_id": update["workflow_run_id"],
        "subject": subject,
        "recipient": recipient,
        "job_ids": [row["posting_id"] for row in jobs],
        "status": "reserved",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    write_state(directory, state)
    return {
        "action": "ready",
        "digest_id": digest_id,
        "subject": subject,
        "day": day,
        "payload_path": str(directory / "delivery.json"),
        "preview_path": str(directory / "preview.html"),
        "job_count": len(jobs),
        "jobs": [
            {
                "title": row["title"],
                "employer": row["employer"],
                "score": row["score"],
                "url": row["url"],
            }
            for row in jobs
        ],
    }


def claim(directory, digest_id):
    state = read_state(directory)
    pending = state.get("pending")
    if (
        not pending
        or pending["digest_id"] != digest_id
        or pending["status"] != "reserved"
    ):
        raise ValueError(
            "No matching unsent reservation; reconcile delivery before retrying"
        )
    selection = json.loads((directory / "selection.json").read_text())
    if (
        selection.get("version") != VERSION
        or len(selection["jobs"]) > MAXIMUM_JOBS
        or any(not location_eligibility(job) for job in selection["jobs"])
    ):
        raise ValueError(
            "The reserved digest does not meet the current remote-or-Texas policy; discard an unsent reservation and prepare again"
        )
    pending["status"] = "sending"
    write_state(directory, state)
    return {
        "action": "send",
        "payload_path": str(directory / "delivery.json"),
        "digest_id": digest_id,
    }


def discard(directory, digest_id):
    state = read_state(directory)
    pending = state.get("pending")
    if (
        not pending
        or pending["digest_id"] != digest_id
        or pending["status"] != "reserved"
    ):
        raise ValueError(
            "Only an unsent reserved digest can be discarded; reconcile any sending attempt first"
        )
    state["pending"] = None
    write_state(directory, state)
    return {"action": "discarded", "digest_id": digest_id}


def confirm(directory, digest_id, message_id):
    state = read_state(directory)
    pending = state.get("pending")
    if not pending or pending["digest_id"] != digest_id or not message_id.strip():
        raise ValueError("A matching digest and provider message ID are required")
    edition = pending.get("edition", "daily")
    receipts = (
        state["sent_dates"]
        if edition == "daily"
        else state.setdefault("corrections", {})
    )
    receipts[pending["day"]] = {
        "digest_id": digest_id,
        "message_id": message_id,
        "provider": pending.get("provider", "gmail"),
        "job_count": len(pending["job_ids"]),
        "job_ids": pending["job_ids"],
        "selection_version": VERSION,
        "workflow_run_id": pending["workflow_run_id"],
        "sent_at": datetime.now(timezone.utc).isoformat(),
    }
    state["sent_job_ids"] = sorted(set(state["sent_job_ids"] + pending["job_ids"]))
    state["pending"] = None
    write_state(directory, state)
    return {"action": "confirmed", "message_id": message_id, "day": pending["day"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "claim", "confirm", "discard"])
    parser.add_argument("--state-dir", type=Path, default=DEFAULT_STATE)
    parser.add_argument("--recipient")
    parser.add_argument("--digest-id")
    parser.add_argument("--message-id")
    args = parser.parse_args()
    directory = args.state_dir.expanduser().resolve()
    directory.mkdir(parents=True, exist_ok=True)
    directory.chmod(0o700)
    with (directory / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args.command == "prepare":
            state = read_state(directory)
            pending = state.get("pending")
            if pending and pending["status"] == "reserved":
                selection = json.loads((directory / "selection.json").read_text())
                if selection.get("version") != VERSION or any(
                    not location_eligibility(job) for job in selection["jobs"]
                ):
                    discard(directory, pending["digest_id"])
            config_path = directory / "config.json"
            config = json.loads(config_path.read_text()) if config_path.exists() else {}
            recipient = args.recipient or config.get("recipient")
            if not recipient or not re.fullmatch(
                r"[^\s@]+@[^\s@]+\.[^\s@]+", recipient
            ):
                raise ValueError(
                    "Set a recipient in private config.json or --recipient"
                )
            if args.recipient:
                write_private(
                    config_path, json.dumps({"recipient": recipient}, indent=2) + "\n"
                )
            if read_state(directory).get("pending"):
                output = prepare(directory, recipient, {})
            else:
                update, reason = remote_update(
                    sent_dates=read_state(directory)["sent_dates"]
                )
                output = (
                    prepare(directory, recipient, update)
                    if update
                    else {"action": "skip", "reason": reason}
                )
        elif args.command == "claim":
            output = claim(directory, args.digest_id)
        elif args.command == "discard":
            output = discard(directory, args.digest_id)
        else:
            output = confirm(directory, args.digest_id, args.message_id or "")
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
