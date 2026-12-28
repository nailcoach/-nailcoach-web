import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { digest, session, studentFile } from "../server/account-session.mjs";
import { emailId } from "../server/student-password.mjs";
import { books, openBook, privateBooks } from "../server/study-books.mjs";
import { decodeBook, decodeGelPacket, decodePacket, provisionRoster, studyAccess, validStudyLessons } from "../server/study-access.mjs";
import { createStudyHandler, studyFields } from "../server/student-study.mjs";
import { createAccountHandler } from "../server/student-account.mjs";

const origin = "https://school.example";
const email = "owner@example.org";
const roster = "configuration/v1/study-roster-p1.json";
const opaque = () => randomBytes(32).toString("base64url");

// Synthetic fixtures only. No real material, classroom roster or keys.
const quiz = {
  type:"question", question:"Test prompt", answerFormat:"singleChoice",
  options:[{id:"x",text:"One"},{id:"y",text:"Two"}], correctAnswer:"y", explanation:"Test solution",
};
function packetFor(a,b) {
  return { ownerNumber:a.number, partnerNumbers:[b.number],
    lessons:["00.1","00.2","01.1","02.2","04.2","04.4"].map((id,i) => ({
      id, title:"Test "+i, objective:"Test objective", reinforcement:{keyPoints:["Sample"]},
      blocks:[
        ...Array([3,4,4,4,4,4][i]).fill({type:"text",text:"Test reading"}),
        ...Array([2,2,3,3,3,4][i]).fill(quiz),
        {type:"practice",checklist:["Check"]},{type:"aiFeedback",criteria:["Test"]},
      ].map((block,j) => ({...block,id:id+"-"+j,
        ...(block.type==="aiFeedback" && {practiceBlockId:id+"-"+(j-1)})})),
    })) };
}

async function fixture() {
  const rows = new Map();
  const store = {
    async read(path) { return structuredClone(rows.get(path)) ?? null; },
    async write(path, value, etag) {
      if (rows.get(path)?.etag !== etag) throw new BlobPreconditionFailedError();
      rows.set(path, {value:structuredClone(value),etag:randomUUID()});
    },
    async list({prefix}) {
      const files = [...rows.keys()].filter(k => k.startsWith(prefix));
      return { blobs:files.map(pathname => ({pathname})),hasMore:false };
    },
  };
  const secret = randomBytes(48).toString("base64url");
  await store.write("configuration/v1/password-lookup.json",{secret});
  async function add(id) {
    const token = opaque();
    const data = {password:true,verified:true,sessions:[{hash:digest(token),expires:Date.now()+3600000}],
      bookmarks:["test"], appProgress:{step:4}, learning:{level:3}};
    await store.write(studentFile(id),data);
    return { id, number:id.slice(0,8), cookie:session+"="+id+"."+token, row:rows.get(studentFile(id)).value };
  }
  const owner = await add(emailId(email,secret));
  const pupil = await add(opaque());
  const other = await add(opaque());
  const packet = packetFor(owner,pupil);
  const handler = createStudyHandler(origin,store,email,packet);
  async function request(person,body,headers={},method=body?"POST":"GET",route=handler,query="") {
    const req = new Request(origin+"/api/study"+query,{method,body:JSON.stringify(body),
      headers:{cookie:person?.cookie ?? "",origin,"content-type":"application/json",...headers}});
    const response = await route(req);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(response.headers.get("vary"),"Cookie");
    return {status:response.status, data:await response.json()};
  }
  const pin = () => provisionRoster(store,email,packet);
  return {owner,pupil,other,rows,store,pin,packet,request,add};
}

test("packet validation refuses missing, truncated and invalid question data", async () => {
  const {packet} = await fixture();
  const encode = () => gzipSync(JSON.stringify(packet)).toString("base64");
  assert.deepEqual(decodePacket(encode()),packet);
  for (const bad of [undefined,"",encode().slice(0,30)]) assert.equal(decodePacket(bad),null);
  const question = packet.lessons[0].blocks.find(b => b.type==="question");
  question.correctAnswer = "absent";
  assert.equal(decodePacket(encode()),null);
  question.correctAnswer = quiz.correctAnswer;
  packet.lessons.pop();
  assert.equal(decodePacket(encode()),null);
});

