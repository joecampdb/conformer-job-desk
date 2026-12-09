import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setImmediate as nextTurn } from "node:timers/promises";

const code = await readFile(new URL("../docs/application-helper/batch.js", import.meta.url), "utf8");

async function review(ids) {
  const controls = new Map(), calls = [], session = {};
  function element() {
    return { files:[], children:[], append(...items) { this.children.push(...items); },
      replaceChildren() { this.children=[]; }, setAttribute() {} };
  }
  function control(id) {
    if (!controls.has(id)) controls.set(id, element());
    return controls.get(id);
  }
  control("pdfMode").value="shared";
  const jobs=ids.map((n)=>({id:"company-"+n,company:"Company",title:"Opening "+n,url:"https://job-boards.greenhouse.io/company/jobs/"+n}));
  session["batch/test"]={ jobs };
  let issuedTab=0;
  const store={
    async get(key) { return {[key]:structuredClone(session[key])}; },
    async set(value) { Object.assign(session,structuredClone(value)); }
  };
  const chrome={ storage:{ session:store,local:{get:async()=>({})} }, permissions:{request:async()=>true},
    tabs:{create:async()=>({id:++issuedTab}),get:async id=>({id,status:"complete"})},
    scripting:{executeScript:async options=>{
      if (options.files) return [{documentId:"d"+options.target.tabId}];
      const [action,[job,,file]]=options.args;
      assert.ok(["prepare","inspect"].includes(action),"This test never submits applications");
      calls.push({action,job:job.id,file:file?.name || file || "",bytes:file?.base64});
      return [{result:{signature:"checked",applicant:"Candidate",file:file?.name || file || "",issue:"",attachmentVerified:!!file}}];
    }}
  };
  class Reader { async readAsDataURL(file) {
    this.result="data:application/pdf;base64,"+Buffer.from(await file.arrayBuffer()).toString("base64"); this.onload();
  } }
  const ctx=vm.createContext({URL,chrome,crypto:webcrypto,document:{getElementById:control,createElement:element},location:{hash:"#test"},FileReader:Reader,setTimeout});
  vm.runInContext(code,ctx); await nextTurn();
  return {control,calls,ctx,session,select(mode,files) {
    control("pdfMode").value=mode;control("pdfMode").onchange();
    const input=control(mode==="tailored"?"rolePdfs":"resume");input.files=files;input.onchange();
  }};
}
const pdf=(name, content="sample") => new File(["%PDF-1.7\n"+content+"\n%%EOF\n"],name,{type:"application/pdf"});

test("role files match exact IDs regardless of order; invalid rows never open or reuse another file", async () => {
  const batch=await review([1,2,3,4,5,6,7,8]);
  const huge=pdf("company-5.pdf");
  Object.defineProperty(huge,"size",{value:11*1024*1024});
  batch.select("tailored",[pdf("company-3.pdf","three"),pdf("company-1.pdf","one"),pdf("company-4.pdf","a"),pdf("company-4.pdf","b"),
    huge,new File(["wrong payload"],"company-6.pdf"),pdf("company-8x.pdf"),pdf("Company-8.pdf"),new File(["%PDF-1.5 truncated"],"company-7.pdf")]);
  await batch.control("prepare").onclick();
  assert.deepEqual(batch.calls.map(c=>[c.job,c.file]),[["company-1","company-1.pdf"],["company-3","company-3.pdf"]]);
  assert.match(Buffer.from(batch.calls[0].bytes,"base64").toString(),/one/);
  assert.match(Buffer.from(batch.calls[1].bytes,"base64").toString(),/three/);
  const messages=vm.runInContext("rows.map(r=>r.report?.issue)",batch.ctx);
  assert.match(messages[1],/Missing/);assert.match(messages[3],/Duplicate/);assert.match(messages[4],/10 MB/);
  assert.match(messages[5],/PDF/);assert.match(messages[6],/PDF/);assert.match(messages[7],/Missing/);
  assert.equal(batch.control("send").textContent,"Apply to 2 ready forms");
  assert.doesNotMatch(JSON.stringify(batch.session),/base64|JVBER/);
});
test("selection changes invalidate ready rows; recheck cannot bind earlier attachments or skip empty tailored selection", async () => {
  const batch=await review([1,2]);
  batch.select("shared",[pdf("shared.pdf")]);
  await batch.control("prepare").onclick();
  assert.deepEqual(batch.calls.map(c=>c.file),["shared.pdf","shared.pdf"]);
  batch.select("tailored",[]);
  assert.equal(batch.control("send").disabled,true);
  await batch.control("recheck").onclick();
  assert.equal(batch.calls.length,2);
  await batch.control("prepare").onclick();
  assert.equal(batch.calls.length,2);
  batch.select("tailored",[pdf("company-2.pdf")]);
  await batch.control("prepare").onclick();
  assert.deepEqual(batch.calls.at(-1).file,"company-2.pdf");
  assert.equal(batch.control("send").textContent,"Apply to 1 ready form");
  batch.control("rolePdfs").onchange();
  assert.equal(batch.control("send").disabled,true);
  await batch.control("recheck").onclick();
  assert.equal(batch.calls.length,3);
  batch.select("shared",[pdf("revised.pdf")]);await batch.control("prepare").onclick();
  assert.deepEqual(batch.calls.slice(-2).map(c=>c.file),["revised.pdf","revised.pdf"]);
});
test("original shared mode still permits manually attaching a résumé on the employer form", async () => {
  const batch=await review([1]);
  await batch.control("prepare").onclick();
  assert.deepEqual(batch.calls.map(c=>[c.action,c.file]),[["prepare",""]]);
  await batch.control("recheck").onclick();
  assert.equal(batch.calls.at(-1).action,"inspect");
});
