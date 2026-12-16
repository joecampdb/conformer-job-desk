"use strict";
const el=id=>document.getElementById(id);
const permission={origins:["https://job-boards.greenhouse.io/*"]};
const sessionKey="batch/"+location.hash.slice(1);
let batch, rows=[], busy=false, profile={};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function jobOf(input) {
  try {
    const url=new URL(input.url);
    if (url.protocol!=="https:" || url.username || url.password || !input.title || !input.id) return null;
    const path=url.pathname.replace(/\/$/,"");
    const matched=path.match(/^\/([a-z0-9_-]+)\/jobs\/(\d+)$/i);
    const supported=url.origin==="https://job-boards.greenhouse.io" && matched && input.id===matched[1]+"-"+matched[2];
    return {...input,supported:!!supported,path,url:supported ? url.origin+path+"#application-form" : url.href};
  } catch { return null; }
}
function rolePdfFiles(files) {
  const byName = new Map();
  for (const file of files) {
    // A repeated name from different directories is ambiguous.
    byName.set(file.name, byName.has(file.name) ? null : file);
  }
  return byName;
}
function pdfForRole(files, job) {
  const name = job.id + ".pdf";
  if (!files.has(name)) throw Error("Missing role PDF: " + name);
  const file = files.get(name);
  if (!file) throw Error("Duplicate role PDF: " + name + ". Select only one copy.");
  return file;
}
function node(tag,content) { const n=document.createElement(tag); n.textContent=content;return n; }
function ledgerKey(job) { return "gh-receipt/"+job.path; }
async function ledger(job) { const key=ledgerKey(job);return (await chrome.storage.local.get(key))[key]; }
function ledgerText(v) {
  return v?.state==="confirmed" ? "Confirmed by employer · "+v.message : "Submission may have reached the employer. Check the portal or email before taking further action.";
}
function display() {
  const container=el("jobs"); container.replaceChildren();
  for (const row of rows) {
    const j=row.job,line=node("article",""), choice=node("input","");
    choice.type="checkbox"; choice.checked=row.selected;choice.disabled=busy || !j.supported || !!row.ledger;
    choice.setAttribute("aria-label","Include "+j.title+" at "+j.company);
    choice.onchange=()=>{row.selected=choice.checked;display();};
    const body=node("div","");
    body.append(node("strong",j.title),node("small",j.company+(j.supported ? " · "+j.path.split("/")[1] : "")));
    const status=row.ledger ? ledgerText(row.ledger) : !j.supported ? "Complete on employer portal" : row.report ? row.report.issue || "Ready to submit" : "Waiting for preparation";
    body.append(node("small",status));
    if (el("pdfMode").value === "tailored") body.append(node("small","Role PDF: " + j.id + ".pdf"));
    if (row.report?.applicant) body.append(node("small",row.report.applicant+" · "+row.report.file));
    const op=node("a",row.tabId ? "Review form" : "Employer form"); op.className="form-link";op.href=j.url;op.target="_blank";op.rel="noopener noreferrer";
    if (row.tabId) op.onclick=async e=>{e.preventDefault();try{const tab=await chrome.tabs.update(row.tabId,{active:true});await chrome.windows.update(tab.windowId,{focused:true});}catch{row.tabId=null;row.report=null;display();}};
    line.append(choice,body,op);container.append(line);
  }
  const ready=rows.filter(r=>r.selected && !r.needsPreparation && r.report && !r.report.issue && !r.ledger).length;
  el("send").textContent="Apply to "+ready+" ready "+(ready===1?"form":"forms");
  el("send").disabled=busy || !ready;
  const available=rows.filter(r=>r.selected && r.job.supported && !r.ledger).length;
  el("prepare").disabled=busy || !available;
  const quick=el("fillSend");
  quick.hidden=el("pdfMode").value!=="shared";
  quick.disabled=busy || !available || !el("resume").files.length;
  quick.textContent="Fill and submit "+available+" selected "+(available===1?"form":"forms");
  el("recheck").disabled=busy || !rows.some(r=>r.tabId && r.ledger?.state!=="confirmed");
  el("sync").disabled=busy || !rows.some(r=>r.ledger?.state==="confirmed");
  const tailored = el("pdfMode").value === "tailored";
  el("pdfMode").disabled=busy;
  el("resume").disabled=busy || tailored;
  el("rolePdfs").disabled=busy || !tailored;
  el("sharedPicker").hidden=tailored;
  el("tailoredPicker").hidden=!tailored;
}
async function run(fn) {
  if (busy) return;
  busy=true;display();
  try { await fn(); }
  catch(e) { el("status").textContent=e.message || "The browser could not complete that action."; }
  finally { busy=false;display(); }
}
async function encodeFile(file, verifyAttachment=false) {
  if (!file) return null;
  if (!/\.pdf$/i.test(file.name) || file.size>10*1024*1024 || (await file.slice(0,5).text())!=="%PDF-") throw Error("Choose a PDF of up to 10 MB.");
  if (verifyAttachment && !(await file.slice(-1024).text()).trimEnd().endsWith("%%EOF")) throw Error("The selected PDF is incomplete.");
  const base64=await new Promise((resolve,reject)=>{ const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file); });
  if (!verifyAttachment) return {name:file.name,base64};
  const hash=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  return {name:file.name,base64,digest,verifyAttachment:true};
}
async function activeForm(row,open) {
  if(row.tabId) {
    try { const t=await chrome.tabs.get(row.tabId); if (t.id) return t.id; } catch {}
    row.tabId=null;
  }
  if (!open) throw Error("Prepare the employer form first.");
  const tab=await chrome.tabs.create({url:row.job.url,active:false});
  row.tabId=tab.id;
  batch.tabs={...batch.tabs,[row.job.id]:tab.id};
  await chrome.storage.session.set({[sessionKey]:batch});
  return tab.id;
}
async function loadForm(row,open) {
  const tabId=await activeForm(row,open);
  for(let pass=0;pass<28;pass++) {
    const t=await chrome.tabs.get(tabId);
    if (t.status==="complete") {
      const [hook]=await chrome.scripting.executeScript({target:{tabId}, files:["matcher.js","greenhouse.js"]});
      return {tabId,documentIds:[hook.documentId]};
    }
    await pause(400);
  }
  throw Error("Form still loading. Use Recheck open forms.");
}
async function callPage(target,method,args) {
  const [result]=await chrome.scripting.executeScript({target,func:(m,params)=>globalThis.conformerGH[m](...params),args:[method,args]});
  return result?.result;
}
async function inspectOne(row,file,prepare) {
  row.readyDocument=null;
  try {
    row.ledger=await ledger(row.job);
    if (row.ledger) return;
    row.readyDocument=await loadForm(row,prepare);
    row.report=await callPage(row.readyDocument,prepare ? "prepare" : "inspect",
      prepare ? [row.job,profile,file] : [row.job,profile,row.expectedFile || "",row.expectedDigest]);
  } catch { row.report={issue:"Form unavailable. Review it on the employer’s tab."}; }
}
async function batchAnswers() {
  const {answers} = await chrome.storage.local.get("answers");
  const profile = {...answers};
  if (batch.dailyToken) delete profile.phone;
  return profile;
}
async function dailyAuthorized() {
  if (!batch.dailyToken) return true;
  const {dailyConfig,answers} = await chrome.storage.local.get(["dailyConfig","answers"]);
  const today = new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(Date.now());
  return today===batch.day && dailyConfig?.token===batch.dailyToken && dailyConfig.identity.every((value,i)=>value===answers?.[["firstName","lastName","email"][i]]);
}
async function prepareSelected(submit) {
  const selected=rows.filter(r=>r.selected && r.job.supported && !r.ledger);
  const tailored=el("pdfMode").value==="tailored";
  if (!selected.length) return;
  if (submit && (tailored || !el("resume").files.length)) throw Error("Choose one shared PDF first.");
  // Call immediately within the original button gesture, including first-time permission prompts.
  if (!(batch.dailyToken ? await chrome.permissions.contains(permission) : await chrome.permissions.request(permission))) throw Error("Greenhouse access was not granted. Employer links still work.");
  profile=await batchAnswers();
  if (submit && ["firstName","lastName","email"].some(k=>!String(profile[k] || "").trim())) {
    throw Error("Save your first name, last name and email in the helper before using Fill and submit.");
  }
  const files=tailored ? rolePdfFiles(el("rolePdfs").files) : null;
  const shared=tailored ? null : await encodeFile(el("resume").files[0],submit);
  for (const row of selected) {
    if (batch.dailyToken && !await dailyAuthorized()) throw Error("Scheduled sending stopped. Check Daily auto-apply settings.");
    const alreadyOpen=!!row.tabId;
    el("status").textContent="Preparing "+row.job.company+" · "+row.job.title;
    row.needsPreparation=true;
    row.readyDocument=null;
    row.report=null;
    try {
      const file=tailored ? await encodeFile(pdfForRole(files,row.job),true) : shared;
      if (file) {
        row.expectedFile=file.name;
        batch.expectedFiles={...batch.expectedFiles,[row.job.id]:file.name};
        await chrome.storage.session.set({[sessionKey]:batch});
      }
      row.expectedDigest=file?.digest || "";
      await inspectOne(row,file,true);
      row.needsPreparation=(tailored || submit) && !row.report?.attachmentVerified;
    } catch (error) {
      row.report={issue:error.message || "Unable to prepare this form."};
    }
    if (submit && !row.needsPreparation && !row.report?.issue && row.report?.signature && !row.ledger) {
      el("status").textContent="Submitting "+row.job.title+" at "+row.job.company;
      await applyOne(row);
      if (!alreadyOpen && row.ledger?.state==="confirmed") await closeConfirmedTab(row);
    }
    display();
  }
  if (submit) {
    const confirmed=selected.filter(r=>r.ledger?.state==="confirmed").length;
    const uncertain=selected.filter(r=>r.ledger && r.ledger.state!=="confirmed").length;
    el("status").textContent=confirmed+" confirmed · "+(selected.length-confirmed-uncertain)+" need review · "+uncertain+" awaiting confirmation.";
  } else {
    el("status").textContent="Preparation finished. Review the forms below. Recheck after editing an employer tab.";
  }
}
el("prepare").onclick=()=>run(()=>prepareSelected(false));
el("fillSend").onclick=()=>run(()=>prepareSelected(true));
el("recheck").onclick=()=>run(async()=>{
  profile=await batchAnswers();
  for(const row of rows.filter(r=>r.tabId && r.ledger?.state!=="confirmed")) {
    if (!row.ledger) {
      if (row.needsPreparation) {
        row.report ??= {issue:"Prepare this row using your current PDF selection."};
      } else await inspectOne(row,null,false);
      continue;
    }
    const key=ledgerKey(row.job);
    await navigator.locks.request(key,async()=>{
      const record=await ledger(row.job);
      if (!record || record.state==="confirmed") {row.ledger=record;return;}
      const message=await receipt(row,1);
      if(message){
        row.ledger={...record,state:"confirmed",message};
        await chrome.storage.local.set({[key]:row.ledger});
      }
    });
  }
  el("status").textContent="Open forms rechecked.";
});
async function receipt(row,tries=12) {
  for(let attempt=0;attempt<tries;attempt++) {
    await pause(650);
    try {
      const target={tabId:row.tabId};
      await chrome.scripting.executeScript({target,files:["greenhouse.js"]});
      const message=await callPage(target,"receipt",[row.job]);
      if(message) return message;
    } catch {}
  }
  return "";
}
async function closeConfirmedTab(row) {
  // Only release an inactive employer tab created by this particular one-click run.
  // A manually prepared tab, a blocked form and an uncertain receipt stay available for review.
  try {
    const tab=await chrome.tabs.get(row.tabId);
    if (tab.active!==false || tab.pinned || !tab.url) return;
    const url=new URL(tab.url), path=url.pathname.replace(/\/$/,"");
    if (url.origin!=="https://job-boards.greenhouse.io" || (path!==row.job.path && path!==row.job.path+"/confirmation")) return;
    await chrome.tabs.remove(row.tabId);
    row.tabId=null;
    delete batch.tabs[row.job.id];
    await chrome.storage.session.set({[sessionKey]:batch});
  } catch { /* Closing a tab is optional. The confirmed receipt was already persisted. */ }
}
async function applyOne(row) {
  const job=row.job,key=ledgerKey(job);
  await navigator.locks.request(key, async()=>{
    row.ledger=await ledger(job);if (row.ledger) return;
    if(row.needsPreparation || !row.readyDocument || !row.report?.signature) return;
    if (batch.dailyToken && !await dailyAuthorized()) return;
    const holding={state:"attempted",at:new Date().toISOString(),tabId:row.tabId};
    // Persist before crossing the submission boundary, including if the browser closes mid-click.
    await chrome.storage.local.set({[key]:holding});row.ledger=holding;
    try {
      const outcome=await callPage(row.readyDocument,"send",[job,profile,row.expectedFile||"",row.report.signature,row.expectedDigest]);
      if(outcome?.clicked===false) {
        await chrome.storage.local.remove(key);row.ledger=null;row.report={issue:outcome.issue};return;
      }
    } catch { /* A successful navigation can destroy the execution context before it replies. */ }
    const message=await receipt(row);
    if(message) {
      const confirmed={...holding,state:"confirmed",message};
      await chrome.storage.local.set({[key]:confirmed});row.ledger=confirmed;
    }
  });
}
el("send").onclick=()=>run(async()=>{
  const selected=rows.filter(r=>r.selected && !r.needsPreparation && r.report && !r.report.issue && !r.ledger);
  for(const row of selected) {
    el("status").textContent="Submitting "+row.job.title+" at "+row.job.company;
    await applyOne(row);display();
  }
  el("status").textContent="Batch finished. Only forms with an employer confirmation count as applied.";
});
el("sync").onclick=()=>run(async()=>{
  const receipts=rows.filter(r=>r.ledger?.state==="confirmed").map(r=>({id:r.job.id,url:r.job.url}));
  const [result]=await chrome.scripting.executeScript({target:{tabId:batch.tabId},
    func:(origin,path,items)=>{
      if(location.origin!==origin || location.pathname!==path) return false;
      document.dispatchEvent(new CustomEvent("conformer:confirmed",{detail:items}));return true;
    },args:[batch.origin,batch.path,receipts]});
  el("status").textContent=result?.result ? "Receipts shared. Ranked desk matches appear in Applied; additional roles retain receipts in the helper." : "Open the original job desk to sync receipts.";
});
function selectionChanged() {
  for (const row of rows) {
    row.report=null;
    row.readyDocument=null;
    row.needsPreparation=true;
    row.expectedFile="";
    row.expectedDigest="";
  }
  if (batch) {
    batch.pdfMode=el("pdfMode").value;
    batch.selectionChanged=true;
    batch.expectedFiles={};
    chrome.storage.session.set({[sessionKey]:batch}).catch(()=>{el("status").textContent="Selection applies in this tab only.";});
  }
  display();
}
el("resume").onchange=el("rolePdfs").onchange=el("pdfMode").onchange=selectionChanged;
(async()=>{
  batch=(await chrome.storage.session.get(sessionKey))[sessionKey];
  if (!batch) {display();el("status").textContent="Return to the job desk and reopen your selected batch.";return;}
  el("pdfMode").value=batch.pdfMode==="tailored" ? "tailored" : "shared";
  const seen=new Set();
  for(const input of batch.jobs) {
    const job=jobOf(input);if (!job || seen.has(job.id) || seen.has(job.url)) continue;
    seen.add(job.id);seen.add(job.url);
    const record=job.supported ? await ledger(job) : null;
    rows.push({job,selected:job.supported && !record,tabId:batch.tabs?.[job.id] || (record?.state==="attempted" ? record.tabId : null),
      expectedFile:batch.expectedFiles?.[job.id] || "",needsPreparation:batch.pdfMode==="tailored" || !!batch.selectionChanged,ledger:record});
  }
  if(batch.dailyToken && !batch.started && await dailyAuthorized()){
    await navigator.locks.request("start/"+sessionKey,async()=>{
      const current=(await chrome.storage.session.get(sessionKey))[sessionKey];
      if(!current || current.started || !await dailyAuthorized())return;
      batch.started=true;
      await chrome.storage.session.set({[sessionKey]:batch});
      const {dailyConfig:c}=await chrome.storage.local.get("dailyConfig");
      if(c?.token!==batch.dailyToken)return;
      const transfer=new DataTransfer();
      const bytes=Uint8Array.from(atob(c.data.split(",")[1]),ch=>ch.charCodeAt(0));
      transfer.items.add(new File([bytes],c.name,{type:"application/pdf"}));
      el("resume").files=transfer.files;
      await run(()=>prepareSelected(true));
    });
  }
  display();
})().catch(()=>{display();el("status").textContent="Unable to load this selection.";});
