export const $ = (selector, root = document) => root.querySelector(selector);
export const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
export const number = (value) => Number(value || 0).toLocaleString();

export function parseCSV(text) {
  const records = [];
  let row = [],
    field = "",
    quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      records.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field || row.length) {
    row.push(field);
    records.push(row);
  }
  const keys = records.shift() || [];
  return records
    .filter((record) => record.length === keys.length)
    .map((record) =>
      Object.fromEntries(keys.map((key, index) => [key, record[index]])),
    );
}

const paths = {
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1 M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  moon: "M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z",
  today:
    "M3 17h18M6 21h12m-3-4a5 5 0 1 0-6 0M12 3v3M4 6l2 2m12 0 2-2M2 13h2m16 0h2",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5",
  market: "M3 3v18h18M7 16v-5m6 5V5m6 11V8",
  bookmark: "M5 5q0-2 2-2h10q2 0 2 2v16l-7-4.5L5 21Z",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  out: "M5 19 18 6M6 6h12v12",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  clock: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0M12 6v6l4 2",
  target:
    "M20 11a8.5 8.5 0 1 1-7-7.4M16 12a4 4 0 1 1-4-4m0 4 6-6m0 0V3l3-2v3h3l-3 2Z",
  bag: "M3 7h18v13H3zM9 7V4h6v3M3 12q9 3 18 0m-9 1v2",
  spark: "M10 3Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-10zm9-1v6m-3-3h6",
  building:
    "M3 21h18M5 21V4h10v17m0-12h4v12M8 8h.5M11 8h.5M8 12h.5m2.5 0h.5M9 21v-5h2v5",
  refresh: "M20 10a8 8 0 1 0-1 7m1-12v5h-5",
  date: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4",
  check: "m4 12 5 5L20 6",
  down: "m6 9 6 6 6-6",
};
export const icon = (name, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
export const shortDate = (date) =>
  date
    ? new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Unknown";
export const localDay = () => new Date().toLocaleDateString("sv-SE");

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function stars() {
  const ids = read("watchlist-stars", []);
  return new Set(Array.isArray(ids) ? ids : []);
}
export function applications() {
  const records = read("watchlist-applications", {});
  return records && typeof records === "object" && !Array.isArray(records)
    ? records
    : {};
}
export function recordFor(id) {
  return {
    status: "Saved",
    note: "",
    savedDate: "",
    followUp: "",
    ...applications()[id],
  };
}
export function updateRecord(id, changes) {
  const data = applications();
  data[id] = { ...recordFor(id), ...changes };
  try {
    localStorage.setItem("watchlist-applications", JSON.stringify(data));
    return true;
  } catch {
    toast("This browser couldn’t save your changes.");
    return false;
  }
}
let timeout;
function toast(message, undo) {
  const box = $("#toast");
  clearTimeout(timeout);
  box.hidden = false;
  box.textContent = message;
  if (undo) {
    const button = document.createElement("button");
    button.textContent = "Undo";
    button.onclick = () => {
      box.hidden = true;
      undo();
    };
    box.append(button);
  }
  timeout = setTimeout(() => (box.hidden = true), 6000);
}
export function updateCount(size) {
  document
    .querySelectorAll("[data-count]")
    .forEach((el) => (el.textContent = size));
}
export function bindStars(saved, onChange) {
  function toggle(id) {
    const wasSaved = saved.has(id);
    if (
      !wasSaved &&
      !recordFor(id).savedDate &&
      !updateRecord(id, { savedDate: localDay() })
    )
      return;
    if (wasSaved) saved.delete(id);
    else saved.add(id);
    try {
      localStorage.setItem("watchlist-stars", JSON.stringify([...saved]));
    } catch {
      if (wasSaved) saved.add(id);
      else saved.delete(id);
      toast("This browser couldn’t save your shortlist.");
      return;
    }
    for (const button of document.querySelectorAll(".star")) {
      if (button.dataset.id !== id) continue;
      button.setAttribute("aria-pressed", String(!wasSaved));
      button.setAttribute(
        "aria-label",
        (wasSaved ? "Add to" : "Remove from") +
          " shortlist: " +
          button.dataset.title,
      );
      button.closest(".job").classList.toggle("saved", !wasSaved);
    }
    updateCount(saved.size);
    if (wasSaved)
      toast("Removed from shortlist.", () => {
        if (!saved.has(id)) toggle(id);
      });
    else if ($("#toast")) $("#toast").hidden = true;
    onChange?.();
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest(".star");
    if (button) toggle(button.dataset.id);
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== "watchlist-stars") return;
    saved.clear();
    for (const id of stars()) saved.add(id);
    updateCount(saved.size);
    for (const button of document.querySelectorAll(".star")) {
      const selected = saved.has(button.dataset.id);
      button.setAttribute("aria-pressed", String(selected));
      button.setAttribute(
        "aria-label",
        (selected ? "Remove from" : "Add to") +
          " shortlist: " +
          button.dataset.title,
      );
      button.closest(".job").classList.toggle("saved", selected);
    }
    onChange?.();
  });
}

