import {
  $,
  load,
  escapeHTML as e,
  number,
  showError,
  mount,
  counts,
  activity,
  columns,
  dayDiff,
  shortDate,
  normalizeLocation,
  stat,
} from "./common.js?v=21";

mount("market");
function table(labels, items) {
  return `<details><summary>View as table</summary><table><thead><tr>${labels.map((t) => `<th scope="col">${e(t)}</th>`).join("")}</tr></thead><tbody>${items.map(([label, ...values]) => `<tr><th scope="row">${e(label)}</th>${values.map((v) => `<td>${number(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`;
}
function bars(data, link) {
  const max = Math.max(1, ...data.map((d) => d[1]));
  return (
    data
      .map(
        ([k, n]) =>
          `<div class="bar-row">${link ? `<a href="${e(link(k))}">${e(k)}</a>` : `<span>${e(k)}</span>`}<div><i style="width:${(100 * n) / max}%"></i></div><b>${number(n)}</b></div>`,
      )
      .join("") || "<p>No observations yet.</p>"
  );
}
function card(title, description, body, data, category) {
  return `<section class="chart-card"><h2>${title}</h2><p>${description}</p>${body}${data?.length ? table([category, "Postings"], data) : ""}</section>`;
}
try {
  const { rows: history, status, date } = await load();
  let scope = "suitable";
  const scopes = ["all", "role", "suitable"];
  function render() {
    for (const value of scopes)
      $("#market-" + value).setAttribute("aria-pressed", value === scope);
    const rows = history.filter(
      (r) =>
        scope === "all" ||
        (scope === "role" ? r.in_role === "true" : r.suitable),
    );
    const open = rows.filter((r) => r.verified);
    const series = activity(rows, status, Number($("#range").value));
    const added = series.reduce((n, d) => n + d.added, 0),
      removed = series.reduce((n, d) => n + d.removed, 0);
    const link = (key, value) => {
      const params = new URLSearchParams();
      if (scope === "all") params.set("mode", "all");
      if (scope !== "suitable") params.set("experience", "all");
      if (key) params.set(key, value);
      return "browse.html?" + params;
    };
    const firms = counts(open, (row) => row.employer);
    const top = firms.slice(0, 10);
    const locations = counts(
      open
        .flatMap((row) => [
          ...new Set(row.location.split(/\s+[\/|]\s+/).map(normalizeLocation)),
        ])
        .filter((x) => x !== "Location not specified"),
      (value) => value,
    ).slice(0, 10);
    const known = rows.filter((r) => r.first_run === "false");
    const durations = known
      .filter((r) => r.removed_date)
      .map((r) => dayDiff(r.first_seen, r.removed_date))
      .sort((a, b) => a - b);
    const n = durations.length;
    const median = n
      ? (durations[Math.floor((n - 1) / 2)] + durations[Math.floor(n / 2)]) / 2
      : null;
    const eligible = known.filter((r) => dayDiff(r.first_seen, date) >= 7);
    const quick = eligible.filter(
      (r) => r.removed_date && dayDiff(r.first_seen, r.removed_date) <= 7,
    );
    const bands = [
      ["0–7 days", 7],
      ["8–14 days", 14],
      ["15–30 days", 30],
      ["31–60 days", 60],
      ["61+ days", Infinity],
    ];
    const distribution = bands.map(([name, max], i) => [
      name,
      durations.filter((d) => d > (bands[i - 1]?.[1] ?? -1) && d <= max).length,
    ]);
    const quickData = [
      ["Within 7 days", quick.length],
      ["Other eligible listings", eligible.length - quick.length],
    ];
    const active = status.sources.filter((s) => !s.inactive);
    $("#asof").textContent =
      `Worldwide · ${shortDate(date)} · ${active.filter((s) => s.ok).length} of ${active.length} boards checked successfully`;
    $("#market").innerHTML = `
   <div class="stats panel">${stat("bag", number(open.length), "Verified open", link())}${stat("building", number(firms.length), "Hiring firms")}${stat("spark", number(added), "First observed")}${stat("clock", number(removed), "Removed")}</div>
   <section class="chart-card timeline"><div class="heading"><h2>Hiring activity</h2><div class="legend"><span>New</span><span>Removed</span></div></div>
   <p>Changes over ${series.length} observation days. First snapshots are excluded from new listings. Gaps in coverage can cause spikes when checks resume.</p>
   <div class="plot-area">${columns(series, true)}</div>
   ${table(
     ["UTC date", "New", "Removed"],
     series.map((d) => [shortDate(d.day), d.added, d.removed]),
   )}</section>
   <div class="market-grid">
   ${card(
     "Top employers",
     "Verified openings now. Select a firm to browse.",
     bars(top, (name) => link("employer", name)),
     top,
     "Employer",
   )}
   ${card(
     "Top locations",
     "One listing may include multiple locations.",
     bars(locations, (name) => link("location", name)),
     locations,
     "Location",
   )}
   ${card("Median time open · " + (n ? median + (median === 1 ? " day" : " days") : "Pending"), `All history · ${number(n)} removals after a known first observation. Short histories can understate time open.`, n ? bars(distribution) : "", n ? distribution : [], "Duration")}
   ${card("Removed in a week · " + (eligible.length ? Math.round((quick.length / eligible.length) * 100) + "%" : "Pending"), `All history · ${number(eligible.length)} non-baseline postings first observed at least seven days ago. Reopened jobs no longer count as removals.`, eligible.length ? bars(quickData) : "", eligible.length ? quickData : [], "Observation")}
   </div>`;
  }
  for (const value of scopes)
    $("#market-" + value).onclick = () => {
      scope = value;
      render();
    };
  $("#range").onchange = render;
  render();
} catch (error) {
  showError(error);
}
