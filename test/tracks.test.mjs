import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = {};
await import("../docs/tracks.js");
await import("../docs/pay.js");
await import("../docs/feeds.js");
const { forJob } = window.ConformerTracks;

test("reviewed categories override inference and legacy roles infer from their work", () => {
  assert.deepEqual(forJob({ title:"Computational Chemist", tracks:["cadd","other","cadd"] }), ["cadd"]);
  assert.deepEqual(forJob({ title:"Data Associate", why:"Curate drug discovery datasets." }), ["discovery-informatics"]);
  assert.deepEqual(forJob({ title:"ML Scientist", why:"Develop generative models for molecular design and docking." }), ["cadd","ai-drug-discovery"]);
});

test("public feed keeps US molecular applications and informatics roles while rejecting unrelated matches", async t => {
  const listing = (id, title, work, location="Boston, MA") => ({
    id, title, content:work.replace(/\n/g,"<br>"), location:{ name:location }
  });
  const jobs = [
    listing(1,"Applications Scientist","About Us\nWe develop molecular modeling software.\nResponsibilities\nHelp customers calibrate microscopes."),
    listing(2,"Field Applications Scientist","Train customers in antibody assays and sample prep."),
    listing(3,"Applications Scientist","Help customers validate their structure-based drug design workflows with molecular docking."),
    listing(4,"Scientist, Discovery Informatics","Build compound registration tools for chemists."),
    listing(5,"Senior Applications Scientist","Train clients in molecular modeling."),
    listing(6,"Applications Scientist","Train clients in molecular modeling.","Oxford, United Kingdom"),
    listing(7,"Account Executive, Discovery Informatics","Sell software to drug discovery teams."),
    listing(8,"Materials Applications Scientist","Demonstrate molecular modeling to customers.")
  ];
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok:true, json:async () => ({ jobs }) });
  t.after(() => { globalThis.fetch = oldFetch; });
  const records = await window.ConformerFeeds.refresh("schrdinger");
  assert.deepEqual(records.map(r => r.id),["schrdinger-3","schrdinger-4"]);
  assert.deepEqual(records[0].tracks,["cadd","applications-science"]);
  assert.deepEqual(records[1].tracks,["discovery-informatics"]);
  assert.equal(records.listedKeys.length,jobs.length);
});
