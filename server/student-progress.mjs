import { BlobPreconditionFailedError } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { sealData, unsealData } from "iron-session";
import { digest, isId, loadSecret, reply, requestBody, studentFile } from "./account-session.mjs";
import lessons from "../app/courses/lessons.json" with { type: "json" };

// Only Packet 1 has production mobile lessons. Demo progress must stay local.
const catalog = new Set(lessons.map(lesson => lesson.id));
const steps = {"00.1": 7, "00.2": 8, "01.1": 9, "02.2": 9, "04.2": 9, "04.4": 10};
const packet = new Set(Object.keys(steps).filter(id => catalog.has(id)));
const secretPath = "configuration/v1/app-progress.json";
const linkTTL = 600;
const deviceTTL = 90 * 86400;
const levels = new Set(["beginner", "intermediate", "advanced"]);
const ids = (list, allowed) => Array.isArray(list) ? [...new Set(list.filter(id => allowed.has(id)))] : [];
const validTime = n => Number.isSafeInteger(n) && n > 0;
const validStep = (id, n) => Number.isInteger(n) && n >= 1 && n <= steps[id];
const activeDevices = student => (student.appDevices ?? []).filter(device => device.expires > Date.now());
const invalid = () => reply({ error: "invalid" }, 400);
const denied = () => reply({ error: "expired" }, 401);
const changed = () => reply({ error: "changed" }, 409);
const busy = () => reply({ error: "busy" }, 429);
const unavailable = () => reply({ error: "unavailable" }, 503);

function snapshot(student) {
  const data = student.appProgress ?? {};
  const completed = ids(data.completed, packet);
  const current = packet.has(data.current) && !completed.includes(data.current) ? data.current : null;
  return {
    current, step: current && validStep(current, data.step) ? data.step : null,
    completed, updatedAt: validTime(data.updatedAt) ? data.updatedAt : null,
  };
}

export function progressFields(student) {
  return student.appProgress ? { progress: snapshot(student) } : {};
}

export function learnerProgressFields(student) {
  const devices = activeDevices(student).length;
  const { level, current, completed, updatedAt } = student.learning ?? {};
  const done = ids(completed, catalog);
  return {
    ...progressFields(student), ...(devices && { devices }),
    ...(student.learning && { learning: {
      level: levels.has(level) ? level : "unknown",
      current: catalog.has(current) && !done.includes(current) ? current : null,
      completed: done, updatedAt: validTime(updatedAt) ? updatedAt : null,
    } }),
  };
}

// Separate short-lived pairing capability and revocable device grants. The
// website session, email and full profile are never sent to the mobile client.
async function issue(id, kind, ttl, password) {
  const nonce = randomBytes(32).toString("base64url");
  const expires = Date.now() + ttl * 1000;
  const sealed = await sealData({ kind, id, nonce, expires }, { password, ttl });
  return { sealed, record: { hash: digest(sealed), expires } };
}

export async function manageApps(store, found, action) {
  const { id, value, etag } = found;
  if (!etag || value.verified !== true) return reply({ error: "denied" }, 403);
  if (action === "unlinkApps") {
    delete value.appLink;
    delete value.appDevices;
    await store.write(studentFile(id), value, etag);
    return reply({ ok: true });
  }
  const key = await loadSecret(store, secretPath);
  const { sealed, record } = await issue(id, "pair-v1", linkTTL, key);
  value.appLink = record;
  await store.write(studentFile(id), value, etag);
  return reply({ code: sealed, expiresAt: record.expires });
}

function validDelta(body) {
  const { current, step, completed, baseUpdatedAt } = body;
  return Object.keys(body).length === 5 && (baseUpdatedAt === null || validTime(baseUpdatedAt)) &&
    (current === null ? step === null : packet.has(current) && validStep(current, step)) &&
    Array.isArray(completed) && completed.length <= packet.size &&
    ids(completed, packet).length === completed.length && !completed.includes(current);
}

