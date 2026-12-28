import { courseAccess } from "./study-books.mjs";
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
import { studyAccess } from "./study-access.mjs";
import { studyFields } from "./student-study.mjs";
import { learnerProgressFields, manageApps } from "./student-progress.mjs";
import { recordVisit } from "./student-visits.mjs";
import { bindEmail, identityFields, invalidExperience, invalidYears, matchesAddress, readEmail } from "./student-contact.mjs";
import { consumeCode, prepareCode } from "./account-mail.mjs";
import { checkPassword, emailId, newPassword, normalizeEmail, passwordInput, passwordStudent } from "./student-password.mjs";
import lessons from "../app/courses/lessons.json" with { type: "json" };

const allowedLessons = new Set(lessons.map(({ id }) => id));
const challengeTTL = 120;
const sessionTTL = 12 * 60 * 60;
const ticket = "__Host-nc-ticket";
const profile = (id, student, email, owner = false) => ({
  ...(owner && { owner: true }),
  ...identityFields(student),
  ...learnerProgressFields(student),
  ...(email && { email }),
  number: id.slice(0, 8), saved: student.saved,
  method: student.password ? "password" : "passkey", verified: student.verified === true,
});

const denied = () => reply({ error: "denied" }, 401, [cookie(ticket, "", 0)]);
const conflict = () => reply({ error: "changed" }, 409);
const unavailable = () => reply({ enabled: false, error: "unavailable" }, 503);

async function begin(action, rpID, password, removal, enrollment) {
  const register = action === "register";
  const handle = register ? Buffer.from(enrollment.id, "base64url") : null;
  const userName = register ? "Nail Coach · " + enrollment.id.slice(0, 8) : "";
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
    enrollment, sessionHash: removal?.hash, expires: Date.now() + common.timeout,
  }, { password, ttl: challengeTTL });
  return reply({ options }, 200, [cookie(ticket, seal, challengeTTL)]);
}

