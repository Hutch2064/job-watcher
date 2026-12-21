"""Generate a source-backed email preview for browser layout checks in CI."""

import csv
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import digest

status = json.loads((ROOT / "data/status.json").read_text())
with (ROOT / "data/history.csv").open(newline="", encoding="utf-8") as stream:
    rows = list(csv.DictReader(stream))
jobs = digest.select_jobs(rows, status)
context = digest.report_context(
    {"rows": rows, "status": status}, {"sent_dates": {}}, jobs
)
_, html, _ = digest.email_content(
    jobs, status["run_time"][:10], status["run_time"], context=context
)
(ROOT / "email-preview.html").write_text(html)
