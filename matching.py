"""Deterministic investment matching shared by collection, Pages and mail."""

from datetime import datetime
import re
from urllib.parse import urlparse

EXCLUDE = re.compile(
    r"\b(sales|marketing|administrative assistant|recruiter|tax|auditor|software engineer|cybersecurity|legal counsel)\b",
    re.I,
)

# Accept joined titles such as InvestmentIntern without matching Internal or International.
INTERNSHIP = re.compile(r"intern(?!al|ation|et)(?:ship|s)?", re.I)
SENIOR = re.compile(
    r"\b(senior|sr\.?|staff|lead|principal|director|vice president|avp|vp|svp|evp|head of|chief|partner|managing director)\b",
    re.I,
)
MAXIMUM_JOBS = 10
MINIMUM_SCORE = 65
ROUTES = [
    (
        50,
        r"portfolio construction|asset allocation|portfolio optimi[sz]|multi[ -]?asset|model portfolio",
        "Portfolio construction and allocation",
    ),
    (
        47,
        r"portfolio (?:research|analyst|analytics|management|solutions|consulting|advis(?:or|ory))|investment (?:analytics|engineering|solutions)",
        "Portfolio research and analytics",
    ),
    (
        45,
        r"quantitative (?:investment|research|analyst)|systematic invest|investment (?:research|strategy)|(?:equity|credit|fixed.income) research|(?:fund|manager|etf) research|due diligence|responsible investing|research(?:er)?\b.*\b(?:fixed income|equity|credit|investments?|funds?|etfs?)\b",
        "Investment research and selection",
    ),
    (
        40,
        r"investment (?:analyst|associate|intern)|investing intern|equity analyst|credit analyst|assistant portfolio manager",
        "Investment decision support",
    ),
    (
        34,
        r"performance (?:analyst|attribution)|investment risk|risk analyst|risk analytics|(?:analyst|associate)\b.*\b(?:investment risk|performance)\b",
        "Investment performance and risk",
    ),
    (
        25,
        r"investment operations|trade operations|trading operations|operations (?:analyst|associate)|fund accounting|fund administration",
        "Analytical investment operations",
    ),
]
INVESTMENT = re.compile(
    r"\b(portfolios?|investments?|asset allocation|asset pricing|securities|equities|fixed.income|credit research|funds?|etfs?|managers?|benchmarks?|attribution|trading)\b",
    re.I,
)
ANALYTICAL = re.compile(
    r"\b(analy[sz]\w*|research\w*|construct\w*|allocat\w*|optimi[sz]\w*|model\w*|evaluat\w*|assess\w*|backtest\w*|rebalanc\w*|attribut\w*|recommend\w*|implement\w*|due diligence)\b",
    re.I,
)
DEGREE_TRACK = re.compile(r"\b(MBA|Ph\.?D\.?|doctoral|doctorate)\b", re.I)
NON_INVESTMENT = re.compile(
    r"\b(commercial lending|consumer lending|credit card|retail lending|mortgage underwriting)\b",
    re.I,
)


def safe_url(value):
    if not isinstance(value, str) or not value or any(c.isspace() for c in value):
        return False
    try:
        parsed = urlparse(value)
        # Read the port too, as urlparse validates its range on access.
        if parsed.port == 0:
            return False
    except ValueError:
        return False
    return (
        parsed.scheme == "https"
        and bool(parsed.hostname)
        and not parsed.username
        and not parsed.password
    )


TEXAS_CITIES = {"austin", "dallas", "houston", "san antonio", "fort worth"}
TEXAS_LOCATION = re.compile(r"\b(?:texas|tx)\b", re.I)
TEXAS_EXCLUDED = re.compile(
    r"\b(?:except|excluding|excludes|not available in|not eligible in|cannot work in)\s+(?:texas|tx)\b"
    r"|\b(?:texas|tx)\s+(?:excluded|not eligible|not supported)\b",
    re.I,
)
REMOTE_WORD = re.compile(
    r"\b(?:remote|work[ -]from[ -]home|telework|telecommut(?:e|ing)|home[ -]based)\b",
    re.I,
)
NOT_FULLY_REMOTE = re.compile(
    r"\b(?:hybrid|on[ -]?site|in[ -]office|non[ -]?remote|not remote|no remote)\b|\bremote\s+(?:not available|not permitted)\b",
    re.I,
)
BROAD_REMOTE_AREA = re.compile(
    r"\b(?:united states(?: of america)?|u\.?s\.?a?\.?|nationwide|anywhere|worldwide|global|all states|fully|full[ -]time|work[ -]from[ -]home|telework|telecommut(?:e|ing)|home[ -]based|remote|location not specified)\b",
    re.I,
)


