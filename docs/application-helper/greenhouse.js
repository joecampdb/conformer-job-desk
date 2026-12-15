(() => {
  "use strict";
  const tidy = s => String(s || "").replace(/\s+/g," ").trim();
  const norm = s => tidy(s).normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  function sameJob(job) {
    return location.origin === "https://job-boards.greenhouse.io" && location.pathname.replace(/\/$/,"") === job.path;
  }
  function formFor(job) {
    if (!sameJob(job)) return null;
    if (!Array.from(document.querySelectorAll("h1")).some(h => norm(h.textContent) === norm(job.title))) return null;
    const forms = document.querySelectorAll("form#application-form");
    if (forms.length !== 1) return null;
    const target = new URL(forms[0].getAttribute("action") || location.href,location.href);
    return target.origin === location.origin && target.pathname.replace(/\/$/,"") === job.path ? forms[0] : null;
  }
  function visible(e) {
    if (!e || e.closest("[hidden],[inert],[aria-hidden=true]")) return false;
    const style=getComputedStyle(e), rect=e.getBoundingClientRect();
    return style.visibility !== "hidden" && style.display !== "none" && !!(rect.width && rect.height);
  }
  function label(e) {
    const referenced = (e.getAttribute("aria-labelledby") || "").split(/\s+/).map(k=>document.getElementById(k)?.textContent || "").join(" ");
    return tidy(e.getAttribute("aria-label") || referenced || e.labels?.[0]?.textContent || e.name || e.id || "Required question").replace(/\*+$/,"");
  }
  function customValue(e) {
    const root=e.closest(".select__control") || e.parentElement?.parentElement;
    return tidy(root?.querySelector('[class*="singleValue" i],[class*="single-value" i],[class*="multiValue" i]')?.textContent);
  }
  function fileName(e) {
    const group=e.closest(".file-upload,[role=group]") || e;
    const picked=group.querySelector("input[type=file]")?.files?.[0]?.name || e.files?.[0]?.name;
    if (picked) return picked;
    return tidy(group.querySelector('[class*="filename" i],[class*="file-name" i]')?.textContent);
  }
  function hasValue(e) {
    if (e.matches(".file-upload,input[type=file]")) return !!fileName(e) || !!e.querySelector("textarea")?.value.trim();
    if (e.matches('[role="combobox"]:not(select)')) return !!customValue(e);
    if (e.matches("select")) return e.selectedIndex >= 0 && !!e.value && !/^(choose|select)( an? option)?\W*$/i.test(e.selectedOptions[0]?.textContent.trim());
    if (e.matches("input[type=radio]")) return [...e.form.elements].some(x=>x.type==="radio" && x.name===e.name && x.checked);
    if (e.matches("input[type=checkbox]")) return e.checked;
    if (e.matches('[role="group"],[role="radiogroup"],fieldset')) {
      return !!e.querySelector(':checked,[aria-checked="true"]') || [...e.querySelectorAll("input,textarea,select")].some(x=>!["hidden","radio","checkbox"].includes(x.type) && hasValue(x));
    }
    return typeof e.value === "string" && !!e.value.trim();
  }
  function submitButton(form) {
    const buttons=[...form.querySelectorAll('button[type="submit"],input[type="submit"]')]
      .filter(e=>visible(e) && /^submit application$/i.test(tidy(e.textContent || e.value)));
    return buttons.length === 1 && !buttons[0].matches(":disabled,[aria-disabled=true]") ? buttons[0] : null;
  }
  async function fileDigest(file) {
    const bytes=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function inspect(job, profile, expectedFile, expectedDigest) {
    const form=formFor(job);
    if (!form) return {issue:"Open the exact employer listing and wait for its application form."};
    const wait=new Set();
    if ([...document.querySelectorAll('iframe[title*="challenge" i],iframe[title*="captcha" i],.g-recaptcha,.cf-turnstile,[role=dialog][aria-modal=true]')].some(visible)) {
      wait.add("Complete the employer’s verification or dialog on its own tab.");
    }
    if (/by (?:clicking|submitting)[\s\S]{0,120}\b(?:certify|attest|swear)\b/i.test(form.innerText)) wait.add("Review and submit the employer’s certification on its tab.");
    for (const e of form.querySelectorAll("[required],[aria-required=true]")) {
      if (e.disabled || e.type==="hidden" || !visible(e)) continue;
      if (!hasValue(e)) wait.add(label(e));
    }
    // Some employer-specific questions are marked only with an asterisk in their label.
    for (const l of form.querySelectorAll("label[for]")) {
      if (!visible(l) || !/\*\s*$/.test(l.textContent)) continue;
      const e=l.control;
      if (!e || (visible(e) && !e.disabled && !hasValue(e))) wait.add(tidy(l.textContent));
    }
    for (const e of form.elements) {
      if (e.willValidate && !e.validity.valid && visible(e)) wait.add(label(e));
    }
    for (const e of form.querySelectorAll("[aria-invalid=true],[role=alert],.helper-text--error,[id$='-error'][aria-live]")) {
      if (visible(e) && (e.matches("[aria-invalid=true]") || tidy(e.textContent))) {
        wait.add(e.matches("[aria-invalid=true]") ? label(e) : tidy(e.textContent));
      }
    }
    const applicant=["first_name","last_name","email"].map(k=>tidy(form.querySelector("#"+k)?.value));
    if (applicant.some(v=>!v)) wait.add("Applicant name and email");
    const keys=["firstName","lastName","email"];
    if (applicant.some((v,i)=>profile[keys[i]] && tidy(profile[keys[i]]).toLowerCase()!==v.toLowerCase())) wait.add("Applicant differs from your saved contact details.");
    const resumeGroup=form.querySelector('[aria-labelledby="upload-label-resume"],#resume');
    let name=resumeGroup && fileName(resumeGroup) || "";
    if (!name && expectedFile && resumeGroup && tidy(resumeGroup.innerText).includes(expectedFile)) name=expectedFile;
    if (name && resumeGroup?.hasAttribute("data-allow-s3") && !tidy(resumeGroup.innerText).includes(name)) {
      wait.add("Wait for the employer to accept and display your résumé attachment.");
    }
    if (expectedFile && name!==expectedFile) wait.add("Confirm the selected résumé is attached.");
    const attached = expectedDigest && form.querySelector("input[type=file]#resume")?.files?.[0];
    if (attached && (attached.size>10*1024*1024 || await fileDigest(attached) !== expectedDigest)) {
      wait.add("The attached PDF changed. Remove it and prepare this role again.");
    }
    if (!submitButton(form)) wait.add("Employer submit button unavailable.");
    if (form.querySelector('[aria-busy=true],progress')) wait.add("Employer is processing the form.");
    const answerState=[...form.querySelectorAll("input:not([type=hidden]),textarea,select,[role=combobox]")].map(e=>
      [e.id,e.name,e.type,e.type==="file" ? fileName(e) : e.value,e.checked,customValue(e)]);
    const bytes=new TextEncoder().encode(JSON.stringify([answerState,name,applicant]));
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const signature=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    return {issue:[...wait].join(" · "),applicant:applicant.join(" "),file:name || "No résumé attachment",signature};
  }
  async function prepare(job,profile,file) {
    const form=formFor(job);
    if (!form) return {issue:"Employer form is still loading or the role has changed."};
    const matches=globalThis.molecularJobsHelper.preview(profile);
    await globalThis.molecularJobsHelper.fill(matches.map(r=>r.id));
    let attachmentVerified = false;
    if (file) {
      const input=form.querySelector('input[type=file]#resume');
      const group=form.querySelector('[aria-labelledby="upload-label-resume"]');
      const existing=(group && fileName(group)) || input?.files?.[0]?.name;
      if (file.verifyAttachment && (existing || group?.querySelector("textarea")?.value)) {
        const attached = input?.files?.[0];
        if (attached && attached.name === file.name && attached.size <= 10*1024*1024) {
          attachmentVerified = (await fileDigest(attached)) === file.digest;
        }
        if (!attachmentVerified) return {issue:"Remove the existing résumé on the employer tab, then prepare this role again."};
      }
      if (input && !input.disabled && !existing && !input.files?.length && !group?.querySelector("textarea")?.value) {
        const blob=Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0)), dt=new DataTransfer();
        dt.items.add(new File([blob],file.name,{type:"application/pdf"}));
        input.files=dt.files;
        input.dispatchEvent(new Event("change",{bubbles:true}));
        attachmentVerified = true;
        await pause(450);
      }
    }
    if (file?.verifyAttachment && !attachmentVerified) return {issue:"The employer’s résumé upload is unavailable. Check its form."};
    return { ...await inspect(job,profile,file?.name || "",file?.digest), attachmentVerified };
  }
  async function send(job,profile,expectedFile,signature,expectedDigest) {
    const form=formFor(job);
    const fresh=await inspect(job,profile,expectedFile,expectedDigest);
    if (fresh.issue || !form || fresh.signature!==signature || formFor(job)!==form) return {clicked:false,issue:fresh.issue || "Answers changed. Recheck this form."};
    const button=submitButton(form);
    if (!button) return {clicked:false,issue:"Employer submit control changed."};
    // An unhydrated Greenhouse shell declares GET. Let its own handler submit and
    // prevent a native fallback from putting application answers in the URL.
    if (form.method==="get") {
      const guard=event=>{if(event.target===form && !event.defaultPrevented) event.preventDefault();};
      window.addEventListener("submit",guard,{once:true});
      setTimeout(()=>window.removeEventListener("submit",guard),0);
    }
    button.click();
    return {clicked:true};
  }
  function receipt(job) {
    if (location.origin!=="https://job-boards.greenhouse.io") return "";
    const path=location.pathname.replace(/\/$/,"");
    if (path!==job.path && path!==job.path+"/confirmation") return "";
    if (document.querySelector("form#application-form")) return "";
    const headings=[...document.querySelectorAll('main h1,main h2,main [role=status],main [role=alert]')].filter(visible);
    const found=headings.find(e=>/^(?:(?:your )?application (?:was |has been )?(?:submitted|received)(?: successfully)?|(?:thank you|thanks) for (?:applying(?: to .+)?|submitting your application))\s*[!.]?$/i.test(tidy(e.textContent)));
    return found ? tidy(found.textContent) : "";
  }
  globalThis.conformerGH={inspect,prepare,send,receipt};
})();
