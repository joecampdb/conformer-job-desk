(() => {
  "use strict";

  const boards = [
    ["owkin", "Owkin", "ashby"],
    ["agency", "Meridial", "greenhouse"],
    ["prolificacademicltd", "Prolific", "greenhouse"],
    ["schrdinger", "Schrödinger", "greenhouse"],
    ["billiontoone", "BillionToOne", "greenhouse"],
    ["profluent", "Profluent", "greenhouse"],
    ["quotient", "Quotient Therapeutics", "greenhouse"],
    ["noetik", "Noetik", "greenhouse"],
    ["natera", "Natera", "greenhouse"],
    ["ginkgobioworks", "Ginkgo Bioworks Inc.", "greenhouse"],
    ["manifoldbio", "Manifold Bio", "greenhouse"],
    ["xairatherapeutics", "Xaira Therapeutics", "greenhouse"],
    ["lilasciences", "Lila Sciences", "greenhouse"],
    ["radical-numerics", "Radical Numerics", "ashby"],
    ["chaidiscovery", "Chai Discovery", "ashby"],
    ["genesis-molecular-ai", "Genesis Molecular AI", "ashby"],
    ["axiombio", "Axiom", "ashby"]
  ];
  const sources = boards.map(([id, company, provider]) => Object.freeze({
    id, company, provider,
    url: provider === "ashby" ? "https://jobs.ashbyhq.com/" + id : "https://job-boards.greenhouse.io/" + id
  }));

  const science = [
    ["Protein design", /\b(?:protein|antibody|peptide) (?:design|engineering|model(?:l?ing|s)?|structure(?:s| prediction)?)\b|\bstructur(?:al bioinformatics|e prediction)\b/i],
    ["Molecular modeling", /\b(?:molecular (?:dynamics|simulations?|model(?:l?ing|s)?|design|interactions?)|force fields?|atomistic (?:simulation|model)|docking|virtual screening|biophysics|free energy perturbation)\b/i],
    ["Computational chemistry", /\b(?:computational chemistry|computational chemist|cheminformatics|chemoinformatics|structure[- ]based (?:drug )?design)\b/i],
    ["Computational biology", /\b(?:computational biolog(?:y|ist)|bioinformatics|biomedical (?:AI|data)|drug discovery|BioML|biological (?:data|models?|sequences?))\b/i]
  ];
  const workSamples = {
    "Protein design": "Link a protein structure or design benchmark, explain your contribution, and show how you evaluated it.",
    "Molecular modeling": "Link a modeling project and explain the experimental measurement or baseline you used to check it.",
    "Computational chemistry": "Show an example where your calculation changed which compounds you would prioritize.",
    "Computational biology": "Show a reproducible analysis and one quality check that changed your interpretation."
  };
  const relevantTitle = /\b(?:computational (?:chem(?:ist|istry)|biolog(?:ist|y)|protein|scientist)|molecular (?:model(?:l?ing|er)?|simulations?|dynamics|design)|biophysic(?:s|ist)|bioinformatic(?:s|ian)|force field|protein (?:design|model(?:l?ing)?|structure prediction)|cheminformatics|structure[- ]based design|scientific machine learning|scientific software|scientific products|BioML|AI (?:Bio|in Residence)|(?:AI|ML|machine learning|research) (?:research )?(?:scientist|engineer)|research data (?:engineer|scientist)|data associate|computational associate)\b/i;
  const trackTitle = /\b(?:applications? (?:scientist|engineer|specialist)|solutions? (?:scientist|engineer|consultant)|(?:discovery|scientific|chemical) informatics|chemoinformatic(?:s|ian)|CADD|SBDD|computational medicinal chemist|scientific computing)\b/i;
  const commercialTitle = /\b(?:sales representative|sales development|account (?:executive|manager)|business development)\b/i;
  const unsuitableTitle = /\b(?:senior|sr\.?|principal|lead|director|head|vp|vice president|manager|postdoc(?:toral)?|intern(?:ship)?|co[- ]?op|talent community|materials|condensed matter|soft matter|assay development|lab automation|platform operations|security|biosecurity|safety|infrastructure|performance optimization|scientific literature)\b|\bstaff (?:engineer|scientist)\b/i;

  // Location names without country codes are common on public US job boards.
  // Require positive US evidence even for remote jobs. A bare "Cambridge" is ambiguous.
  const usPlace = /\b(?:United States|USA|U\.S\.(?:A\.)?|US|New York|Boston|San Francisco|South San Francisco|Bay Area|San Diego|Seattle|Portland,? (?:OR|Oregon)|Cambridge,? (?:MA|Massachusetts)|Somerville,? MA|Philadelphia|Pittsburgh|New Jersey|Massachusetts|California|North Carolina)\b/i;
  const usRegion = /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)(?:\s|[,;/]|$)/;
  function usLocation(location, country) {
    return /^(?:US|USA|United States(?: of America)?)$/i.test(country || "") ||
      usPlace.test(location) || usRegion.test(location);
  }

  function readable(html) {
    // Parse entities and structural breaks as text, without creating DOM elements or loading embedded resources.
    const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", ndash: "–", mdash: "—" };
    const decode = value => value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, name) => {
      if (name[0] !== "#") return entities[name.toLowerCase()] ?? match;
      const number = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : "";
    });
    return decode(decode(html))
      .replace(/<\s*(?:br\b[^>]*|\/?(?:p|li|div|h[1-6]|ul|ol|tr)\b[^>]*)>/gi, "\n")
      .replace(/<[^>]*>/g, "").replace(/[\t\u00a0 ]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  }

  const degree = /\b(?:Ph\.?\s?D|doctorate|doctoral degree|master(?:[’']?s| of)|bachelor(?:[’']?s| of)|[MB]\.?\s?S\b|degree in)\b/i;
  const mastersOrBachelors = /\b(?:master(?:[’']?s| of)|bachelor(?:[’']?s| of)|[MB]\.?\s?S\b)\b/i;
  const evidence = /\b(?:[1-9]\d?\+?\s*(?:(?:to|[-–])\s*\d+\s*)?(?:years?|yrs?)|publications?|production (?:code|software)|distributed (?:training|computing))\b/i;
  function qualifications(description) {
    const lines = description.split("\n").map(line => line.replace(/^[-•* ]+/, "").trim());
    const start = lines.findIndex(line => /^(?:required qualifications|qualifications|what you should have|who should apply|about you|what you(?:’|')ll (?:bring|need)|what you bring|requirements|your background|what we(?:’|')re looking for)\b/i.test(line));
    const section = start < 0 ? lines : lines.slice(start + (lines[start].length < 55 ? 1 : 0));
    const end = section.findIndex(line => /^(?:preferred|we(?:'|’)d (?:prefer|love)|we(?:'|’)d also like|nice to have|bonus points|benefits|compensation|pay and perks)\b/i.test(line));
    const required = end < 0 ? section : section.slice(0, end);
    const degreeLine = required.find(line => degree.test(line) && !/equal opportunity|internship|benefits|regardless of/i.test(line));
    const experienceLine = required.find(line => evidence.test(line) && !/founded|established|combined experience|over the last|raised|funding|we have|since /i.test(line));
    const specific = start >= 0 && required.find(line => /\b(?:experience|proficien(?:t|cy)|demonstrated|expertise)\b/i.test(line) && line.length > 25);
    const excerpt = degreeLine || experienceLine || specific || "";
    const words = excerpt.split(/\s+/);
    const first = degreeLine && words.length > 21 ? Math.max(0, words.findIndex(word => degree.test(word)) - 4) : 0;
    const short = (first ? "…" : "") + words.slice(first, first + 21).join(" ") + (words.length > first + 21 ? "…" : "");
    const degreeEvidence = required.filter(line => degree.test(line)).join(" ");
    const advanced = /\b(?:Ph\.?\s?D|doctorate|doctoral degree)\b/i.test(degreeLine || "") &&
      !mastersOrBachelors.test(degreeEvidence) && !/\b(?:prefer(?:red)?|a plus|helpful)\b/i.test(degreeLine || "");
    const experienced = /\b(?:[4-9]|[1-9]\d)\+?\s*(?:years?|yrs?)\b/i.test(experienceLine || "");
    return {
      band: advanced || experienced ? "Stretch" : "Check requirements",
      requirement: short || "Review the employer’s listed qualifications and experience requirements."
    };
  }

  function localDate(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function makeRecord(source, job, now, key) {
    const ashby = source.provider === "ashby";
    const title = job.title.trim();
    const support = source.id === "owkin" && /customer support engineer/i.test(title);
    const trainer = source.id === "agency" && /^(?:biology|chemistry|science|biophysics|bioinformatics|computational chemistry) specialist\s*[-–]\s*freelance ai trainer/i.test(title);
    if (unsuitableTitle.test(title) || commercialTitle.test(title) ||
        (!support && !trainer && !relevantTitle.test(title) && !trackTitle.test(title))) return null;
    let location = (ashby ? job.location : job.location?.name) || "";
    if (ashby && !usLocation(location, job.address?.postalAddress?.addressCountry)) {
      const alternative = (job.secondaryLocations || []).find(entry => usLocation(entry.location || "", entry.address?.postalAddress?.addressCountry));
      if (!alternative) return null;
      location = alternative.location;
    } else if (!ashby && !usLocation(location, "")) {
      const office = (job.offices || []).find(entry => usLocation(entry.location || "", ""));
      if (!office || (location && !/remote|multiple|various|united states/i.test(location))) return null;
      location = [location, office.location].filter(Boolean).join(" · ");
    }
    if (!location) return null;
    const description = (ashby ? job.descriptionPlain || "" : readable(job.content || "")).replace(/\r\n?/g, "\n");
    const work = window.ConformerTracks.roleText(description);
    const tracks = window.ConformerTracks.forJob({ title, work });
    if (trackTitle.test(title)) {
      const applicationRole = /\b(?:applications?|solutions?) (?:scientist|engineer|consultant|specialist)\b/i.test(title);
      if (!tracks.length || (applicationRole && !tracks.includes("applications-science"))) return null;
    }
    const scientificText = trackTitle.test(title) ? work : description;
    const topic = science.find(([, pattern]) => pattern.test(title)) || science.find(([, pattern]) => pattern.test(scientificText));
    if (trainer && /workplace type:\s*remote/i.test(description)) location += " · Remote";
    if (!topic && !tracks.length && !trainer && !support) return null;
    const discipline = trainer ? "Freelance BioML" : support ? "Biopharma software" : topic ? topic[0] : window.ConformerTracks.labels[tracks[0]];
    const match = topic && (title.match(topic[1]) || scientificText.match(topic[1]));
    const pay = window.ConformerPay.fromPosting(job, description, source.provider);
    const checked = localDate(now);
    const date = ashby ? job.publishedAt : job.updated_at;
    const stamp = date ? new Date(date) : null;
    const publishedOrUpdated = stamp && Number.isFinite(stamp.getTime())
      ? " Employer " + (ashby ? "published" : "updated") + " " + localDate(stamp) + "." : "";
    return {
      id: source.id + "-" + key, source: source.id, company: source.company, title, location,
      ...(ashby && (job.workplaceType || job.isRemote === true) ? {workplaceType:job.workplaceType || "Remote"} : {}),
      url: source.url + (ashby ? "/" : "/jobs/") + key,
      discipline, tracks, ...qualifications(description),
      signal: tracks.includes("applications-science")
        ? "Show a molecular modeling workflow you could demonstrate to a customer, and explain how you would validate its output."
        : workSamples[discipline] || "Show a reproducible discovery workflow and the research decision it supports.",
      why: (match ? "The employer’s posting mentions " + match[0].toLowerCase() : "The role fits " + discipline.toLowerCase()) + "." + publishedOrUpdated,
      ...(pay ? { pay } : {}), checked
    };
  }

  async function refresh(input) {
    const source = sources.find(candidate => candidate.id === (typeof input === "string" ? input : input?.id));
    if (!source) throw new Error("Unknown job board.");
    const ashby = source.provider === "ashby";
    const endpoint = ashby ? "https://api.ashbyhq.com/posting-api/job-board/" + source.id + "?includeCompensation=true"
      : "https://boards-api.greenhouse.io/v1/boards/" + source.id + "/jobs?content=true";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch(endpoint, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal });
      if (!response.ok) throw new Error(source.company + " returned HTTP " + response.status + ".");
      const data = await response.json();
      if (!Array.isArray(data?.jobs) || (!ashby && Number.isInteger(data.meta?.total) && data.jobs.length !== data.meta.total)) {
        throw new Error(source.company + " returned an incomplete job list.");
      }
      const result = [];
      result.listedKeys = [];
      const now = new Date();
      for (const job of data.jobs) {
        const key = String(job?.id || "");
        const validId = ashby ? /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(key) : /^[1-9]\d*$/.test(key);
        if (!validId || typeof job.title !== "string" || !job.title.trim()) throw new Error(source.company + " returned an invalid job record.");
        if (ashby && job.isListed === false) continue;
        if (!ashby && (job.internal_job_id === null || Date.parse(job.application_deadline) <= now.getTime())) continue;
        result.listedKeys.push(key);
        const record = makeRecord(source, job, now, key);
        if (record) result.push(record);
      }
      return result;
    } finally {
      clearTimeout(timer);
    }
  }
  function workMode(job) {
    const mode = String(job.workplaceType || "").toLowerCase();
    if (mode === "remote") return "remote";
    if (["hybrid", "onsite", "on-site"].includes(mode)) return "local";
    const label = [job.location,job.title].join(" ");
    if (/\b(?:hybrid|on[- ]?site|in[- ]office|in[- ]person|non[- ]?remote|no remote|not remote)\b/i.test(label)) return "local";
    if (/\b(?:remote|work from home|telecommut(?:e|ing))\b/i.test(label)) return "remote";
    return "unknown";
  }
  window.ConformerFeeds = Object.freeze({ sources: Object.freeze(sources), refresh, usLocation, workMode });
})();