test("enrollment pins two verified accounts and never trusts a display number by itself", async () => {
  const {owner,pupil,store,rows,add,pin,packet,request} = await fixture();
  assert.equal((await request(owner)).status,403);
  assert.equal(await provisionRoster(store,"other@example.org",packet),null);
  pupil.row.verified = false;
  assert.equal(await pin(),null);
  pupil.row.verified = true;
  const collision = await add(pupil.number+opaque().slice(8));
  assert.equal(await pin(),null);
  rows.delete(studentFile(collision.id));
  assert.ok(await pin());
  assert.deepEqual(rows.get(roster).value,{owner:digest(owner.id),partner:digest(pupil.id)});
  assert.deepEqual(await pin(),rows.get(roster).value);
  assert.equal(await studyAccess(store,email,packet,collision.id,collision.row),false);
  rows.delete(studentFile(pupil.id));
  const replacement = await add(collision.id);
  assert.equal(await pin(),null);
  assert.equal((await request(replacement)).status,403);
});

test("every request checks membership, session, origin, account binding and verification", async () => {
  const {owner,pupil,other,store,pin,request} = await fixture();
  assert.ok(await pin());
  for (const member of [owner,pupil]) assert.equal((await request(member)).data.lessons.length,6);
  const open = {action:"open",number:pupil.number,lesson:"00.1"};
  for (const body of [undefined,open]) {
    assert.equal((await request(null,body)).status,401);
    assert.deepEqual(await request(other,body),{status:403,data:{error:"denied"}});
    assert.equal((await request(owner,body,{origin:"https://elsewhere.example"})).status,403);
  }
  assert.equal((await request(owner,open)).status,409);
  assert.equal((await request(pupil,{...open,number:undefined})).status,409);
  assert.equal((await request(pupil,{...open,owner:true})).status,400);
  assert.equal((await request(pupil,{...open,lesson:"other"})).status,400);
  assert.equal((await request(pupil,open,{"content-type":"text/plain"})).status,403);
  assert.equal((await request(pupil,undefined,{},"DELETE")).status,405);
  const off = createStudyHandler(origin,store,email,null);
  assert.equal((await request(owner,undefined,{},"GET",off)).status,503);
  pupil.row.verified = false;
  assert.equal((await request(pupil,open)).status,403);
  owner.row.sessions = [];
  assert.equal((await request(owner)).status,401);
});

test("reader grades each attempt, saves drafts privately and keeps finished results intact", async () => {
  const {owner,pupil,rows,pin,request} = await fixture();
  assert.ok(await pin());
  const act = (action,fields) => request(pupil,{number:pupil.number,lesson:"00.1",action,...fields});
  const {data:{lesson,record}} = await act("open");
  assert.ok(!JSON.stringify(lesson).includes("correctAnswer"));
  assert.ok(!JSON.stringify(lesson).includes(quiz.explanation));
  const rev = record.revision;
  assert.equal((await act("finish",{revision:rev})).status,422);
  const form = {step:5,practice:"Test draft",checks:[0],reviewed:true};
  assert.equal((await act("save",{revision:rev,...form,checks:[0,0]})).status,400);
  assert.equal((await act("save",{revision:rev,...form,practice:"a".repeat(4001)})).status,400);
  let revision = (await act("save",{revision:rev,...form})).data.record.revision;
  assert.equal((await act("save",{revision:rev,...form,practice:"old"})).status,409);
  assert.equal((await request(pupil)).data.records["00.1"].practice,form.practice);
  assert.deepEqual((await request(owner)).data.records,{});
  for (const q of lesson.blocks.filter(b => b.type==="question")) {
    for (const option of ["x","y"]) {
      const {data:{record:r}} = await act("answer",{revision,block:q.id,option});
      assert.equal(r.answers[q.id].correct,option==="y");
      assert.equal(r.answers[q.id].explanation,quiz.explanation);
      revision = r.revision;
    }
  }
  const done = (await act("finish",{revision})).data.record;
  assert.ok(done.finishedAt);
  revision = done.revision;
  assert.equal((await act("save",{...form,practice:"",revision})).status,409);
  assert.equal((await act("answer",{block:"00.1-3",option:"x",revision})).status,409);
  const again = (await act("save",{...form,step:0,revision})).data.record;
  assert.equal(again.finishedAt,done.finishedAt);
  const student = rows.get(studentFile(pupil.id)).value;
  const {study} = studyFields(student);
  assert.deepEqual(study.finished,["00.1"]);
  assert.equal(study.lessons[0].attempts,4);
  assert.equal(study.lessons[0].correct,2);
  assert.equal(JSON.stringify(study).includes(form.practice),false);
  assert.deepEqual(student.appProgress,{step:4});
  assert.deepEqual(student.learning,{level:3});
  assert.deepEqual(student.bookmarks,["test"]);
});

