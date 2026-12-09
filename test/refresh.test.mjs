import assert from "node:assert/strict";
import test from "node:test";
import { due, refreshBoards, checkManual } from "../scripts/refresh.mjs";

test("alternating UTC dates continue over month and year boundaries and retry missed days", () => {
  for (const [start, next, expected] of [
    ["2026-12-31T11:20Z", "2027-01-01T12:17Z", false],
    ["2026-12-31T13:02Z", "2027-01-02T12:17Z", true],
    ["2028-02-28T13:02Z", "2028-03-01T12:17Z", true],
    ["2026-12-31T13:02Z", "2027-01-04T12:17Z", true]
  ]) assert.equal(due(Date.parse(start),Date.parse(next)),expected);
});
test("failed sources retain previous jobs while a confirmed empty feed removes old ones", async () => {
  const good = Object.assign([], { listedKeys:[] });
  const prior = { a:{items:[1]}, b:{items:[2]} };
  const sources = [{ id:"a", company:"A" },{ id:"b", company:"B" }];
  const result = await refreshBoards({sources,refresh:src=>src.id === "a" ? good : Promise.reject(Error("rate limit"))},prior,Date.now());
  assert.deepEqual(result.boards.a.items,[]);
  assert.deepEqual(result.boards.b,prior.b);
  assert.deepEqual(result.failed,["b"]);
});
test("a generic portal shell is unconfirmed and an explicit dated closure is closed", async () => {
  const now = Date.parse("2026-12-08T12:00Z");
  const job = {id:"wistar-1097",url:"https://example.org/posting"};
  const portal = () => Promise.resolve(new Response("<html><script>Research Assistant – GZhou Lab; Apply now</script>Sign in</html>"));
  assert.equal((await checkManual(job,portal,now)).state,"unconfirmed");
  assert.equal((await checkManual({...job,deadline:"2026-12-07"},portal,now)).state,"closed");
});
