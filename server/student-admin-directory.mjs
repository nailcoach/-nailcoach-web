import { createHash } from "node:crypto";
import { studentName } from "./student-name.mjs";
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

async function readRow(store, id) {
  const student = (await store.read(pathFor(id)))?.value;
  if (!student?.password && !student?.key) return null;
  // This allowlist also excludes full identifiers, session hashes and challenge data.
  return {
    number: id.slice(0, 8),
    ...(student.password ? studentName(student) : {}),
    method: student.password ? "password" : "passkey",
    verified: Boolean(student.password) && student.verified === true,
    registeredAt: timestamp(student.registeredAt),
    lastActiveAt: timestamp(student.lastActiveAt) ?? legacyLogin(student.sessions),
    savedCount: Array.isArray(student.saved) ? student.saved.length : 0,
  };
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
export async function directory(store, lookupKey, body) {
  if (body?.action === "lookup") {
    const email = normalizeEmail(body.email);
    if (!email) return { error: "invalidEmail" };
    const row = await readRow(store, emailId(email, lookupKey));
    return { row: row?.method === "password" ? row : null };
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
    const data = await Promise.all(batch.map(id => readRow(store, id)));
    rows.push(...data.filter(Boolean));
  }
  // A profile may have been deleted between listing and reading.
  const total = ids.length - (selected.length - rows.length);
  const next = offset + selected.length;
  return { total, rows, cursor: next < ids.length ? next + "." + version : null };
}
