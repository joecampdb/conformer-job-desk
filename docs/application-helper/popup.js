"use strict";

const el = id => document.getElementById(id);
const form = el("profile");
const status = el("status");
const buttons = ["scan", "fill", "show-form", "show-profile"];
let saved = {};
let previewTarget = null;

function clearPreview() {
  previewTarget = null;
  el("matches").replaceChildren();
  el("fill").hidden = true;
}

function showProfile(open) {
  el("current").hidden = open;
  form.hidden = !open;
  el("show-form").setAttribute("aria-pressed", String(!open));
  el("show-profile").setAttribute("aria-pressed", String(open));
  status.textContent = "";
  clearPreview();
}

async function run(action) {
  buttons.forEach(id => el(id).disabled = true);
  try {
    await action();
  } catch {
    clearPreview();
    status.textContent = "Open the employer’s application in its own browser tab, then preview again.";
  } finally {
    buttons.forEach(id => el(id).disabled = false);
  }
}

el("show-form").onclick = () => showProfile(false);
el("show-profile").onclick = () => showProfile(true);
el("use-batch").onclick = async () => {
  try {
    const [desk] = await chrome.tabs.query({active:true,currentWindow:true});
    const [selection] = await chrome.scripting.executeScript({target:{tabId:desk.id},func:() => ({
      jobs:Array.from(document.querySelectorAll("#batchDialog[open] input[data-batch-id]:checked"), box => ({
        id:box.dataset.batchId, company:box.dataset.company, title:box.dataset.title, url:box.dataset.url
      })), origin:location.origin, path:location.pathname
    })});
    const {jobs,origin,path} = selection.result;
    if (!jobs.length) throw Error("No selection");
    const id = crypto.randomUUID();
    await chrome.storage.session.set({["batch/"+id]:{jobs,origin,path,tabId:desk.id}});
    await chrome.tabs.create({url:chrome.runtime.getURL("batch.html")+"#"+id});
    window.close();
  } catch {
    status.textContent = "Open the batch dialog in Conformer, select your roles, then use this button on that same tab.";
  }
};
form.onsubmit = async event => {
  event.preventDefault();
  const values = {};
  for (const [key, raw] of new FormData(form)) {
    const value = raw.trim();
    if (value) values[key] = value;
  }
  try {
    await chrome.storage.local.set({ answers: values });
    saved = values;
    showProfile(false);
    status.textContent = "Answers saved in this browser.";
  } catch {
    status.textContent = "The browser could not save your answers. Please try again.";
  }
};

el("scan").onclick = () => run(async () => {
  clearPreview();
  if (!Object.keys(saved).length) {
    showProfile(true);
    status.textContent = "Save at least one answer to start filling forms.";
    return;
  }
  status.textContent = "Checking the current form…";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) throw new Error("Restricted tab");
  const target = { tabId: tab.id };
  const [injection] = await chrome.scripting.executeScript({ target, files: ["matcher.js"] });
  const page = { tabId: tab.id, documentIds: [injection.documentId] };
  const [response] = await chrome.scripting.executeScript({
    target: page, func: answers => globalThis.molecularJobsHelper.preview(answers), args: [saved]
  });
  const matches = response.result || [];
  previewTarget = page;
  for (const { id, label, answer } of matches) {
    const row = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = true;
    check.value = String(id);
    const description = document.createElement("span");
    description.textContent = label;
    const detail = document.createElement("small");
    detail.textContent = answer;
    description.append(detail);
    row.append(check, description);
    el("matches").append(row);
  }
  el("fill").hidden = matches.length === 0;
  status.textContent = matches.length ? "Choose the fields to fill." :
    "No matching empty fields. If the employer embeds the form, open the application in its own tab.";
});

el("fill").onclick = () => run(async () => {
  const ids = Array.from(el("matches").querySelectorAll("input:checked"), input => Number(input.value));
  if (!ids.length) { status.textContent = "Select a field to fill."; return; }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== previewTarget?.tabId) throw new Error("Tab changed");
  const [response] = await chrome.scripting.executeScript({
    target: previewTarget, func: selected => globalThis.molecularJobsHelper.fill(selected), args: [ids]
  });
  const { filled, review, skipped } = response.result;
  clearPreview();
  const feedback = [`Filled ${filled} ${filled === 1 ? "field" : "fields"}.`];
  if (review) feedback.push(`Verify ${review} selected ${review === 1 ? "choice" : "choices"} on the form.`);
  if (skipped) feedback.push(`Skipped ${skipped} changed or unmatched ${skipped === 1 ? "field" : "fields"}.`);
  feedback.push("Review the application before submitting.");
  status.textContent = feedback.join(" ");
});

(async () => {
  try {
    const { answers } = await chrome.storage.local.get("answers");
    saved = answers || {};
    for (const [name, value] of Object.entries(saved)) {
      const input = form.elements.namedItem(name);
      if (input) input.value = value;
    }
    showProfile(!Object.keys(saved).length);
  } catch {
    status.textContent = "The browser could not read your saved answers.";
  }
})();