async function finish(req, body, store, origin, password, lookupKey, sendMail, accountProfile) {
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
  let deliver;
  if (registration) {
    // Only accept the identity sealed when the user started this exact ceremony.
    // This also rejects old, anonymous registration tickets across a deployment.
    const enrollment = state.enrollment;
    const name = identityFields(enrollment);
    const email = normalizeEmail(enrollment?.email);
    if (!name.firstName || enrollment.id !== id || !matchesAddress(email, id, lookupKey)) return denied();
    const result = await verifyRegistrationResponse(verify).catch(() => null);
    if (!result?.verified) return denied();
    const { id: key, publicKey, counter } = result.registrationInfo.credential;
    if (response.id !== key || Buffer.byteLength(key, "base64url") > 1023) return denied();
    if (await store.read(path)) return reply({ error: "taken" }, 409, [cookie(ticket, "", 0)]);
    student = { key, publicKey: Buffer.from(publicKey).toString("base64url"),
      ...name, counter, saved: [], sessions: [], used: [] };
    await bindEmail(student, id, email, lookupKey);
    if (sendMail) deliver = prepareCode(student, id, "verify", email, enrollment.lang, password, sendMail);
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
  return startSession(store, { id, student, etag }, deliver, accountProfile);
}

async function startSession(store, { id, student, etag }, deliver, accountProfile) {
  const now = Date.now();
  const token = randomBytes(32).toString("base64url");
  if (!etag) student.registeredAt = now;
  recordVisit(student, now);
  student.lastLoginAt = now;
  student.lastActiveAt = now;
  student.sessions = student.sessions.filter(x => x.expires > now).slice(-4);
  student.sessions.push({ hash: digest(token), expires: now + sessionTTL * 1000 });
  await store.write(studentFile(id), student, etag);
  const sent = deliver && await deliver();
  return reply({ user: await accountProfile({ id, value: student }), ...(sent && { verificationSent: true }) }, 200, [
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

export function createAccountHandler(origin, store, sendMail = null, defer = null, ownerEmail = null, packet = null) {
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
    if (value.contact || (ownerEmail && sendMail && value.password && value.verified === true)) {
      lookupKey ??= await loadSecret(store, "configuration/v1/password-lookup.json");
    }
    const owner = Boolean(sendMail && isOwner(id, value, ownerEmail, lookupKey));
    const email = (await readEmail(value, id, lookupKey)) ?? (owner ? normalizeEmail(ownerEmail) : null);
    const user = profile(id, value, email, owner);
    // The trial must never make normal sign-in unavailable.
    if (await studyAccess(store,ownerEmail,packet,id,value).catch(() => false)) {
      return { ...user, studyAccess: true, ...courseAccess(packet), ...studyFields(value) };
    }
    return user;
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
    if (!entry.value.contact) await bindEmail(entry.value, id, input.email, lookupKey);
    entry.value.sessions = [];
    delete entry.value.adminCheck;
    delete entry.value.appLink;
    delete entry.value.appDevices;
    await store.write(path, entry.value, entry.etag);
    return reply({ ok: true }, 200, clearSession());
  }

  async function handle(req) {
    if (new URL(req.url).origin !== origin || !store) {
      return req.method === "GET" ? reply({ enabled: false }) : unavailable();
    }
    if (req.method === "GET") {
      // The public catalog only needs the two entitlements, never a profile or lesson data.
      if (new URL(req.url).searchParams.get("view") === "courses") {
        const found = await current(req, store);
        const allowed = found && await studyAccess(store,ownerEmail,packet,found.id,found.value);
        return reply({ user: allowed ? { verified: true, studyAccess: true, gelAccess: !!packet.gel, ...courseAccess(packet) } : null });
      }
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
    if (body.action === "visit") {
      const found = await current(req, store);
      if (!found) return reply({ error: "expired" }, 401);
      if (recordVisit(found.value, Date.now(), true)) {
        await store.write(studentFile(found.id), found.value, found.etag);
      }
      return reply({ ok: true });
    }
    if (body.action === "updateName" || (body.mode === "register" &&
        ["begin", "password"].includes(body.action))) {
      if (invalidYears(body.years)) return reply({ error: "invalidYears" }, 400);
      if (invalidExperience(body.experience)) return reply({ error: "invalidExperience" }, 400);
    }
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
      const name = input.register ? identityFields(body) : null;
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
        // Existing password users supply their address on a successful sign-in.
        // Reuse the authenticated address without changing the ID or verification.
        if (!result.student.contact) await bindEmail(result.student, result.id, input.email, lookupKey);
        let deliver;
        if (input.register && sendMail) {
          await mailKeys();
          deliver = prepareCode(result.student, result.id, "verify", input.email, body.lang, key, sendMail);
        }
        return await startSession(store, result, deliver, accountProfile);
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
      if (body.action === "begin" && body.mode === "register") {
        const email = normalizeEmail(body.email);
        const name = identityFields(body);
        if (!email) return reply({ error: "invalidEmail" }, 400);
        if (!name.firstName) return reply({ error: "invalidName" }, 400);
        if (overLimit(req, "registration", 5)) return reply({ error: "busy" }, 429);
        await mailKeys();
        const id = emailId(email, lookupKey);
        if (await store.read(studentFile(id))) return reply({ error: "taken" }, 409);
        const lang = ["en", "uk", "es", "ru"].includes(body.lang) ? body.lang : "en";
        return begin("register", new URL(origin).hostname, key, null, { id, email, ...name, lang });
      }
      if (body.mode === "register") await mailKeys();
      key ??= await loadSecret(store);
      return body.action === "begin" ? begin("login", new URL(origin).hostname, key)
        : finish(req, body, store, origin, key, lookupKey, sendMail, accountProfile);
    }
    if (!["logout", "bookmark", "verify", "sendVerification", "delete", "updateName", "linkApp", "unlinkApps"].includes(body.action)) return reply({ error: "invalid" }, 400);
    const found = await current(req, store);
    if (!found) return reply({ error: "expired" }, 401, [cookie(session, "", 0)]);
    const { id, value, etag, hash } = found;
    if (body.number !== id.slice(0, 8)) return conflict();
    if (body.action === "linkApp" || body.action === "unlinkApps") {
      if (body.action === "linkApp" && overLimit(req, "link", 6)) return reply({ error: "busy" }, 429);
      return manageApps(store, found, body.action);
    }
    if (body.action === "updateName") {
      const name = identityFields(body);
      if (!name.firstName) return reply({ error: "invalidName" }, 400);
      await mailKeys();
      const stored = await readEmail(value, id, lookupKey);
      const email = body.email === undefined
        ? stored ?? (isOwner(id, value, ownerEmail, lookupKey) ? normalizeEmail(ownerEmail) : null)
        : normalizeEmail(body.email);
      if (!email) return reply({ error: "invalidEmail" }, 400);
      if (!matchesAddress(email, id, lookupKey)) return reply({ error: "wrongEmail" }, 400);
      if (!stored) await bindEmail(value, id, email, lookupKey);
      if (body.experience === "") delete value.experience;
      if (body.years === null) delete value.years;
      recordVisit(value);
      Object.assign(value, name, { lastActiveAt: Date.now() });
      const deliver = !stored && !value.verified && sendMail &&
        prepareCode(value, id, "verify", email, body.lang, key, sendMail);
      await store.write(studentFile(id), value, etag);
      const sent = deliver && await deliver();
      return reply({ user: await accountProfile(found), ...(sent && { verificationSent: true }) });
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
      if ((!value.password && !value.key) || value.verified) return denied();
      const email = normalizeEmail(body.email);
      await mailKeys();
      if (!matchesAddress(email, id, lookupKey)) return reply({ error: "wrongEmail" }, 400);
      if (!value.contact) await bindEmail(value, id, email, lookupKey);
      const deliver = prepareCode(value, id, "verify", email, body.lang, key, sendMail);
      if (!deliver) return reply({ error: "retryLater" }, 429);
      await store.write(studentFile(id), value, etag);
      return await deliver() ? reply({ ok: true }) : mailUnavailable();
    }
    if (body.action === "verify") {
      await mailKeys();
      if ((!value.password && !value.key) || value.verified ||
          !await consumeCode(found, id, "verify", body.code, key, store, studentFile(id))) return invalidCode();
      recordVisit(value);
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
    recordVisit(value);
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
