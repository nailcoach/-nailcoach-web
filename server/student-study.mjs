import { lessonDiagram } from "./study-diagrams.mjs";
import { productionVisual, studyVisual } from "./study-visual.mjs";
import { books } from "./study-books.mjs";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { current, reply, requestBody, studentFile } from "./account-session.mjs";
import { studyAccess } from "./study-access.mjs";
import { recordVisit } from "./student-visits.mjs";

const invalid = () => reply({error:"invalid"},400);
const changed = () => reply({error:"changed"},409);
const unavailable = () => reply({error:"unavailable"},503);
const forbidden = () => reply({error:"denied"},403);
const expired = () => reply({error:"expired"},401);
const validStep = (lesson, step) => Number.isSafeInteger(step) && step >= 0 && step <= lesson.blocks.length;
const questions = lesson => lesson.blocks.filter(b => b.type === "question");
const summary = ({id,title,moduleId,objective,estimatedMinutes,blocks}) =>
  ({id,title,moduleId,objective,estimatedMinutes,steps:blocks.length});

// Never ship the answer key to the browser. Explanations become available
// for individual attempted questions only, derived from the current packet.
function reader(lesson, written, course, kit) {
  const blocks = lesson.blocks.map(block => block.type === "question"
    ? {id:block.id,type:block.type,question:block.question,required:block.required,
      answerFormat:block.answerFormat,options:block.options}
    : written && block.type === "practice" ? {...block,exampleAnswer:undefined} : block);
  const reinforcement = written ? {...lesson.reinforcement,keyPoints:[]} : lesson.reinforcement;
  const visual = studyVisual(course,lesson,kit);
  const diagram = !visual && (lesson.diagram ?? lessonDiagram(lesson.id));
  return {...summary(lesson),blocks,reinforcement,
    ...(lesson.reviewOnly && {reviewQuestion:lesson.reviewQuestion}),...(visual && {visual}),...(diagram && {diagram})};
}

const tasks = lesson => lesson.blocks.filter(b => b.type === "practice");
const emptyTask = () => ({practice:"", checks:[], reviewed:false});

// Single-task records keep their original on-disk shape, including on rollback.
// Never guess which task owns a legacy answer in a multi-task lesson.
function draftFor(record, task, single) {
  const entry = single ? record : record.practices?.[task.id];
  if (!entry || entry.practice == null) return emptyTask();
  return {practice:entry.practice,checks:entry.checks,reviewed:entry.reviewed};
}

function publicRecord(lesson, saved, written) {
  const {revision,step,finishedAt,updatedAt} = saved;
  const blocks = tasks(lesson);
  const single = blocks.length === 1;
  const practices = Object.fromEntries(blocks.map(b => [b.id,draftFor(saved,b,single)]));
  const answers = {};
  for (const b of questions(lesson)) {
    const item = saved.answers[b.id];
    if (item) answers[b.id] = {option:item.option,correct:item.option === b.correctAnswer,
      attempts:item.attempts,explanation:b.explanation};
  }
  return {revision,step,answers,practices,finishedAt,updatedAt,
    // A worked example belongs to self-review, after the learner writes a draft.
    ...(written && saved.practice?.trim() && {exampleAnswer:blocks[0].exampleAnswer}),
    ...(written && questions(lesson).every(q => answers[q.id]) && {keyPoints:lesson.reinforcement.keyPoints}),
    // Allow an already-open tab running the previous reader to finish its lesson.
    ...(single && practices[blocks[0].id])};
}

// Course practice only repeats answers this learner has already corrected.
// No attempt is recorded and no unattempted question or draft is returned.
function practiceCards(lessons, records) {
  return lessons.flatMap(lesson => {
    const saved = records?.[lesson.id];
    if (!saved) return [];
    return questions(lesson).flatMap(q => {
      const item = saved.answers?.[q.id];
      if (!item || item.option !== q.correctAnswer || !Number.isSafeInteger(item.attempts) ||
          item.attempts < 2 || !q.options.some(o => o.id === item.option)) return [];
      return [{
        lessonId: lesson.id,
        block: {id:q.id, type:q.type, question:q.question, options:q.options.map(({id,text}) => ({id,text}))},
        answer: {option:item.option, correct:true, attempts:item.attempts, explanation:q.explanation},
      }];
    });
  });
}

