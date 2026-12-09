(() => {
  "use strict";
  const labels = Object.freeze({
    "discovery-informatics": "Discovery informatics",
    cadd: "Computer-aided drug design",
    "ai-drug-discovery": "AI for drug discovery",
    "applications-science": "Applications Scientist / GTM"
  });
  const applications = /\b(?:applications? (?:scientist|engineer|specialist)|scientific solutions? (?:scientist|engineer|consultant)|solutions? (?:scientist|engineer|consultant))\b/i;
  const customers = /\b(?:customers?|clients?|demos?|demonstrat(?:e|ing|ions?)|pre[- ]?sales|technical sales|user training)\b/i;
  const design = /\b(?:CADD|SBDD|computer[- ]aided drug (?:design|discovery)|structure[- ]based (?:drug )?design|ligand[- ]based (?:drug )?design|virtual (?:ligand )?screening|molecular docking|docking|binding free energ(?:y|ies)|free energy perturbation|protein[-– /]ligand (?:binding|modeling|modelling|interactions?))\b/i;
  const molecularWork = /\b(?:drug discovery|drug design|small[- ]molecules?|design medicines|molecular engineering|molecular (?:model(?:l?ing|s)?|simulation|design|discovery|dynamics)|computational (?:medicinal )?chemis(?:t|try)|cheminformatics|chemoinformatics|protein design|protein structure prediction|antibod(?:y|ies)|therapeutic discovery)\b/i;
  const applicationsDomain = /\b(?:molecular (?:model(?:l?ing)?|simulations?|design)|computational (?:chemistry|drug discovery|structural biology)|cheminformatics|discovery informatics|drug discovery (?:platform|software)|protein (?:design|structure prediction) software)\b/i;
  const machineLearning = /\b(?:AI|ML|AI4DD|machine learning|deep learning|generative|diffusion models?|foundation models?|geometric deep learning)\b/i;
  const informatics = /\b(?:discovery informatics|cheminformatics|chemoinformatics|chemical informatics|compound (?:registration|informatics|databases?)|chemical (?:registration|databases?))\b/i;

  // Limit classification to role duties and qualifications. An employer's mission appears on unrelated postings too.
  function roleText(description) {
    let companySection = false;
    const result = [];
    for (const line of description.split("\n")) {
      const heading = line.trim().replace(/:$/, "");
      if (/^(?:about (?:us|the company|our company|our team|[A-Z][\w .&-]{1,40})|who we are|our mission|company overview|why [\w .&-]{1,35})$/i.test(heading) &&
          !/^about (?:the|this|your) (?:role|position|job|opportunity)$/i.test(heading)) companySection = true;
      if (/^(?:about (?:the|this|your) (?:role|position|job|opportunity)|responsibilities|(?:key|primary) responsibilities|qualifications|(?:required|preferred) qualifications|what you(?:'|’)ll do|what you will do(?: in this role)?|what we(?:'|’)re looking for|what you'll bring|who you are|about you|what you will contribute|what you['’]ll be doing|what you should have|what you should bring|who will love this job|the role|requirements|job summary|position summary|your impact|your role)$/i.test(heading)) companySection = false;
      if (/^(?:about (?:the|this) (?:role|position)|(?:key )?responsibilities)\b/i.test(heading)) companySection = false;
      if (!companySection && !/^(?:our (?:company|mission|platform)|we (?:are a|are the|were founded|build the|are building)|at [^,]{1,45}, we (?:are|build|develop))/i.test(heading)) result.push(line);
    }
    return result.join("\n");
  }

  function forJob(job) {
    if (Array.isArray(job.tracks)) return Object.keys(labels).filter(id => job.tracks.includes(id));
    const title = job.title || "";
    const work = [title, job.work || job.why || job.discipline, job.requirement].filter(Boolean).join("\n");
    const hasDesign = design.test(work) || /\b(?:computational (?:medicinal )?chemist|force field scientist)\b/i.test(title);
    const hasMolecules = hasDesign || molecularWork.test(work);
    const tags = [];
    if (informatics.test(work) || (/\b(?:scientific software|scientific computing|scientific products|informatics|scientific data|data associate)\b/i.test(title) && hasMolecules)) tags.push("discovery-informatics");
    if (hasDesign) tags.push("cadd");
    if (machineLearning.test(work) && hasMolecules) tags.push("ai-drug-discovery");
    if (applications.test(title) && customers.test(work) && (hasDesign || applicationsDomain.test(work))) tags.push("applications-science");
    return tags;
  }
  window.ConformerTracks = Object.freeze({ labels, forJob, roleText });
})();
