const assert = require("node:assert/strict");
const test = require("node:test");

const comparison = import("../src/puertogt/web/comparar-escalas/comparison.mjs");
const first = {
  observed_at: "2026-11-12T16:00:00.000000Z",
  status: "confirmado",
  start_date: "2026-11-10",
  end_date: "2026-11-15",
  reported_time_text: "Jue/12 12:00",
};
const second = { ...first, observed_at: "2026-11-12T16:15:00.000000Z" };

test("the same inclusive Guatemala cutoff excludes another reading a microsecond later", async () => {
  const { cutoffUtc, compareReadings } = await comparison;
  const cutoff = cutoffUtc("2026-11-12T10:15:00");
  assert.equal(cutoff, second.observed_at);
  const future = {
    ...second, observed_at: "2026-11-12T16:15:00.000001Z", reported_time_text: "Jue/12 21:00",
  };
  const result = compareReadings([future, first, second], cutoff);
  assert.deepEqual(result.publicReadings, [second]);
  assert.deepEqual(result.history, [second, first]);
  assert.equal(result.finding, "unchanged");
});

test("an earlier cutoff and a missing or unknown reading do not establish a change", async () => {
  const { compareReadings } = await comparison;
  const empty = compareReadings([first, second], "2026-11-12T15:59:59.999999Z");
  assert.deepEqual(empty.history, []);
  assert.deepEqual(empty.publicReadings, []);
  assert.equal(empty.finding, "unknown");
  assert.equal(compareReadings([first, second], first.observed_at).finding, "unknown");
  const incomplete = { ...second, reported_time_text: null };
  assert.equal(compareReadings([first, incomplete], second.observed_at).finding, "unknown");
});

test("only two unambiguous confirmed readings of the same window establish a text revision", async () => {
  const { compareReadings } = await comparison;
  const revision = { ...second, reported_time_text: "Jue/12 18:00" };
  const changed = compareReadings([first, revision], second.observed_at);
  assert.equal(changed.finding, "changed");
  assert.equal(changed.prior.reported_time_text, first.reported_time_text);
  for (const incompatible of [
    [first, { ...revision, status: "atracado" }],
    [first, { ...revision, start_date: "2026-11-11" }],
    [first, second, revision],
  ]) {
    assert.equal(compareReadings(incompatible, second.observed_at).finding, "unknown");
  }
});
