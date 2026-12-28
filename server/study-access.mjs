import { gunzipSync } from "node:zlib";
import { digest, isId, isOwner, studentFile } from "./account-session.mjs";
import { emailId, normalizeEmail } from "./student-password.mjs";

const rosterPath = "configuration/v1/study-roster-p1.json";
const validNumber = s => typeof s === "string" && /^[a-zA-Z0-9_-]{8}$/.test(s);
const sameDisplay = (a,b) => a.replace(/[Il]/g,"I") === b.replace(/[Il]/g,"I");
const sizes = { "00.1":7, "00.2":8, "01.1":9, "02.2":9, "04.2":9, "04.4":10 };
const string = x => typeof x === "string" && x.trim().length > 0;

// Validate the content model separately from production enrollment. Each
// exercise has exactly one review, linked by an ID within the same lesson.
export function validStudyLessons(lessons) {
  if (!Array.isArray(lessons) || !lessons.length) return false;
  const lessonIds = new Set();
  const ids = new Set();
  for (const lesson of lessons) {
    if (!string(lesson?.id) || !/^\d{2}\.\d+$/.test(lesson.id) || lessonIds.has(lesson.id) ||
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

export const productionPacket = process.env.VERCEL_ENV === "production"
  ? decodePacket(process.env.NAILCOACH_STUDY_P1) : null;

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

export async function studyAccess(store, ownerEmail, packet, id, student) {
  if (!packet || !store || !ownerEmail || !isId(id) || !student?.password || student.verified !== true) return false;
  const number = id.slice(0,8);
  if (packet.ownerNumber !== number && !packet.partnerNumbers.includes(number)) return false;
  const roster = (await store.read(rosterPath))?.value;
  if (!isId(roster?.owner) || !isId(roster.partner) || roster.owner === roster.partner) return false;
  if (number === packet.ownerNumber) {
    if (digest(id) !== roster.owner) return false;
    const secret = (await store.read("configuration/v1/password-lookup.json"))?.value.secret;
    return isOwner(id,student,ownerEmail,secret);
  }
  return digest(id) === roster.partner;
}
