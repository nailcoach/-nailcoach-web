import { expandManicure } from "./manicure-review.mjs";
import { hasExtraSeat } from "./study-invite.mjs";
import { books, privateBooks } from "./study-books.mjs";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { digest, isId, isOwner, studentFile } from "./account-session.mjs";
import { emailId, normalizeEmail } from "./student-password.mjs";

const rosterPath = "configuration/v1/study-roster-p1.json";
const validNumber = s => typeof s === "string" && /^[a-zA-Z0-9_-]{8}$/.test(s);
const sameDisplay = (a,b) => a.replace(/[Il]/g,"I") === b.replace(/[Il]/g,"I");
const sizes = { "00.1":7, "00.2":8, "01.1":9, "02.2":9, "04.2":9, "04.4":10 };
const string = x => typeof x === "string" && x.trim().length > 0;

// Validate the content model separately from production enrollment. Each
// exercise has exactly one review, linked by an ID within the same lesson.
export function validStudyLessons(lessons, course = false) {
  const book = course === true ? books.gel : Object.hasOwn(books,course) ? books[course] : null;
  if (course && !book) return false;
  const lessonId = book ? /^[A-Z]{2}\d{2}\.\d+$/ : /^\d{2}\.\d+$/;
  if (!Array.isArray(lessons) || !lessons.length) return false;
  const lessonIds = new Set();
  const ids = new Set();
  for (const lesson of lessons) {
    if (!string(lesson?.id) || !lessonId.test(lesson.id) || (book && !lesson.id.startsWith(book.prefix)) || lessonIds.has(lesson.id) ||
        !string(lesson.title) || !string(lesson.objective) ||
        !Array.isArray(lesson.blocks) || !lesson.reinforcement?.keyPoints?.length) return false;
    lessonIds.add(lesson.id);
    const pending = new Set();
    let count = 0;
    for (const b of lesson.blocks) {
      if (!string(b?.id) || !b.id.startsWith(lesson.id + "-") || ids.has(b.id) ||
          !["text","question","practice","aiFeedback"].includes(b.type)) return false;
      ids.add(b.id);
      if (b.type === "question" && (b.answerFormat !== "singleChoice" || !string(b.explanation) ||
          !Array.isArray(b.options) || !b.options.every(o => string(o?.id)) ||
          b.options.filter(o => o.id === b.correctAnswer).length !== 1)) return false;
      if (b.type === "practice") {
        if (!Array.isArray(b.checklist) || !b.checklist.length || !b.checklist.every(string)) return false;
        count++;
        pending.add(b.id);
      }
      if (b.type === "aiFeedback" && !pending.delete(b.practiceBlockId)) return false;
    }
    if (!count || pending.size) return false;
  }
  return true;
}

// Nothing from this private payload is bundled with the static export.
// Changing the engine never makes a draft packet accessible to students.
export function decodePacket(encoded) {
  if (!encoded) return null;
  try {
    const packet = JSON.parse(gunzipSync(Buffer.from(encoded,"base64"), { maxOutputLength: 250000 }));
    const { lessons, ownerNumber, partnerNumbers } = packet;
    if (!validNumber(ownerNumber) || !Array.isArray(partnerNumbers) || !partnerNumbers.length ||
        partnerNumbers.length > 8 || !partnerNumbers.every(x => validNumber(x) &&
          sameDisplay(x, partnerNumbers[0]) && !sameDisplay(x, ownerNumber)) ||
        !validStudyLessons(lessons) || lessons.length !== Object.keys(sizes).length) return null;
    let questions = 0;
    for (const [i,lesson] of lessons.entries()) {
      if (lesson.id !== Object.keys(sizes)[i] || lesson.blocks.length !== sizes[lesson.id] ||
          lesson.blocks.at(-2).type !== "practice" || lesson.blocks.at(-1).type !== "aiFeedback") return null;
      questions += lesson.blocks.filter(b => b.type === "question").length;
    }
    return questions === 17 ? packet : null;
  } catch { return null; }
}

// Additional packets contain only learning content. Never take a roster from a book.
const strings = list => Array.isArray(list) && list.length > 0 && list.every(string);
export function decodeGelPacket(encoded) {
  return decodeBook("gel",encoded);
}

