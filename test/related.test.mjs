import assert from "node:assert/strict";
import test from "node:test";
globalThis.window={};
await import("../docs/feeds.js");
await import("../docs/related.js");
const b={id:"demo",company:"Example Scientific"};
const item={id:501,internal_job_id:11,title:"Computational Biologist",location:{name:"Boston, MA"},absolute_url:"https://boards.greenhouse.io/demo/jobs/501?ref=public"};
const {record,extraIds}=window.ConformerRelated;
test("related search keeps valid direct US openings and excludes incompatible portals, locations, expired and unrelated roles",()=>{
  const j=record(b,item);
  assert.equal(j.url,"https://job-boards.greenhouse.io/demo/jobs/501");
  assert.equal(j.requisition,"demo-11"); assert.equal(j.senior,false);
  assert.equal(record(b,{...item,title:"Senior Bioinformatics Scientist"}).senior,true);
  for(const delta of [{absolute_url:"https://example.org/jobs/501"},{absolute_url:"https://job-boards.greenhouse.io/other/jobs/501"},{absolute_url:"https://job-boards.greenhouse.io/demo/jobs/502"},{location:{name:"London, UK"}},{application_deadline:"2020-01-01"},{internal_job_id:null},{title:"Finance Business Partner, AI"},{title:"Software Engineering Intern"}])assert.equal(record(b,{...item,...delta}),null);
});
test("additional sources accept direct board URLs only, deduplicate and respect the excluded employer",()=>{
  assert.deepEqual(extraIds("https://job-boards.greenhouse.io/demo, https://boards.greenhouse.io/demo/ https://boards.greenhouse.io/primamente"),["demo"]);
  for(const u of ["http://boards.greenhouse.io/x","https://domain.org/x","https://boards.greenhouse.io/u/jobs/5","https://user:pass@boards.greenhouse.io/u"])assert.throws(()=>extraIds(u));
});
