import {
  $,
  load,
  list,
  stars,
  bindStars,
  applications,
  localDay,
  icon,
  stat,
  activity,
  columns,
  dayDiff,
  shortDate,
  escapeHTML as e,
  number,
  showError,
  mount,
} from "./common.js?v=21";

mount("today");
try {
  const { status, rows, date } = await load();
  const saved = stars();
  const now = new Date(status.run_time);
  const active = status.sources.filter((s) => !s.inactive);
  const checked = active.filter((s) => s.ok);
  const partial = checked.filter((s) => s.warning);
  const recentFirst = (a, b) =>
    b.first_seen.localeCompare(a.first_seen) || a.title.localeCompare(b.title);
  const matches = rows
    .filter((r) => r.match)
    .sort((a, b) => a.match.rank - b.match.rank);
  const investment = rows
    .filter((r) => r.verified && r.suitable)
    .sort(recentFirst);
  const local = investment.filter((r) => r.area && !r.match);
  const recent = investment.filter(
    (r) => r.first_run === "false" && dayDiff(r.first_seen, date) < 7,
  );
  const added = rows.filter(
    (r) => r.first_seen === date && r.first_run === "false",
  );
  const removed = rows.filter((r) => r.removed_date === date);
  const series = activity(
    rows.filter((r) => r.suitable),
    status,
    14,
  );
  const total = series.reduce((n, d) => n + d.added, 0);
  let since = 0;
  try {
    const last = localStorage.getItem("fieldnote-last-visit")?.slice(0, 10);
    if (last) {
      since = investment.filter(
        (r) => r.first_run === "false" && r.first_seen > last,
      ).length;
      navigator.setAppBadge?.(since).catch(() => {});
    }
    if (!last || date > last)
      localStorage.setItem("fieldnote-last-visit", status.run_time);
  } catch {}
  $("#dateline").innerHTML =
    icon("date", 16) +
    now.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  $("#updated").innerHTML =
    `<span class="dot"></span>Updated <time datetime="${e(status.run_time)}" title="${e(now.toLocaleString())}">${e(status.run_time.slice(11, 16))} UTC</time><button class="icon-button" aria-label="Refresh briefing" title="Refresh briefing">${icon("refresh", 16)}</button>`;
  $("#updated button").onclick = () => location.reload();
  $("#stats").innerHTML =
    stat(
      "target",
      number(matches.length),
      "Digest matches",
      "browse.html?mode=matches",
    ) +
    stat("bag", number(investment.length), "Investment roles", "browse.html") +
    stat(
      "spark",
      number(recent.length),
      "New in 7 days",
      "browse.html?days=7",
    ) +
    stat(
      "building",
      number(checked.length) + `<small> / ${active.length}</small>`,
      "Boards checked",
      "#coverage",
    );

  $("#view-matches").innerHTML = "View all " + icon("arrow", 16);
  $("#brief").textContent = "Texas or remote · Early career · Ranked by fit";
  $("#matches").innerHTML = matches.length
    ? list(matches.slice(0, 3), saved, date, true)
    : `<div class="panel empty"><h3>No confirmed matches in this update</h3><p>${checked.length < active.length ? "Some boards couldn’t be checked. " : ""}The next check will use the same early-career and location filters.</p><a href="browse.html?area=local">See broader Texas or remote roles →</a></div>`;
  $("#more-local").hidden = !local.length;
  $("#local").innerHTML = list(local.slice(0, 3), saved, date);
  const rest = recent.filter((r) => !r.match && !local.slice(0, 3).includes(r));
  $("#recent-caption").textContent =
    "Investment roles worldwide · Last 7 days" +
    (since ? " · " + number(since) + " since your last visit" : "");
  $("#new").innerHTML =
    list(rest.slice(0, 4), saved, date) ||
    '<div class="empty panel">No additional recent roles. <a href="browse.html">Browse the watchlist</a></div>';
  const recovered = checked.filter(
    (s) =>
      s.observed_dates?.length >= 2 &&
      dayDiff(s.observed_dates.at(-2), date) > 1,
  );
  $("#pulse").innerHTML =
    `<div class="heading"><h2>Market pulse</h2><a class="icon-button" href="market.html" aria-label="Open market overview">${icon("out", 20)}</a></div>
    <p class="muted">New investment roles · Worldwide</p>
    <p class="metric">${number(total)} <span>in ${series.length} observation days</span></p>
    ${columns(series)}
    ${recovered.length ? `<p class="hint">Includes catch-up after gaps at ${number(recovered.length)} ${recovered.length === 1 ? "board" : "boards"}. Counts reflect when listings were first seen.</p>` : ""}
    <a class="more-link" href="market.html">Explore market ${icon("arrow", 16)}</a>`;
  function renderSaved() {
    const records = applications();
    const items = rows.filter((r) => saved.has(r.posting_id));
    const stage = (r) => records[r.posting_id]?.status || "Saved";
    const due = items.filter(
      (r) =>
        stage(r) !== "Closed" &&
        records[r.posting_id]?.followUp &&
        records[r.posting_id].followUp <= localDay(),
    );
    const removed = items.filter(
      (r) => r.status === "removed" && stage(r) !== "Closed",
    );
    $("#saved").innerHTML =
      `<div class="heading"><h2>Your shortlist</h2>${icon("bookmark", 21)}</div>
      <div class="stages">${["Saved", "Applied", "Interviewing"].map((s) => `<a href="browse.html?mode=shortlist&stage=${s}"><strong>${number(items.filter((r) => stage(r) === s).length)}</strong>${s}</a>`).join("")}</div>
      ${due.length ? `<a class="alert" href="browse.html?mode=shortlist&stage=due">${due.length} due for follow-up</a>` : ""}
      ${removed.length ? `<p class="hint">${removed.length} no longer on employer boards.</p>` : ""}
      <a class="more-link" href="browse.html?mode=shortlist">Open shortlist ${icon("arrow", 16)}</a>`;
  }
  renderSaved();
  bindStars(saved, renderSaved);
  $("#health-summary").textContent =
    `${checked.length} of ${active.length} active boards verified. ${active.length - checked.length ? "Unconfirmed listings are hidden by default. " : ""}${partial.length ? partial.length + (partial.length === 1 ? " board has" : " boards have") + " partial job details." : ""}`;
  function renderSources() {
    const query = $("#find-source").value.trim().toLowerCase();
    $("#sources").innerHTML =
      [...active]
        .filter((s) => s.name.toLowerCase().includes(query))
        .sort(
          (a, b) => Number(a.ok) - Number(b.ok) || a.name.localeCompare(b.name),
        )
        .map(
          (s) => `<div class="source"><strong>${e(s.name)}</strong>
      <span>${s.ok ? number(s.count) + " postings · " + e((s.checked_at || status.run_time).slice(11, 16)) + " UTC" + (s.warning ? " · Partial details" : "") : "Last checked successfully " + shortDate(s.last_success)}</span>
      <span class="strip" aria-label="Last 14 observation days">${status.successful_dates
        .slice(-14)
        .map(
          (d) =>
            `<i class="${s.observed_dates?.includes(d) ? "seen" : ""}" title="${d} · ${s.observed_dates?.includes(d) ? "Snapshot" : "No observation"}"></i>`,
        )
        .join("")}</span></div>`,
        )
        .join("") || "<p>No boards found.</p>";
  }
  renderSources();
  $("#find-source").oninput = renderSources;
  function coverage() {
    if (location.hash === "#coverage") {
      $("#boards").open = true;
      $("#coverage").scrollIntoView();
    }
  }
  window.addEventListener("hashchange", coverage);
  coverage();
  $("#change-title").textContent =
    `All boards · ${number(added.length)} new and ${number(removed.length)} removed on ${shortDate(date)}`;
  let showAdded = true,
    limit = 15;
  function changes() {
    $("#added").setAttribute("aria-pressed", showAdded);
    $("#removed").setAttribute("aria-pressed", !showAdded);
    const items = showAdded ? added : removed;
    $("#change-list").innerHTML =
      list(items.slice(0, limit), saved, date) || "<p>No changes recorded.</p>";
    $("#change-more").hidden = items.length <= limit;
  }
  $("#changes").ontoggle = () => {
    if ($("#changes").open) changes();
  };
  $("#added").onclick = () => {
    showAdded = true;
    limit = 15;
    changes();
  };
  $("#removed").onclick = () => {
    showAdded = false;
    limit = 15;
    changes();
  };
  $("#change-more").onclick = () => {
    limit += 30;
    changes();
  };
} catch (error) {
  showError(error);
}
