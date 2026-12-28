import { BlobPreconditionFailedError } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { sealData, unsealData } from "iron-session";
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { cookie, current, digest, grantName, isId, isOwner, loadSecret, readCookie, reply, requestBody, session, studentFile } from "./account-session.mjs";
import { studentName } from "./student-name.mjs";
import { consumeCode, prepareCode } from "./account-mail.mjs";
import { checkPassword, emailId, newPassword, normalizeEmail, passwordInput, passwordStudent } from "./student-password.mjs";
import lessons from "../app/courses/lessons.json" with { type: "json" };

const allowedLessons = new Set(lessons.map(({ id }) => id));
const challengeTTL = 120;
const sessionTTL = 12 * 60 * 60;
const ticket = "__Host-nc-ticket";
const profile = (id, student, owner = false) => ({
  ...(owner && { owner: true }),
  ...(student.password && studentName(student)),
  number: id.slice(0, 8), saved: student.saved,
  method: student.password ? "password" : "passkey", verified: student.verified === true,
});

const denied = () => reply({ error: "denied" }, 401, [cookie(ticket, "", 0)]);
const conflict = () => reply({ error: "changed" }, 409);
const unavailable = () => reply({ enabled: false, error: "unavailable" }, 503);

async function begin(action, rpID, password, removal) {
  const register = action === "register";
  const handle = randomBytes(32);
  const userName = "Nail Coach · " + handle.toString("base64url").slice(0, 8);
  const common = { rpID, timeout: challengeTTL * 1000 };
  const options = register ? await generateRegistrationOptions({
    ...common, rpName: "Nail Coach AI", userID: handle, userName, userDisplayName: userName,
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  }) : await generateAuthenticationOptions({
    ...common, userVerification: "required",
    ...(removal && { allowCredentials: [{ id: removal.value.key }] }),
  });
  const seal = await sealData({
    action, challenge: options.challenge, user: options.user?.id ?? removal?.id,
    sessionHash: removal?.hash, expires: Date.now() + common.timeout,
  }, { password, ttl: challengeTTL });
  return reply({ options }, 200, [cookie(ticket, seal, challengeTTL)]);
}

async function finish(req, body, store, origin, password) {
  const state = await unsealData(readCookie(req, ticket), { password, ttl: challengeTTL })
    .catch(() => null);
  const response = body.credential;
  if (!state || state.action !== body.mode || !(state.expires > Date.now()) ||
      !isId(state.challenge) || !response?.response) return denied();
  const registration = body.mode === "register";
  const id = registration ? state.user : response.response.userHandle;
  if (!isId(id)) return denied();
  const path = studentFile(id);
  const verify = {
    response, expectedOrigin: origin, expectedRPID: new URL(origin).hostname,
    expectedChallenge: state.challenge, requireUserVerification: true,
  };

  let student;
  let etag;
  if (registration) {
    const result = await verifyRegistrationResponse(verify).catch(() => null);
    if (!result?.verified) return denied();
    const { id: key, publicKey, counter } = result.registrationInfo.credential;
    if (response.id !== key || Buffer.byteLength(key, "base64url") > 1023 || await store.read(path)) return denied();
    student = { key, publicKey: Buffer.from(publicKey).toString("base64url"),
      counter, saved: [], sessions: [], used: [] };
  } else {
    const entry = await store.read(path, { forUpdate: true });
    if (!entry?.value.key || entry.value.key !== response.id) return denied();
    student = entry.value;
    etag = entry.etag;
    const result = await verifyAuthenticationResponse({
      ...verify, credential: {
        id: student.key, publicKey: Buffer.from(student.publicKey, "base64url"), counter: student.counter,
      },
    }).catch(() => null);
    if (!result?.verified) return denied();
    student.counter = result.authenticationInfo.newCounter;
  }

  // Consume the challenge together with the new session. Synced keys may always return counter 0.
  const now = Date.now();
  student.used = student.used.filter(x => x.expires > now);
  if (state.expires <= now || student.used.some(x => x.challenge === state.challenge)) return denied();
  if (student.used.length >= 12) return reply({ error: "busy" }, 429);
  student.used.push({ challenge: state.challenge, expires: state.expires });
  return startSession(store, { id, student, etag });
}

async function startSession(store, { id, student, etag }, deliver, owner = false) {
  const now = Date.now();
  const token = randomBytes(32).toString("base64url");
  if (!etag) student.registeredAt = now;
  student.lastActiveAt = now;
  student.sessions = student.sessions.filter(x => x.expires > now).slice(-4);
  student.sessions.push({ hash: digest(token), expires: now + sessionTTL * 1000 });
  await store.write(studentFile(id), student, etag);
  const sent = deliver && await deliver();
  return reply({ user: profile(id, student, owner), ...(sent && { verificationSent: true }) }, 200, [
    cookie(ticket, "", 0), cookie(session, id + "." + token, sessionTTL),
  ]);
}