// Instructor and profile views expose aggregate activity only. Private
// practice drafts and individual answer selections stay in the reader.
export function studyFields(student) {
  const study = studySummary(student.studyP1);
  const fields = study ? {study} : {};
  for (const [course,{bucket}] of Object.entries(books)) {
    const summary = studySummary(student[bucket]);
    if (summary) fields[course+"Study"] = summary;
  }
  return fields;
}

function studySummary(records) {
  if (!records) return;
  const lessons = Object.entries(records).map(([id,data]) => {
    const answers = Object.values(data.answers);
    return {id,step:data.step + 1,questions:data.questions,correct:answers.filter(a => a.correct).length,
      attempts:answers.reduce((sum,a) => sum + a.attempts, 0),
      finishedAt:data.finishedAt,updatedAt:data.updatedAt,history:data.history.slice(-8).map(event => ({
        at:event.at,type:event.type,...(event.type === "answer" && {correct:event.correct}),
      }))};
  }).sort((a,b) => b.updatedAt - a.updatedAt);
  if (!lessons.length) return;
  const last = lessons.find(l => !l.finishedAt);
  return {current:last?.id ?? null,step:last?.step ?? null,updatedAt:lessons[0].updatedAt,
    finished:lessons.filter(l => l.finishedAt).map(l => l.id),lessons};
}

function completeTask(record, task, single) {
  const {practice,checks,reviewed} = draftFor(record,task,single);
  return Boolean(practice.trim() && reviewed === true && checks.length === task.checklist.length &&
    task.checklist.every((_,i) => checks.includes(i)));
}

function update(record, lesson, body, now) {
  const {action,step,practiceId,practice,checks,reviewed,block,option} = body;
  let event;
  // Revisiting a finished trial may move the bookmark only.
  if (record.finishedAt && action !== "open" && action !== "save") return changed();
  if (action === "open") {
    // Only an explicit open repairs an out-of-range bookmark. Never discard
    // answers, drafts or completion, or silently overwrite another revision.
    if (!validStep(lesson,record.step)) {
      record.step = 0;
      if (record.revision) record.revision++;
    }
    event = {at:now,type:"open"};
  } else if (action === "save") {
    if (!validStep(lesson,step)) return invalid();
    // Navigation alone must not overwrite any drafts. One edit can affect
    // only one block, even if the lesson contains many long responses.
    if (["practiceId","practice","checks","reviewed"].some(k => Object.hasOwn(body,k))) {
      const blocks = tasks(lesson);
      const single = blocks.length === 1;
      const task = single && practiceId === undefined ? blocks[0] : blocks.find(t => t.id === practiceId);
      if (!task || typeof practice !== "string" || practice.length > 4000 || typeof reviewed !== "boolean" ||
          !Array.isArray(checks) || checks.length > task.checklist.length ||
          new Set(checks).size !== checks.length ||
          checks.some(i => !Number.isInteger(i) || i < 0 || i >= task.checklist.length)) return invalid();
      const before = draftFor(record,task,single);
      const edited = practice !== before.practice || checks.length !== before.checks.length ||
        checks.some(i => !before.checks.includes(i));
      if (record.finishedAt && (edited || reviewed !== before.reviewed)) return changed();
      if (!record.finishedAt) {
        // A previous review cannot carry over to an edited response.
        const next = {practice,checks,reviewed:reviewed && !(edited && before.reviewed)};
        if (next.reviewed && !before.reviewed) event = {at:now,type:"review",practiceId:task.id};
        if (single) Object.assign(record,next);
        else {
          record.practices ??= {};
          record.practices[task.id] = next;
        }
      }
    }
    record.step = step;
  } else if (action === "answer") {
    const question = questions(lesson).find(q => q.id === block);
    if (!question?.options.some(o => o.id === option)) return invalid();
    const correct = option === question.correctAnswer;
    const attempts = (record.answers[block]?.attempts ?? 0) + 1;
    record.answers[block] = {option,correct,attempts};
    event = {at:now,type:"answer",correct};
  } else if (action === "finish") {
    // Finishing this trial never marks a graded lesson complete or grants
    // permission to practise. The AI/instructor checks are separate.
    const blocks = tasks(lesson);
    if (!blocks.length || !blocks.every(task => completeTask(record,task,blocks.length === 1)) ||
        !questions(lesson).every(q => record.answers[q.id]?.option === q.correctAnswer)) {
      return reply({error:"incomplete"},422);
    }
    record.finishedAt ??= now;
    record.step = lesson.blocks.length;
    event = {at:now,type:"finish"};
  } else return invalid();
  if (event) record.history = [...record.history.slice(-31),event];
  if (action !== "open" || !record.revision) record.revision++;
  record.updatedAt = now;
}

