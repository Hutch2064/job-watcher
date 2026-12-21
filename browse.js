import {
  $,
  load,
  list,
  stars,
  applications,
  bindStars,
  updateRecord,
  localDay,
  dayDiff,
  shortDate,
  icon,
  escapeHTML as e,
  number,
  showError,
  mount,
} from "./common.js?v=20";

const params = new URLSearchParams(location.search);
const modes = ["role", "all", "shortlist", "matches"];
let mode = modes.includes(params.get("mode")) ? params.get("mode") : "role";
let focusID = params.get("job");
mount(mode === "shortlist" ? "bookmark" : "search");
const stages = ["Saved", "Applied", "Interviewing", "Closed"];
const defaults = {
  search: "",
  location: "",
  area: "",
  experience: "suitable",
  employer: "",
  "cover-letter": "all",
  days: "",
  availability: "",
  sort: "newest",
  stage: "",
};
function initialSort() {
  return mode === "matches" ? "fit" : "newest";
}
const fields = Object.keys(defaults);
function controls() {
  return Object.fromEntries(fields.map((id) => [id, $("#" + id).value]));
}
const due = (record) =>
  record?.status !== "Closed" &&
  record?.followUp &&
  record.followUp <= localDay();
try {
  const { rows, date } = await load();
  const saved = stars();
  let limit = 25;
  for (const [id, key] of [
    ["employer", "employer"],
    ["location-options", "place"],
  ]) {
    const options = [
      ...new Set(
        rows
          .filter((r) => r.status === "open" || saved.has(r.posting_id))
          .map((r) => r[key])
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const fragment = document.createDocumentFragment();
    for (const value of options) fragment.append(new Option(value, value));
    $("#" + id).append(fragment);
  }
  function resetFields(useParams = false) {
    defaults.sort = initialSort();
    for (const id of fields) {
      const el = $("#" + id);
      el.value = useParams && params.has(id) ? params.get(id) : defaults[id];
      if (el.tagName === "SELECT" && el.selectedIndex < 0)
        el.value = defaults[id];
    }
    if (mode === "matches") {
      $("#experience").value = "suitable";
      $("#availability").value = "";
    }
    if (mode === "shortlist") {
      for (const id of ["experience", "area", "availability"])
        $("#" + id).value = defaults[id];
    } else {
      $("#stage").value = "";
      if ($("#sort").value === "follow") $("#sort").value = defaults.sort;
    }
    $("#more-filters").open = [
      "employer",
      "cover-letter",
      "days",
      "availability",
    ].some((id) => $("#" + id).value !== defaults[id]);
  }
  resetFields(true);
  function syncURL(filters) {
    const query = new URLSearchParams();
    if (mode !== "role") query.set("mode", mode);
    if (focusID) query.set("job", focusID);
    for (const key of fields)
      if (filters[key] !== defaults[key]) query.set(key, filters[key]);
    history.replaceState(
      null,
      "",
      location.pathname + (query.size ? "?" + query : ""),
    );
  }
  function setView() {
    const tracking = mode === "shortlist",
      digest = mode === "matches";
    $("#title").innerHTML =
      (tracking
        ? "Your shortlist"
        : digest
          ? "Digest matches"
          : "Browse jobs") + "<span>.</span>";
    document.title =
      (tracking ? "Shortlist" : digest ? "Digest matches" : "Browse") +
      " | Fieldnote Jobs";
    $("#explain").textContent = focusID
      ? "From your briefing. Save the role here to track your application."
      : tracking
        ? "Track applications, notes and follow-ups."
        : digest
          ? "Ranked early-career roles in Texas or remote. Email includes up to ten."
          : "Explore employer postings worldwide. Unverified boards are hidden by default.";
    $("#explain").append(" Updated " + shortDate(date) + ".");
    for (const id of modes)
      $("#" + id).setAttribute("aria-pressed", mode === id && !focusID);
    for (const link of document.querySelectorAll("[data-page]")) {
      if (link.dataset.page === (tracking ? "bookmark" : "search"))
        link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    $("#shortlist-actions").hidden = !tracking;
    $("#stage-filter").hidden = !tracking;
    $("#area-filter").hidden = tracking;
    $("#experience-filter").hidden = tracking || digest;
    $("#availability-filter").hidden = tracking || digest;
    $(".filter-panel").hidden = Boolean(focusID);
    $('#sort option[value="follow"]').hidden = !tracking;
    $("#sort").hidden = Boolean(focusID);
    $("#clear").textContent = focusID ? "Show all roles" : "Clear all";
  }
  function renderPipeline(records) {
    const items = rows
      .filter((r) => saved.has(r.posting_id))
      .map((r) => records[r.posting_id]);
    $("#pipeline").innerHTML = stages
      .map(
        (stage) =>
          `<button class="stat" data-stage="${stage}" aria-pressed="${$("#stage").value === stage}"><span class="stat-label">${stage}</span><strong>${items.filter((r) => (r?.status || "Saved") === stage).length}</strong></button>`,
      )
      .join("");
  }
  function tracker(records) {
    for (const card of document.querySelectorAll("#jobs .job")) {
      const id = $(".star", card).dataset.id;
      const record = records[id] || {};
      const section = document.createElement("div");
      section.className = "application";
      section.innerHTML = `<div class="tracking-fields"><label>Application status<select class="application-status">${stages.map((s) => `<option>${s}</option>`).join("")}</select></label>
       <label>Follow-up date<input class="follow-up" type="date"></label></div>
       <label>Notes<textarea rows="2" class="application-note" placeholder="Contact, next step or application reference"></textarea></label>
       <div class="hint"><span>${record.savedDate ? "Saved " + e(shortDate(record.savedDate)) : "Saved on this device"}</span> <b class="due"></b></div>`;
      const status = $("select", section),
        note = $("textarea", section),
        follow = $("input", section);
      status.value = record.status || "Saved";
      note.value = record.note || "";
      follow.value = record.followUp || "";
      const mark = () =>
        ($(".due", section).textContent = due({
          status: status.value,
          followUp: follow.value,
        })
          ? " · Follow-up due"
          : "");
      mark();
      note.oninput = () => updateRecord(id, { note: note.value });
      status.onchange = () => {
        if (updateRecord(id, { status: status.value })) {
          mark();
          if ($("#stage").value) render();
          else renderPipeline(applications());
        }
      };
      follow.onchange = () => {
        if (updateRecord(id, { followUp: follow.value })) {
          mark();
          if ($("#stage").value === "due" || $("#sort").value === "follow")
            render();
        }
      };
      card.append(section);
    }
  }
  function search(filters, records) {
    const words = filters.search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const location = filters.location.trim().toLowerCase();
    const cover = filters["cover-letter"];
    const matching = rows.filter((r) => {
      if (focusID) return r.posting_id === focusID;
      if (mode === "shortlist") {
        if (!saved.has(r.posting_id)) return false;
        const record = records[r.posting_id];
        if (
          filters.stage === "due"
            ? !due(record)
            : filters.stage && filters.stage !== (record?.status || "Saved")
        )
          return false;
      } else {
        if (r.status !== "open") return false;
        if (
          (!filters.availability && !r.verified) ||
          (filters.availability === "unverified" && r.verified)
        )
          return false;
        if (
          (mode === "matches" && !r.match) ||
          (mode === "role" && r.in_role !== "true")
        )
          return false;
        if (
          filters.experience === "suitable"
            ? r.experience === "experienced"
            : filters.experience !== "all" &&
              r.experience !== filters.experience
        )
          return false;
        if (
          filters.area === "local"
            ? !r.area
            : filters.area && r.area !== filters.area
        )
          return false;
      }
      return (
        (!filters.employer || r.employer === filters.employer) &&
        (!filters.days ||
          (r.first_run === "false" &&
            dayDiff(r.first_seen, date) < Number(filters.days))) &&
        (cover === "all" ||
          cover === r.cover_letter ||
          (cover === "optional" && r.cover_letter === "not_listed")) &&
        (!location ||
          r.place.toLowerCase().includes(location) ||
          r.location.toLowerCase().includes(location) ||
          (location === "remote" && r.remote === "true")) &&
        words.every((w) =>
          (r.title + " " + r.employer).toLowerCase().includes(w),
        )
      );
    });
    const follow = (r) => records[r.posting_id]?.followUp || "9999";
    return matching.sort((a, b) => {
      if (filters.sort === "fit" && (a.match || b.match))
        return (a.match?.rank ?? Infinity) - (b.match?.rank ?? Infinity);
      if (filters.sort === "company" && a.employer !== b.employer)
        return a.employer.localeCompare(b.employer);
      if (filters.sort === "follow" && follow(a) !== follow(b))
        return follow(a).localeCompare(follow(b));
      return (
        (filters.sort === "oldest" ? 1 : -1) *
          a.first_seen.localeCompare(b.first_seen) ||
        a.title.localeCompare(b.title)
      );
    });
  }
  function render() {
    setView();
    const filters = controls(),
      records = applications();
    syncURL(filters);
    if (mode === "shortlist") renderPipeline(records);
    const matching = search(filters, records);
    $("#result-count").textContent =
      number(matching.length) +
      (matching.length === 1 ? " posting" : " postings");
    const emptyList = mode === "shortlist" && !saved.size;
    $("#jobs").innerHTML = matching.length
      ? list(
          matching.slice(0, limit),
          saved,
          date,
          mode === "matches" || Boolean(focusID),
        )
      : `<div class="panel empty-state"><h2>${emptyList ? "Your shortlist is empty" : focusID ? "Listing unavailable" : "No matching postings"}</h2>
      <p>${emptyList ? "Use the bookmark beside a role to save it here." : focusID ? "The job isn’t in this snapshot. Try the employer link in your email." : mode === "matches" ? "Only verified openings that pass every digest filter appear here." : "Try another title or location."}</p>
      <button id="empty-clear">${emptyList || mode === "matches" || focusID ? "Browse investment roles" : "Clear filters"}</button></div>`;
    if (mode === "shortlist") tracker(records);
    $("#more").hidden = matching.length <= limit;
    $("#chips").innerHTML = fields
      .filter((id) => filters[id] !== defaults[id] && id !== "sort")
      .map(
        (id) =>
          `<button data-clear="${id}" aria-label="Clear ${e(id)} filter">${e($("#" + id).selectedOptions?.[0]?.textContent || filters[id])} ×</button>`,
      )
      .join("");
  }
  function change(next) {
    mode = next;
    focusID = null;
    limit = 25;
    resetFields();
    render();
  }
  for (const id of fields)
    $("#" + id).oninput = () => {
      limit = 25;
      render();
    };
  for (const id of modes) $("#" + id).onclick = () => change(id);
  $("#clear").onclick = () => change(focusID ? "role" : mode);
  $("#pipeline").onclick = (event) => {
    const button = event.target.closest("[data-stage]");
    if (!button) return;
    $("#stage").value =
      $("#stage").value === button.dataset.stage ? "" : button.dataset.stage;
    limit = 25;
    render();
  };
  $("#jobs").onclick = (event) => {
    if (event.target.id === "empty-clear")
      change(
        focusID || mode === "matches" || (mode === "shortlist" && !saved.size)
          ? "role"
          : mode,
      );
  };
  $("#chips").onclick = (event) => {
    const key = event.target.dataset.clear;
    if (key) {
      $("#" + key).value = defaults[key];
      limit = 25;
      render();
    }
  };
  $("#more").onclick = () => {
    const before = limit;
    limit += 25;
    render();
    document
      .querySelectorAll("#jobs h3 a")
      [before]?.focus({ preventScroll: true });
  };
  bindStars(saved, () => {
    if (mode === "shortlist") render();
  });
  $("#print-shortlist").onclick = () => window.print();
  window.addEventListener("beforeprint", () => {
    if (mode !== "shortlist") return;
    limit = rows.length;
    render();
    for (const note of document.querySelectorAll("textarea"))
      note.style.height = note.scrollHeight + 8 + "px";
  });
  $("#export-shortlist").onclick = () => {
    const records = applications();
    const lines = [
      [
        "Title",
        "Employer",
        "Location",
        "Posting URL",
        "Posting state",
        "Last seen",
        "Application status",
        "Saved date",
        "Follow-up date",
        "Notes",
      ],
    ];
    for (const r of rows.filter((r) => saved.has(r.posting_id))) {
      const record = records[r.posting_id] || {};
      lines.push([
        r.title,
        r.employer,
        r.location,
        r.url,
        r.verified ? "open" : r.status === "removed" ? "removed" : "unverified",
        r.last_seen,
        record.status || "Saved",
        record.savedDate,
        record.followUp,
        record.note,
      ]);
    }
    const cell = (value) => {
      const s = String(value || "");
      return (
        '"' + (/^\s*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
      );
    };
    const blob = new Blob(
      [lines.map((line) => line.map(cell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = "fieldnote-shortlist.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  render();
} catch (error) {
  showError(error);
}
