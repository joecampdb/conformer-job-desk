(() => {
  "use strict";
  const tiers = ["Prioritize","Check requirements","Stretch"];
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function open(jobs,application) {
    const previous = document.getElementById("batchDialog");
    if (previous) previous.remove();
    const dialog = el("dialog"); dialog.id = "batchDialog";
    const heading = el("h2","Your application batch"); heading.id = "batchHeading";
    dialog.setAttribute("aria-labelledby","batchHeading");
    const close = el("button","×","dialog-close"); close.setAttribute("aria-label","Close batch"); close.onclick = ()=>dialog.close();
    const choices = el("div",null,"batch-tiers");
    const list = el("div",null,"batch-list"), summary = el("p",null,"muted");
    const rows = [], switches = new Map();
    const copy = el("button","Copy selected links","outline");
    function update() {
      const selected = rows.filter(row=>row.box.checked);
      for (const [tier,node] of switches) {
        const pool = rows.filter(row=>row.job.band === tier);
        node.checked = pool.length > 0 && pool.every(row=>row.box.checked);
        node.indeterminate = !node.checked && pool.some(row=>row.box.checked);
      }
      const supported = selected.filter(row=>new URL(row.url).hostname === "job-boards.greenhouse.io").length;
      summary.textContent = selected.length + " selected · " + supported + " Greenhouse forms to check · " + (selected.length-supported) + " on other employer portals";
      copy.disabled = !selected.length;
    }
    for (const tier of tiers) {
      const label = el("label"), box = el("input"); box.type = "checkbox";
      const matches = jobs.filter(job=>job.band === tier);
      box.disabled = !matches.length;
      box.onchange = ()=>{ for(const row of rows) if(row.job.band === tier) row.box.checked = box.checked; update(); };
      label.append(box,document.createTextNode(tier+" ("+matches.length+")")); choices.append(label); switches.set(tier,box);
    }
    for (const job of jobs) {
      const row = el("div",null,"batch-row"), label = el("label"), box = el("input");
      const target = application(job,"Employer form","row-apply");
      box.type = "checkbox"; box.checked = tiers.indexOf(job.band) < 2; box.onchange = update;
      Object.assign(box.dataset,{batchId:job.id,company:job.company,title:job.title,url:target.href});
      const words = el("span"); words.append(el("strong",job.title),el("small",[job.company, job.location, job.band].filter(Boolean).join(" · ")));
      label.append(box,words); row.append(label,target); list.append(row);
      rows.push({box,job,url:target.href});
    }
    copy.onclick = async ()=>{
      const links = rows.filter(r=>r.box.checked).map(r=>r.job.company+" — "+r.job.title+"\n"+r.url).join("\n\n");
      try { await navigator.clipboard.writeText(links); copy.textContent="Links copied"; }
      catch { const text = el("textarea"); text.readOnly = true; text.value = links; dialog.append(text); text.select(); }
    };
    const help = el("a","Set up the Chrome / Edge helper"); help.href="#helper"; help.onclick=()=>dialog.close();
    const intro = el("p","The first two tiers are preselected. With this list open, click the Conformer extension and choose Use selected batch. In shared-PDF mode, one click can fill and submit eligible checked forms.");
    dialog.append(close,heading,intro,choices,summary,list,copy,document.createTextNode("  "),help);
    document.body.append(dialog); update(); dialog.showModal();
  }
  window.ConformerBatch = {open};
})();
