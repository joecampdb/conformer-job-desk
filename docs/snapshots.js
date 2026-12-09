(() => {
  "use strict";
  const providers = () => window.ConformerFeeds.sources;
  function validBatch(batch, source) {
    if (!batch || !Array.isArray(batch.items) || !Array.isArray(batch.keys) || !Number.isFinite(batch.at)
      || !/^\d{4}-\d{2}-\d{2}$/.test(batch.date)) return false;
    const validKey = source.provider === "ashby" ? /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i : /^[1-9]\d*$/;
    if (!batch.keys.every(key => typeof key === "string" && validKey.test(key))) return false;
    const listed = new Set(batch.keys);
    const prefix = source.url + (source.provider === "ashby" ? "/" : "/jobs/");
    return batch.items.every(job => {
      if (!job || job.source !== source.id || typeof job.url !== "string" || !job.url.startsWith(prefix)) return false;
      const key = job.url.slice(prefix.length);
      return listed.has(key) && job.id === source.id + "-" + key && typeof job.title === "string" && !!job.title;
    });
  }

  function merge(cache = {}, data = {}) {
    const result = {};
    for (const source of providers()) {
      for (const map of [cache,data]) {
        const batch = map?.[source.id];
        if (validBatch(batch,source) && (!result[source.id] || result[source.id].at < batch.at)) {
          result[source.id] = batch;
        }
      }
    }
    return result;
  }
  async function read(url) {
    const response = await fetch(url,{
      credentials:"omit",referrerPolicy:"no-referrer",cache:"no-cache",signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error("Snapshot unavailable (HTTP " + response.status + ").");
    const record = await response.json();
    if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("Invalid snapshot.");
    return record;
  }
  async function load(url) {
    const data = merge({}, await read(url));
    if (!Object.keys(data).length) throw new Error("No valid public board snapshots.");
    return data;
  }
  async function loadManual(url) {
    const all = await read(url);
    const manualIds = window.CONFORMER_PICKS.filter(job => job.source === "manual").map(job => job.id);
    const result = {};
    for (const id of manualIds) {
      const record = all[id];
      if (record && ["closed","listed","unconfirmed"].includes(record.state)
        && Number.isFinite(record.at) && typeof record.note === "string") result[id] = record;
    }
    return result;
  }
  window.ConformerSnapshots = Object.freeze({ merge, load, loadManual });
})();
