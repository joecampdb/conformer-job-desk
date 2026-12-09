(() => {
  "use strict";
  const key = "conformer-local-evidence-v1";
  const degrees = ["Unspecified", "Bachelor’s", "Master’s", "Doctorate"];
  const empty = { resume:"", work:"", degree:0 };

  function readProfile() {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "null");
      if (!raw || typeof raw.resume !== "string" || typeof raw.work !== "string") return empty;
      return {resume:raw.resume.slice(0,50000), work:raw.work.slice(0,18000),
        degree:Number.isInteger(raw.degree) && degrees[raw.degree] ? raw.degree : 0};
    } catch { return empty; }
  }
  const profile = readProfile();
  const active = Boolean((profile.resume + profile.work).trim());
  const reviewed = new Map();
  let gapsPanel, renderPending = false;

  // Match groups are named after recognizable skills. Scientific themes influence priority,
  // while only terms in a qualification field count toward a missing requirement.
  const themes = [
    ["Molecular dynamics", /\bmolecular dynamics\b|\batomistic\b|\bforce[- ]fields?\b|\bGROMACS\b|\bOpenMM\b|\bLAMMPS\b|\bMD\b/i],
    ["Docking and structure-based discovery", /\bdocking\b|\bDiffDock\b|\bvirtual screen\w*|\bstructure.based (?:drug )?design\b|\bligand.binding\b|\bprotein.ligand\b/i],
    ["Protein structure", /\bprotein (?:structure|conformation|interface)s?\b|\bstructural bio(?:logy|informatics)\b|\bstructure prediction\b|\bco.fold\w*|\bAlphaFold\w*/i],
    ["Protein or peptide design", /\b(?:protein|antibody|peptide|biologic) (?:design|engineer\w*|optim\w*|therapeutics?)\b|\bRFdiffusion\b|\b(?:Protein|Ligand|Cyclic)MPNN\b/i],
    ["Peptide chemistry", /\bpeptide (?:chemistry|synthesis|cyclization|modification)s?\b|\bpeptidomimetics?\b/i],
    ["Generative modeling", /\bgenerative\b|\bdiffusion models?\b|\bflow matching\b|\bautoregressive\b|\bRFdiffusion\b/i],
    ["Discovery informatics", /\bdiscovery informatics\b|\bmolecular registration\b|\b(?:SAR|bioassay) (?:data(?:bases?)?|knowledge graph)\b/i],
    ["Cheminformatics", /\bcheminformatics\b|\bcomputational chem\w*|\bRDKit\b|\bchemical (?:data|descriptors?)\b|\bSMILES\b/i],
    ["Omics analysis", /\bmulti.omics\b|\bomics\b|\bepigen\w*|\bgenom\w*|\btranscriptom\w*|\bRNA.seq\b|\bmethylation\b|\bsingle.cell\b/i]
  ];
  const methods = [
    ["Molecular visualization",/\bPyMOL\b|\bChimeraX?\b|\bmolecular visuali[sz]ation\b|\bstructure visuali[sz]ation\b/i],
    ["Model evaluation",/\bevaluat(?:ion|ions|ing|ed)\b|\bbenchmark\w*|\berror analysis\b|\bleakage\b|\bcross.validation\b/i],
    ["Measured molecular properties",/\bproperty.prediction\b|\b(?:chemical|biological|molecular|measured) propert(?:y|ies)\b|\bbinding affinity\b/i],
    ["Experimental collaboration",/\bwet.lab\b|\bdesign.test.learn\b|\bdesign.experiment\b|\bassay\w*|\bexperimental (?:feedback|validat\w*|collabora\w*)\b/i],
    ["Python",/\bpython\b/i],["R",/\bR(?:Studio|script|lang)?\b/],["SQL",/\b(?:SQL|postgres(?:ql)?|sqlite)\b/i],
    ["Linux",/\blinux\b|\bWSL2?\b/i],["ML frameworks",/\bpytorch\b|\btensorflow\b|\bJAX\b|\bML framework\w*/i],
    ["GPU optimization",/\bGPU optim\w*|\bGPU profil\w*|\bCUDA (?:kernels?|optim\w*)/i],
    ["Distributed computing",/\bdistributed (?:comput\w*|systems?|training|inference)\b|\bmulti.GPU\b/i],
    ["APIs and services",/\bAPIs?\b|\bRESTful\b|\bweb services?\b|\bmicroservices?\b/i],
    ["Automated testing",/\bautomated test\w*|\bunit test\w*|\btest automation\b|\bpytest\b|\bregression test\w*/i],
    ["Continuous integration",/\bCI(?:\s*\/\s*CD)?\b|\bcontinuous integration\b|\bGitHub Actions\b/i],
    ["Scientific software support",/\b(?:software|technical|customer) support\b|\bsupport(?:ing|ed) (?:software users|customers)\b/i],
    ["Scientific demos and training",/\b(?:product|software|customer) (?:demo\w*|training)\b|\btrained (?:scientists|users)\b|\bpre[- ]sales\b/i],
    ["Data pipelines",/\bETL\b|\bdata pipelines?\b|\bdata ingestion\b/i],
    ["Scientific data curation",/\bdata (?:curation|provenance|quality)\b|\bmetadata\b|\bcurat(?:ed|ing) (?:a )?(?:data|structures?)\b/i],
    ["Production software",/\bproduction(?:.quality|.scale|.grade)? (?:software|code|systems?|service\w*|ML|deploy\w*)\b|\bproduction software\b|\bdeployed (?:an? )?(?:API|service|model)\b/i],
    ["Large-model training",/\bpre.training\b|\bpretrained\b|\btrain(?:ing|ed) (?:of )?large models?\b|\blarge.model (?:training|experience)\b/i],
    ["LLM engineering",/\bLLMs?\b|\blarge language models?\b|\bagent orchestration\b|\bmodel alignment\b/i],
    ["Representation learning",/\brepresentation learning\b|\bself.supervised\b|\bcontrastive learning\b|\bmultimodal\b/i]
  ];
  const all = [...themes, ...methods];
  function hits(text, groups = all) {
    return groups.filter(([,re]) => re.test(text)).map(([label])=>label);
  }
  function urlOf(text) {
    const match = text.match(/https:\/\/[^\s<>"']+/i);
    if (!match) return null;
    try {
      const url = new URL(match[0].replace(/[),.;]+$/,""));
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }
  function sample(text) {
    const description = text.replace(/https?:\/\/\S+/gi,"").trim();
    return {description,url:urlOf(text),tags:hits(description)};
  }
  // An explicitly negative sentence is evidence to discuss, not a positive match.
  function affirmative(text) {
    return text.split(/[\n.!?;]+/).filter(s=>!/(?:\b(?:no|without|never|unfamiliar with|lacking|haven.t|have not|do not|don.t|not yet)\b)/i.test(s)).join("\n");
  }
  const samples = profile.work.split(/\r?\n/).filter(x=>x.trim()).map(sample)
    .map(s=>({...s,tags:hits(affirmative(s.description))}));
  const evidence = new Set([...hits(affirmative(profile.resume.replace(/https?:\/\/\S+/gi,""))),...samples.flatMap(s=>s.tags)]);
  function safeguards(required) {
    const text = required.toLowerCase();
    const noDegree = /no (?:specific |particular |hard )?(?:degree|numerical degree)|no .*degree (?:gate|threshold|required)|degree \(level unspecified\)/.test(text);
    const levels = [[1,/\bbachelor|\bbs\b|\bbsc\b/],[2,/\bmaster|\bms\b|\bmsc\b/],[3,/\bph\.?d\b|\bdoctorate\b/]];
    const minimum = noDegree ? 0 : levels.find(([,regex])=>regex.test(text))?.[0] || 0;
    const unclearDegree = minimum > profile.degree || (!noDegree && /\brelated degree\b/.test(text) && !profile.degree);
    const years = /(?:\b\d+\+?|\bone|\btwo|\bthree|\bfour|\bfive|\bsix)\s*(?:[–-]\s*\d+)?\s*(?:or more\s*)?(?:post[- ]?phd\s*)?years?\b/i.test(text);
    const researchRecord = /\bpeer.reviewed\b|\bresearch record\b|\b(?:mid|senior)[- ]to[- ]senior\b|\bpostdoctoral\b/.test(text);
    const notes = [];
    if (unclearDegree) notes.push("Check the listed degree or equivalent-experience route against your credentials.");
    if (years) notes.push("Confirm the requested years and type of experience from your dated work history.");
    if (researchRecord) notes.push("Check the employer’s research-record, publication or seniority criteria.");
    return notes;
  }
  function evaluate(job) {
    const audit = window.CONFORMER_AUDIT?.[job.id];
    const required = audit?.required || job.requirement || "";
    const work = audit?.work || job.why || "";
    const requiredTags = hits(required);
    const subject = hits([job.title,job.discipline,work].join(" "),themes);
    const allRoleTerms = new Set([...requiredTags,...hits(audit?.preferred || ""),...hits(work),...subject]);
    const matching = requiredTags.filter(t=>evidence.has(t)), science = subject.filter(t=>evidence.has(t));
    const gaps = requiredTags.filter(t=>!evidence.has(t));
    let best = null, bestScore = 0;
    for (const s of samples) {
      const score = s.tags.reduce((v,t)=>v+(requiredTags.includes(t)?3:allRoleTerms.has(t)?1:0),0);
      if (score>bestScore) {best=s;bestScore=score;}
    }
    const notes = safeguards(required);
    // Priority is an action order among plausible openings. Keep existing stretch flags
    // and use a requirements check for incomplete public data or hard conditions.
    const enough = Boolean(audit && best && science.length && !notes.length &&
      (requiredTags.length ? matching.length === requiredTags.length : job.band === "Prioritize"));
    const band = job.band === "Stretch" ? "Stretch" : enough ? "Prioritize" : "Check requirements";
    const score = Math.min(matching.length,5)*4 + Math.min(science.length,3)*4 +
      Math.min(bestScore,7) - Math.min(gaps.length,6) - notes.length*2;
    return {required,work,requiredTags,subject,matching,science,gaps,best,notes,band,score,audit};
  }
  function queueGaps() {
    if (gapsPanel && !renderPending) {
      renderPending=true;
      queueMicrotask(()=>{renderPending=false; renderGaps();});
    }
  }
  function rank(job) {
    if (!active) return null;
    const old=reviewed.get(job.id);
    const stamp=[job.title,job.requirement,job.why,job.band].join("\n");
    let result=old?.result;
    if (!old || old.stamp !== stamp) {
      result=evaluate(job);
      reviewed.set(job.id,{job,result,stamp});
      queueGaps();
    }
    return {band:result.band, personalRank:100-result.score};
  }
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if (text) node.textContent=text;
    if (cls) node.className=cls;
    return node;
  };
  function anchor(label, url) {
    const a=el("a",label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;
  }
  function details(job,field,fields) {
    if (!active) return false;
    const result=reviewed.get(job.id)?.result;
    if (!result) return false;
    field("Scientific focus", result.work || job.discipline);
    field("Scientific overlap in your text",result.science.join(", ") || "No matching topic found in your text.");
    field("Required skills mentioned",result.matching.join(", ") || "No recognized requirement term found in your text.");
    if (result.best) {
      field("Work sample to lead with",result.best.description);
      if(result.best.url) fields.append(anchor("Open your work sample",result.best.url));
    } else field("Work sample", "Add a project with a result relevant to this role.");
    field("Required skills to substantiate",result.gaps.join(", ") || "Read the full qualifications to check requirements outside the matching vocabulary.");
    if(result.notes.length) field("Eligibility to check",result.notes.join(" "));
    field("Employer requirements",result.required);
    if(result.audit?.preferred) field("Employer preferences",result.audit.preferred);
    if(result.audit?.limitation) field("Posting notes",result.audit.limitation);
    return true;
  }
  function renderGaps() {
    if (!gapsPanel || !active) return;
    gapsPanel.replaceChildren(el("h2","Missing evidence by employer demand"));
    const ranked=new Map();
    for (const {job,result} of reviewed.values()) {
      if (!result.audit) continue;
      for (const skill of result.gaps) {
        if (!ranked.has(skill)) ranked.set(skill,{skill,jobs:[],weight:0});
        const item=ranked.get(skill); item.jobs.push(job);
        item.weight+= (job.band==="Stretch" ? 1 : 2) + (result.science.length ? 2 : 0);
      }
    }
    const items=[...ranked.values()].sort((a,b)=>b.weight-a.weight || b.jobs.length-a.jobs.length || a.skill.localeCompare(b.skill)).slice(0,12);
    gapsPanel.append(el("p","These terms appear in reviewed employer requirements and were absent from your pasted evidence. Roles with a science match and an accessible general fit weigh more. Expand a term to see its postings.","muted"));
    if(!items.length) {gapsPanel.append(el("p","No unmatched terms found in the reviewed postings loaded so far."));return;}
    const list=el("ol",null,"gap-list");
    for (const item of items) {
      const li=el("li"); const d=el("details"), summary=el("summary",item.skill+" · "+item.jobs.length+" posting"+(item.jobs.length===1?"":"s"));
      const links=el("ul");for(const job of item.jobs) {
        const address=urlOf(String(job.listing || job.url || "")); if(!address)continue;
        const linkRow=el("li");linkRow.append(anchor(job.company+" · "+job.title,address));
        links.append(linkRow);
      }
      d.append(summary,links);li.append(d);list.append(li);
    }
    gapsPanel.append(list);
  }
  function mount() {
    const page=el("section",null,"wrap sub");page.id="review";page.hidden=true;
    const nav=el("a","My fit");nav.href="#review";nav.dataset.page="review";
    document.querySelector("nav").insertBefore(nav,document.querySelector('nav [data-page="sources"]'));
    page.append(el("h1","My fit"),el("p","Compare your work with the employer’s scientific focus and required skills. Your text stays in this browser. Roles use the general ranking until you save evidence.","lede"));
    const form=el("form",null,"helper-card"); form.style.maxWidth="850px";
    function textarea(labelName, hint, value, max, lines) {
      const label=el("label"),heading=el("strong",labelName), help=el("span",hint,"muted");
      const input=el("textarea");input.name=labelName;input.setAttribute("aria-label",labelName);input.rows=lines;input.maxLength=max;input.value=value;
      Object.assign(input.style,{width:"100%",font:"inherit",padding:".55rem",resize:"vertical",margin:".3rem 0 .8rem"});
      label.append(heading,el("br"),help,input);form.append(label);return input;
    }
    const resume=textarea("Résumé evidence","Paste skills and research experience. Contact details are unnecessary.",profile.resume,50000,5);
    const work=textarea("Work samples","One project per line. Include what you built, how you evaluated it and an optional HTTPS link.",profile.work,18000,4);
    const degreeLabel=el("label"),degree=el("select");degree.setAttribute("aria-label","Relevant completed degree");
    degreeLabel.append(el("strong","Relevant completed degree"),el("br"),el("span","Optional. Enter only a completed degree relevant to these roles.","muted"),el("br"));
    degrees.forEach((value,index)=>{ const opt=el("option",value);opt.value=String(index);degree.append(opt); });
    degree.value=String(profile.degree);degreeLabel.append(degree);form.append(degreeLabel);
    const save=el("button","Save and rank","green");save.type="submit";
    const clear=el("button","Clear saved profile","outline");clear.type="button";clear.disabled=!active && !profile.degree;
    const actions=el("div",null,"detail-actions");actions.append(save,clear);
    const message=el("p","","muted");message.setAttribute("role","status");form.append(actions,message);
    function reloadDesk() {
      history.replaceState(null,"",location.pathname+location.search+"#desk");
      location.reload();
    }
    clear.onclick=()=>{
      try {localStorage.removeItem(key);reloadDesk();}
      catch {message.textContent="Browser storage could not be cleared. Check the site’s storage settings.";}
    };
    form.onsubmit=event=>{
      event.preventDefault();
      const next={resume:resume.value.trim(),work:work.value.trim(),degree:Number(degree.value)};
      if(!next.resume && !next.work){message.textContent="Paste résumé evidence or one work sample to compare.";return;}
      try {localStorage.setItem(key,JSON.stringify(next));reloadDesk();}
      catch {message.textContent="This browser could not save your profile. Enable local site storage to use the comparison.";}
    };
    page.append(form);
    if(active) {
      const intro=document.querySelector(".intro p");if(intro)intro.textContent="Ranked using the scientific topics and requirements mentioned in your saved evidence. Open a role to see the employer’s wording and your closest work sample.";
      gapsPanel=el("section");page.append(gapsPanel);renderGaps();
    }
    const rankText=document.querySelector("#rankDialog p");
    if(rankText) rankText.textContent=active ? "My fit matches terms in your saved résumé and work samples to public employer requirements. Scientific overlap, matching required skills and project evidence affect order. A keyword match alone cannot verify qualifications, years of experience or eligibility." : "The general board prioritizes degree access, relevant work and experience requirements. Open My fit to compare the postings with your own résumé and projects on this device.";
    document.querySelector("main").append(page);
  }
  function begin() {
    reviewed.clear();
    if(active) queueGaps();
  }
  window.ConformerReview={rank,details,mount,begin,hidePendingBadge:true};
})();
