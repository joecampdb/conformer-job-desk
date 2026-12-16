import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setImmediate as nextTurn } from "node:timers/promises";

const code = await readFile(new URL("../docs/application-helper/batch.js", import.meta.url), "utf8");

async function review(ids, simulated=null) {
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
  const openTabs=new Map(),closedTabs=[];
  const store={
    async get(key) { return {[key]:structuredClone(session[key])}; },
    async set(value) { Object.assign(session,structuredClone(value)); }
  };
  const saved={answers:simulated?.answers || {}};
  const local={
    async get(key) {return {[key]:structuredClone(saved[key])};},
    async set(entries) {Object.assign(saved,structuredClone(entries));},
    async remove(key) {delete saved[key];}
  };
  const chrome={ storage:{session:store,local}, permissions:{request:async()=>simulated?.allowed!==false},
    tabs:{
      async create({url}) {const id=++issuedTab;openTabs.set(id,{id,url,status:"complete",active:id===simulated?.activeTab});return {id};},
      async get(id) {if(!openTabs.has(id))throw Error("Tab closed");return openTabs.get(id);},
      async remove(id) {openTabs.delete(id);closedTabs.push(id);}
    },
    scripting:{executeScript:async options=>{
      if (options.files) return [{documentId:"d"+options.target.tabId}];
      const [action,[job,,file]]=options.args;
      // All injected browser calls are intercepted in this VM; no actual form or network request exists.
      if (simulated) {
        calls.push({action,job:job.id,file:file?.name || file || "",verified:file?.verifyAttachment});
        if (action==="send") return [{result:simulated.changed===job.id ? {clicked:false,issue:"Answers changed."} : {clicked:true}}];
        if (action==="receipt") return [{result:simulated.unknown===job.id ? "" : "Application received"}];
        assert.equal(action,"prepare");
        return [{result:{signature:"s",file:file?.name,issue:simulated.blocked===job.id ? "Required question" : "",
          attachmentVerified:simulated.unverified!==job.id && !!file}}];
      }
      assert.ok(["prepare","inspect"].includes(action),"The review path must not send");
      calls.push({action,job:job.id,file:file?.name || file || "",bytes:file?.base64});
      return [{result:{signature:"checked",applicant:"Candidate",file:file?.name || file || "",issue:"",attachmentVerified:!!file}}];
    }}
  };
  class Reader { async readAsDataURL(file) {
    this.result="data:application/pdf;base64,"+Buffer.from(await file.arrayBuffer()).toString("base64"); this.onload();
  } }
  const ctx=vm.createContext({URL,chrome,crypto:webcrypto,document:{getElementById:control,createElement:element},location:{hash:"#test"},navigator:{locks:{request:async(key,fn)=>fn()}},FileReader:Reader,setTimeout:(fn)=>setImmediate(fn)});
  vm.runInContext(code,ctx); await nextTurn();
  return {control,calls,ctx,session,saved,closedTabs,select(mode,files) {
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

const answers={firstName:"Demo",lastName:"Person",email:"demo@example.invalid"};

test("one shared-file click verifies the attachment, sends ready checked forms and holds uncertain receipts", async()=>{
  const batch=await review([1,2,3,4,5,6,7],{
    answers, blocked:"company-2", unknown:"company-3", changed:"company-4", unverified:"company-5", activeTab:6
  });
  batch.select("shared",[pdf("one.pdf")]);
  vm.runInContext("rows[5].selected=false",batch.ctx);
  await batch.control("fillSend").onclick();
  const sent=()=>batch.calls.filter(c=>c.action==="send").map(c=>c.job);
  assert.deepEqual(sent(),["company-1","company-3","company-4","company-7"]);
  assert.ok(batch.calls.filter(c=>c.action==="prepare").every(c=>c.file==="one.pdf"&&c.verified));
  assert.equal(batch.saved["gh-receipt//company/jobs/1"].state,"confirmed");
  assert.equal(batch.saved["gh-receipt//company/jobs/3"].state,"attempted");
  assert.equal(batch.saved["gh-receipt//company/jobs/4"],undefined);
  assert.match(batch.control("status").textContent,/2 confirmed · 3 need review · 1 awaiting confirmation/);
  assert.deepEqual(batch.closedTabs,[1],"The newly confirmed background tab closes; active and unresolved tabs stay open.");
  const previous=batch.calls.length;
  await batch.control("fillSend").onclick();
  assert.ok(batch.calls.slice(previous).every(c=>!["company-1","company-3","company-6","company-7"].includes(c.job)));
  assert.doesNotMatch(JSON.stringify([batch.saved,batch.session]),/JVBER|base64/);
});

test("one-click action requires shared PDF, permission and saved applicant identity",async()=>{
  for(const [args,file,mode] of [
    [{answers},null,"shared"], [{answers},pdf("bad.pdf"),"tailored"], [{},pdf("one.pdf"),"shared"],
    [{answers,allowed:false},pdf("one.pdf"),"shared"], [{answers},new File(["%PDF-1.7 truncated"],"bad.pdf"),"shared"]
  ]){
    const batch=await review([1],args);batch.select(mode,file?[file]:[]);
    await batch.control("fillSend").onclick();
    assert.deepEqual(batch.calls,[]);
  }
});

test("a single fill/send click handles 240 shared-PDF mock forms and releases confirmed background tabs",async()=>{
  const ids=Array.from({length:240},(_,index)=>index+1);
  const batch=await review(ids,{answers});
  batch.select("shared",[pdf("single-resume.pdf")]);
  assert.equal(batch.control("fillSend").textContent,"Fill and submit 240 selected forms");
  await batch.control("fillSend").onclick();
  const receipts=Object.entries(batch.saved).filter(([key,v])=>key.startsWith("gh-receipt/")&&v.state==="confirmed");
  assert.equal(receipts.length,240);
  assert.deepEqual(batch.calls.filter(c=>c.action==="send").map(c=>c.job),ids.map(i=>"company-"+i));
  assert.equal(batch.control("status").textContent,"240 confirmed · 0 need review · 0 awaiting confirmation.");
  assert.equal(batch.closedTabs.length,240);
  assert.deepEqual(batch.session["batch/test"].tabs,{});
  const count=batch.calls.length;
  await batch.control("fillSend").onclick();
  assert.equal(batch.calls.length,count);
});
test("scheduled batches omit saved phone without changing manual answers", async () => {
  const batch=await review([1],{answers:{email:"test@example.invalid",phone:"private"}});
  let answers=await vm.runInContext("batchAnswers()",batch.ctx);
  assert.equal(answers.phone,"private");
  vm.runInContext("batch.dailyToken='scheduled'",batch.ctx);
  answers=await vm.runInContext("batchAnswers()",batch.ctx);
  assert.equal(answers.phone,undefined);
  assert.equal(answers.email,"test@example.invalid");
  assert.equal(batch.saved.answers.phone,"private");
});
