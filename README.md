# Fieldnote Jobs

![Fieldnote Jobs daily briefing](docs/preview.png)

[![Tests](https://github.com/Hutch2064/job-watcher/actions/workflows/test.yml/badge.svg)](https://github.com/Hutch2064/job-watcher/actions/workflows/test.yml)

A daily job watcher for investment research, portfolio construction, allocation, analytics and investment-facing portfolio solutions. [Open the site](https://hutch2064.github.io/job-watcher/). It watches full public employer ATS boards, not job-board HTML or a third-party aggregator. Roles are global; a title match is a discovery aid, not an assessment of eligibility or job duties.


```text
Public ATS JSON → daily raw snapshots → deterministic history and status
                                      ↘ GitHub issue and Pages site
```

See the [Methods page](https://hutch2064.github.io/job-watcher/methods.html) for a plain-language explanation and subscribe to the [new-role RSS feed](https://hutch2064.github.io/job-watcher/data/feed.xml).

## Using the briefing

- [Today](https://hutch2064.github.io/job-watcher/) leads with the highest-scoring current matches. The broader local and worldwide sections are separate. Click a metric to open the corresponding search or board list.
- [Digest matches](https://hutch2064.github.io/job-watcher/browse.html?mode=matches) uses the same selection rules as email. The public view includes all qualifying results. Delivery history can break ties in the private email.
- [Browse](https://hutch2064.github.io/job-watcher/browse.html) defaults to verified investment titles with early-career or unclear experience. Filter by location, recent discoveries, employer, application requirements or board status. Filters are reflected in the URL.
- [Shortlist](https://hutch2064.github.io/job-watcher/browse.html?mode=shortlist) stores bookmarks, application stages, notes and follow-up dates in this browser. CSV export includes all saved entries. A saved posting remains visible if a check fails or it leaves the board.
- [Market](https://hutch2064.github.io/job-watcher/market.html) compares new and removed listings on one scale. Change the observation window or scope, inspect the tables and open a search for a particular location or firm.

## Sources

`sources.json` is the authoritative configuration. The watchlist has the following public JSON boards; the status on Today shows the result of the latest check. BlackRock includes iShares; Dimensional includes DFA. WisdomTree UK is its UK Lever board, not a claim to cover every WisdomTree location. State Street's board includes the wider company alongside its investment business. The same applies to other diversified firms. An employer can legitimately have zero openings. No configured board is filtered by a search term. A board exceeding 5,000 postings fails validation rather than being truncated. Workday responses reporting exactly 2,000 are also rejected because that can be a capped result.

| Employer / board | ATS |
|---|---|
| BlackRock | Workday |
| Invesco | Workday |
| Fidelity | Workday |
| Dimensional | Workday |
| T. Rowe Price | Workday |
| State Street | Workday |
| Vanguard | Workday |
| Apollo | Workday |
| Millennium | Workday (inactive; see source review) |
| Point72 | Greenhouse |
| Bridgewater Associates | Greenhouse |
| Connor, Clark & Lunn | Greenhouse |
| TPG | Greenhouse |
| Jane Street | Greenhouse |
| Betterment | Greenhouse |
| Man Group | Greenhouse |
| AQR | Greenhouse |
| WisdomTree UK | Lever |
| Thrivent | Workday |
| Neuberger Berman | Workday |
| AllianceBernstein | Workday |
| Hartford | Workday |
| Northern Trust | Workday |
| TIAA / Nuveen | Workday |
| GMO | Lever |
| Harris / Oakmark | Greenhouse |
| Avantis Investors | Workday |
| Capital Group | Workday |
| PIMCO | Workday |
| Wellington Management | Workday |
| Russell Investments | Workday |
| Fiera Capital | Workday |
| PGIM / Prudential | Workday |
| Texas Permanent School Fund | Workday |
| Ontario Teachers Pension Plan | Workday |
| Ares Management | Workday |
| Manulife | Workday |
| Cambridge Associates | Workday |
| BMO | Workday |
| Athora | Workday |
| Jupiter Asset Management | Workday |
| New York State Teachers Retirement System | Workday |
| CAAT Pension Plan | Workday |
| Brookfield | Workday |
| ICONIQ | Greenhouse |
| Vise | Ashby (former Greenhouse board retained as inactive history) |
| Forteus / Numeus | Greenhouse |
| Choreo | Greenhouse |
| Star Mountain Capital | Greenhouse |
| CAIS | Greenhouse |
| CC&L Quantitative | Greenhouse |
| Galvanize | Greenhouse |
| Mercer Advisors | Greenhouse |
| iCapital | Greenhouse |
| WisdomTree US | Lever |
| EP Wealth Advisors | Lever |
| Wealthfront | Lever |
| Global X ETFs | Ashby |
| Range | Ashby |
| Compound Planning | Ashby |
| Calamos Investments | UKG Pro Recruiting |
| VanEck | UKG Pro Recruiting |
| American Century Investments | Workday |
| Vestwell | Greenhouse |
| Optiver | Greenhouse |
| DRW | Greenhouse |
| WorldQuant | Greenhouse |
| Schonfeld | Greenhouse |
| Squarepoint Capital | Greenhouse |
| PDT Partners | Greenhouse |
| General Atlantic | Greenhouse |
| Capstone Investment Advisors | Greenhouse |

See [SOURCE_REVIEW.md](SOURCE_REVIEW.md) for requested brands mapped to the watchlist, investigated sources, and names still requiring individual verification. Those without an accessible, verified JSON board are not represented as watched. This is a practical coverage limit, not a conclusion that they have no openings; employer recruiting sites and access policies change. Some brands share a parent employer's board and cannot be isolated reliably from its other postings. No HTML scraping is used.

## How the pipeline works

GitHub Actions schedules full scans at 12:23 and 20:23 UTC. At 16:23 and 22:23 UTC the collector retries only unverified boards. If the first scan never completed, the recovery run checks every board. A successful repair keeps the original check times for boards that had already succeeded. If nothing recovers, the published timestamp stays put. GitHub may delay scheduled workflows.

The collector paginates Workday and UKG, checks counts, posting IDs and application links, and stores each complete response in `data/raw/YYYY-MM-DD/<source>.json.gz`. A failed attempt leaves earlier observations intact, including a successful scan from earlier in the day. A later successful observation can close a missing posting or reopen a returning one with its original first-seen date.

The collector rebuilds history in date order and stages the CSV, status and RSS together. Before publication, `snapshot.py` checks the history checksum, individual board totals, openings, additions, removals, briefing ranks and the exact RSS entries. The workflow retries publication and also checks for a missed deployment during a repair. Only the public site assets and three public data files go to Pages. The separate issue report and browser test dispatch cannot block email or publication.

Workday requests are spaced at least a second apart across the watchlist. Throttled listing requests pause according to the provider cooldown and retry the interrupted page once. A second refusal defers that board. The collector validates listing counts and unique IDs before optional enrichment, prioritizes Texas, remote and multi-location investment titles for details and stops optional lookups on a refusal. It retains the complete listing even when details are missing. No successful board checks means no new public snapshot.

Public status includes the history checksum and a briefing index keyed by employer posting IDs. The site validates the CSV before updating its offline copy and checks the copy again before using it. An older server response cannot replace newer verified data. A corrupt local copy is downloaded again when online. The default search, RSS feed and email exclude unverified sources. Historical rows remain available for review. Recovery can create a jump in first observations after a gap. A newly tracked board contributes no baseline listings to the new count.

Run from the repository directory:

```sh
python -m pip install -r requirements.txt
python -m pytest -q
python snapshot.py        # validate the public data without fetching boards
python watcher.py build   # reproduce history solely from committed raw files
python watcher.py collect # fetch a new UTC-day snapshot and rebuild status/history
python watcher.py collect --repair # retry missed boards for this UTC day
```

The pipeline uses Python's standard library; pytest is the only test dependency. Employer dates come from public feed fields such as the Workday detail start date when available. Reposts can change this date. Days observed are measured from first sighting, not the employer's original posting date. The Market duration and seven-day share exclude initial-source snapshots; a first observation can still be later than the actual posting date. The removal chart reflects each currently removed posting's latest removal, as the specified one-row history does not retain earlier removal events after reopening. The site checks for a newer snapshot on return, reconnection and every five minutes while visible. It offers a refresh without interrupting a note edit. Data requests bypass the browser HTTP cache when online; offline access uses the last cached snapshot. The shortlist is local to the browser and device. The service worker caches the site and last loaded data, using the network first while online; visit the pages online before going offline.

### Experience filter

Browse defaults to early-career signals plus postings that need review. Titles containing intern or internship are early-career signals, including joined forms such as SummerIntern; internal and international are not treated as internships. Summer and program titles are also early-career signals unless the title is senior or the description mentions a minimum of three or more years. Other explicit senior titles and postings that mention a minimum of three or more years are set aside. Ranges starting below three years remain in the early-career group. Clearly preferred experience is not treated as a minimum. The rule is a heuristic: it can miss or misread requirements, alternate qualifications and seniority; open the original job description before making a decision. A title alone does not prove an analyst or associate position is entry level, so postings without a recognizable requirement are labeled “Needs review.” You can select a category or show every level.

Greenhouse, Lever and Ashby descriptions come from their board JSON. UKG supplies only a brief description in its JSON listing; no HTML job descriptions are scraped. Browse displays a short source-derived duty excerpt when one is available, not an automated judgment that the job fits. If a Workday listing lacks a title, the collector recovers it from the public job-detail JSON; the unmodified listing and recovered title are both stored in the raw snapshot, and unrecoverable listings fail validation. For non-senior investment-related Workday titles, the collector also requests the public job-detail JSON and stores the description alongside its board snapshot. A detail request that fails leaves the posting's experience unknown, without making the source fail or marking jobs removed. Historical raw snapshots created before this enrichment do not contain Workday details and remain reproducible. The latest available snapshot determines the assessment in the history; the raw data remains the source of truth.

### Title rule

Case-insensitive title matches include portfolio, asset allocation, investment/investing, equity and credit research or analyst, quantitative research or analyst, fund or manager research, ETF, wealth management/advisor, financial planning, investment consulting, OCIO, multi-asset, systematic, risk analytics/analyst/analysis/reporting, performance analyst/analysis/attribution/reporting, due diligence, investment or trading operations, operations analyst/associate/specialist, trade support, corporate actions, fund accounting or administration, asset management, and research analyst/associate. Titles containing sales, marketing, administrative assistant, recruiter, tax, auditor, software engineer, cybersecurity, or legal counsel are excluded. Accounting, reconciliations and compliance are no longer blanket exclusions: the responsibilities can have substantive analytical content. This deliberately broad title-only rule can miss relevant jobs or admit unrelated ones; inspect the actual role. All postings are retained regardless of the rule.

### Cover-letter evidence

For title-matching Greenhouse jobs, the collector requests each job's public JSON application-form questions, preserving the response in the raw snapshot. A required or optional cover-letter field is labeled from its actual form metadata. An explicit required or optional statement in a job description is also reported with its source; contradictory evidence is flagged for review. “No field found” means a complete form definition contained no recognizable cover-letter field; it does not mean the application has no written questions. Conflicting or ambiguous description/form wording is “Check details.” Sources without accessible form metadata, failed form lookups and older snapshots are “Unknown” unless the job description provides evidence: an explicit requirement or optional statement is labeled accordingly, and an ambiguous mention says “Check details.” Never infer that a cover letter is optional from missing information. The filter can show optional fields and forms with no field together. A form may change after the daily check, and the actual application always controls.

Lever's public postings API does not expose custom application questions; the public Ashby job-board API, Workday listing and UKG listing do not provide the complete application form used here. No application HTML, candidate information, credentials or submissions are collected.

## Repository map

| Path | Purpose |
|---|---|
| `matching.py` | Shared coverage, geography, ranking and public match evidence. |
| `watcher.py` | Fetch, validate, normalize, rebuild history, write status. |
| `sources.json` | Employer board configuration. |
| `snapshot.py`, `tests/test_resilience.py` | Publication checks and simulated recovery tests. |
| `issues.py` | Create or update the daily change issue and close yesterday's issue. |
| `data/raw/` | Compressed source responses, grouped by UTC date. |
| `data/history.csv`, `data/status.json`, `data/feed.xml` | Rebuilt posting history, latest run status, and new-role RSS feed. |
| `index.html`, `browse.html`, `market.html` | Today, Browse and Market pages. |
| `common.js`, `today.js`, `browse.js`, `market.js` | Browser loading, interactions and history-derived calculations. |
| `style.css`, `icon.svg`, `icon-192.png`, `icon-512.png` | Shared visual system and app icons. |
| `manifest.webmanifest`, `sw.js` | Installable app metadata and network-first offline cache. |
| `tests/test_watcher.py`, `requirements.txt` | Conversion, title and history tests, and pytest dependency. |
| `.github/workflows/test.yml` | Tests on every push and pull request. |
| `.github/workflows/daily.yml` | Scheduled/manual collector, issue and data commit. |
| `.github/workflows/pages.yml` | GitHub Pages deployment. |
| `.gitignore`, `README.md`, `SOURCE_REVIEW.md`, `SUBMISSION.txt` | Local exclusions, documentation, source review and four-line submission. |

Raw snapshots grow over time (approximately 3 MB per day in the initial week). For longer-term operation, older raw files could move to versioned release assets while retaining a reproducible archive. Millennium’s zero-result Workday feed is inactive pending validation of its current careers feed.

A source that falls below half its previous good count is marked suspect, preserving the last snapshot. After confirming a genuine drop at the employer, set `accept_count_drop: true` on that source for one collection, then remove the override. The observed-date list in source health records saved snapshots; an absent date does not by itself prove an attempted check failed.

Shortlist entries, application statuses, and notes stay in the current browser’s local storage. They are not synchronized between devices; export the shortlist to CSV for a portable copy. Workday multi-location detail lookups are best effort and may remain incomplete when an employer restricts them.

Vise’s Ashby feed begins a new source baseline. Its retired Greenhouse postings remain last-known records and may overlap the new board; they are not counted as removals without a successful check.

## Personal email digest

The [daily shortlist](DIGEST.md) ranks up to ten current early-career investment roles after a successful daily update. GitHub Actions sends the professional HTML/plain-text email directly through Resend. New and previously emailed still-open matches are labeled. Delivery continues while your computer is off; credentials and recipient settings are GitHub secrets, and delivery history lives in a separate private repository.

The [review follow-up checklist](FEEDBACK_STATUS.md) lists the implemented changes and remaining limitations. The personal email shortlist is restricted to remote or Texas roles.
