import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const data = new URL("../docs/data/", import.meta.url);
const dayMs = 24 * 60 * 60 * 1000;

export function due(previous, now) {
  if (!previous) return true;
  return Math.floor(now / dayMs) - Math.floor(previous / dayMs) >= 2;
}

async function readJSON(name, fallback) {
  try {
    return JSON.parse(await readFile(new URL(name, data), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function saveJSON(name, value) {
  const target = new URL(name, data);
  const temporary = new URL(name + ".tmp", data);
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", "utf8");
  await rename(temporary, target);
}

export async function refreshBoards(feeds, previous, now) {
  const boards = { ...previous };
  const failed = [];
  const results = await Promise.allSettled(feeds.sources.map(source => feeds.refresh(source)));
  for (const [index, result] of results.entries()) {
    const { id, company } = feeds.sources[index];
    if (result.status === "rejected" || !Array.isArray(result.value?.listedKeys)) {
      failed.push(id);
      console.warn(company + " was unavailable. Retained previous snapshot if present.");
      continue;
    }
    boards[id] = {
      items: Array.from(result.value),
      keys: result.value.listedKeys,
      date: new Date(now).toISOString().slice(0,10),
      at: now
    };
  }
  return { boards, failed };
}

// Match employer-specific evidence where a non-feed listing exposes it publicly.
// A generic HTTP success or a portal login cannot confirm an opening.
const manualSignals = {
  "wistar-1097": /Research Assistant.{0,35}GZhou Lab/i,
  "scripps-resea005408": /Computational Peptide Chemistry/i,
  "az-r261783": /R-261783/i,
  "takeda-r0187096": /R0187096/i,
  "promega-4401": /Research Scientist,? Autonomous Molecular Design/i,
  "rutgers-26fa0971": /Software Developer at RCSB PDB/i,
  "ut-austin-49223": /Computational Biology and Protein Modeling/i
};

export async function checkManual(job, fetchPage, now) {
  const url = job.listing || job.url;
  if (job.deadline && new Date(now).toISOString().slice(0,10) > job.deadline) {
    return { state: "closed", note: "Employer deadline passed." };
  }
  const response = await fetchPage(url, {
    signal: AbortSignal.timeout(15000), headers: { Accept: "text/html" }
  });
  const samePage = response.url ? new URL(response.url).pathname === new URL(url).pathname : true;
  if (samePage && (response.status === 404 || response.status === 410)) {
    return { state: "closed", note: "Employer posting returned " + response.status + "." };
  }
  if (!response.ok || !samePage) return { state: "unconfirmed", note: "Employer portal requires a manual check." };
  // Strip scripts, templates and styles before examining visible employer language.
  const html = await response.text();
  if (job.id === "desres-909") {
    const applicationLink = /<a\b[^>]*\bhref\s*=\s*["'][^"']*apply\.deshawresearch\.com\/careers\/Register\?[^"']*\bpipelineId=909\b[^"']*["']/i;
    return applicationLink.test(html)
      ? { state: "listed", note: "Employer lists the application link for this requisition." }
      : { state: "unconfirmed", note: "Check the research group’s current opportunities." };
  }
  const body = html.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/\s+/g, " ");
  if (!manualSignals[job.id]?.test(body)) return { state: "unconfirmed", note: "Employer portal requires a manual check." };
  if (/this (?:job|position|posting) (?:has been closed|is no longer available|is closed)/i.test(body)) {
    return { state: "closed", note: "Employer marked the requisition closed." };
  }
  if (/apply (?:now|for (?:this|the) (?:job|position)|to this job)|apply\s+(?:save|share)/i.test(body)) {
    return { state: "listed", note: "Employer page shows the requisition and an application action." };
  }
  return { state: "unconfirmed", note: "Employer page matched. Verify availability on the form." };
}

async function main() {
  const now = Date.now();
  const meta = await readJSON("refresh.json", {});
  if (process.argv.includes("--if-due") && !due(meta.lastSuccess, now)) {
    console.log("Scheduled refresh is due every second UTC date.");
    return;
  }
  globalThis.window = {};
  await import("../docs/feeds.js");
  await import("../docs/picks.js");
  const feeds = window.ConformerFeeds;
  const prior = await readJSON("boards.json", {});
  const { boards, failed } = await refreshBoards(feeds, prior, now);
  if (failed.length === feeds.sources.length) throw new Error("All boards failed. The previous snapshot was kept.");
  const previousManual = await readJSON("manual.json", {});
  const manualPicks = window.CONFORMER_PICKS.filter(job => job.source === "manual");
  const manual = {};
  await Promise.all(manualPicks.map(async job => {
    let outcome;
    try { outcome = await checkManual(job, fetch, now); }
    catch { outcome = { state: "unconfirmed", note: "Employer portal could not be reached." }; }
    const old = previousManual[job.id];
    const state = outcome.state === "unconfirmed" && old?.state === "closed" ? "closed" : outcome.state;
    manual[job.id] = {
      state, note: state === "closed" && outcome.state !== state ? old.note : outcome.note,
      at: now,
      lastConfirmed: outcome.state === "unconfirmed" ? old?.lastConfirmed || null : now
    };
  }));
  await mkdir(data, { recursive:true });
  await saveJSON("boards.json", boards);
  await saveJSON("manual.json", Object.fromEntries(manualPicks.map(job => [job.id, manual[job.id]])));
  await saveJSON("refresh.json", {
    lastSuccess: now, checkedAt: new Date(now).toISOString(), checkedFeeds: feeds.sources.length,
    successfulFeeds: feeds.sources.length - failed.length, failedSources: failed
  });
  for (const {id,company} of feeds.sources) console.log(company + ": " + (boards[id]?.items.length ?? 0) + " matching records");
  console.log(manualPicks.length + " individual employer postings checked.");
}

if (resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
