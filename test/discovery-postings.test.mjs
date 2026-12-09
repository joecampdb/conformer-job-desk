import assert from "node:assert/strict";
import test from "node:test";
import { checkManual } from "../scripts/refresh.mjs";

const now = Date.parse("2026-12-09T12:00:00Z");
const cdd = { id: "cdd-applications-scientist", url: "https://www.collaborativedrug.com/application-scientist-asia-europe-us" };
const nanome = { id: "nanome-apps-computational-chemist", url: "https://nanome.ai/careers",
  listing: "https://nanome-cms.s3.us-west-1.amazonaws.com/Application_Scientists_Position_Computational_Chemist_c8bb11aa22.pdf" };
const pfizer = { id: "pfizer-4959328", url: "https://www.pfizer.com/about/careers/job/4959328" };
const abbvie = { id: "abbvie-3743990017066596", url: "https://jobs.smartrecruiters.com/AbbVie/3743990017066596" };

function state(job, body, status = 200) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return checkManual(job, async () => new Response(text, {status}), now).then(result => result.state);
}

test("a current employer careers page must link to the exact job or PDF", async () => {
  const result = await checkManual(cdd, async url => {
    assert.equal(url, "https://www.collaborativedrug.com/careers");
    return new Response('<a href="/application-scientist-asia-europe-us">See job posting</a>');
  }, now);
  assert.equal(result.state, "listed");
  assert.equal(await state(nanome, '<a href="' + nanome.listing + '">Scientist</a>'), "listed");
  assert.equal(await state(nanome, '<a href="/careers">Open roles</a>'), "unconfirmed");
  assert.equal(await state(nanome, "Careers unavailable", 404), "unconfirmed");
  assert.equal(await state(cdd, '<template><a href="' + cdd.url + '">Previous opening</a></template>'), "unconfirmed");
  assert.equal(await state(cdd, '<a href="https://elsewhere.example/application-scientist-asia-europe-us">Apply</a>'), "unconfirmed");
});

test("Workday checks the exact Pfizer requisition and application status", async () => {
  const record = (jobReqId, canApply) => ({ jobPostingInfo: {jobReqId, canApply} });
  assert.equal(await state(pfizer, record("4959328", true)), "listed");
  assert.equal(await state(pfizer, record("4959328", false)), "closed");
  assert.equal(await state(pfizer, record("4959329", true)), "unconfirmed");
  assert.equal(await state(pfizer, "<html>Apply now</html>"), "unconfirmed");
});

test("SmartRecruiters checks the exact AbbVie ID and distinguishes closure from downtime", async () => {
  assert.equal(await state(abbvie, {id:"3743990017066596", active:true}), "listed");
  assert.equal(await state(abbvie, {id:"3743990017066596", active:false}), "closed");
  assert.equal(await state(abbvie, {id:"3743990017066500", active:true}), "unconfirmed");
  assert.equal(await state(abbvie, "", 503), "unconfirmed");
});