export function decodeBook(course,encoded) {
  if (!encoded || !Object.hasOwn(books,course)) return null;
  const {prefix,lengths:moduleLengths} = books[course];
  try {
    const { modules, lessons } = JSON.parse(brotliDecompressSync(Buffer.from(encoded, "base64"),
      { maxOutputLength: 350000 }));
    if (!Array.isArray(modules) || modules.length !== moduleLengths.length ||
        !validStudyLessons(lessons,course) || lessons.length !== moduleLengths.reduce((a,b) => a+b,0)) return null;
    let index = 0;
    for (const [i,m] of modules.entries()) {
      const id = prefix + String(i + 1).padStart(2,"0");
      if (m.id !== id || !string(m.title) || !string(m.outcome) || !Array.isArray(m.lessonIds) ||
          m.lessonIds.length !== moduleLengths[i]) return null;
      for (const [j,part] of m.lessonIds.entries()) {
        const l = lessons[index++];
        if (part !== id + "." + (j + 1) || l.moduleId !== id || l.id !== part ||
            l.nextLessonId !== (lessons[index]?.id ?? null) ||
            l.blocks.map(b => b.type).join() !== "text,text,question,question,practice,aiFeedback") return null;
        const [a,b,q1,q2,task,feedback] = l.blocks;
        const info = l.reinforcement;
        if (![a.title,a.text,b.title,b.text,task.task,task.responsePrompt,task.exampleAnswer,
          feedback.inputPrompt,info.decisionRule,info.typicalMistake,info.completionCriterion].every(string) ||
          ![task.steps,task.completionCriteria,feedback.criteria,Object.values(feedback.resultFormat),
            info.keyPoints].every(strings) || task.mode !== "written" || feedback.enabled !== false ||
          ![q1,q2].every(q => string(q.question) && q.options.length >= 2 &&
            q.options.every(o => string(o.text)) && new Set(q.options.map(o => o.id)).size === q.options.length)) return null;
      }
    }
    return {modules,lessons};
  } catch { return null; }
}

const seed = process.env.VERCEL_ENV === "production"
  ? decodePacket(process.env.NAILCOACH_STUDY_P1) : null;
const core = expandManicure(seed,process.env.NAILCOACH_MANICURE_REVIEW_V1,validStudyLessons);
const contentKey = process.env.NAILCOACH_STUDY_34_KEY;
export const productionPacket = core ? {
  ...core,
  gel: decodeGelPacket(process.env.NAILCOACH_STUDY_GEL),
  ...privateBooks(contentKey,decodeBook),
} : null;

// Resolve the two previously reviewed accounts exactly once. Some profile
// numbers render capital I and lowercase l identically. Ambiguity fails closed.
// A subsequent registration cannot replace either member by matching a prefix.
export async function provisionRoster(store, ownerEmail, packet) {
  const address = normalizeEmail(ownerEmail);
  if (!packet || !store || !address) return null;
  const key = (await store.read("configuration/v1/password-lookup.json"))?.value.secret;
  if (typeof key !== "string" || key.length !== 64) return null;
  const owner = emailId(address, key);
  if (!owner.startsWith(packet.ownerNumber)) return null;
  const matches = [];
  for (const short of new Set(packet.partnerNumbers)) {
    if (!validNumber(short) || !sameDisplay(short, packet.partnerNumbers[0])) return null;
    const page = await store.list({ prefix: "students/v1/" + short, limit: 2 });
    if (page.hasMore) return null;
    for (const file of page.blobs) {
      const id = /^students\/v1\/([a-zA-Z0-9_-]{43})\.json$/.exec(file.pathname)?.[1];
      if (!id?.startsWith(short)) return null;
      matches.push(id);
    }
  }
  if (matches.length !== 1 || matches[0] === owner) return null;
  const [partner] = matches;
  const first = await store.read(studentFile(owner));
  const second = await store.read(studentFile(partner));
  if (!first || !isOwner(owner,first.value,address,key) ||
      !second?.value.password || second.value.verified !== true) return null;
  const expected = { owner: digest(owner), partner: digest(partner) };
  const before = await store.read(rosterPath);
  if (!before) {
    try { await store.write(rosterPath, expected); }
    catch { /* Another caller may have pinned the exact same records. */ }
  }
  const pinned = (before ?? await store.read(rosterPath))?.value;
  return pinned?.owner === expected.owner && pinned.partner === expected.partner ? pinned : null;
}

// Enrollment is still determined only by the pinned private roster.
// A restriction may suspend an existing seat, but never confer one.
export function restrictionState(student) {
  const rule = student?.studyRestriction;
  if (rule === undefined) return "open";
  if (typeof rule?.paused !== "boolean" || typeof rule.revision !== "string" || !rule.revision.trim())
    return "unknown";
  return rule.paused ? "paused" : "open";
}

export async function studyAccess(store, ownerEmail, packet, id, student) {
  if (restrictionState(student) !== "open") return false;
  return studyMember(store, ownerEmail, packet, id, student);
}

export async function studyMember(store, ownerEmail, packet, id, student) {
  if (!packet || !store || !ownerEmail || !isId(id) || student?.verified !== true || !(student.password || student.key)) return false;
  const number = id.slice(0,8);
  const roster = (await store.read(rosterPath))?.value;
  if (!isId(roster?.owner) || !isId(roster.partner) || roster.owner === roster.partner) return false;
  if (number !== packet.ownerNumber && !packet.partnerNumbers.includes(number))
    return hasExtraSeat(store,roster,id,student);
  if (!student.password) return false;
  if (number === packet.ownerNumber) {
    if (digest(id) !== roster.owner) return false;
    const secret = (await store.read("configuration/v1/password-lookup.json"))?.value.secret;
    return isOwner(id,student,ownerEmail,secret);
  }
  return digest(id) === roster.partner;
}
