import { digest, isId, studentFile } from "./account-session.mjs";
import { readEmail } from "./student-contact.mjs";
import { studentName } from "./student-name.mjs";

// This additional seat is for the shared study library only. It is scoped
// to the existing core roster AND a specific registration, not just an email.
const path = "configuration/v1/extra-study-seat-v1.json";
const binding = (roster, id, created) =>
  digest(JSON.stringify(["study-v1", roster.owner, roster.partner, id, created]));
const registered = value => Number.isSafeInteger(value) && value > 0;
const eligible = s => s?.verified === true && !!(s.password || s.key) && registered(s.registeredAt);

export async function hasExtraSeat(store, roster, id, student) {
  if (!eligible(student)) return false;
  const seat = (await store.read(path))?.value;
  return seat?.binding === binding(roster, id, student.registeredAt);
}

// The build may apply a private invitation only for its explicitly authorized
// release. Never enroll on sign-in, match by name alone, or reassign the seat.
export async function provisionExtraSeat(store, roster, request, commit, now = Date.now()) {
  if (!store || !isId(roster?.owner) || !isId(roster.partner) || roster.owner === roster.partner ||
      !/^[a-f0-9]{40}$/.test(commit) || request?.commit !== commit ||
      !registered(request.cutoff) || request.cutoff > now || now - request.cutoff > 7200000 ||
      !Array.isArray(request.names) || !request.names.length) return "inactive";
  const page = await store.list({prefix:"students/v1/", limit:4});
  if (page.hasMore !== false || page.blobs?.length !== 3) return "count";
  const ids = page.blobs.map(f => /^students\/v1\/([a-zA-Z0-9_-]{43})\.json$/.exec(f.pathname)?.[1]);
  if (!ids.every(isId) || new Set(ids).size !== 3) return "roster";
  const fingerprints = ids.map(id => digest(id));
  if (!fingerprints.includes(roster.owner) || !fingerprints.includes(roster.partner)) return "roster";
  const id = ids.find((_,i) => ![roster.owner,roster.partner].includes(fingerprints[i]));
  const student = (await store.read(studentFile(id)))?.value;
  if (!student || !registered(student.registeredAt) || student.registeredAt > request.cutoff) return "registration";
  const name = studentName(student).firstName?.toLowerCase();
  if (!name || !request.names.includes(name)) return "identity";
  if (!eligible(student)) return "unverified";
  const secret = (await store.read("configuration/v1/password-lookup.json"))?.value.secret;
  if (!await readEmail(student,id,secret)) return "contact";
  const expected = binding(roster,id,student.registeredAt);
  if (!await store.read(path)) {
    try { await store.write(path, {binding:expected}); }
    catch { /* A concurrent create is safe only if its binding matches. */ }
  }
  const current = (await store.read(studentFile(id)))?.value;
  if (!await hasExtraSeat(store,roster,id,current)) return "conflict";
  return {id, student:current};
}