test("concurrent updates preserve other fields and recheck a revoked session", async () => {
  const {pupil,store,pin,request,rows} = await fixture();
  assert.ok(await pin());
  const open = {action:"open",lesson:"00.1",number:pupil.number};
  const original = store.write;
  function conflictOnce(change) {
    store.write = async path => {
      store.write = original;
      const row = rows.get(path);
      change(row.value);
      row.etag = randomUUID();
      throw new BlobPreconditionFailedError();
    };
  }
  conflictOnce(student => student.bookmarks.push("new"));
  assert.equal((await request(pupil,open)).status,200);
  assert.deepEqual(rows.get(studentFile(pupil.id)).value.bookmarks,["test","new"]);
  conflictOnce(student => {student.sessions=[];});
  assert.equal((await request(pupil,open)).status,401);
});

function manyPractices(packet) {
  const lesson = packet.lessons[0];
  const tasks = [1,2,3,4].map(n => ({
    id:lesson.id+"-task-"+n,type:"practice",checklist:Array(n).fill("Test criterion"),
  }));
  lesson.blocks = [
    ...lesson.blocks.slice(0,-2), ...tasks,
    // Feedback order does not determine which task it belongs to.
    ...tasks.map(t=>({id:t.id+"-review",type:"aiFeedback",practiceBlockId:t.id})).reverse(),
  ];
  return {lesson,tasks};
}

test("each review must link to exactly one local practice block", async () => {
  const {packet} = await fixture();
  const {lesson,tasks} = manyPractices(packet);
  assert.ok(validStudyLessons(packet.lessons));
  const review = lesson.blocks.pop();
  assert.equal(validStudyLessons(packet.lessons),false);
  for (const id of [undefined,tasks[1].id,"another-lesson","__proto__"]) {
    lesson.blocks.push({...review,practiceBlockId:id});
    assert.equal(validStudyLessons(packet.lessons),false);
    lesson.blocks.pop();
  }
  lesson.blocks.push(review);
  tasks[0].checklist = [];
  assert.equal(validStudyLessons(packet.lessons),false);
});

test("legacy drafts remain readable and writable by both versions of the reader", async () => {
  const {owner,pin,request,packet,rows} = await fixture();
  assert.ok(await pin());
  const lesson = packet.lessons[0];
  const task = lesson.blocks.at(-2);
  const legacy = {practice:"Existing answer",checks:[0],reviewed:true};
  const data = {...legacy,answers:{},revision:2,history:[],questions:2,step:4,updatedAt:123,finishedAt:null};
  owner.row.studyP1 = {[lesson.id]:structuredClone(data)};
  const read = (await request(owner)).data.records[lesson.id];
  assert.deepEqual(read.practices[task.id],legacy);
  assert.deepEqual(owner.row.studyP1[lesson.id],data);
  const save = fields => request(owner,{action:"save",number:owner.number,lesson:lesson.id,step:5,...fields});
  const modern = await save({...legacy,revision:2,practiceId:task.id,practice:"Updated",reviewed:false});
  assert.equal(modern.data.record.practice,"Updated");
  assert.equal(modern.data.record.practices[task.id].practice,"Updated");
  const previous = await save({...legacy,practice:"Updated",revision:3});
  assert.equal(previous.data.record.practices[task.id].reviewed,true);
  const stored = rows.get(studentFile(owner.id)).value.studyP1[lesson.id];
  assert.equal(stored.practice,"Updated");
  assert.equal(stored.practices,undefined);
});