def location_eligibility(row):
    """Require Texas, or explicit remote work without an incompatible location.

    A multi-location posting qualifies when Texas is one of the offered locations.
    A generic remote label is accepted; remote jobs tied to a different state or
    country, hybrid roles outside Texas and unclear locations are excluded.
    """
    location = " ".join(str(row.get("location") or "").split())
    title = str(row.get("title") or "")
    evidence = location + " " + title
    if TEXAS_EXCLUDED.search(evidence):
        return None
    location_parts = re.split(r"\s*/\s*|;\s*|\s+\|\s+", location)
    named_texas_city = any(
        part.strip().casefold() in TEXAS_CITIES for part in location_parts
    )
    if TEXAS_LOCATION.search(location) or named_texas_city:
        return {"kind": "texas", "label": "Texas location available"}
    if NOT_FULLY_REMOTE.search(
        evidence + " " + row.get("evidence", {}).get("schedule", "")
    ):
        return None
    remote_flag = str(row.get("remote") or "").lower() == "true"
    if not remote_flag and not REMOTE_WORD.search(evidence):
        return None
    # Named locations left after removing broad remote/US labels indicate a
    # geographic restriction we cannot establish as compatible with Texas.
    remainder = BROAD_REMOTE_AREA.sub("", location)
    remainder = re.sub(r"[^\w]+", "", remainder)
    if remainder:
        return None
    return {"kind": "remote", "label": "Remote"}


def rank_job(row, day):
    """100-point discovery score: role 50, experience 35, duties 10, recency 5."""
    geography = location_eligibility(row)
    if not geography:
        return None
    title = row.get("title", "")
    internship_normalized = INTERNSHIP.sub(
        lambda match: " " + match.group() + " ", title
    )
    # ATS titles vary in punctuation and word order: "Analyst/Associate,
    # Research (Fixed Income)" and "Investment/Strategy Research" are valid.
    normalized = re.sub(r"[^a-z0-9]+", " ", internship_normalized.casefold()).strip()
    if row.get("status") != "open" or row.get("experience") != "early":
        return None
    if SENIOR.search(title) or EXCLUDE.search(title) or DEGREE_TRACK.search(title):
        return None
    education = row.get("evidence", {}).get("education", "")
    if (
        DEGREE_TRACK.search(education)
        and not re.search(
            r"preferred|a plus|or equivalent|bachelor|master|optional|not required",
            education,
            re.I,
        )
        and re.search(
            r"\brequired\b|^(?:Ph\.?D|MBA|doctorate)\b|\bseeking (?:an? )?(?:Ph\.?D|MBA|doctoral)\b",
            education,
            re.I,
        )
    ):
        return None
    if not safe_url(row.get("url")):
        return None
    route = next(
        (
            (points, name)
            for points, pattern, name in ROUTES
            if re.search(pattern, normalized, re.I)
        ),
        None,
    )
    if not route:
        return None
    role_points, route_name = route
    technology_support = bool(
        re.search(
            r"infrastructure|platform enablement|systems? support|application support|software develop|software engineer",
            title,
            re.I,
        )
    )
    if technology_support:
        role_points, route_name = (
            min(role_points, 25),
            "Investment technology supporting portfolio teams",
        )
    duties = row.get("duty_excerpt", "")
    if role_points <= 34 and not INVESTMENT.search(duties + " " + title):
        return None
    if NON_INVESTMENT.search(duties) and not re.search(
        r"portfolio|investment|fund|CLO", duties, re.I
    ):
        return None
    reason = row.get("experience_reason", "")
    minimum_match = re.search(r"\b(0|zero|1|one|2|two)\b", reason, re.I)
    if INTERNSHIP.search(title):
        experience_points = 35
        experience_label = "Internship"
    elif reason.lower().startswith(("up to ", "at most ", "no more than ")):
        experience_points = 35
        experience_label = reason.removesuffix(" mentioned")
    elif minimum_match:
        token = minimum_match.group(1).lower()
        minimum = (
            int(token) if token.isdigit() else {"zero": 0, "one": 1, "two": 2}[token]
        )
        experience_points = 35 if minimum <= 1 else 29
        experience_label = (
            f"Experience signal: {minimum} {'year' if minimum == 1 else 'years'}"
        )
    else:
        experience_points = 30
        experience_label = "Early-career title signal"
    support_duties = bool(
        re.search(
            r"business requirements|usability|system implementation|platform support",
            duties,
            re.I,
        )
    )
    duty_points = (
        10
        if INVESTMENT.search(duties)
        and ANALYTICAL.search(duties)
        and not support_duties
        else 3 if INVESTMENT.search(duties) else 0
    )
    first_seen = row.get("first_seen", "")
    age = (
        (datetime.fromisoformat(day) - datetime.fromisoformat(first_seen)).days
        if first_seen
        else 999
    )
    if age < 0:
        return None
    freshness_points = 5 if age <= 1 else 3 if age <= 7 else 1
    score = role_points + experience_points + duty_points + freshness_points
    if score < MINIMUM_SCORE:
        return None
    return {
        **row,
        "score": score,
        "geography": geography,
        "route": route_name,
        "experience_label": experience_label,
        "breakdown": {
            "role": role_points,
            "experience": experience_points,
            "duties": duty_points,
            "recency": freshness_points,
        },
    }


