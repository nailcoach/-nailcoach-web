import { createHash, randomBytes } from "node:crypto";
import { emailId, normalizeEmail } from "./student-password.mjs";

const session = "__Host-nc-session";
export const grantName = "__Host-nc-admin";
const isId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{43}$/.test(value);
const digest = value => createHash("sha256").update(value).digest("base64url");
const studentFile = id => `students/v1/${id}.json`;
function cookie(name, value, ttl) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${ttl}`;
}

function readCookie(req, name) {
  const part = req.headers.get("cookie")?.split(/;\s*/).find(item => item.startsWith(name + "="));
  return part?.slice(name.length + 1) ?? "";
}

function reply(data, status = 200, cookies = []) {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Cookie",
  });
  for (const item of cookies) headers.append("Set-Cookie", item);
  return Response.json(data, { status, headers });
}

async function requestBody(req) {
  const limit = 32768;
  if (!req.body || Number(req.headers.get("content-length")) > limit) return null;
  const chunks = [];
  let size = 0;
  for await (const part of req.body) {
    size += part.byteLength;
    if (size > limit) return null;
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// Private store only. Create once with no overwrite, including parallel cold starts.
async function loadSecret(store, path = "configuration/v1/tickets.json") {
  let entry = await store.read(path);
  if (!entry) {
    const secret = randomBytes(48).toString("base64url");
    try {
      await store.write(path, { secret });
    } catch {
      // Another instance may have created the key first. Only use the persisted key.
    }
    entry = await store.read(path);
  }
  const secret = entry?.value?.secret;
  if (typeof secret !== "string" || secret.length !== 64) throw new Error("Missing ticket key");
  return secret;
}

async function current(req, store, forUpdate = req.method === "POST") {
  const [id, token, extra] = readCookie(req, session).split(".");
  if (extra !== undefined || !isId(id) || !isId(token)) return null;
  const entry = await store.read(studentFile(id), { forUpdate });
  const hash = digest(token);
  if (!entry?.value.sessions.some(x => x.hash === hash && x.expires > Date.now())) return null;
  return { ...entry, id, hash };
}

// The owner is configured for this deployment, never derived from signup order,
// an account number, request data or a client-provided role.
function isOwner(id, student, address, lookupKey) {
  const owner = normalizeEmail(address);
  return Boolean(owner && lookupKey && student.password && student.verified === true &&
    emailId(owner, lookupKey) === id);
}

export { cookie, current, digest, isId, isOwner, loadSecret, readCookie, reply, requestBody, session, studentFile };