test("four tasks require separate drafts, checklists and reviews before completion", async () => {
  const {pupil,owner,request,rows,packet,pin} = await fixture();
  const {lesson,tasks} = manyPractices(packet);
  assert.ok(await pin());
  let revision;
  async function act(action,fields={},status=200) {
    const res = await request(pupil,{number:pupil.number,lesson:lesson.id,action,revision,...fields});
    assert.equal(res.status,status);
    if (status===200) revision = res.data.record.revision;
    return res.data.record;
  }
  const first = await act("open");
  assert.equal(Object.keys(first.practices).length,4);
  assert.ok(!("practice" in first));
  for (const q of lesson.blocks.filter(b=>b.type==="question")) {
    await act("answer",{block:q.id,option:quiz.correctAnswer});
  }
  const fields = {step:2,practice:"Sample",checks:[0],reviewed:true};
  for (const invalid of [
    fields,{...fields,practiceId:"wrong"},{...fields,practiceId:"__proto__"},
    {...fields,practiceId:tasks[0].id,checks:[1]},
    {...fields,practiceId:tasks[0].id,reviewed:undefined},
    {step:2,practices:{}},{step:2,practiceId:tasks[1].id},
  ]) await act("save",invalid,400);
  const expected = {};
  for (const [i,task] of tasks.entries()) {
    const draft = {practice:String(i)+"Я".repeat(3999),checks:task.checklist.map((_,j)=>j),reviewed:i!==3};
    const before = revision;
    expected[task.id] = draft;
    const now = await act("save",{step:i+1,practiceId:task.id,...draft});
    for (const [id,data] of Object.entries(expected)) assert.deepEqual(now.practices[id],data);
    await act("save",{...fields,revision:before,practiceId:task.id},409);
    await act("finish",{},422);
  }
  const restore = (await request(pupil)).data.records[lesson.id];
  assert.deepEqual(restore.practices,expected);
  assert.deepEqual((await request(owner)).data.records,{});
  const nav = await act("save",{step:0});
  assert.deepEqual(nav.practices,expected);
  const patch = (i,extra) => act("save",{practiceId:tasks[i].id,step:3,...expected[tasks[i].id],...extra});
  await patch(3,{reviewed:true});
  const changed = await patch(0,{practice:"Edited"});
  assert.equal(changed.practices[tasks[0].id].reviewed,false);
  for (const task of tasks.slice(1)) assert.ok(changed.practices[task.id].reviewed);
  await act("finish",{},422);
  await patch(0,{practice:"Edited",reviewed:true});
  await patch(2,{checks:[0]});
  await patch(2,{checks:[0],reviewed:true});
  await act("finish",{},422);
  await patch(2,{reviewed:false});
  await patch(2,{reviewed:true});
  const done = await act("finish");
  assert.ok(done.finishedAt);
  await act("save",{practiceId:tasks[2].id,...fields},409);
  assert.deepEqual((await act("save",{step:1})).practices,done.practices);
  const overview = studyFields(rows.get(studentFile(pupil.id)).value);
  assert.equal(overview.study.finished.length,1);
  assert.doesNotMatch(JSON.stringify(overview),/Edited|ЯЯ|practiceId|practices/);
});

function courseTwo(prefix="GL", lengths=[3,3,2,2,2,2,2,4,3]) {
  const modules = lengths.map((size,i) => {
    const id = prefix + "0" + (i+1);
    return {id,title:"Group",outcome:"Outcome",lessonIds:Array.from({length:size},(_,j) => id+"."+(j+1))};
  });
  const ids = modules.flatMap(m => m.lessonIds);
  const lessons = ids.map((id,i) => ({
    id, moduleId:id.split(".")[0], title:"Title", objective:"Objective", estimatedMinutes:null,
    nextLessonId:ids[i+1] ?? null,
    reinforcement:{keyPoints:["Review"],decisionRule:"Rule",typicalMistake:"Mistake",completionCriterion:"Goal"},
    blocks:[
      {type:"text",title:"Start",text:"Reading"}, {type:"text",title:"End",text:"More reading"},
      quiz,quiz,
      {type:"practice",task:"Write",steps:["Step"],checklist:["Check"],completionCriteria:["Check"],
        responsePrompt:"Draft",mode:"written",exampleAnswer:"Example"},
      {type:"aiFeedback",enabled:false,practiceBlockId:id+"-4",criteria:["Check"],
        inputPrompt:"Compare",resultFormat:{next:"Step"}},
    ].map((b,j) => ({...b,id:id+"-"+j})),
  }));
  return {modules,lessons};
}

test("course 2 validates the sequence, quiz and manual review independently of the roster", () => {
  const packet = courseTwo();
  const decode = () => decodeGelPacket(brotliCompressSync(JSON.stringify(packet)).toString("base64"));
  assert.deepEqual(decode(),packet);
  assert.equal(decodeGelPacket("invalid"),null);
  assert.equal(validStudyLessons(packet.lessons),false);
  const blocks = packet.lessons[0].blocks;
  blocks[5].enabled = true;
  assert.equal(decode(),null);
  blocks[5].enabled = false;
  blocks[2].correctAnswer = "unknown";
  assert.equal(decode(),null);
  blocks[2].correctAnswer = quiz.correctAnswer;
  packet.modules.reverse();
  assert.equal(decode(),null);
});

