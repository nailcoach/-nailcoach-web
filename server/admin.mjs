import { randomBytes } from "node:crypto";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { consumeCode, prepareCode } from "./account-mail.mjs";
import {
  cookie, current, digest, grantName, isId, isOwner, loadSecret, readCookie, reply, requestBody, studentFile,
} from "./account-session.mjs";
import { normalizeEmail } from "./student-password.mjs";
import { mentorReviews } from "./mentor-reviews.mjs";
import { directory, saveLearning, setStudyAccess } from "./student-admin-directory.mjs";

const reviewActions = new Set(["reviews", "saveReview", "approveReview", "dismissReview", "reopenReview"]);
const grantTTL = 15 * 60_000;
const error = (message, status) => reply({ error: message }, status);
const locked = req => req.method === "GET" ? reply({ state: "locked" }) : error("denied", 403);

function liveSession(entry) {
  return entry?.value.sessions.find(s => s.hash === entry.hash && s.expires > Date.now());
}

function grantExpiry(req, entry) {
  const token = readCookie(req, grantName);
  const grant = liveSession(entry)?.admin;
  if (!grant || !isId(token) || grant.hash !== digest(token) || !(grant.expires > Date.now())) return null;
  return grant.expires;
}

// Grant only the configured, verified password account access, with a separate
// short-lived proof tied to the current browser session. No role is accepted from the client.
export function createAdminHandler(origin, store, sendMail, ownerEmail, packet = null) {
  const owner = normalizeEmail(ownerEmail);
  let lookupKey;
  let codeKey;
  let reads = [];
  async function authorized(req, forUpdate) {
    const found = await current(req, store, forUpdate);
    if (!found?.value.password || found.value.verified !== true) return null;
    lookupKey ??= await loadSecret(store, "configuration/v1/password-lookup.json");
    return isOwner(found.id, found.value, owner, lookupKey) ? found : null;
  }

  async function handle(req) {
    if (req.method !== "GET" && req.method !== "POST") return error("method", 405);
    const source = req.headers.get("origin");
    const site = req.headers.get("sec-fetch-site");
    if (!owner || !store || !sendMail || new URL(req.url).origin !== origin ||
        (site && site !== "same-origin") || (source !== null && source !== origin)) return locked(req);
    if (req.method === "GET") {
      const found = await authorized(req, false);
      if (!found) return locked(req);
      const expiresAt = grantExpiry(req, found);
      return reply(expiresAt ? { state: "ready", expiresAt } : { state: "challenge" });
    }
    if (source !== origin || req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return locked(req);
    }
    const body = await requestBody(req).catch(() => null);
    const reviewing = reviewActions.has(body?.action);
    const directoryAction = reviewing || ["list", "lookup", "saveLearning", "setStudyAccess"].includes(body?.action);
    if (!directoryAction && !["send", "verify", "logout"].includes(body?.action)) return error("invalid", 400);
    const found = await authorized(req, !directoryAction);
    if (!found) return locked(req);
    const { id, hash, etag, value } = found;
    const active = liveSession(found);
    if (!active) return locked(req);
    if (directoryAction) {
      if (!grantExpiry(req, found)) return error("expired", 401);
      // Bound bursts of expensive directory reads per warm instance.
      const now = Date.now();
      reads = reads.filter(time => time > now - 60_000);
      if (reads.length >= 40) return error("busy", 429);
      reads.push(now);
      const stillAuthorized = async () => Boolean(grantExpiry(req, await authorized(req, false)));
      let result;
      if (reviewing) result = await mentorReviews(store, body, stillAuthorized);
      else if (body.action === "setStudyAccess") result = await setStudyAccess(store, lookupKey, body, stillAuthorized, owner, packet);
      else if (body.action === "saveLearning") result = await saveLearning(store, lookupKey, body, stillAuthorized, owner, packet);
      else result = await directory(store, lookupKey, body, owner, packet);
      // Discard in-flight data if the session was closed meanwhile.
      if (result.error === "expired" || !await stillAuthorized()) return error("expired", 401);
      if (result.error) return error(result.error, result.error === "changed" ? 409 : 400);
      return reply(result);
    }

    const path = studentFile(id);
    if (body.action === "logout") {
      delete active.admin;
      if (value.adminCheck?.bound === hash) {
        delete value.adminCheck.challenge;
        delete value.adminCheck.bound;
      }
      await store.write(path, value, etag);
      return reply({ ok: true }, 200, [cookie(grantName, "", 0)]);
    }

    codeKey ??= await loadSecret(store, "configuration/v1/admin-codes.json");
    const bucket = value.adminCheck ??= {};
    if (body.action === "send") {
      const deliver = prepareCode(bucket, id, "admin", owner, body.lang, codeKey, sendMail);
      if (!deliver) return error("retryLater", 429);
      bucket.bound = hash;
      await store.write(path, value, etag);
      return await deliver() ? reply({ ok: true }) : error("mailUnavailable", 503);
    }

    if (bucket.bound !== hash ||
        !await consumeCode(found, id, "admin", body.code, codeKey, store, path, bucket)) {
      return error("invalidCode", 400);
    }
    delete bucket.bound;
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    const expiresAt = Math.min(now + grantTTL, active.expires);
    if (expiresAt <= now) return error("expired", 401);
    for (const item of value.sessions) delete item.admin;
    active.admin = { hash: digest(token), expires: expiresAt };
    await store.write(path, value, etag);
    return reply({ state: "ready", expiresAt }, 200, [
      cookie(grantName, token, Math.floor((expiresAt - now) / 1000)),
    ]);
  }

  return async req => {
    try {
      return await handle(req);
    } catch (err) {
      return err instanceof BlobPreconditionFailedError ? error("changed", 409) : error("unavailable", 503);
    }
  };
}