// A deletion assertion is bound to one session, account and action. A normal
// login assertion or a credential belonging to another profile cannot be used.
async function confirmRemoval(req, found, response, origin, secret) {
  const state = await unsealData(readCookie(req, ticket), { password: secret, ttl: challengeTTL })
    .catch(() => null);
  if (state?.action !== "delete" || state.sessionHash !== found.hash || state.user !== found.id ||
      !(state.expires > Date.now()) || !isId(state.challenge) || !response?.response ||
      !found.value.key || response.id !== found.value.key ||
      (response.response.userHandle && response.response.userHandle !== found.id)) return false;
  const { key, publicKey, counter } = found.value;
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge: state.challenge, expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname, requireUserVerification: true,
    credential: { id: key, publicKey: Buffer.from(publicKey, "base64url"), counter },
  }).catch(() => null);
  return result?.verified === true;
}

const invalidCode = () => reply({ error: "invalidCode" }, 400);
const mailUnavailable = () => reply({ error: "mailUnavailable" }, 503);
const clearSession = () => [cookie(session, "", 0), cookie(ticket, "", 0), cookie(grantName, "", 0)];

export function createAccountHandler(origin, store, sendMail = null, defer = null, ownerEmail = null) {
  let key;
  let lookupKey;
  let pendingPasswords = 0;
  // Short-lived limits per warm function instance, in addition to per-account checks.
  const clients = new Map();
  function overLimit(req, scope = "all", limit = 60) {
    const address = req.headers.get("x-vercel-forwarded-for");
    if (!address) return false;
    const now = Date.now();
    const id = digest(scope + "/" + address);
    const current = clients.get(id);
    if (current && current.until > now) return ++current.count > limit;
    if (clients.size >= 2048) {
      for (const [key, item] of clients) if (item.until <= now) clients.delete(key);
      if (clients.size >= 2048) clients.delete(clients.keys().next().value);
    }
    clients.set(id, { count: 1, until: now + 60000 });
    return false;
  }
  async function accountProfile({ id, value }) {
    if (ownerEmail && sendMail && value.password && value.verified === true) {
      lookupKey ??= await loadSecret(store, "configuration/v1/password-lookup.json");
      return profile(id, value, isOwner(id, value, ownerEmail, lookupKey));
    }
    return profile(id, value);
  }

  async function mailKeys() {
    key ??= await loadSecret(store);
    lookupKey ??= await loadSecret(store, "configuration/v1/password-lookup.json");
  }

  async function sendReset(email, lang) {
    await mailKeys();
    const id = emailId(email, lookupKey);
    const path = studentFile(id);
    const entry = await store.read(path, { forUpdate: true });
    if (!entry?.value.password || entry.value.verified !== true) return;
    const deliver = prepareCode(entry.value, id, "reset", email, lang, key, sendMail);
    if (!deliver) return;
    await store.write(path, entry.value, entry.etag);
    await deliver();
  }

  async function reset(body) {
    const input = passwordInput({ ...body, mode: "register" });
    if (input.error) return reply({ error: input.error }, input.status);
    await mailKeys();
    const id = emailId(input.email, lookupKey);
    const path = studentFile(id);
    const entry = await store.read(path, { forUpdate: true });
    if (!entry?.value.password || entry.value.verified !== true ||
        !await consumeCode(entry, id, "reset", body.code, key, store, path)) return invalidCode();
    entry.value.password = await newPassword(input.password);
    entry.value.sessions = [];
    delete entry.value.adminCheck;
    await store.write(path, entry.value, entry.etag);
    return reply({ ok: true }, 200, clearSession());
  }

  async function handle(req) {
    if (new URL(req.url).origin !== origin || !store) {
      return req.method === "GET" ? reply({ enabled: false }) : unavailable();
    }
    if (req.method === "GET") {
      key ??= await loadSecret(store);
      const found = await current(req, store);
      return reply({ enabled: true, ...(sendMail && { mail: true }), user: found ? await accountProfile(found) : null });
    }
    if (req.method !== "POST") return reply({ error: "method" }, 405);
    if (req.headers.get("origin") !== origin ||
        req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply({ error: "denied" }, 403);
    }
    if (overLimit(req)) return reply({ error: "busy" }, 429);
    const body = await requestBody(req).catch(() => null);
    if (!body) return reply({ error: "invalid" }, 400);
    if (["forgot", "reset", "verify", "sendVerification"].includes(body.action)) {
      if (!sendMail) return mailUnavailable();
      if (overLimit(req, "email", 12)) return reply({ error: "busy" }, 429);
    }
    if (body.action === "forgot") {
      const email = normalizeEmail(body.email);
      if (!email) return reply({ error: "invalidEmail" }, 400);
      // On Vercel the lookup and delivery run after the same generic response
      // for unknown, unverified, rate-limited and verified addresses.
      const work = sendReset(email, body.lang).catch(() => {});
      if (defer) defer(work);
      else await work;
      return reply({ ok: true });
    }
    if (body.action === "reset") {
      if (pendingPasswords >= 4) return reply({ error: "busy" }, 429);
      pendingPasswords++;
      try { return await reset(body); }
      finally { pendingPasswords--; }
    }
    if (body.action === "password") {
      if (!["register", "login"].includes(body.mode)) return denied();
      const input = passwordInput(body);
      if (input.error) return reply({ error: input.error }, input.status);
      const name = input.register ? studentName(body) : null;
      if (input.register && !name.firstName) return reply({ error: "invalidName" }, 400);
      if (pendingPasswords >= 4 || overLimit(req, "password", 15) ||
          (input.register && overLimit(req, "registration", 5))) {
        return reply({ error: "busy" }, 429);
      }
      pendingPasswords++;
      try {
        lookupKey ??= await loadSecret(store, "configuration/v1/password-lookup.json");
        const result = await passwordStudent(input, lookupKey, store, studentFile);
        if (result.error) return reply({ error: result.error }, result.status);
        if (input.register) Object.assign(result.student, name);
        let deliver;
        if (input.register && sendMail) {
          await mailKeys();
          deliver = prepareCode(result.student, result.id, "verify", input.email, body.lang, key, sendMail);
        }
        return await startSession(store, result, deliver,
          Boolean(sendMail && isOwner(result.id, result.student, ownerEmail, lookupKey)));
      } finally {
        pendingPasswords--;
      }
    }
    if (body.action === "begin" && body.mode === "delete") {
      const found = await current(req, store);
      if (!found?.value.key || body.number !== found.id.slice(0, 8)) return denied();
      key ??= await loadSecret(store);
      return begin("delete", new URL(origin).hostname, key, found);
    }
    if (body.action === "begin" || body.action === "finish") {
      if (!["register", "login"].includes(body.mode)) return denied();
      key ??= await loadSecret(store);
      return body.action === "begin" ? begin(body.mode, new URL(origin).hostname, key)
        : finish(req, body, store, origin, key);
    }
    if (!["logout", "bookmark", "verify", "sendVerification", "delete", "updateName"].includes(body.action)) return reply({ error: "invalid" }, 400);
    const found = await current(req, store);
    if (!found) return reply({ error: "expired" }, 401, [cookie(session, "", 0)]);
    const { id, value, etag, hash } = found;
    if (body.number !== id.slice(0, 8)) return conflict();
    if (body.action === "updateName") {
      if (!value.password) return denied();
      const name = studentName(body);
      if (!name.firstName) return reply({ error: "invalidName" }, 400);
      Object.assign(value, name, { lastActiveAt: Date.now() });
      await store.write(studentFile(id), value, etag);
      return reply({ user: await accountProfile(found) });
    }
    if (body.action === "delete") {
      if (body.confirm !== true) return denied();
      if (value.password) {
        if (pendingPasswords >= 4 || overLimit(req, "password", 15)) return reply({ error: "busy" }, 429);
        pendingPasswords++;
        try {
          const error = await checkPassword(found, body.password, store, studentFile(id));
          if (error) return reply({ error: error.error }, error.status);
        } finally { pendingPasswords--; }
      } else {
        key ??= await loadSecret(store);
        if (!await confirmRemoval(req, found, body.credential, origin, key)) return denied();
      }
      if (!etag || !value.sessions.some(s => s.hash === hash && s.expires > Date.now())) return denied();
      await store.remove(studentFile(id), etag);
      return reply({ user: null }, 200, clearSession());
    }
    if (body.action === "sendVerification") {
      if (!value.password || value.verified) return denied();
      const email = normalizeEmail(body.email);
      await mailKeys();
      if (!email || emailId(email, lookupKey) !== id) return reply({ error: "wrongEmail" }, 400);
      const deliver = prepareCode(value, id, "verify", email, body.lang, key, sendMail);
      if (!deliver) return reply({ error: "retryLater" }, 429);
      await store.write(studentFile(id), value, etag);
      return await deliver() ? reply({ ok: true }) : mailUnavailable();
    }
    if (body.action === "verify") {
      await mailKeys();
      if (!value.password || value.verified ||
          !await consumeCode(found, id, "verify", body.code, key, store, studentFile(id))) return invalidCode();
      value.verified = true;
      value.lastActiveAt = Date.now();
      delete value.mailTimes; // Start a separate cooldown for password recovery.
      value.sessions = value.sessions.filter(s => s.hash === hash);
      await store.write(studentFile(id), value, etag);
      return reply({ user: await accountProfile(found) });
    }
    if (body.action === "logout") {
      value.sessions = value.sessions.filter(x => x.hash !== hash);
      if (value.adminCheck?.bound === hash) {
        delete value.adminCheck.challenge;
        delete value.adminCheck.bound;
      }
      await store.write(studentFile(id), value, etag);
      return reply({ user: null }, 200, clearSession());
    }
    if (!allowedLessons.has(body.lesson) || typeof body.save !== "boolean") {
      return reply({ error: "invalid" }, 400);
    }
    const others = value.saved.filter(lesson => lesson !== body.lesson);
    value.lastActiveAt = Date.now();
    value.saved = body.save ? [body.lesson, ...others] : others;
    await store.write(studentFile(id), value, etag);
    return reply({ user: await accountProfile(found) });
  }
  return async req => {
    try {
      return await handle(req);
    } catch (error) {
      return error instanceof BlobPreconditionFailedError ? conflict() : unavailable();
    }
  };
}