test("course 2 shares the exact roster but isolates progress, examples, feedback and writes", async () => {
  const {owner,pupil,other,rows,pin,packet,request} = await fixture();
  const gel = (person,body) => request(person,body,{},undefined,undefined,"?course=gel");
  assert.ok(await pin());
  assert.equal((await gel(owner)).status,403);
  packet.gel = courseTwo();
  assert.equal((await gel(null)).status,401);
  assert.equal((await gel(other)).status,403);
  assert.equal((await gel(owner)).data.lessons.length,23);
  assert.equal((await gel(pupil)).data.modules.length,9);
  assert.equal((await request(owner)).data.gelAvailable,true);
  assert.equal((await request(owner,undefined,{},undefined,undefined,"?course=gel&course=gel")).status,400);
  const lesson = packet.gel.lessons[0].id;
  const base = {number:owner.number,lesson};
  assert.equal((await request(owner,{...base,action:"open"})).status,400);
  assert.equal((await gel(owner,{...base,action:"open",lesson:"00.1"})).status,400);
  const start = (await gel(owner,{...base,action:"open"})).data;
  assert.doesNotMatch(JSON.stringify(start),/correctAnswer|exampleAnswer|Test solution/);
  assert.deepEqual(start.lesson.reinforcement.keyPoints,[]);
  let record = start.record;
  for (const q of start.lesson.blocks.slice(2,4)) {
    record = (await gel(owner,{...base,action:"answer",block:q.id,option:"y",revision:record.revision})).data.record;
    assert.equal(record.answers[q.id].correct,true);
    assert.equal(!!record.keyPoints,Object.keys(record.answers).length===2);
  }
  const draft = {...base,action:"save",revision:record.revision,practice:"Response",checks:[0],step:5};
  assert.equal((await gel(owner,{...draft,reviewed:true})).status,400);
  record = (await gel(owner,{...draft,reviewed:false})).data.record;
  assert.equal(record.exampleAnswer,"Example");
  assert.equal((await gel(owner,{...base,action:"finish",revision:record.revision})).status,422);
  record = (await gel(owner,{...draft,revision:record.revision,reviewed:true})).data.record;
  assert.equal((await gel(owner,{...base,action:"finish",revision:record.revision})).status,200);
  assert.deepEqual((await request(owner)).data.records,{});
  assert.deepEqual((await gel(pupil)).data.records,{});
  const summary = studyFields(rows.get(studentFile(owner.id)).value);
  assert.deepEqual(summary.gelStudy.finished,[lesson]);
  assert.equal(summary.study,undefined);
  assert.doesNotMatch(JSON.stringify(summary),/Response|Example|Test solution/);
});

test("catalog links follow the pinned roster and never return personal data or lesson content", async () => {
  const {owner,pupil,other,store,pin,packet,rows} = await fixture();
  const account = createAccountHandler(origin,store,null,null,email,packet);
  const view = async person => {
    const res = await account(new Request(origin+"/api/account?view=courses", {
      headers: { cookie:person?.cookie ?? "" },
    }));
    assert.equal(res.status,200);
    assert.match(res.headers.get("cache-control"),/private, no-store/);
    assert.equal(res.headers.get("vary"),"Cookie");
    return res.json();
  };
  assert.deepEqual(await view(owner),{user:null});
  assert.ok(await pin());
  assert.deepEqual(await view(owner),{user:{verified:true,studyAccess:true,gelAccess:false}});
  packet.gel = courseTwo();
  for (const member of [owner,pupil]) {
    assert.deepEqual(await view(member),{user:{verified:true,studyAccess:true,gelAccess:true}});
  }
  assert.deepEqual(await view(null),{user:null});
  assert.deepEqual(await view(other),{user:null});
  rows.get(studentFile(pupil.id)).value.verified = false;
  rows.get(studentFile(owner.id)).value.sessions = [];
  assert.deepEqual(await view(pupil),{user:null});
  assert.deepEqual(await view(owner),{user:null});
});

