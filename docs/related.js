(() => {
  "use strict";
  const families = {
    "Computational biology & molecular modeling": /bioinformatic|cheminformatic|chemoinformatic| computational (?:biolog|chem|drug|protein|scientist)|biophysic|molecular (?:model|simulat|design)|scientific comput|structural bioinformatic|statistical genetic|biostatistic|biometrician/i,
    "Machine learning & data science": /machine learning|deep learning|artificial intelligence|\b(?:AI|ML)\b|data scien|data analy[st]|biomedical data|applied scientist|statistical programmer|quantitative scientist/i,
    "Research & scientific software engineering": /research engineer|scientific software|software (?:engineer|developer)|software development engineer|data engineer|scientific programmer|informatics engineer|bioinformatics engineer/i,
    "Scientific applications & informatics": /applications? scientist|field applications? specialist|scientific solutions|discovery informatics|laboratory informatics|clinical informatics|research informatics/i
  };
  const senior = /\b(?:senior|sr\.?|staff|principal|director|head|lead|manager|vp|vice president|distinguished)\b/i;
  const excluded = /\b(?:intern(?:ship)?|co-op|talent (?:community|pool)|general application|sales representative|account executive|marketing|finance|salesforce|sales engineer|postdoc(?:toral)?|materials scien(?:ce|tist)|counsel|recruiter)\b/i;
  // Extra employers are for opt-in discovery only. Their roles never enter the ranked desk automatically.
  const extraBoards = [
    ["layerhealth", "Layer Health"],
    ["personalisinc", "Personalis"],
    ["bridgebio", "BridgeBio Pharma"],
    ["twistbioscience", "Twist Bioscience"],
    ["truveta", "Truveta"],
    ["recursionpharmaceuticals", "Recursion"],
    ["relaytherapeutics", "Relay Therapeutics"],
    ["freenome", "Freenome"],
    ["ultimagenomics", "Ultima Genomics"],
    ["isomorphiclabs", "Isomorphic Labs"],
    ["magnetbiomedicine", "Magnet Biomedicine"],
    ["bioslife", "BIOS Life"],
    ["savantbio", "Savant Bio"],
    ["networkbio", "Network Bio"],
    ["generalproximity", "General Proximity"],
    ["dynotherapeutics", "Dyno Therapeutics"],
    ["heartflowinc", "Heartflow"],
    ["veranahealth", "Verana Health"]
  ];
  function record(board, item) {
    const title = String(item.title || "").trim(), loc = String(item.location?.name || "");
    if (!/^\d+$/.test(String(item.id)) || !title || item.internal_job_id === null ||
      Date.parse(item.application_deadline) <= Date.now() || excluded.test(title) ||
      !window.ConformerFeeds.usLocation(loc)) return null;
    let link;
    try { link=new URL(item.absolute_url); } catch { return null; }
    if (link.protocol!=="https:" || link.username || link.password ||
        !["job-boards.greenhouse.io","boards.greenhouse.io"].includes(link.host) ||
        link.pathname.replace(/\/$/,"")!=="/"+board.id+"/jobs/"+item.id) return null;
    const groups=Object.keys(families).filter(name=>families[name].test(" "+title));
    if (!groups.length) return null;
    return {id:board.id+"-"+item.id, requisition:board.id+"-"+(item.internal_job_id || item.id), company:board.company, title, location:loc, groups,
      senior:senior.test(title), band:"Check requirements",
      url:"https://job-boards.greenhouse.io/"+board.id+"/jobs/"+item.id};
  }
  function boards() {
    const pool=new Map(window.ConformerFeeds.sources.filter(s=>s.provider==="greenhouse").map(s=>[s.id,s]));
    for (const [id,company] of extraBoards) pool.set(id,{id,company});
    return [...pool.values()];
  }
  function extraIds(text) {
    const ids=new Set();
    for(const token of text.split(/[\s,]+/).filter(Boolean)) {
      const url=new URL(token);
      const match=url.pathname.match(/^\/([a-z0-9_-]+)\/?$/i);
      if(url.protocol!=="https:" || url.username || url.password ||
        !["job-boards.greenhouse.io","boards.greenhouse.io"].includes(url.host) || !match)
        throw Error("Enter a Greenhouse employer board URL, such as https://job-boards.greenhouse.io/profluent.");
      const id=match[1].toLowerCase();
      if (/prima[-_]?mente/.test(id)) continue;
      ids.add(id);
    }
    return [...ids];
  }
  let all=[], unavailable=[], loaded=false, loading=false;
  const el=id=>document.getElementById(id);
  function matches() {
    const group=el("relatedFamily").value, keyword=el("relatedTerm").value.trim().toLowerCase();
    const mode=el("relatedMode").value;
    const candidates=all.filter(j=>(!mode || window.ConformerFeeds.workMode(j)===mode) && (el("relatedSenior").checked||!j.senior) && (!group||j.groups.includes(group)) &&
      (!keyword || [j.title,j.company,j.location].join(" ").toLowerCase().includes(keyword)))
      .sort((a,b)=>Number(a.senior)-Number(b.senior)||a.company.localeCompare(b.company)||a.title.localeCompare(b.title));
    // Deduplicate after filtering so a city-specific search retains its own application URL.
    const unique=new Map();
    for(const job of candidates){
      const key=job.requisition+"|"+job.title;
      if(!unique.has(key))unique.set(key,job);
    }
    return [...unique.values()];
  }
  function show() {
    if (loading) return;
    const list=matches();
    el("relatedCount").textContent=list.length+" matching U.S. postings across "+new Set(list.map(j=>j.company)).size+" employers.";
    el("relatedErrors").textContent=unavailable.length?"Boards unavailable: "+unavailable.join(", ")+".":"";
    el("relatedReview").disabled=list.length===0;
    el("relatedReview").textContent="Review "+list.length+" matches";
  }
  async function refresh() {
    if(loading)return;
    let users;
    try { users=extraIds(el("relatedBoards").value); }
    catch { el("relatedErrors").textContent="Use a full Greenhouse employer board URL for each additional company."; return; }
    loading=true; el("relatedBoards").disabled=true; el("relatedReload").disabled=true; el("relatedReview").disabled=true;
    el("relatedCount").textContent="Reading public Greenhouse boards…";el("relatedErrors").textContent="";
    const queue=boards(), jobs=new Map(), failed=[];
    const known=new Set(queue.map(b=>b.id));
    for (const id of users) if(!known.has(id)) queue.push({id,company:id,additional:true});
    async function worker(){
      while(queue.length){
        const board=queue.shift();
        try{
          if(board.additional) {
            const about=await fetch("https://boards-api.greenhouse.io/v1/boards/"+board.id,
              {credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
            if(!about.ok)throw Error("unavailable");
            const info=await about.json();
            board.company=String(info.organization_name || info.name || board.id);
            if(/prima[\s_-]*mente/i.test(board.company))continue;
          }
          const response=await fetch("https://boards-api.greenhouse.io/v1/boards/"+board.id+"/jobs",
            {credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
          if(!response.ok)throw Error("unavailable");
          const data=await response.json();
          if(!Array.isArray(data.jobs)||(Number.isInteger(data.meta?.total)&&data.meta.total!==data.jobs.length))throw Error("incomplete");
          for(const item of data.jobs){
            const job=record(board,item);
            if(job)jobs.set(job.id,job);
          }
        }catch{failed.push(board.company);}
      }
    }
    try {
      await Promise.all(Array.from({length:4},worker));
      all=[...jobs.values()];unavailable=failed.sort();loaded=all.length>0;
    }finally{loading=false;el("relatedBoards").disabled=false;el("relatedReload").disabled=false;show();}
  }
  window.ConformerRelated={record,boards,extraIds};
  if(typeof document==="undefined")return;
  const dialog=el("relatedDialog");
  for(const name of Object.keys(families)) el("relatedFamily").add(new Option(name,name));
  el("findRelated").onclick=()=>{el("relatedMode").value=el("workMode").value;dialog.showModal();if(!loaded)refresh();else show();};
  el("relatedClose").onclick=()=>dialog.close();
  el("relatedReload").onclick=refresh;
  el("relatedBoards").oninput=()=>{
    loaded=false;all=[];unavailable=[];show();
    el("relatedCount").textContent="Refresh boards to search your updated sources.";
  };
  for(const id of ["relatedTerm","relatedFamily","relatedSenior","relatedMode"])el(id).addEventListener("input",show);
  el("relatedReview").onclick=()=>{
    const selected=matches();
    if(!selected.length)return;
    dialog.close();
    window.ConformerBatch.open(selected,(job,label,style)=>{
      const a=document.createElement("a");a.className=style;a.textContent=label;a.href=job.url+"#application-form";
      a.target="_blank";a.rel="noopener noreferrer";a.setAttribute("aria-label",label+" — "+job.title+" at "+job.company);
      return a;
    });
  };
})();
