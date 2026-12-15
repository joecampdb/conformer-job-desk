(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const bands = ["Prioritize", "Check requirements", "Stretch"];
  const picks = window.CONFORMER_PICKS;
  const feeds = window.ConformerFeeds;
  const tracks = window.ConformerTracks;
  const review = window.ConformerReview;
  const snapshots = window.ConformerSnapshots;
  const trackerKey = "conformer-application-tracker-v1";
  const feedKey = "conformer-employer-feeds-v1";
  const mobile = window.matchMedia("(max-width:700px)");
  const requestedView = new URLSearchParams(location.search).get("view");
  const startingView = ["ms","short","saved","applied","dismissed"].includes(requestedView) ? requestedView : "queue";
  let selected = "", view = startingView, refreshing = false, queues = [], visible = [];
  let expandedMobileRole = "";
  let lastNotice, storageWarning = false;
  const issues = new Map();

  function stored(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  let tracker = stored(trackerKey), cache = snapshots.merge(window.CONFORMER_SEED,stored(feedKey));
  const manualKey = "conformer-manual-status-v1";
  let manual = stored(manualKey);
  function persist(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { storageWarning = true; notice("Browser storage is unavailable. Changes will last only for this session."); }
  }
  function notice(message) {
    clearTimeout(lastNotice);
    $("notice").textContent = message;
    $("notice").hidden = false;
    lastNotice = setTimeout(() => { $("notice").hidden = true; }, 6500);
  }
  function day(value) {
    return new Date(value + "T12:00:00").toLocaleDateString(undefined, { month:"short", day:"numeric", year:"numeric" });
  }
  function dateKey() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth()+1).padStart(2,"0"), String(now.getDate()).padStart(2,"0")].join("-");
  }
  function external(value) {
    try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : ""; }
    catch { return ""; }
  }
  function el(tag, value, className) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    if (className) node.className = className;
    return node;
  }
  function button(label, style, action) {
    const node = el("button", label, style);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function link(label,url,style) {
    const node = el("a", label, style);
    node.href = external(url); node.target = "_blank"; node.rel = "noopener noreferrer";
    return node;
  }
  function jobKey(job) {
    if (job.source === "manual") return job.id;
    const path = new URL(job.listing || job.url).pathname.split("/").filter(Boolean);
    if (["apply","application"].includes(path[path.length-1])) path.pop();
    return path[path.length-1];
  }
  function collect() {
    const byId = new Map(), today = dateKey();
    review?.begin?.();
    function add(job,reviewed,retained = false) {
      if (!job?.id || !window.ConformerIndustry.includes(job) || !external(job.url) || byId.has(job.id)) return;
      const batch = cache[job.source], observed = Array.isArray(batch?.keys);
      const missing = observed && !batch.keys.includes(jobKey(job));
      const expired = job.deadline && today > job.deadline;
      const status = job.source === "manual" ? manual[job.id] : null;
      const closed = Boolean(missing || expired || retained || status?.state === "closed");
      const current = reviewed && batch?.items?.find(item => item.id === job.id);
      const pay = window.ConformerPay.preferPay(current?.pay, job.pay);
      const salaryFloor = window.ConformerPay.annualFloor(pay);
      const categories = tracks.forJob({ ...job, tracks:job.tracks ?? current?.tracks });
      const ranked = closed ? null : review?.rank(job);
      byId.set(job.id,{ ...job,...ranked, tracks:categories, pay, salaryFloor, reviewed, listingState:status?.state,
        closed,
        listed:observed && !missing ? batch.date : "", order:byId.size });
    }
    picks.forEach(job => add(job,true));
    for (const src of feeds.sources) {
      const batch = cache[src.id];
      if (Array.isArray(batch?.items)) batch.items.forEach(job => add(job,false));
    }
    for (const item of Object.values(tracker)) {
      if (item?.job && !byId.has(item.job.id)) add(item.job,false,true);
    }
    return Array.from(byId.values()).sort((a,b) => bands.indexOf(a.band) - bands.indexOf(b.band)
      || (a.personalRank ?? Infinity) - (b.personalRank ?? Infinity)
      || b.salaryFloor - a.salaryFloor
      || Number(b.reviewed) - Number(a.reviewed) || a.order - b.order);
  }
  function inView(job, list) {
    const item = tracker[job.id] || {};
    if (list === "applied" || list === "dismissed") return item.stage === list;
    if (item.stage === "applied" || item.stage === "dismissed") return false;
    if (list === "ms") return !job.closed && job.msShortlist === true;
    if (list === "short") return !job.closed && job.effort === "Short form";
    return list === "saved" ? item.saved : !job.closed;
  }
  function matching(list) {
    const query = $("search").value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const fit = $("fit").value, track = $("track").value;
    return queues.filter(job => {
      if (!inView(job,list) || (fit && job.band !== fit)) return false;
      if ($("workMode").value && window.ConformerFeeds.workMode(job) !== $("workMode").value) return false;
      if (track && !job.tracks.includes(track)) return false;
      const haystack = [job.company,job.title,job.location,job.discipline,job.why,job.requirement,...job.tracks.map(key=>tracks.labels[key])].join(" ").toLowerCase();
      return query.every(word => haystack.includes(word));
    });
  }
  function changeState(job, update) {
    // Read again before merging so other open tabs' recent actions are retained.
    const state = storageWarning ? tracker : stored(trackerKey);
    const clean = { ...job };
    for (const field of ["reviewed","closed","listed","order","personalRank","salaryFloor","listingState"]) delete clean[field];
    tracker = { ...state, [job.id]:{...state[job.id],...update,job:clean} };
    persist(trackerKey,tracker);
  }
  function badge(job) { return el("span",job.band,"band " + ["first","check","stretch"][bands.indexOf(job.band)]); }
  function openRecord(job) {
    selected = job.id;
    if (!tracker[job.id]?.opened) changeState(job,{opened:dateKey()});
    render();
  }
  function application(job,label,style) {
    const target = new URL(job.url);
    if (target.hostname === "job-boards.greenhouse.io") target.hash = "application-form";
    if (target.hostname === "jobs.ashbyhq.com" && !target.pathname.endsWith("/application")) {
      target.pathname = target.pathname.replace(/\/$/,"") + "/application";
    }
    const node = link(label,target.href,style);
    node.setAttribute("aria-label",label + " — " + job.title + " at " + job.company);
    node.addEventListener("click",() => setTimeout(() => openRecord(job),0));
    node.addEventListener("auxclick",event => { if (event.button === 1) setTimeout(() => openRecord(job),0); });
    return node;
  }
  function pickJob(job,focusDetail) {
    if (mobile.matches) expandedMobileRole = expandedMobileRole === job.id ? "" : job.id;
    selected = job.id; render();
    if (mobile.matches && !expandedMobileRole) {
      $("jobs").querySelector(".role.selected .role-pick")?.focus({preventScroll:true});
      return;
    }
    if (focusDetail) {
      const detail = $("detail");
      detail.tabIndex = -1;
      detail.focus({preventScroll:true});
      if (mobile.matches) detail.scrollIntoView({block:"nearest"});
    }
  }
  function role(job,index) {
    const row = el("article",null,"role" + (job.id === selected ? " selected" : ""));
    row.dataset.job = job.id;
    const order = el("span",String(index+1).padStart(2,"0"),"order");
    order.setAttribute("aria-label","Rank " + (index+1));
    const middle = el("div");
    const heading = el("h3");
    const title = button(job.title,"role-pick",() => pickJob(job,true));
    title.setAttribute("aria-controls","detail"); if (mobile.matches) title.setAttribute("aria-expanded",String(job.id === expandedMobileRole));
    else title.setAttribute("aria-pressed",String(job.id === selected));
    heading.append(title);
    const chips = el("div",null,"chips"), state = tracker[job.id] || {};
    chips.append(badge(job));
    if (job.effort === "Short form") chips.append(el("span","Short form","state"));
    if (job.closed) chips.append(el("span","Listing ended","state"));
    else if (job.listingState === "unconfirmed") chips.append(el("span","Recheck listing","state"));
    if (review && !review.hidePendingBadge && !job.personalRank) chips.append(el("span","Awaiting résumé review","state"));
    if (state.opened && !state.stage) chips.append(el("span","Opened","state"));
    if (state.saved && view === "queue") chips.append(el("span","Saved","state"));
    middle.append(el("div",job.company,"company"),heading,el("p",job.location,"location"));
    middle.append(chips);
    row.append(order,middle);
    const offer = el("div",null,"offer");
    offer.append(el("p", job.pay || "Pay not listed", job.pay ? "salary" : "salary undisclosed"));
    if (!job.closed && state.stage !== "applied") offer.append(application(job,"Apply","row-apply"));
    row.append(offer);
    return row;
  }
  function advance(job,stage) {
    const next = visible[visible.findIndex(item => item.id === job.id)+1];
    changeState(job,{stage,changed:dateKey()});
    selected = next?.id || "";
    render();
    notice(stage === "applied" ? (visible.length ? "Moved to Applied. Your next role is selected." : "Moved to Applied.") : stage === "dismissed" ? "Moved to Passed." : "Application status cleared.");
  }
  function renderDetail(job) {
    const detail = $("detail");
    detail.replaceChildren();
    if (!job) { detail.hidden = true; return; }
    detail.hidden = false;
    const state = tracker[job.id] || {};
    const head = el("div",null,"detail-head");
    head.append(el("div",job.company,"company"),el("h2",job.title),el("p",job.location,"location"));
    if (job.pay) head.append(el("p",job.pay,"salary"));
    const body = el("div",null,"detail-body"), fields = el("dl",null,"detail-fields");
    function field(name,value) { if (value) fields.append(el("dt",name),el("dd",value)); }
    if (!review?.details(job,field,fields)) {
      const audited = window.CONFORMER_AUDIT?.[job.id];
      field("The work",audited?.work || job.why);
      field("What they ask for",audited?.required || job.requirement);
      field("Preferred qualifications",audited?.preferred);
      field("Posting notes",audited?.limitation);
      field("Work sample to lead with",job.signal);
    }
    if (job.source === "manual" && manual[job.id]) field("Listing check",manual[job.id].note);
    field("Career tracks", job.tracks.map(key => tracks.labels[key]).join(" · "));
    field("Application effort",job.effortNote);
    const meta = el("div",null,"meta");
    meta.append(el("span",(job.reviewed ? "Requirements reviewed " : "Feed checked ") + day(job.checked)));
    if (job.reviewed && job.listed) meta.append(document.createTextNode(" · Listed " + day(job.listed)));
    if (job.deadline) meta.append(document.createTextNode(" · Closes " + day(job.deadline)));
    meta.append(document.createTextNode(" · "),link("Employer posting", job.listing || job.url));
    if (job.labProfile) meta.append(document.createTextNode(" · "),link("Lab profile",job.labProfile));
    const actions = el("div",null,"detail-actions");
    if (job.closed) actions.append(el("span","Listing ended","state"));
    else if (!state.stage) actions.append(application(job,state.opened ? "Reopen application" : "Open application","green"));
    if (!state.stage) {
      actions.append(button(state.saved ? "Unsave role" : "Save role","outline",()=>{
        changeState(job,{saved:!state.saved}); render();
      }));
    }
    const stages = el("div",null,"stage-actions");
    if (state.stage) {
      stages.append(el("span",(state.stage === "applied" ? "Applied" : "Passed") + (state.changed ? " " + day(state.changed) : ""),"meta"),
        button("Return to queue","text-button",()=>advance(job,null)));
    } else {
      stages.append(button("Mark applied & next","text-button",()=>advance(job,"applied")),
        button("Pass","text-button",()=>advance(job,"dismissed")));
    }
    body.append(fields,actions,meta,stages);
    detail.append(head,body);
  }
  function render() {
    queues = collect();
    document.querySelectorAll("[data-view]").forEach(node => {
      node.setAttribute("aria-pressed",String(node.dataset.view === view));
      node.querySelector("b").textContent = queues.filter(job => inView(job,node.dataset.view)).length;
    });
    const trackCounts = new Map();
    for (const job of queues.filter(job => inView(job, view))) {
      for (const key of job.tracks) trackCounts.set(key, (trackCounts.get(key) || 0) + 1);
    }
    for (const option of $("track").options) {
      if (option.value) option.textContent = tracks.labels[option.value] + " (" + (trackCounts.get(option.value) || 0) + ")";
    }
    visible = matching(view);
    if (!visible.some(job => job.id === selected)) selected = visible[0]?.id || "";
    if (expandedMobileRole !== selected) expandedMobileRole = "";
    const detail = $("detail"), list = $("jobs");
    document.querySelector(".desk-grid").append(detail);
    detail.classList.remove("mobile-detail");
    list.replaceChildren();
    const active = visible.find(job => job.id === selected);
    visible.forEach((job,i) => {
      list.append(role(job,i));
      if (job.id === selected && mobile.matches) { list.append(detail); detail.classList.add("mobile-detail"); }
    });
    if (!visible.length) {
      const msg = $("search").value || $("fit").value || $("track").value || $("workMode").value ? "No roles match this selection. Try another filter or search." :
        {queue:"Your queue is clear. Refresh listings or explore Sources.",ms:"No remaining MS shortlist openings. Check the full queue for more roles.",short:"No remaining roles with a verified short form.",saved:"Select Save role on an opening to keep it here.",applied:"After you submit an application, mark it applied to track it here.",dismissed:"Roles you pass on will appear here."}[view];
      list.append(el("p",msg,"empty"));
    }
    $("matchCount").textContent = visible.length + (visible.length === 1 ? " opening" : " openings");
    $("makeBatch").disabled = !["queue","ms","short","saved"].includes(view) || !visible.some(job => !job.closed);
    $("nextApply").disabled = !["queue","ms","short","saved"].includes(view) || !visible.some(job => !job.closed && !tracker[job.id]?.opened);
    renderDetail(mobile.matches && !expandedMobileRole ? null : active);
  }
  const additional = [
    ["AstraZeneca","Search US R&D and AI roles","https://careers.astrazeneca.com/search-jobs"],
    ["Takeda","Search US discovery and research roles","https://jobs.takeda.com/en/search-jobs"],
    ["D. E. Shaw Research","Current openings in molecular simulation and scientific data","https://www.deshawresearch.com/current-opportunities.html"],
    ["Radical Numerics","Biological AI and technical research openings","https://www.radicalnumerics.ai/join-us"]
  ];
  function sourceCard(name,status,label,url) {
    const card = el("article",null,"source-card");
    card.append(el("h3",name),el("p",status,"muted"),link(label,url)); return card;
  }
  function renderSources() {
    const nodes = feeds.sources.map(source => {
      const batch = cache[source.id], problem = issues.get(source.id);
      const date = batch ? "Last success " + day(batch.date) + " · " + batch.items.length + " feed matches." : "Ready to refresh.";
      return sourceCard(source.company,problem ? "Refresh unavailable. " + date : date,"Employer board",source.url);
    });
    $("feedList").replaceChildren(...nodes);
    $("searchLinks").replaceChildren(...additional.map(([name,note,url])=>sourceCard(name,note,"Open search",url)));
    $("sourceSummary").textContent = feeds.sources.length + " public employer feeds. Individually researched postings show their own review dates.";
  }
  async function refresh(announce = true) {
    if (refreshing) return;
    refreshing = true;
    for (const node of [$("refresh"),$("refreshSources")]) { node.disabled = true; node.textContent = "Refreshing…"; }
    const results = await Promise.allSettled(feeds.sources.map(async source => {
      const items = await feeds.refresh(source);
      if (!Array.isArray(items.listedKeys)) throw new Error("Incomplete job board");
      return { items:[...items],keys:items.listedKeys,date:dateKey(),at:Date.now() };
    }));
    if (!storageWarning) cache = snapshots.merge(cache,stored(feedKey));
    let succeeded = 0;
    results.forEach((result,index) => {
      const id = feeds.sources[index].id;
      if (result.status === "fulfilled") { cache[id] = result.value; issues.delete(id); succeeded++; }
      else issues.set(id,true);
    });
    if (succeeded) persist(feedKey,cache);
    refreshing = false;
    for (const node of [$("refresh"),$("refreshSources")]) { node.disabled = false; node.textContent = "Refresh listings"; }
    render(); renderSources();
    if (announce || succeeded !== results.length) {
      const info = succeeded === results.length ? "Employer feeds refreshed." : succeeded + " of " + results.length + " feeds refreshed. Previous listings are retained for unavailable boards.";
      notice(info);
    }
  }
  function page() {
    const requested = location.hash.slice(1);
    const pages = ["desk","sources","helper",...(review ? ["review"] : [])];
    const name = pages.includes(requested) ? requested : "desk";
    for (const id of pages) $(id).hidden = id !== name;
    $("hero").hidden = name !== "desk";
    document.querySelectorAll("[data-page]").forEach(node => {
      if (node.dataset.page === name) node.setAttribute("aria-current","page");
      else node.removeAttribute("aria-current");
    });
  }
  document.querySelectorAll("[data-view]").forEach(node=>node.addEventListener("click",()=>{
    view = node.dataset.view;
    const url = new URL(location.href);
    if (view === "queue") url.searchParams.delete("view");
    else url.searchParams.set("view", view);
    history.replaceState(null, "", url);
    selected = ""; render();
  }));
  document.addEventListener("conformer:confirmed",event=>{
    if (!Array.isArray(event.detail)) return;
    const current = new Map(collect().map(job=>[job.id,job]));
    let added = 0;
    for (const receipt of event.detail) {
      const job = current.get(receipt?.id);
      if (!job || tracker[job.id]?.stage === "applied") continue;
      const url = external(receipt.url);
      if (!url) continue;
      const expected = new URL(job.url), received = new URL(url);
      if (expected.hostname !== "job-boards.greenhouse.io" || expected.origin !== received.origin || expected.pathname !== received.pathname) continue;
      changeState(job,{stage:"applied",changed:dateKey()}); added++;
    }
    render();
    notice(added ? "Recorded " + added + " confirmed application" + (added===1?".":"s.") : "No new confirmed applications to record.");
  });
  for (const [key,label] of Object.entries(tracks.labels)) $("track").add(new Option(label,key));
  const initialTrack = new URLSearchParams(location.search).get("track");
  if (Object.hasOwn(tracks.labels, initialTrack)) $("track").value = initialTrack;
  $("track").addEventListener("change", () => {
    const url = new URL(location.href);
    if ($("track").value) url.searchParams.set("track", $("track").value);
    else url.searchParams.delete("track");
    history.replaceState(null, "", url);
    render();
  });
  $("workMode").addEventListener("change",render);
  $("search").addEventListener("input",render); $("fit").addEventListener("change",render);
  $("refresh").addEventListener("click",()=>refresh()); $("refreshSources").addEventListener("click",()=>refresh());
  $("makeBatch").addEventListener("click",()=>window.ConformerBatch.open(visible.filter(job=>!job.closed),application));
  $("nextApply").addEventListener("click",()=>{
    const next = visible.find(job=>!job.closed && !tracker[job.id]?.opened);
    if (next) application(next,"Apply").click();
  });
  $("rankInfo").addEventListener("click",()=>$("rankDialog").showModal());
  $("closeRank").addEventListener("click",()=>$("rankDialog").close());
  window.addEventListener("hashchange",page);
  window.addEventListener("storage",event=>{
    if (event.key === trackerKey) tracker = stored(trackerKey);
    if (event.key === feedKey) cache = snapshots.merge(cache,stored(feedKey));
    if (event.key === manualKey) manual = stored(manualKey);
    render(); renderSources();
  });
  mobile.addEventListener("change",render);
  async function checkSnapshots() {
    const url = new URL(document.querySelector('meta[name="conformer-snapshot"]')?.content || "data/boards.json",location.href);
    const results = await Promise.allSettled([snapshots.load(url),snapshots.loadManual(new URL("manual.json",url))]);
    if (results[0].status === "fulfilled") {
      cache = snapshots.merge(cache,results[0].value);
      persist(feedKey,cache);
    }
    if (results[1].status === "fulfilled") {
      for (const [id,value] of Object.entries(results[1].value)) {
        if (!manual[id] || value.at >= manual[id].at) manual[id] = value;
      }
      persist(manualKey,manual);
    }
    render(); renderSources();
    if (feeds.sources.some(source => Date.now() - (cache[source.id]?.at || 0) > 6*60*60*1000)) refresh(false);
  }
  review?.mount();
  page(); render(); renderSources(); checkSnapshots();
  setInterval(()=>{ if (!document.hidden) checkSnapshots(); },6*60*60*1000);
  document.addEventListener("visibilitychange",()=>{ if (!document.hidden) checkSnapshots(); });
})();