def fresh_sources(status):
    day = status["run_time"][:10]
    return {
        item["id"]
        for item in status["sources"]
        if item.get("id")
        and item.get("ok")
        and not item.get("inactive")
        and item.get("last_success", day) == day
    }


def select_jobs(
    rows, status, sent_ids=(), *, include_previous=False, limit=MAXIMUM_JOBS
):
    day = status["run_time"][:10]
    current = fresh_sources(status)
    evidence = status.get("briefing", {}).get("evidence", {})
    excluded = set(sent_ids)
    ranked = []
    for row in rows:
        if (
            row.get("source") not in current
            or row.get("last_seen") != day
            or (row.get("posting_id") in excluded and not include_previous)
        ):
            continue
        result = rank_job(
            {
                **row,
                "evidence": evidence.get(row["posting_id"], row.get("evidence", {})),
            },
            day,
        )
        if result:
            result["previously_sent"] = row.get("posting_id") in excluded
            ranked.append(result)
    ranked.sort(
        key=lambda row: (
            -row["score"],
            -row["breakdown"]["role"],
            row["previously_sent"],
            -datetime.fromisoformat(row["first_seen"]).timestamp(),
            row["posting_id"],
        )
    )
    chosen, identities, urls = [], set(), set()
    for row in ranked:
        identity = (
            row["employer"].casefold(),
            " ".join(row["title"].casefold().split()),
        )
        if identity in identities or row["url"] in urls:
            continue
        chosen.append(row)
        identities.add(identity)
        urls.add(row["url"])
        if len(chosen) == limit:
            break
    return chosen


def public_briefing(rows, status):
    """Only add public evidence to the snapshot. Never use email or device history."""
    return {
        "matches": [
            {key: job[key] for key in ("posting_id", "score", "route", "breakdown")}
            for job in select_jobs(rows, status, limit=None)
        ],
        "evidence": {
            row["posting_id"]: row["evidence"]
            for row in rows
            if row["status"] == "open"
            and row["experience"] != "experienced"
            and row.get("evidence")
        },
        "locations": {
            row["posting_id"]: area["kind"]
            for row in rows
            if row["status"] == "open" and (area := location_eligibility(row))
        },
    }