export function mount(active) {
  const pages = [
    ["today", "Today", "index.html"],
    ["search", "Browse", "browse.html"],
    ["market", "Market", "market.html"],
    ["bookmark", "Shortlist", "browse.html?mode=shortlist"],
  ];
  const links = pages.map(
    ([name, label, url]) =>
      `<a href="${url}" data-page="${name}" ${active === name ? 'aria-current="page"' : ""}>${icon(name)}${label}${name === "bookmark" ? "<span data-count>0</span>" : ""}</a>`,
  );
  $("header").innerHTML =
    `<nav aria-label="Main"><a class="brand" href="index.html"><img src="icon.svg" width="36" height="36" alt="">Fieldnote Jobs</a>
   <div class="pages">${links.slice(0, 3).join("")}</div><div class="actions"><button id="theme" class="icon-button"></button>${links[3]}</div></nav>`;
  $(".mobile-nav").innerHTML = links.join("");
  $(".footer").innerHTML =
    `<a href="methods.html">How Fieldnote works</a><a href="data/feed.xml">RSS feed</a><a href="index.html#coverage">Board coverage</a>`;
  updateCount(stars().size);
  function theme(value) {
    document.documentElement.dataset.theme = value;
    $("#theme").innerHTML = icon(value === "dark" ? "sun" : "moon", 20);
    $("#theme").setAttribute(
      "aria-label",
      value === "dark" ? "Switch to light mode" : "Switch to dark mode",
    );
  }
  theme(read("fieldnote-theme", "light"));
  $("#theme").onclick = () => {
    theme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    try {
      localStorage.setItem(
        "fieldnote-theme",
        JSON.stringify(document.documentElement.dataset.theme),
      );
    } catch {}
  };
}

export function decorate(status, rows) {
  const date = status.run_time.slice(0, 10);
  const sources = new Map(status.sources.map((s) => [s.id, s]));
  const matches = new Map(
    (status.briefing?.matches || []).map((item, i) => [
      item.posting_id,
      { ...item, rank: i },
    ]),
  );
  for (const row of rows) {
    const source = sources.get(row.source);
    row.verified = Boolean(
      source?.ok &&
      !source.inactive &&
      (!source.last_success || source.last_success === date) &&
      row.last_seen === date &&
      row.status === "open",
    );
    row.match = row.verified ? matches.get(row.posting_id) : null;
    row.area = status.briefing?.locations?.[row.posting_id];
    row.evidence = status.briefing?.evidence?.[row.posting_id] || {};
    row.suitable = row.in_role === "true" && row.experience !== "experienced";
    row.place = normalizeLocation(row.location);
  }
  return { status, rows, date };
}
const statusURL = "data/status.json";
const historyURL = (status) =>
  "data/history.csv?run=" + encodeURIComponent(status.run_time);

async function download(url) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: globalThis.AbortSignal?.timeout?.(20000),
  });
  if (!response.ok) throw Error("Snapshot temporarily unavailable");
  return response;
}

async function readStatus(response) {
  const status = await response.json();
  if (
    typeof status?.run_time !== "string" ||
    !Number.isFinite(Date.parse(status.run_time)) ||
    !Array.isArray(status.sources) ||
    !Array.isArray(status.successful_dates) ||
    !Array.isArray(status.briefing?.matches) ||
    !/^[a-f0-9]{64}$/.test(status.history_sha256)
  )
    throw Error("Incomplete snapshot");
  return status;
}

