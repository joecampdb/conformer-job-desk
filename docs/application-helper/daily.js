"use strict";
const boards = ["schrdinger","billiontoone","profluent","quotient","noetik","natera","ginkgobioworks","manifoldbio","xairatherapeutics","lilasciences","agency","layerhealth","bridgebio","twistbioscience","truveta","recursionpharmaceuticals","relaytherapeutics","freenome","ultimagenomics","isomorphiclabs","dynotherapeutics","adaptivebiotechnologies"];
const clock = new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
function candidate(board,j,now) {
  const published=Date.parse(j.first_published_at), location=j.location?.name||"", title=j.title||"";
  if (!Number.isFinite(published)||published>now||clock.format(published)!==clock.format(now)||j.internal_job_id==null||Date.parse(j.application_deadline)<=now) return false;
  if (!/bioinformatic|cheminformatic|biophysic|computational (?:biolog|chem|scient)|molecular model|structural biolog|scientific software|application[s]? scientist|(?:biology|chemistry|science) specialist.*AI trainer/i.test(title)) return false;
  if (/\b(?:senior|sr|lead|director|manager|principal|staff|intern|postdoc|head)\b/i.test(title)) return false;
  return /^\d+$/.test(String(j.id)) && ["https://job-boards.greenhouse.io/","https://boards.greenhouse.io/",...(board==="agency"?["https://job-boards.eu.greenhouse.io/"]:[])].some(prefix=>j.absolute_url?.split("?")[0]===prefix+board+"/jobs/"+j.id);
}
function suitable(j) {
  const body=(j.content||"").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/<[^>]*>/g," ").replace(/&(?:amp;)?nbsp;/g," ").replace(/\s+/g," ");
  const loc=j.location?.name||"";
  return /\b(?:United States|US|USA|U\.S\.)\b/i.test(loc+" "+j.title) &&
    (/\bremote\b/i.test(loc+" "+j.title)||/workplace type:\s*remote|fully remote|100% remote/i.test(body)) &&
    !/hybrid|on[- ]site|non[- ]remote/i.test(loc+" "+j.title) &&
    !/ph\.?d\.?\s+(?:is\s+)?required|must (?:have|hold) (?:a |an )?(?:ph\.?d|doctorate)|require[sd]? (?:a |an )?(?:ph\.?d|doctorate)|\b(?:[4-9]|\d{2,})\+? years (?:of )?(?:professional|industry|experience)/i.test(body) &&
    /bioinformatic|biophysic|protein|molecular|computational chemistry|chemistry specialist|science specialist.*AI trainer/i.test(body+" "+j.title) &&
    /master|bachelor|\b(?:MS|MSc|BS|BSc)\b/i.test(body);
}
async function json(url){const r=await fetch(url,{credentials:"omit",signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(String(r.status));return r.json();}
async function scan(){
  await navigator.locks.request("conformer-daily",{ifAvailable:true},async lock=>{
    if(!lock)return;
    const {dailyConfig:c}=await chrome.storage.local.get("dailyConfig");if(!c)return;
    const now=Date.now(),day=clock.format(now), items=new Map(), failed=[];
    const queue=[...boards];
    async function worker(){while(queue.length){const board=queue.shift();try{
      const base="https://boards-api.greenhouse.io/v1/boards/"+board+"/jobs";
      const list=await json(base);
      if(!Array.isArray(list.jobs))throw Error("Invalid listing");
      for(const j of list.jobs.filter(j=>candidate(board,j,now))){
        const key=board+"/"+j.internal_job_id;
        if(items.has(key))continue;
        const detail=await json(base+"/"+j.id);
        if(!suitable(detail))continue;
        const path="/"+board+"/jobs/"+j.id;
        if((await chrome.storage.local.get("gh-receipt/"+path))["gh-receipt/"+path])continue;
        items.set(key,{key,id:board+"-"+j.id,company:j.company_name||board,title:j.title,url:"https://job-boards.greenhouse.io"+path});
      }
    }catch{failed.push(board);}}}
    await Promise.all(Array.from({length:4},worker));
    const {dailyRun:old,dailyConfig:latest}=await chrome.storage.local.get(["dailyRun","dailyConfig"]);
    if(latest?.token!==c.token||clock.format(Date.now())!==day)return;
    const previous=old?.day===day&&old.token===c.token?old:{taken:[],triggered:false};
    const fresh=[...items.values()].filter(j=>!previous.taken.includes(j.key));
    const triggered=previous.triggered||items.size>5;
    const state={day,token:c.token,taken:previous.taken,triggered,count:items.size,failed,at:Date.now()};
    await chrome.storage.local.set({dailyRun:state});
    if(!triggered||!fresh.length)return;
    const id=crypto.randomUUID(), key="batch/"+id;
    await chrome.storage.session.set({[key]:{jobs:fresh,dailyToken:c.token,day,tabs:{}}});
    await chrome.storage.local.set({dailyRun:{...state,taken:[...state.taken,...fresh.map(j=>j.key)]}});
    try{await chrome.tabs.create({url:chrome.runtime.getURL("batch.html#"+id),active:false});}
    catch(e){await chrome.storage.local.set({dailyRun:state});throw e;}
  });
}
if(typeof chrome!=="undefined"){
  function schedule(){chrome.alarms.create("daily-sieve",{periodInMinutes:60});}
  chrome.runtime.onInstalled.addListener(schedule);chrome.runtime.onStartup.addListener(()=>{schedule();scan();});
  chrome.alarms.onAlarm.addListener(a=>{if(a.name==="daily-sieve")return scan();});
}
if(typeof module!=="undefined")module.exports={candidate,suitable,scan,clock};
