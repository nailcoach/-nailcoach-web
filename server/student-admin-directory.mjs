import { createHash, createHmac, randomUUID } from "node:crypto";
import { identityFields, readEmail } from "./student-contact.mjs";
import { studyFields } from "./student-study.mjs";
import { progressFields } from "./student-progress.mjs";
import { visitStats } from "./student-visits.mjs";
import { isOwner } from "./account-session.mjs";
import lessons from "../app/courses/lessons.json" with { type: "json" };
import { savedBookmarks } from "./bookmark-catalog.mjs";
import { emailId, normalizeEmail } from "./student-password.mjs";

const prefix = "students/v1/";
const pageSize = 24;
const concurrentReads = 6;
const pathFor = id => prefix + id + ".json";
const timestamp = ms => Number.isSafeInteger(ms) && ms > 0 && ms <= Date.now() ? ms : null;

// Profiles created before explicit timestamps have no reliable creation date.
// Their sessions were issued with an exact lifetime of twelve hours.
function legacyLogin(sessions) {
  let latest = null;
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!Number.isSafeInteger(session?.expires)) continue;
    const issued = timestamp(session.expires - 12 * 60 * 60_000);
    if (issued && issued > latest) latest = issued;
  }
  return latest;
}

const levels = new Set(["unknown", "beginner", "intermediate", "advanced"]);
const allowed = new Set(lessons.map(lesson => lesson.id));
const lessonIds = values => Array.isArray(values) ? [...new Set(values.filter(id => allowed.has(id)))] : [];

// Bind the edit to the full record, its credential and the last instructor revision.
// Normal student activity does not invalidate the instructor's open form.
function editRef(student, id, secret) {
  const version = JSON.stringify(["learning-edit-v1", id, student.password?.salt ?? student.key,
    student.learning?.revision ?? null]);
  return id.slice(0, 8) + "." + createHmac("sha256", secret).update(version).digest("base64url");
}

async function rowFor(student, id, secret, owner) {
  if (!student?.password && !student?.key) return null;
  const email = (await readEmail(student, id, secret)) ??
    (isOwner(id, student, owner, secret) ? owner : null);
  const saved = savedBookmarks(student.saved);
  const { level, current, completed, updatedAt } = student.learning ?? {};
  const done = lessonIds(completed);
  const login = timestamp(student.lastLoginAt) ?? legacyLogin(student.sessions);
  const visits = visitStats(student);
  const activity = Math.max(timestamp(student.lastActiveAt) ?? 0, login ?? 0, visits.lastSeenAt ?? 0);
  // This allowlist excludes full identifiers, session hashes and challenge data.
  return {
    number: id.slice(0, 8), ref: editRef(student, id, secret),
    ...(student.password || email ? identityFields(student) : {}),
    ...(email && { email }),
    method: student.password ? "password" : "passkey",
    verified: Boolean(student.password || email) && student.verified === true,
    registeredAt: timestamp(student.registeredAt),
    lastLoginAt: login,
    lastActiveAt: activity || null,
    saved, savedCount: saved.length, visits,
    ...progressFields(student),
    ...studyFields(student),
    learning: {
      level: levels.has(level) ? level : "unknown",
      current: allowed.has(current) && !done.includes(current) ? current : null,
      completed: done, updatedAt: timestamp(updatedAt),
    },
  };
}

// Only update the teacher's fields. Never create students, or overwrite concurrent changes.
export async function saveLearning(store, secret, body, stillAuthorized, owner) {
  const { level, current, completed, ref } = body;
  const short = typeof ref === "string" && /^([A-Za-z0-9_-]{8})\.[A-Za-z0-9_-]{43}$/.exec(ref)?.[1];
  if (!short || !levels.has(level) || (current !== null && !allowed.has(current)) ||
      !Array.isArray(completed) || completed.length > allowed.size ||
      completed.length !== lessonIds(completed).length || completed.includes(current)) {
    return { error: "invalid" };
  }
  const changed = { error: "changed" };
  const page = await store.list({ prefix: prefix + short, limit: 2 });
  if (page.hasMore || page.blobs.length !== 1) return changed;
  const id = /^students\/v1\/([A-Za-z0-9_-]{43})\.json$/.exec(page.blobs[0]?.pathname)?.[1];
  if (!id?.startsWith(short)) return changed;
  const entry = await store.read(pathFor(id), { forUpdate: true });
  const student = entry?.value;
  if (!entry?.etag || (!student?.password && !student?.key) ||
      ref !== editRef(student, id, secret)) return changed;
  if (!await stillAuthorized()) return { error: "expired" };
  student.learning = { level, current, completed, updatedAt: Date.now(), revision: randomUUID() };
  await store.write(pathFor(id), student, entry.etag);
  return { row: await rowFor(student, id, secret, owner) };
}

// Enumerate metadata only. Store cursors never cross the API boundary.
async function listIds(store) {
  const modified = new Map();
  const visited = new Set();
  let cursor;
  for (;;) {
    const page = await store.list({ prefix, limit: 1000, cursor });
    for (const blob of page.blobs) {
      if (typeof blob?.pathname !== "string") continue;
      const id = /^students\/v1\/([A-Za-z0-9_-]{43})\.json$/.exec(blob.pathname)?.[1];
      if (!id) continue;
      const time = new Date(blob.uploadedAt).getTime() || 0;
      modified.set(id, Math.max(time, modified.get(id) ?? 0));
    }
    if (!page.hasMore) break;
    cursor = page.cursor;
    if (!cursor || visited.has(cursor)) throw new Error("Invalid storage pagination");
    visited.add(cursor);
  }
  return [...modified.keys()].sort((a, b) => modified.get(b) - modified.get(a) || (a < b ? -1 : a > b ? 1 : 0));
}

// Call only after verifying both the current session and the owner's extra code.
export async function directory(store, lookupKey, body, owner) {
  const readRow = async id => rowFor((await store.read(pathFor(id)))?.value, id, lookupKey, owner);
  if (body?.action === "lookup") {
    const email = normalizeEmail(body.email);
    if (!email) return { error: "invalidEmail" };
    const row = await readRow(emailId(email, lookupKey));
    return { row: row?.method === "password" || row?.email === email ? row : null };
  }
  if (body?.action !== "list") return { error: "invalid" };
  let offset = 0;
  let previous;
  if (body.cursor !== undefined) {
    const match = typeof body.cursor === "string" && /^([1-9]\d{0,8})\.([A-Za-z0-9_-]{22})$/.exec(body.cursor);
    if (!match || Number(match[1]) % pageSize) return { error: "invalid" };
    offset = Number(match[1]);
    previous = match[2];
  }

  const ids = await listIds(store);
  // Reject a stale page when registrations, deletions or updates have reordered it.
  const version = createHash("sha256").update(ids.join("")).digest("base64url").slice(0, 22);
  if (previous && previous !== version) return { error: "changed" };
  if (offset && offset >= ids.length) return { error: "invalid" };

  const selected = ids.slice(offset, offset + pageSize);
  const rows = [];
  for (let i = 0; i < selected.length; i += concurrentReads) {
    const batch = selected.slice(i, i + concurrentReads);
    const data = await Promise.all(batch.map(readRow));
    rows.push(...data.filter(Boolean));
  }
  // A profile may have been deleted between listing and reading.
  const total = ids.length - (selected.length - rows.length);
  const next = offset + selected.length;
  return { total, rows, cursor: next < ids.length ? next + "." + version : null };
}