const allowed = {
  open:[], save:["revision","step","practiceId","practice","checks","reviewed"],
  answer:["revision","block","option"], finish:["revision"],
};
export function createStudyHandler(origin, store, owner, packet, kit = productionVisual) {
  async function handle(req,body,repeat) {
    const found = await current(req,store);
    if (!found) return expired();
    const {id,value,etag} = found;
    if (!await studyAccess(store,owner,packet,id,value)) return forbidden();
    const params = new URL(req.url).searchParams;
    const courses = params.getAll("course");
    const course = courses[0];
    if (courses.length > 1 || (courses.length && !Object.hasOwn(books,course))) return invalid();
    const written = !!course;
    const resource = written ? packet[course] : packet;
    const selected = typeof resource === "function" ? await resource(store) : resource;
    if (!selected) return forbidden();
    const bucket = written ? books[course].bucket : "studyP1";
    const {lessons} = selected;
    const number = id.slice(0,8);
    const review = params.getAll("review");
    const resume = params.getAll("resume");
    if ((body && (resume.length || review.length)) || resume.length > 1 ||
        (review.length && (resume.length || review.length !== 1 || review[0] !== "1"))) return invalid();
    if (!body) {
      if (review.length) return reply({number,course,cards:practiceCards(lessons,value[bucket])});
      // Reading a saved step from the dashboard must not count as a new
      // attempt, change ordering, or reset the revision in another tab.
      const records = {};
      let savedLesson;
      for (const lesson of lessons) {
        const saved = value[bucket]?.[lesson.id];
        if (!saved) continue;
        records[lesson.id] = publicRecord(lesson,saved,written);
        if (lesson.id === resume[0] && validStep(lesson,saved.step)) savedLesson = reader(lesson,written,course,kit);
      }
      return reply({number,lessons:lessons.map(summary),records,resume:savedLesson,
        modules:selected.modules, ...(written ? {course} : packet.gel && {gelAvailable:true}),
        available:Object.keys(books).filter(key => !!packet[key])});
    }
    const {action,revision} = body;
    if (typeof action !== "string" || !Object.hasOwn(allowed,action) ||
        Object.keys(body).some(k => !["action","lesson","number",...allowed[action]].includes(k))) return invalid();
    if (number !== body.number) return changed();
    const lesson = lessons.find(l => l.id === body.lesson);
    if (!lesson) return invalid();
    value[bucket] ??= {};
    const previous = value[bucket][lesson.id];
    if (action !== "open" && (!previous || previous.revision !== revision)) return changed();
    const record = previous ?? {revision:0,step:0,answers:{},
      ...(tasks(lesson).length === 1 ? emptyTask() : {practices:{}}),
      questions:questions(lesson).length,finishedAt:null,history:[]};
    const now = Date.now();
    if (written && !record.finishedAt && action === "save" && body.reviewed &&
        (!record.practice?.trim() || body.practice !== record.practice)) return invalid();
    const error = update(record,lesson,body,now);
    if (error) return error;
    value[bucket][lesson.id] = record;
    recordVisit(value,now);
    value.lastActiveAt = now;
    if (!etag || !value.sessions.some(s => s.hash === found.hash && s.expires > Date.now())) return expired();
    try {
      await store.write(studentFile(id),value,etag);
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError)) throw error;
      // An unrelated visit/bookmark may have changed this shared record.
      // Reread and recheck the session and lesson revision once.
      return repeat ? handle(req,body,false) : changed();
    }
    return reply({number,record:publicRecord(lesson,record,written),...(action === "open" && {lesson:reader(lesson,written,course,kit)})});
  }
  return async req => {
    try {
      if (!["GET","POST"].includes(req.method)) return reply({error:"method"},405);
      if (!store || !packet || new URL(req.url).origin !== origin) return unavailable();
      const source = req.headers.get("origin");
      if ((source !== null && source !== origin) || req.headers.get("sec-fetch-site") === "cross-site") return forbidden();
      if (req.method === "GET") return await handle(req,null,false);
      if (source !== origin || req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return forbidden();
      const body = await requestBody(req).catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) return invalid();
      return await handle(req,body,true);
    } catch { return unavailable(); }
  };
}