// App completion is self-reported, never a grade, an instructor approval or
// a certificate. Late offline deltas can add completions but cannot rewind
// another device's more recent position. Replays require no additional write.
function merge(previous, body) {
  const completed = [...new Set([...previous.completed, ...body.completed])];
  let { current, step } = previous;
  if (body.baseUpdatedAt === previous.updatedAt && body.current && !completed.includes(body.current)) {
    current = body.current;
    step = body.step;
  }
  if (completed.includes(current)) current = step = null;
  if (current === previous.current && step === previous.step && completed.length === previous.completed.length) {
    return previous;
  }
  return { current, step, completed, updatedAt: Math.max(Date.now(), (previous.updatedAt ?? 0) + 1) };
}

export function createProgressHandler(origin, store) {
  let key;
  const buckets = new Map();
  function overLimit(address) {
    if (!address) return false;
    const id = digest(address);
    const old = buckets.get(id);
    if (old && old.until > Date.now()) return ++old.count > 60;
    if (buckets.size >= 2048) buckets.delete(buckets.keys().next().value);
    buckets.set(id, { count: 1, until: Date.now() + 60000 });
    return false;
  }

  return async req => {
    try {
      if (req.method !== "POST") return reply({ error: "method" }, 405);
      if (!store || new URL(req.url).origin !== origin) return unavailable();
      const source = req.headers.get("origin");
      if ((source !== null && source !== origin) || req.headers.get("sec-fetch-site") === "cross-site" ||
          req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
        return reply({ error: "denied" }, 403);
      }
      if (overLimit(req.headers.get("x-vercel-forwarded-for"))) return busy();
      const body = await requestBody(req).catch(() => null);
      if (!["pair", "read", "sync", "disconnect"].includes(body?.action)) return invalid();
      const pair = body.action === "pair";
      if (body.action === "sync" ? !validDelta(body) : Object.keys(body).length !== (pair ? 2 : 1)) return invalid();
      const credential = pair ? body.code : /^Bearer (\S+)$/.exec(req.headers.get("authorization"))?.[1];
      if (typeof credential !== "string" || credential.length > 1024 || !credential.startsWith("Fe26.2*")) return denied();
      // Only the authenticated website may provision a new key.
      key ??= (await store.read(secretPath))?.value.secret;
      if (typeof key !== "string" || key.length !== 64) return denied();
      const ticket = await unsealData(credential, { password: key, ttl: pair ? linkTTL : deviceTTL }).catch(() => null);
      if (!isId(ticket?.id) || !isId(ticket.nonce) || ticket.kind !== (pair ? "pair-v1" : "device-v1") ||
          !(ticket.expires > Date.now())) return denied();
      const path = studentFile(ticket.id);
      const entry = await store.read(path, { forUpdate: body.action !== "read" });
      const student = entry?.value;
      if (!entry?.etag || student?.verified !== true || (!student.password && !student.key)) return denied();
      const devices = activeDevices(student);
      const hash = digest(credential);
      const number = ticket.id.slice(0, 8);
      const progress = snapshot(student);
      if (pair) {
        if (student.appLink?.hash !== hash || !(student.appLink.expires > Date.now())) return denied();
        const { sealed, record } = await issue(ticket.id, "device-v1", deviceTTL, key);
        student.appDevices = [...devices.slice(-4), record];
        delete student.appLink;
        await store.write(path, student, entry.etag);
        return reply({ number, token: sealed, progress });
      }
      if (!devices.some(device => device.hash === hash)) return denied();
      if (body.action === "disconnect") {
        student.appDevices = devices.filter(device => device.hash !== hash);
        await store.write(path, student, entry.etag);
        return reply({ ok: true });
      }
      if (body.action === "read") return reply({ number, progress });
      const next = merge(progress, body);
      if (next !== progress) {
        student.appProgress = next;
        await store.write(path, student, entry.etag);
      }
      return reply({ number, progress: next });
    } catch (error) {
      return error instanceof BlobPreconditionFailedError ? changed() : unavailable();
    }
  };
}