async function readHistory(status, response) {
  const buffer = await response.arrayBuffer();
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest("SHA-256", buffer);
    const hex = Array.from(new Uint8Array(hash), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    if (hex !== status.history_sha256)
      throw Error("Snapshot update in progress");
  }
  const rows = parseCSV(new TextDecoder().decode(buffer));
  if (
    !rows.length ||
    rows.filter((r) => r.status === "open").length !== status.open
  )
    throw Error("Incomplete history");
  return rows;
}

async function getSnapshot() {
  let cache, prior;
  try {
    cache = await caches.open("fieldnote-snapshots");
    const saved = await cache.match(statusURL);
    if (saved) prior = await readStatus(saved);
  } catch {
    // A broken pointer or disabled browser storage must not block a fresh load.
  }

  const cachedRows = async (status) => {
    if (!cache) return null;
    try {
      const saved = await cache.match(historyURL(status));
      if (saved) return await readHistory(status, saved);
    } catch {
      // Corrupt, evicted, or from a different generation. Fetch a clean copy.
    }
    return null;
  };
  try {
    const status = await readStatus(await download(statusURL));
    // A CDN edge can briefly lag behind the last verified local snapshot.
    if (prior && Date.parse(prior.run_time) > Date.parse(status.run_time)) {
      const rows = await cachedRows(prior);
      if (rows) return { status: prior, rows, offline: true };
    }
    let rows = await cachedRows(status);
    let csv;
    if (!rows) {
      csv = await download(historyURL(status));
      rows = await readHistory(status, csv.clone());
    }
    if (cache) {
      try {
        // Update the pointer only after validating and storing its history.
        if (csv) await cache.put(historyURL(status), csv);
        await cache.put(statusURL, new Response(JSON.stringify(status)));
        if (prior && historyURL(prior) !== historyURL(status))
          await cache.delete(historyURL(prior));
      } catch {
        // Online browsing still works when storage is full.
      }
    }
    return { status, rows, offline: false };
  } catch (error) {
    const rows = prior && (await cachedRows(prior));
    if (!rows) throw error;
    return { status: prior, rows, offline: true };
  }
}

