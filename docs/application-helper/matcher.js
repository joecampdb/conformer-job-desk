(() => {
  "use strict";

  // Chrome injects this script into an isolated world for this document only.
  let records = [];
  const text = value => String(value || "").toLowerCase().replace(/[’']/g, "")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const normalizedLabel = value => text(value).replace(/(?:^|\s)(required|optional)(?:\s|$)/g, " ").trim();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  function visible(node) {
    if (!node?.isConnected || node.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
    const style = getComputedStyle(node);
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height || style.display === "none" || style.visibility !== "visible") return false;
    for (let parent = node; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).opacity === "0") return false;
    }
    return true;
  }

  function editable(node) {
    return visible(node) && !node.matches(':disabled,[readonly],[aria-disabled="true"],[aria-readonly="true"]');
  }

  function referencedText(node) {
    return (node.getAttribute("aria-labelledby") || "").split(/\s+/)
      .map(id => document.getElementById(id)?.textContent || "").join(" ").trim();
  }

  function labelText(label) {
    if (!label) return "";
    const copy = label.cloneNode(true);
    copy.querySelectorAll('input,select,textarea,button,svg,[aria-hidden="true"]').forEach(el => el.remove());
    return copy.textContent.trim();
  }

  function labelOf(node) {
    const label = node.labels?.[0] || node.closest("label");
    return (labelText(label) || referencedText(node) || node.getAttribute("aria-label") || "").trim();
  }

  function groupLabel(node) {
    const group = node.closest('fieldset,[role="radiogroup"],[role="group"]');
    if (!group) return "";
    return (group.querySelector(":scope > legend")?.textContent || referencedText(group) ||
      group.getAttribute("aria-label") || "").trim();
  }

  function contactField(node) {
    if (!node.matches('input:not([type]),input[type="text"],input[type="email"],input[type="tel"],input[type="url"]')) return null;
    const label = labelOf(node);
    if (/\b(reference|referee|emergency|supervisor|manager|recruiter|dependent|parent|guardian|spouse)\b/i.test(groupLabel(node))) return null;
    const labels = {
      "first name": "firstName", "given name": "firstName",
      "last name": "lastName", "family name": "lastName", surname: "lastName",
      email: "email", "email address": "email", phone: "phone", "phone number": "phone",
      "mobile number": "phone", "mobile phone": "phone", "mobile phone number": "phone",
      "linkedin": "linkedin", "linkedin url": "linkedin", "linkedin profile": "linkedin", "linkedin profile url": "linkedin",
      portfolio: "portfolio", "portfolio url": "portfolio", "portfolio website": "portfolio", "portfolio link": "portfolio"
    };
    const autofill = { "given-name": "firstName", "family-name": "lastName", email: "email", tel: "phone" };
    const key = label ? labels[normalizedLabel(label)] : autofill[node.autocomplete];
    return key ? { key, label: label || node.autocomplete } : null;
  }

  const protectedQuestion = /^(?:(?:us|u s) )?(?:protected veteran(?: status| self identification)?|are you a protected veteran|do you identify as a protected veteran|do you identify as one or more (?:of the )?(?:classifications|categories) of protected veterans(?: listed (?:above|below))?)$/;
  const personalQuestion = /^(?:are you a veteran|do you identify as a veteran)$/;
  const statusLabel = /^(?:voluntary )?(?:(?:us|u s|military) )?veteran(?:s)?(?: status| self identification)?$/;

  function questionKind(label) {
    const cleaned = normalizedLabel(label).replace(/^please (?:indicate|select) your /, "").replace(/^what is your /, "");
    if (protectedQuestion.test(cleaned)) return "protectedVeteran";
    if (personalQuestion.test(cleaned)) return "veteran";
    return statusLabel.test(cleaned) ? "generic" : null;
  }

  function explicitChoice(raw) {
    const words = text(raw);
    const choice = words.replace(/^(yes|no) /, "");
    const classify = (scope, value) => {
      const prefix = words.match(/^(yes|no) /)?.[1];
      return prefix && prefix !== value ? null : [scope, value];
    };
    if (/^(?:i am |im )?(?:not a|not a member of a) protected veteran$/.test(choice) ||
        /^(?:i am )?not (?:a member of )?(?:any of )?(?:the )?(?:protected veteran (?:categories|classifications)|(?:categories|classifications) of protected veterans)(?: listed (?:above|below))?$/.test(choice)) return classify("protectedVeteran", "no");
    if (/^(?:i am |im )?a protected veteran$/.test(choice) ||
        /^(?:i (?:identify|identify myself) as )?one or more of the (?:classifications|categories) of (?:a )?protected veterans?(?: listed (?:above|below))?$/.test(choice)) return classify("protectedVeteran", "yes");
    if (/^(?:i am |im )?not a veteran$|^non veteran$/.test(choice)) return classify("veteran", "no");
    if (/^(?:i am |im )?a veteran$|^veteran$/.test(choice)) return classify("veteran", "yes");
    return null;
  }

  function matchesFor(options, kind, answers) {
    const scopes = new Set(options.map(o => explicitChoice(o.label)?.[0]).filter(Boolean));
    const scope = kind === "generic" ? (scopes.size === 1 ? [...scopes][0] : null) : kind;
    return options.filter(option => {
      const choice = explicitChoice(option.label);
      if (choice) return (kind === "generic" || choice[0] === kind) && answers[choice[0]] === choice[1];
      const value = text(option.label);
      if (/^(?:yes|no)$/.test(value)) return Boolean(scope && answers[scope] === value);
      if (/^(?:i )?(?:decline to (?:answer|self identify|identify)|(?:do not|dont) (?:wish|want) to (?:answer|disclose|identify|self identify)|prefer not to (?:say|answer|disclose))$/.test(value)) {
        return scope && answers[scope] === "decline";
      }
      return false;
    });
  }

  function vacant(value) {
    return !text(value) || /^(?:(?:please )?(?:select|choose)(?: (?:one|an? option|an? answer|a value|a response))?|make a selection|no selection)$/.test(text(value));
  }

  function customHost(combo) {
    // React Select uses the parent of its value container for visible placeholders/selections.
    return combo.parentElement?.parentElement || combo;
  }

  function customEmpty(combo) {
    if (combo.matches('button:not([type="button"])') || (combo.value || "").trim()) return false;
    if (combo.tagName === "BUTTON" || !combo.matches("input")) return vacant(combo.textContent);
    const host = customHost(combo);
    if (host.querySelector('[class*="singleValue" i],[class*="single-value" i]')) return false;
    const placeholder = Array.from(host.querySelectorAll('[class*="placeholder" i]')).find(visible);
    return Boolean(placeholder && vacant(placeholder.textContent));
  }

  function customLabel(combo) {
    const direct = labelOf(combo);
    if (questionKind(direct)) return direct;
    // Some accessible comboboxes include a placeholder in aria-labelledby.
    const parts = (combo.getAttribute("aria-labelledby") || "").split(/\s+/)
      .map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean);
    return parts.find(part => questionKind(part)) || direct;
  }

  function customPreview(kind, answers) {
    const scopes = kind === "generic" ? ["veteran", "protectedVeteran"] : [kind];
    const descriptions = { veteran: "Veteran", protectedVeteran: "Protected veteran" };
    const choices = { yes: "yes", no: "no", decline: "decline to answer" };
    const values = scopes.filter(scope => choices[answers[scope]])
      .map(scope => descriptions[scope] + " · " + choices[answers[scope]]);
    return values.length ? values.join(" / ") + " (if offered)" : "";
  }

  function selectOptions(select) {
    return Array.from(select.options).filter(o => !o.disabled && !o.closest("optgroup:disabled") && !o.hidden)
      .map(node => ({ node, label: node.label || node.textContent }));
  }

  function emptySelect(select) {
    return !select.multiple && (select.selectedIndex < 0 || vacant(select.options[select.selectedIndex]?.label));
  }

  function radiosFor(node) {
    // HTML radio names are scoped to their form, or the document when there is no form.
    if (!node.name) return [];
    return Array.from(document.querySelectorAll('input[type="radio"]')).filter(r => r.name === node.name && r.form === node.form);
  }

  function inspect(node, answers) {
    if (!editable(node)) return null;
    if (node.matches('[role="combobox"]:not(select),button[aria-haspopup="listbox"]')) {
      if (!customEmpty(node)) return null;
      const label = customLabel(node);
      const kind = questionKind(label);
      if (!kind) return null;
      const answer = customPreview(kind, answers);
      return answer ? { type: "custom", node, kind, label, answer } : null;
    }
    if (node.tagName === "SELECT" || node.type === "radio") {
      const select = node.tagName === "SELECT";
      const label = select ? labelOf(node) : groupLabel(node);
      const kind = questionKind(label);
      if (!kind) return null;
      let options;
      if (select) {
        if (!emptySelect(node)) return null;
        options = selectOptions(node);
      } else {
        const group = radiosFor(node);
        if (group.some(r => r.checked) || node !== group.find(editable)) return null;
        options = group.filter(editable).map(r => ({ node: r, label: labelOf(r) }));
      }
      const matches = matchesFor(options, kind, answers);
      if (matches.length !== 1) return null;
      return { type: select ? "select" : "radio", node, kind, label, answer: matches[0].label, option: matches[0].node };
    }
    const contact = contactField(node);
    if (!contact || node.value.trim() || !answers[contact.key]) return null;
    return { type: "text", node, label: contact.label, answer: answers[contact.key] };
  }

  function pressComboKey(combo, key) {
    // Some accessible widgets update their expanded state on key release.
    for (const event of ["keydown", "keyup"]) {
      combo.dispatchEvent(new KeyboardEvent(event, { key, code: key, bubbles: true, cancelable: true }));
    }
  }

  function showOptions(combo) {
    if (combo.getAttribute("aria-expanded") === "true") return;
    if (combo.matches('button[type="button"]')) combo.click();
    else {
      combo.focus();
      pressComboKey(combo, "ArrowDown");
    }
  }

  function listFor(combo) {
    const ids = [combo.getAttribute("aria-controls"), combo.getAttribute("aria-owns")].filter(Boolean).join(" ").split(/\s+/);
    const lists = [...new Set(ids.map(id => document.getElementById(id)).filter(n => n?.matches('[role="listbox"]') && visible(n)))];
    return lists.length === 1 ? lists[0] : null;
  }

  async function chooseCustom(record, answers) {
    const combo = record.node;
    const alreadyOpen = combo.getAttribute("aria-expanded") === "true";
    showOptions(combo);
    for (let i = 0; i < 12; i++) {
      const list = listFor(combo);
      const options = list ? Array.from(list.querySelectorAll('[role="option"]'))
        .filter(n => editable(n) && !n.closest('a,button:not([type="button"])') && !n.querySelector('a,button,input'))
        .map(node => ({ node, label: node.textContent.trim() })) : [];
      if (options.length) {
        const matches = matchesFor(options, record.kind, answers);
        if (matches.length === 1) {
          matches[0].node.click();
          await pause(75);
          const selected = [combo.value, combo.textContent, ...Array.from(customHost(combo).querySelectorAll('[class*="singleValue" i],[class*="single-value" i]'), n => n.textContent)];
          return selected.some(value => text(value) === text(matches[0].label)) ? "filled" : "review";
        }
        break;
      }
      await pause(60);
    }
    if (!alreadyOpen && combo.getAttribute("aria-expanded") === "true") {
      pressComboKey(combo, "Escape");
      if (combo.matches('button[type="button"]') && combo.getAttribute("aria-expanded") === "true") combo.click();
    }
    return "skipped";
  }

  function preview(answers) {
    const selectors = 'input,select,[role="combobox"],button[aria-haspopup="listbox"]';
    records = [];
    for (const node of document.querySelectorAll(selectors)) {
      const record = inspect(node, answers);
      if (record) records.push({ ...record, answers });
    }
    return records.map(({ label, answer }, id) => ({ id, label, answer }));
  }

  async function fill(ids) {
    const counts = { filled: 0, review: 0, skipped: 0 };
    for (const id of new Set(ids)) {
      const old = records[id];
      const row = old && inspect(old.node, old.answers);
      if (!row || row.answer !== old.answer || row.label !== old.label || row.type !== old.type) { counts.skipped++; continue; }
      if (row.type === "custom") { counts[await chooseCustom(row, old.answers)]++; continue; }
      if (row.type === "radio") {
        row.option.click();
        counts[row.option.checked ? "filled" : "review"]++;
        continue;
      }
      const select = row.type === "select";
      const proto = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const property = select ? "selectedIndex" : "value";
      const value = select ? row.option.index : row.answer;
      Object.getOwnPropertyDescriptor(proto, property).set.call(row.node, value);
      for (const event of ["input", "change"]) row.node.dispatchEvent(new Event(event, { bubbles: true }));
      counts[row.node[property] === value ? "filled" : "review"]++;
    }
    records = [];
    return counts;
  }

  globalThis.molecularJobsHelper = { preview, fill };
})();