test("closed study books require the right course, key, structure and authenticated contents", () => {
  const key = randomBytes(32);
  for (const course of ["modeling","strengthening"]) {
    const {prefix,lengths} = books[course];
    const book = courseTwo(prefix,lengths);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm",key,iv);
    cipher.setAAD(Buffer.from("ncai-study-v1/"+course));
    const body = Buffer.concat([cipher.update(brotliCompressSync(JSON.stringify(book))),cipher.final()]);
    const data = Buffer.concat([iv,cipher.getAuthTag(),body]);
    const open = (id=course,secret=key) => openBook(id,secret.toString("base64"),data.toString("base64"));
    assert.deepEqual(decodeBook(course,open()),book);
    assert.equal(decodeBook("gel",open()),null);
    assert.equal(open("gel"),null);
    assert.equal(open(course,randomBytes(32)),null);
    data[data.length-1] ^= 1;
    assert.equal(open(),null);
  }
});

test("courses 3 and 4 share the two existing members but never answers or progress", async () => {
  const {owner,pupil,other,rows,pin,packet,request} = await fixture();
  const read = (key,person,body) => request(person,body,{},undefined,undefined,"?course="+key);
  assert.ok(await pin());
  assert.equal((await read("modeling",owner)).status,403);
  for (const [key,{prefix,lengths}] of Object.entries(books)) packet[key] = courseTwo(prefix,lengths);
  assert.deepEqual((await request(pupil)).data.available,["gel","modeling","strengthening"]);
  for (const bad of ["__proto__","constructor","modeling&course=gel","other",""])
    assert.equal((await read(bad,owner)).status,400);
  for (const [key,num] of [["modeling",16],["strengthening",14]]) {
    assert.equal((await read(key,null)).status,401);
    assert.equal((await read(key,other)).status,403);
    assert.equal((await read(key,pupil)).data.lessons.length,num);
    const lesson = packet[key].lessons[0].id;
    const body = {number:owner.number,lesson,action:"open"};
    const response = (await read(key,owner,body)).data;
    assert.doesNotMatch(JSON.stringify(response),/correctAnswer|exampleAnswer|Test solution/);
    for (const otherKey of Object.keys(books).filter(name => name !== key))
      assert.equal((await read(otherKey,owner,body)).status,400);
    assert.deepEqual((await read(key,pupil)).data.records,{});
    assert.ok((await read(key,owner)).data.records[lesson]);
  }
  assert.deepEqual((await request(owner)).data.records,{});
  assert.deepEqual((await read("gel",owner)).data.records,{});
  const fields = studyFields(rows.get(studentFile(owner.id)).value);
  assert.deepEqual(Object.keys(fields).sort(),["modelingStudy","strengtheningStudy"]);
  assert.doesNotMatch(JSON.stringify(fields),/Test prompt|Reading|Example/);
  rows.get(studentFile(owner.id)).value.verified = false;
  assert.equal((await read("strengthening",owner)).status,403);
});

test("private releases load after access checks, retry on failure and cache only the lesson text", async () => {
  const {owner,pupil,other,store,pin,packet,request} = await fixture();
  const key = randomBytes(32);
  const sealed = {};
  for (const course of ["modeling","strengthening"]) {
    const {prefix,lengths} = books[course];
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm",key,iv);
    cipher.setAAD(Buffer.from("ncai-study-v1/"+course));
    const body = Buffer.concat([cipher.update(brotliCompressSync(JSON.stringify(courseTwo(prefix,lengths)))),cipher.final()]);
    sealed[course] = Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64");
  }
  const data = JSON.stringify(sealed);
  const revision = createHash("sha256").update(data).digest("hex");
  assert.ok(await pin());
  Object.assign(packet,privateBooks(key.toString("base64"),decodeBook,revision));
  const read = store.read.bind(store);
  let counter = 0;
  store.read = async (path,...args) => {
    if (path !== "configuration/v1/study-books/"+revision+".json") return read(path,...args);
    counter++;
    return {value:{data:counter === 1 ? "invalid" : data}};
  };
  const view = (member,course="modeling") => request(member,undefined,{},undefined,undefined,"?course="+course);
  assert.equal((await view(null)).status,401);
  assert.equal((await view(other)).status,403);
  assert.equal(counter,0);
  assert.equal((await view(owner)).status,503);
  assert.equal((await view(owner)).data.lessons.length,16);
  assert.equal((await view(pupil,"strengthening")).data.lessons.length,14);
  assert.equal((await view(other)).status,403);
  assert.equal(counter,2);
});
