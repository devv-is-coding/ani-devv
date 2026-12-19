import assert from "node:assert/strict";
import { test } from "node:test";

import { dayKey, groupByDay } from "../lib/schedule.ts";

const at = (iso) => Date.parse(iso) / 1000;

test("a broadcast belongs to the visitor's day, not ours", () => {
  const late = at("2026-12-19T20:00:00Z");
  assert.equal(dayKey(late, "UTC"), "2026-12-19");
  assert.equal(dayKey(late, "Asia/Manila"), "2026-12-20");
  assert.equal(dayKey(at("2026-12-19T02:00:00Z"), "America/New_York"), "2026-12-18");
});

test("seven days from today, in order, across a year end", () => {
  const now = at("2026-12-28T12:00:00Z");
  const days = groupByDay(
    [{ airingAt: at("2027-01-01T10:00:00Z") }, { airingAt: at("2027-01-01T08:00:00Z") }, { airingAt: at("2026-12-27T08:00:00Z") }],
    now,
    "UTC",
  );
  assert.deepEqual(days.map((d) => d.key.slice(5)), ["12-28", "12-29", "12-30", "12-31", "01-01", "01-02", "01-03"]);
  assert.deepEqual(days[4].items.map((i) => i.airingAt), [at("2027-01-01T08:00:00Z"), at("2027-01-01T10:00:00Z")]);
  assert.equal(days.flatMap((d) => d.items).length, 2);
});

test("a clock change neither skips nor repeats a day", () => {
  const keys = groupByDay([], at("2026-10-31T23:30:00Z"), "America/New_York").map((d) => d.key);
  assert.equal(new Set(keys).size, 7);
  assert.equal(keys[0], "2026-10-31");
  assert.equal(keys[1], "2026-11-01");
  assert.equal(keys[2], "2026-11-02");
});
