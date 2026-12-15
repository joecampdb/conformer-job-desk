"use strict";
const el=id=>document.getElementById(id);
async function describe(){
  const {dailyConfig:c,dailyRun:r}=await chrome.storage.local.get(["dailyConfig","dailyRun"]);
  el("status").textContent=c?"Enabled with "+c.name+". "+(r?.token===c.token?"Last scan "+new Date(r.at).toLocaleString()+": "+r.count+" current matches, "+r.failed.length+" unavailable boards.":"Waiting for the next hourly scan."):"Auto-apply is off.";
}
el("enable").onclick=async()=>{
  try{
    const f=el("pdf").files[0];
    if(!f)throw Error("Choose your final PDF first.");
    if(!await chrome.permissions.request({origins:["https://job-boards.greenhouse.io/*","https://boards-api.greenhouse.io/*"]}))throw Error("Job board permission was declined.");
    if(!f||f.size>5*1024*1024||!f.name.toLowerCase().endsWith(".pdf")||await f.slice(0,5).text()!=="%PDF-"||!(await f.slice(-1024).text()).trimEnd().endsWith("%%EOF"))throw Error("Choose a complete PDF up to 5 MB.");
    const {answers:a}=await chrome.storage.local.get("answers");
    if(!a?.firstName||!a.lastName||!a.email)throw Error("Save your first name, last name and email in Saved answers.");

    const data=await new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=fail;r.readAsDataURL(f);});
    await chrome.storage.local.set({dailyConfig:{token:crypto.randomUUID(),name:f.name,data,identity:[a.firstName,a.lastName,a.email]}});
    await chrome.alarms.create("daily-sieve",{when:Date.now()+1000,periodInMinutes:60});await describe();
  }catch(e){el("status").textContent=e.message;}
};
el("stop").onclick=async()=>{await chrome.storage.local.remove("dailyConfig");await describe();};describe();
