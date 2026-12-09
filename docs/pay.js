(() => {
  "use strict";
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const amount = "(\\d+(?:,\\d{3})*(?:\\.\\d{1,2})?[kK]?)";
  const dollarRange = new RegExp("^\\$\\s*" + amount + "(?:\\s*(?:[-–—]|\\bto\\b)\\s*\\$?\\s*" + amount + ")?", "i");
  function value(text) {
    return Number(text.replace(/,/g, "").replace(/k$/i, "")) * (/k$/i.test(text) ? 1000 : 1);
  }
  function valid(low, high) {
    return Number.isFinite(low) && Number.isFinite(high) && low > 0 && high >= low;
  }
  function label(low, high, period) {
    return dollars.format(low) + (low === high ? "" : "–" + dollars.format(high)) + (period ? "/" + period : " (period unspecified)");
  }
  const periodWords = {
    year: /\b(?:annual(?:ly)?|yearly|(?:per|a|each)\s+year)\b|\/\s*(?:year|yr)\b/i,
    month: /\b(?:monthly|(?:per|a|each)\s+month)\b|\/\s*(?:month|mo)\b/i,
    hour: /\b(?:hourly|(?:per|an?|each)\s+hour)\b|\/\s*(?:hour|hr)\b/i
  };
  function declaredPeriod(text) {
    return Object.keys(periodWords).find(key => periodWords[key].test(text)) || "";
  }
  function readLabel(pay) {
    if (typeof pay !== "string") return null;
    const match = dollarRange.exec(pay);
    if (!match) return null;
    const low = value(match[1]), high = value(match[2] || match[1]);
    const suffix = pay.slice(match[0].length).trim();
    if (!/^(?:\/(?:year|month|hour)(?: at \d+(?:\.\d+)?% time)?|\(period unspecified\))$/i.test(suffix)) return null;
    return valid(low, high) ? { low, high, period: declaredPeriod(suffix) } : null;
  }
  function annualFloor(pay) {
    const parsed = readLabel(pay);
    if (parsed?.period === "year") return parsed.low;
    if (parsed?.period === "month") return parsed.low * 12;
    return 0;
  }
  function preferPay(fresh, curated) {
    if (!fresh) return curated || "";
    const next = readLabel(fresh), old = readLabel(curated);
    if (next && !next.period && old?.period && old.low === next.low && old.high === next.high) return curated;
    return fresh;
  }
  function structured(components) {
    const salary = (components || []).filter(entry => entry.compensationType === "Salary");
    if (salary.length !== 1) return "";
    const { currencyCode, interval, minValue, maxValue } = salary[0];
    const period = { "1 YEAR": "year", "1 MONTH": "month", "1 HOUR": "hour" }[interval];
    if (currencyCode !== "USD" || !valid(minValue, maxValue) || !period) return "";
    return label(minValue, maxValue, period);
  }
  function fromPosting(job, description, provider) {
    if (provider === "ashby") {
      const components = job.compensation?.summaryComponents;
      const pay = structured(components);
      if (pay || components?.some(entry => entry.compensationType === "Salary")) return pay;
    }
    // A second range after the base offer may describe total compensation.
    const text = description.replace(/\s+/g, " ");
    const labels = /\b(?:(?:(?:hourly|monthly|annual)\s+)?base\s+(?:salary|pay)|(?:monthly|hourly|annual)\s+(?:salary|compensation))\b/gi;
    const bridge = /^(?:\s+(?:range|for this (?:role|position)|is|will be|expected to be|from)){0,6}\s*[:=]?\s*(?:USD\s*)?/i;
    const foreign = /^(?:CAD|AUD|NZD|SGD|HKD|EUR|GBP|CHF|CNY|JPY|MXN|Canadian|Australian)\b/i;
    const found = new Set();
    for (const match of text.matchAll(labels)) {
      const before = text.slice(Math.max(0, match.index - 38), match.index);
      if (/\b(?:total(?: cash)?|target|on[- ]target|variable|bonus|OTE)\s*$/i.test(before)) continue;
      const after = text.slice(match.index + match[0].length);
      const rangeText = after.slice(after.match(bridge)[0].length);
      const range = dollarRange.exec(rangeText);
      if (!range || !range[2]) continue;
      const tail = rangeText.slice(range[0].length).trimStart();
      if (foreign.test(tail) || /(?:Canada|Canadian|Australia|Australian|CAD|AUD|NZD|SGD)\s*[:(–-]?\s*$/i.test(before)) continue;
      const low = value(range[1]), high = value(range[2]);
      if (!valid(low, high) || (/k$/i.test(range[2]) && !/k$/i.test(range[1]) && low < 1000)) continue;
      const unitTail = tail.match(/^(?:USD\s*)?(?:\/\s*(?:yr|hr|mo|year|hour|month)|(?:per|a|an|each)\s+(?:year|month|hour)|(?:annual(?:ly)?|hourly|monthly|yearly))\b/i)?.[0] || "";
      found.add(label(low, high, declaredPeriod(match[0] + " " + unitTail)));
    }
    // Conflicting location-specific offers need their own location context.
    return found.size === 1 ? [...found][0] : "";
  }
  window.ConformerPay = Object.freeze({ annualFloor, preferPay, fromPosting });
})();
