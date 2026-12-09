import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = {};
await import("../docs/pay.js");
const { annualFloor, fromPosting, preferPay } = window.ConformerPay;
const parse = text => fromPosting({}, text, "greenhouse");

test("base pay stays separate from larger bonus-inclusive amounts", () => {
  assert.equal(parse("The base pay range for this position is expected to be $252,000 - $308,000 annually with a total cash compensation up to $296,100 - $361,900."), "$252,000–$308,000/year");
  assert.equal(parse("The expected monthly compensation range is $10,000–$15,000, depending on experience."), "$10,000–$15,000/month");
  assert.equal(parse("Base Salary Range:\n$140,000-225,000"), "$140,000–$225,000 (period unspecified)");
  assert.equal(parse("Expected Base Salary Range $176,000 — $304,000 USD"), "$176,000–$304,000 (period unspecified)");
  assert.equal(parse("Total annual compensation range is $100,000–$240,000."), "");
  assert.equal(parse("We raised $250,000–$300,000."), "");
});

test("only disclosed comparable base-pay periods obtain an annual floor", () => {
  assert.equal(annualFloor("$115,992–$172,671.60/year"), 115992);
  assert.equal(annualFloor("$10,000–$15,000/month"), 120000);
  assert.equal(annualFloor("$3,000/month at 50% time"), 36000);
  for (const value of [null, "", "$50–$70/hour", "$120,000–$180,000 (period unspecified)", "$120,000–$180,000 CAD/year"]) {
    assert.equal(annualFloor(value), 0);
  }
  const fresh = "$120,000–$145,000 (period unspecified)";
  assert.equal(preferPay(fresh, "$120,000–$145,000/year"), "$120,000–$145,000/year");
  assert.equal(preferPay(fresh, "$85,000–$100,000/year"), fresh);
});

test("ambiguous locations and different currencies do not collapse to a single offer", () => {
  assert.equal(parse("Base salary: $95,000–$110,000 CAD"), "");
  assert.equal(parse("Canada: Base salary: $95,000–$110,000."), "");
  assert.equal(parse("Base salary: $95,000–$110,000. Another base salary: $125,000–$140,000."), "");
});

test("Ashby salary components distinguish currency and base salary from bonuses", () => {
  const base = { compensationType: "Salary", currencyCode: "USD", interval: "1 YEAR", minValue: 115000, maxValue: 155000 };
  function structured(components) { return fromPosting({ compensation: { summaryComponents: components } }, "", "ashby"); }
  assert.equal(structured([{ ...base, compensationType: "Bonus" }, base]), "$115,000–$155,000/year");
  assert.equal(structured([{ ...base, currencyCode: "CAD" }]), "");
  assert.equal(structured([{ ...base, maxValue: null }]), "");
});
