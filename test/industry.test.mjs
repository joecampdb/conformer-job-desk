import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = {};
await import("../docs/feeds.js");
await import("../docs/picks.js");
await import("../docs/qualifications.js");

const { includes } = window.ConformerIndustry;

test("all current curated jobs and connected industry boards pass the employer filter", () => {
  for (const job of window.CONFORMER_PICKS) assert.ok(includes(job), job.id);
  for (const source of window.ConformerFeeds.sources) {
    assert.ok(includes({ source: source.id, company: source.company }));
    assert.equal(includes({ source: source.id, company: "University Research Lab" }), false);
  }
});

test("academic jobs from prior saved queues or old snapshots remain outside the desk", () => {
  const legacy = [
    ["wistar-1097", "The Wistar Institute"],
    ["scripps-resea005408", "Scripps Research · Calibr-Skaggs"],
    ["ut-austin-49223", "UT Austin · Oden Institute"],
    ["rutgers-26fa0971", "Rutgers · RCSB Protein Data Bank"]
  ];
  for (const [id, company] of legacy) {
    assert.equal(includes({ id, source: "manual", company }), false);
    assert.equal(window.CONFORMER_PICKS.some(job => job.id === id), false);
    assert.equal(Object.hasOwn(window.CONFORMER_AUDIT, id), false);
  }
  assert.equal(includes({ source: "unreviewed-board", company: "New Research Lab" }), false);
});
