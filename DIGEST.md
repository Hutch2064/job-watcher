# Personal daily shortlist

After a successful **Daily job watch** update, GitHub Actions emails up to
**ten** current early-career investment roles directly through Resend. Each
role includes an employer application link, location, experience evidence,
short duties excerpt and explainable score. The professional template provides
both HTML and plain-text alternatives.

Delivery runs in GitHub's cloud while the computer and desktop app are closed.
The former Codex/Gmail automation has been removed. Python performs selection,
formatting, sending and receipt handling without an AI runtime.

## Reading a report

The subject distinguishes new matches, previously emailed roles still open, and an update with no confirmed matches. Mixed reports link to the new jobs first and keep the detailed cards in score order. Each role has an employer link and a Fieldnote link to review and bookmark the posting. Opening either link leaves the application stage unchanged.

The report compares posting IDs against the previous private receipt, including any correction. It distinguishes removal on a successful snapshot from an unconfirmed board or a job that still exists outside the selected ten. It reports the number of successfully checked active boards. Optional detail gaps do not count as removals.

The employer date can differ from the first observation or first email date. Education, skills, work schedule, work authorization, pay and deadlines appear only when a corresponding excerpt or structured field is available. These are selected employer statements and can be incomplete. Confirm details directly before applying.

## Ranking and location

| Component | Maximum | Evidence |
|---|---:|---|
| Career fit | 50 | Portfolio construction and allocation lead, followed by portfolio research, investment research and investment decision support. |
| Experience | 35 | Internships and a stated minimum of zero or one year lead; a minimum of two years scores slightly lower. |
| Duties | 10 | Analytical work involving portfolios, investments, securities, funds, trading or investment performance. |
| Recency | 5 | When the tracker first observed the opening. |

Only open roles with an early-career signal qualify. The threshold is 65/100.
Senior roles, MBA/PhD-specific title tracks, recognized mandatory MBA/PhD qualifications, stale observations, inactive
sources and invalid application links are excluded. Closely duplicated titles
and application URLs appear once. Title punctuation and word order are normalized
so roles such as Research (Fixed Income), Investment/Strategy Research and
Portfolio Management internships are recognized.

Every role must be **remote or offer a Texas location**. Multi-location
postings qualify when Texas is one option. Exact city-only labels for Austin,
Dallas, Houston, San Antonio and Fort Worth are recognized. A contrary state
qualifier such as Austin, MN does not qualify. Remote jobs restricted to
another state or country, hybrids outside Texas and unclear locations are
excluded. Generic remote listings are accepted with a reminder to confirm
the employer's location restrictions.

The digest ranks the best current matches and sends up to ten. Previously
emailed jobs remain eligible while open and are labeled **Previously emailed ·
Still open**; other jobs are labeled **New to your digest**. New matches break
equal-score ties, preserving career fit as the main ranking priority. This
prevents an empty digest just because all suitable roles appeared before.

It sends fewer than ten when fewer qualify. A no-match update means there are
no current qualifying roles, including previously emailed ones. Scores rank
discovery fit; employers determine applicant eligibility. Browse retains the
full geographic watchlist.

## Cloud delivery

```mermaid
flowchart LR
  A[Successful daily update] --> B[GitHub Actions digest workflow]
  B --> C[Verified snapshot and deterministic ranking]
  C --> D[Private durable outbox]
  D --> E[Resend: HTML and plain text]
  E --> F[Private delivery receipt]
```

`.github/workflows/digest.yml` runs after **Daily job watch** completes
successfully on `main`. An hourly backup recovers delayed events and transient
delivery failures. The script independently verifies the data timestamp falls
within a completed successful daily run, reads status and history at one fixed
commit, requires current successful source checks and rejects snapshots older
than 36 hours. It verifies the history checksum, counts and ranked matches
against the public snapshot before preparing the email. The two additional
daily recovery checks leave the one-digest-per-day rule in place.

One digest is allowed per UTC **data-update date**, including when the backup
collection succeeds the same day. Existing sent dates and posting IDs were
migrated from the previous sender, preserving duplicate protection and the
ability to identify previously emailed jobs. Daily receipts now also record
the number of jobs and their posting IDs.

An explicit `correct_empty_digest` workflow input permits one clearly marked
correction after a proven empty digest. It preserves the original receipt,
records the correction separately and uses a distinct stable idempotency key.
It refuses to replace a nonempty or unproven digest. Scheduled runs never
request a correction automatically; they can safely resume an already-reserved
correction after a transient failure.

## Private configuration and receipts

The public repository's Actions secrets contain:

- `RESEND_API_KEY`: dedicated sending-only provider key.
- `DIGEST_FROM`: sender on an existing verified domain.
- `DIGEST_TO`: the sole recipient.
- `DIGEST_STATE_SSH_KEY`: write access to the separate private history repository.

`Hutch2064/job-watcher-delivery` is a **private** Git repository holding the
outbox, exact request content and delivery receipts. It is checked out only by
the delivery workflow with its own repository-scoped deploy key. Missing or
invalid history stops delivery. Recipient addresses, content, message IDs,
credentials and the private checkout are excluded from Pages and public logs.

The exact outgoing request and a sending reservation are pushed to private
history **before** the provider is called. After provider acceptance, its
message ID is saved and pushed. A failed pre-send push prevents sending.

Before contacting Resend, the worker checks the selected posting IDs, subject,
HTML and plain text against the reservation. On retry it also reconstructs the
expected idempotency key from the date, recipient and edition. A changed key
or request stops delivery. A dry run for an unsent edition renders and checks
the provider payload in a temporary directory without sending mail.

Resend
retains these keys for 24 hours, so automatic recovery is limited to 23 hours.
If a response or receipt push is uncertain, the next workflow safely recovers
the same provider ID inside that window. An older unresolved attempt stops
for provider-receipt reconciliation instead of blindly sending again.
GitHub reports workflow failures through its normal Actions notifications.

## Verification and maintenance

```bash
# Exercise the cloud worker against the real private history without sending.
gh workflow run digest.yml -f dry_run=true

# Verify real provider delivery and duplicate protection using its simulator.
gh workflow run digest.yml -f dry_run=true -f verify_provider=true

# Run the worker normally; already-delivered UTC dates are skipped.
gh workflow run digest.yml

# Replace a proven empty digest once, after reviewing the dry-run result.
gh workflow run digest.yml -f dry_run=true -f correct_empty_digest=true
gh workflow run digest.yml -f correct_empty_digest=true

# Run ranking, geography, template, persistence and delivery-recovery tests.
python3 -m pytest -q
```

`matching.py` supplies the ranking and eligibility rules shared by Pages and email. `digest.py` renders the report and provides
local preparation and receipt commands for maintenance. `cloud_digest.py`
handles direct provider delivery and the private outbox. No model or connected
Gmail tool participates in scheduled delivery.

Tests cover the ten-role cap, real title variations, score ordering, geography,
previously emailed still-open roles, one-time corrections,
MIME alternatives, required state persistence, uncertain outcomes, identical
idempotent retries and expired retry refusal. CI also checks the email layout
at desktop and mobile widths. Provider simulation uses Resend's documented
test-delivery address without sending an extra daily digest to the recipient.