export async function load() {
  const { status, rows, offline } = await getSnapshot();
  const notice = $("#offline");
  const current = Date.parse(status.run_time);
  const stamp = new Date(current).toLocaleString();
  function showAge(unavailable) {
    const overdue = Date.now() - current > 36 * 3600e3;
    document.body.classList.toggle("overdue", overdue);
    notice.hidden = !unavailable && !overdue;
    notice.textContent =
      (unavailable ? "Offline or unavailable." : "Update overdue.") +
      ` Showing the snapshot from ${stamp}. Check openings with employers.`;
  }
  showAge(offline || !navigator.onLine);
  async function check() {
    if (document.hidden) return;
    if (!navigator.onLine) return showAge(true);
    try {
      const latest = await readStatus(await download(statusURL));
      const updated = Date.parse(latest.run_time);
      showAge(updated < current);
      if (
        updated > current ||
        (updated === current && latest.history_sha256 !== status.history_sha256)
      ) {
        notice.hidden = false;
        notice.innerHTML =
          'A newer briefing is ready. <button class="text-button">Refresh now</button>';
        $("button", notice).onclick = () => location.reload();
      }
    } catch {
      showAge(true);
    }
  }
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  window.addEventListener("offline", () => showAge(true));
  setInterval(check, 300000);
  return decorate(status, rows);
}
export function showError(error) {
  const target = $("#content");
  target.innerHTML = `<div class="error-block"><h2>Could not load the latest data</h2><p>Check your connection and try again.</p><button onclick="location.reload()">Try again</button></div>`;
  console.error(error);
}
export function dayDiff(a, b) {
  return Math.round(
    (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000,
  );
}
export function relativeDate(date, today) {
  const days = dayDiff(date, today);
  return days === 0
    ? "Today"
    : days === 1
      ? "1 day ago"
      : days > 1
        ? `${days} days ago`
        : date;
}
export function normalizeLocation(value) {
  let location = (value || "").trim();
  if (!location || /^\d+\s+locations?$/i.test(location))
    return "Location not specified";
  location = location
    .replace(/,\s*(United States of America|United States|USA)$/i, "")
    .replace(/,\s*Canada$/i, ", Canada");
  const states = {
    "New York": "NY",
    Massachusetts: "MA",
    California: "CA",
    Illinois: "IL",
    Texas: "TX",
    "New Jersey": "NJ",
    Connecticut: "CT",
    Pennsylvania: "PA",
    Florida: "FL",
    Colorado: "CO",
    Washington: "WA",
  };
  for (const [name, code] of Object.entries(states))
    location = location.replace(new RegExp(`,\\s*${name}$`, "i"), `, ${code}`);
  return location;
}
const e = escapeHTML;
export function job(row, saved = new Set(), today = "", featured = false) {
  const selected = saved.has(row.posting_id);
  const url = /^https:\/\//i.test(row.url) ? e(row.url) : null;
  const match = row.match,
    points = match?.breakdown;
  const early = {
    early: "Early career",
    unknown: "Needs review",
    experienced: "Experienced",
  }[row.experience];
  const cover = {
    required: "Cover letter required",
    optional: "Cover letter optional",
    review: "Check cover letter",
    not_listed: "No cover letter field found",
    unknown: "Cover letter unconfirmed",
  }[row.cover_letter];
  const removed = row.status === "removed";
  const badge = removed
    ? "Removed " + shortDate(row.removed_date)
    : row.verified === false
      ? "Last seen " + shortDate(row.last_seen)
      : "";
  const date =
    row.first_seen === today && row.first_run === "false"
      ? "First seen today"
      : "First seen " +
        shortDate(row.first_seen).replace(", " + today.slice(0, 4), "");
  const initials = row.employer
    .trim()
    .split(/\s+/)
    .filter((w) => /^[a-z]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const details = `<div class="evidence">${match ? `<strong>${e(match.route)}</strong><div class="breakdown"><span>Role <b>${points.role}/50</b></span><span>Experience <b>${points.experience}/35</b></span><span>Duties <b>${points.duties}/10</b></span><span>Recency <b>${points.recency}/5</b></span></div><a href="methods.html#scoring">How fit is scored</a>` : ""}
 ${!featured && row.duty_excerpt ? `<p>${e(row.duty_excerpt)}</p>` : ""}
 <dl>
 <dt>Experience</dt><dd>${e(row.experience_reason || early)}</dd>
 ${[
   ["Education", "education"],
   ["Skills", "skills"],
   ["Schedule", "schedule"],
   ["Work eligibility", "authorization"],
   ["Pay", "compensation"],
   ["Deadline", "deadline"],
 ]
   .map(([label, key]) =>
     row.evidence?.[key]
       ? `<dt>${label}</dt><dd>${e(row.evidence[key])}</dd>`
       : "",
   )
   .join("")}
 <dt>Cover letter</dt><dd>${e(row.cover_letter_reason || cover)}</dd>
 ${row.area === "remote" ? "<dt>Location</dt><dd>Confirm remote eligibility in Texas.</dd>" : ""}
 ${row.department ? `<dt>Department</dt><dd>${e(row.department)}</dd>` : ""}
 ${row.posted_date ? `<dt>Employer date</dt><dd>${e(shortDate(row.posted_date))}</dd>` : ""}
 <dt>First seen</dt><dd>${e(shortDate(row.first_seen))}</dd>
 <dt>Last seen</dt><dd>${e(shortDate(row.last_seen))}</dd>
 </dl></div>`;
  return `<article class="job panel ${featured ? "featured" : ""} ${selected ? "saved" : ""}">
 <div class="job-head"><div class="monogram tone-${row.employer.charCodeAt(0) % 5}" aria-hidden="true">${e(initials || row.employer.slice(0, 1))}</div>
 <div class="job-main"><span class="company">${e(row.employer)}</span>
 <h3>${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${e(row.title)}</a>` : e(row.title)}</h3></div>
 <button class="star icon-button" data-id="${e(row.posting_id)}" data-title="${e(row.title)}" aria-label="${selected ? "Remove from" : "Add to"} shortlist: ${e(row.title)}" aria-pressed="${selected}">${icon("bookmark", 21)}</button></div>
 <div class="meta"><span>${icon("pin", 16)}${e(row.place || normalizeLocation(row.location))}</span><span>${icon("clock", 16)}${e(date)}</span>${featured && row.posted_date ? `<span>${icon("date", 16)}Employer date ${e(shortDate(row.posted_date))}</span>` : ""}</div>
 <div class="badges">
 ${badge ? `<span class="badge caution">${e(badge)}</span>` : ""}
 ${match ? `<span class="badge fit" title="Discovery score out of 100">${icon("target", 15)} ${match.score}/100 fit</span>` : ""}
 ${early ? `<span class="badge ${row.experience === "early" ? "positive" : ""}">${e(early)}</span>` : ""}
 ${row.evidence?.deadline ? '<span class="badge caution">Deadline listed</span>' : ""}
 ${row.evidence?.compensation ? '<span class="badge positive">Pay listed</span>' : ""}
 ${row.remote === "true" && row.location !== "Remote" ? '<span class="badge">Remote listed</span>' : ""}
 ${["required", "optional"].includes(row.cover_letter) ? `<span class="badge">${e(cover)}</span>` : ""}
 </div>
 ${featured ? `<div class="excerpt">${row.duty_excerpt ? `<p>${e(row.duty_excerpt)}</p>` : ""}<p class="reason">${icon("check", 17)} ${e(row.experience_reason?.replace(/^./, (c) => c.toUpperCase()))}</p>${row.evidence?.skills && row.evidence.skills.length < 160 ? `<p class="reason">${icon("check", 17)} ${e(row.evidence.skills)}</p>` : ""}</div>` : ""}
 <div class="job-foot"><details><summary>${match ? "Why this matches" : "Role details"} ${icon("down", 15)}</summary>${details}</details>
 ${url ? `<a class="${featured && !badge ? "primary" : "visit"}" href="${url}" target="_blank" rel="noopener noreferrer">${badge ? "Check listing" : featured ? "View &amp; apply" : "View role"} ${icon("out", 16)}</a>` : ""}</div></article>`;
}
export function list(rows, saved, today, featured = false) {
  return rows.map((row) => job(row, saved, today, featured)).join("");
}
export const counts = (items, key) =>
  Object.entries(
    items.reduce((result, item) => {
      const value = key(item);
      result[value] = (result[value] || 0) + 1;
      return result;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("sw.js").catch(console.error);

if (typeof window !== "undefined")
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    const nav = document.querySelector(".footer");
    if (!nav || document.getElementById("install-app")) return;
    const button = document.createElement("button");
    button.id = "install-app";
    button.textContent = "Install app";
    button.addEventListener("click", async () => {
      await event.prompt();
      button.remove();
    });
    nav.append(button);
  });

export function activity(rows, status, days) {
  const dates = status.successful_dates || [];
  const result = new Map(
    dates.slice(-days).map((day) => [day, { day, added: 0, removed: 0 }]),
  );
  for (const row of rows) {
    if (row.first_run === "false" && result.has(row.first_seen))
      result.get(row.first_seen).added++;
    if (result.has(row.removed_date)) result.get(row.removed_date).removed++;
  }
  return [...result.values()];
}
export function columns(series, both = false) {
  const max = Math.max(
    1,
    ...series.flatMap((d) => (both ? [d.added, d.removed] : [d.added])),
  );
  const label = (d) => shortDate(d.day).split(",")[0];
  if (!series.length) return "<p>No observations yet.</p>";
  return `<div class="plot ${both ? "both" : ""}" aria-label="New listings${both ? " and removals" : ""} by date">
  ${series
    .map((d, i) => {
      const desc = `${label(d)} · ${number(d.added)} new${both ? " · " + number(d.removed) + " removed" : ""}`;
      return `<span class="bar-cell" tabindex="0" role="img" aria-label="${desc}"><span class="tooltip" style="--at:${(i / series.length) * 100}%">${desc}</span><i style="height:${(100 * d.added) / max}%"></i>${both ? `<i class="loss" style="height:${(100 * d.removed) / max}%"></i>` : ""}</span>`;
    })
    .join("")}</div>
  <div class="axis"><span>${label(series[0])}</span><span>${label(series[Math.floor(series.length / 2)])}</span><span>${label(series.at(-1))}</span></div>`;
}

export function stat(name, value, label, url = "", hint = "") {
  const content = `<span class="stat-icon">${icon(name, 21)}</span><div><span class="stat-label">${escapeHTML(label)}</span><strong>${value}</strong>${hint ? `<small>${escapeHTML(hint)}</small>` : ""}</div>`;
  return url
    ? `<a class="stat" href="${escapeHTML(url)}">${content}</a>`
    : `<div class="stat">${content}</div>`;
}
