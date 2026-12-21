import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
if (!globalThis.navigator)
  Object.defineProperty(globalThis, "navigator", {
    value: {},
    configurable: true,
  });
const source = await readFile(new URL("../common.js", import.meta.url), "utf8");
const common = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
assert.deepEqual(
  common.parseCSV('title,location\n"Analyst, Portfolio","New York, NY"\n'),
  [{ title: "Analyst, Portfolio", location: "New York, NY" }],
);
assert.equal(
  common.normalizeLocation("New York, New York, United States"),
  "New York, NY",
);
assert.equal(common.dayDiff("2026-11-01", "2026-11-07"), 6);
assert.equal(common.relativeDate("2026-11-06", "2026-11-07"), "1 day ago");
assert.match(
  common.job(
    {
      title: "<script>",
      url: "https://example.com",
      employer: "A",
      location: "",
      first_seen: "2026-11-07",
      posting_id: "a",
      experience: "early",
    },
    new Set(),
    "2026-11-07",
  ),
  /&lt;script&gt;/,
);

const snapshot = {
  run_time: "2026-11-07T16:00:00Z",
  successful_dates: ["2026-11-05", "2026-11-06", "2026-11-07"],
  sources: [
    { id: "a", ok: true },
    { id: "b", ok: false },
    { id: "c", ok: false, inactive: true },
  ],
  briefing: {
    matches: [
      { posting_id: "a:1", score: 85 },
      { posting_id: "b:1", score: 90 },
    ],
    locations: { "a:1": "texas" },
  },
};
const decorated = common.decorate(
  snapshot,
  ["a", "b", "c"].map((source) => ({
    posting_id: source + ":1",
    first_seen: "2026-11-06",
    first_run: "false",
    last_seen: "2026-11-07",
    source,
    status: "open",
    in_role: "true",
    experience: "early",
  })),
);
assert.deepEqual(
  decorated.rows.map((row) => row.verified),
  [true, false, false],
);
assert.equal(decorated.rows[0].area, "texas");
assert.equal(decorated.rows[1].match, null);
assert.equal(decorated.rows[0].match.score, 85);
assert.deepEqual(
  common.activity(
    [
      ...decorated.rows,
      {
        first_run: "true",
        first_seen: "2026-11-06",
        removed_date: "2026-11-07",
      },
    ],
    snapshot,
    2,
  ),
  [
    { day: "2026-11-06", added: 3, removed: 0 },
    { day: "2026-11-07", added: 0, removed: 1 },
  ],
);

console.log("Frontend helper tests passed.");
