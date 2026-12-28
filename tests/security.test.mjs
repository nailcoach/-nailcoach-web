import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { createAccountHandler } from "../server/student-account.mjs";
import { resendDelivery } from "../server/account-mail.mjs";

const origin = "https://academy.example";
const url = origin + "/api/account";
const email = "learner@example.com";
const other = "another@example.com";
const password = "Silver morning #42";
const replacement = "Coral dusk #53";
const name = { firstName: "Léa", lastName: "Ríos" };
const login = { action: "password", mode: "login", email, password };
const forgot = { action: "forgot", email, lang: "uk" };
const reset = { action: "reset", email, password: replacement };

function fixture(t, delivery) {
  const rows = new Map();
  const outbox = [];
  const send = async message => { outbox.push(message); };
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const store = {
    async read(path) { return structuredClone(rows.get(path) ?? null); },
    async write(path, value, etag) {
      if (rows.get(path)?.etag !== etag) throw new BlobPreconditionFailedError();
      rows.set(path, { value: structuredClone(value), etag: crypto.randomUUID() });
    },
    async remove(path, etag) {
      if (!etag || rows.get(path)?.etag !== etag) throw new BlobPreconditionFailedError();
      rows.delete(path);
    },
  };
  let handler = createAccountHandler(origin, store, delivery === undefined ? send : delivery);
  async function post(data, cookie = "", source = origin) {
    const response = await handler(new Request(url, {
      method: "POST", headers: { origin: source, "Content-Type": "application/json", cookie },
      body: JSON.stringify(data),
    }));
    assert.match(response.headers.get("cache-control"), /no-store/);
    const session = response.headers.getSetCookie().find(item => item.startsWith("__Host-nc-session="));
    const body = await response.json();
    return { status: response.status, body, cookie: session?.split(";")[0] };
  }
  const get = async cookie => (await handler(new Request(url, { headers: { cookie } }))).json();
  async function register(address = email) {
    const result = await post({ ...login, ...name, email: address, mode: "register", lang: "ru" });
    assert.equal(result.status, 200);
    assert.ok(result.cookie);
    assert.equal(result.body.user.method, "password");
    assert.equal(result.body.user.email, address);
    assert.equal(result.body.user.verified, false);
    return { ...result, number: result.body.user.number };
  }
  return {
    rows, store, outbox, post, get, register,
    advance(ms) { now += ms; },
    reconnect() { handler = createAccountHandler(origin, store, send); },
  };
}

function clientError(result, error) {
  assert.ok(result.status >= 400 && result.status < 500, "Expected a client error");
  if (error) assert.equal(result.body.error, error);
}

async function verified(f) {
  const student = await f.register();
  assert.equal(student.body.verificationSent, true);
  const { code } = f.outbox[0];
  const result = await f.post({ action: "verify", number: student.number, code }, student.cookie);
  assert.equal(result.status, 200);
  assert.equal(result.body.user.verified, true);
  return student;
}

test("existing accounts can verify when mail is enabled later, only for their own address", async t => {
  const f = fixture(t, null);
  const { number, cookie, body } = await f.register();
  assert.ok(!body.verificationSent);
  assert.ok(!(await f.get(cookie)).mail);
  const request = { action: "sendVerification", number, email, lang: "es" };
  for (const data of [request, forgot]) {
    const result = await f.post(data, cookie);
    assert.equal(result.status, 503);
    assert.equal(result.body.error, "mailUnavailable");
  }
  f.reconnect();
  assert.equal((await f.get(cookie)).mail, true);
  clientError(await f.post(request));
  clientError(await f.post(request, cookie, "https://other.example"));
  clientError(await f.post({ ...request, email: other }, cookie), "wrongEmail");
  assert.equal(f.outbox.length, 0);
  const sent = await f.post(request, cookie);
  assert.deepEqual(sent.body, { ok: true });
  const { code, to, lang, purpose } = f.outbox[0];
  assert.match(code, /^\d{8}$/);
  assert.deepEqual([to, lang, purpose], [email, "es", "verify"]);
  const records = JSON.stringify([...f.rows]);
  assert.ok(!records.includes(email) && !records.includes('"' + code + '"'));
  clientError(await f.post(request, cookie), "retryLater");
  assert.equal(f.outbox.length, 1);
  const verify = { action: "verify", number, code };
  clientError(await f.post(verify));
  clientError(await f.post({ ...reset, code }));
  assert.equal((await f.post(verify, cookie)).body.user.verified, true);
  assert.equal((await f.get(cookie)).user.verified, true);
  clientError(await f.post(verify, cookie));
});

test("verification expires after ten minutes and stops after five wrong codes", async t => {
  const f = fixture(t);
  const { cookie, number } = await f.register();
  const verify = { action: "verify", number, code: f.outbox[0].code };
  f.advance(600_001);
  clientError(await f.post(verify, cookie), "invalidCode");
  assert.equal((await f.post({ action: "sendVerification", number, email }, cookie)).status, 200);
  const code = f.outbox.at(-1).code;
  const wrong = code === "00000000" ? "00000001" : "00000000";
  for (let i = 0; i < 5; i++) clientError(await f.post({ ...verify, code: wrong }, cookie));
  f.reconnect();
  clientError(await f.post({ ...verify, code }, cookie));
  assert.equal((await f.get(cookie)).user.verified, false);
});

test("recovery hides account status, preserves bookmarks and ends all sessions on reset", async t => {
  const f = fixture(t);
  const { cookie, number } = await f.register();
  const unknown = await f.post({ ...forgot, email: other });
  assert.deepEqual(unknown.body, { ok: true });
  assert.deepEqual(await f.post(forgot), unknown);
  assert.equal(f.outbox.length, 1);
  assert.equal((await f.post({ action: "verify", number, code: f.outbox[0].code }, cookie)).status, 200);
  const second = await f.post(login);
  assert.equal(second.status, 200);
  assert.equal((await f.post({ action: "bookmark", number, lesson: "00.2", save: true }, cookie)).status, 200);
  // Verification must not delay the first recovery email.
  assert.deepEqual(await f.post(forgot), unknown);
  assert.deepEqual(await f.post(forgot), unknown);
  assert.equal(f.outbox.length, 2);
  const { code, purpose, to, lang } = f.outbox[1];
  assert.match(code, /^\d{8}$/);
  assert.deepEqual([purpose, to, lang], ["reset", email, "uk"]);
  clientError(await f.post({ ...reset, code, password: "TooShort" }), "missingSymbol");
  assert.equal((await f.get(cookie)).user.verified, true);
  const result = await f.post({ ...reset, code });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true });
  assert.ok(!result.cookie || result.cookie.endsWith("="));
  f.reconnect();
  for (const session of [cookie, second.cookie]) assert.equal((await f.get(session)).user, null);
  clientError(await f.post({ ...reset, code }), "invalidCode");
  clientError(await f.post(login), "credentials");
  const fresh = await f.post({ ...login, password: replacement });
  assert.deepEqual(fresh.body.user, { method: "password", verified: true, saved: ["00.2"], number, email, ...name });
});

test("expired reset code cannot change credentials", async t => {
  const f = fixture(t);
  const { cookie } = await verified(f);
  f.advance(60_001);
  await f.post(forgot);
  assert.equal(f.outbox.at(-1).purpose, "reset");
  f.advance(600_001);
  clientError(await f.post({ ...reset, code: f.outbox.at(-1).code }), "invalidCode");
  assert.equal((await f.get(cookie)).user.verified, true);
  assert.equal((await f.post(login)).status, 200);
});

test("deletion requires consent, live session and correct password, and erases only this profile", async t => {
  const f = fixture(t, null);
  const { cookie, number } = await f.register();
  const second = await f.post(login);
  const neighbor = await f.register(other);
  const remove = { action: "delete", number, confirm: true, password };
  clientError(await f.post(remove));
  clientError(await f.post(remove, cookie, "https://other.example"));
  clientError(await f.post({ ...remove, confirm: false }, cookie));
  clientError(await f.post({ ...remove, number: neighbor.number }, cookie));
  clientError(await f.post({ ...remove, password: undefined }, cookie));
  clientError(await f.post({ ...remove, password: replacement }, cookie), "credentials");
  assert.equal((await f.get(cookie)).user.number, number);
  const result = await f.post(remove, cookie);
  assert.deepEqual(result.body, { user: null });
  assert.equal(result.cookie, "__Host-nc-session=");
  assert.equal((await f.get(cookie)).user, null);
  assert.equal((await f.get(second.cookie)).user, null);
  assert.equal((await f.get(neighbor.cookie)).user.number, neighbor.number);
  clientError(await f.post(login), "credentials");
  const recreated = await f.register();
  assert.deepEqual(recreated.body.user.saved, []);
  assert.equal((await f.get(second.cookie)).user, null);
});

test("passkeys and passwords cannot register another account at the same address", async t => {
  const f = fixture(t);
  const passwordAccount = await f.register();
  const begin = { action: "begin", mode: "register", ...name, email: email.toUpperCase() };
  const duplicateKey = await f.post(begin);
  assert.equal(duplicateKey.status, 409);
  assert.deepEqual(duplicateKey.body, { error: "taken" });
  assert.equal(duplicateKey.cookie, undefined);
  assert.deepEqual((await f.get(passwordAccount.cookie)).user, passwordAccount.body.user);

  // Seed an already authenticated passkey profile at the server-issued user handle.
  const enrollment = await f.post({ ...begin, email: other });
  assert.equal(enrollment.status, 200);
  const id = enrollment.body.options.user.id;
  const number = id.slice(0, 8);
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("base64url");
  const cookie = "__Host-nc-session=" + id + "." + token;
  const path = "students/v1/" + id + ".json";
  await f.store.write(path, {
    key: randomBytes(32).toString("base64url"), saved: ["00.2"], used: [],
    sessions: [{ hash, expires: Date.now() + 60_000 }],
  });
  const before = structuredClone(f.rows);
  const duplicatePassword = await f.post({ ...login, ...name, mode: "register", email: other.toUpperCase() });
  assert.equal(duplicatePassword.status, 409);
  assert.deepEqual(duplicatePassword.body, { error: "taken" });
  assert.equal(duplicatePassword.cookie, undefined);
  const edit = { action: "updateName", number, ...name, experience: "working", years: 4, lang: "es" };
  clientError(await f.post({ ...edit, email }, cookie), "wrongEmail");
  assert.deepEqual(f.rows, before);
  assert.equal(f.outbox.length, 1);
  const result = await f.post({ ...edit, email: other, owner: true, verified: true }, cookie);
  const user = { number, ...name, email: other, method: "passkey", verified: false,
    saved: ["00.2"], experience: "working", years: 4 };
  assert.deepEqual(result.body, { user, verificationSent: true });
  assert.equal(f.outbox.length, 2);
  const { to, lang, purpose, code } = f.outbox.at(-1);
  assert.deepEqual([to, lang, purpose], [other, "es", "verify"]);
  const verification = await f.post({ action: "verify", number, code }, cookie);
  assert.deepEqual(verification.body, { user: { ...user, verified: true } });
  f.reconnect();
  assert.deepEqual((await f.get(cookie)).user, verification.body.user);
  const recovery = await f.post({ ...forgot, email: other });
  assert.deepEqual(recovery.body, { ok: true });
  assert.equal(f.outbox.length, 2);
  clientError(await f.post({ ...reset, email: other, code }), "invalidCode");
  clientError(await f.post({ ...login, email: other }), "credentials");
  assert.deepEqual((await f.get(cookie)).user, verification.body.user);
  assert.deepEqual((await f.get(passwordAccount.cookie)).user, passwordAccount.body.user);
  const records = JSON.stringify([...f.rows]).toLowerCase();
  assert.ok(!records.includes(email) && !records.includes(other));
});

test("a contact copied between records cannot expose another student's email", async t => {
  const f = fixture(t);
  const a = await f.register();
  const b = await f.register(other);
  const student = cookie => f.rows.get("students/v1/" + cookie.split("=")[1].split(".")[0] + ".json").value;
  const first = student(a.cookie);
  const second = student(b.cookie);
  assert.equal(typeof first.contact, "string");
  assert.equal(typeof second.contact, "string");
  assert.notEqual(first.contact, second.contact);
  const records = JSON.stringify([...f.rows]).toLowerCase();
  assert.ok(!records.includes(email) && !records.includes(other));
  first.contact = second.contact;
  f.reconnect();
  const restored = (await f.get(a.cookie)).user;
  assert.equal(restored.number, a.number);
  assert.equal(restored.email, undefined);
  assert.deepEqual((await f.get(b.cookie)).user, b.body.user);
});

test("passkey accounts require fresh user verification before removal", async t => {
  const f = fixture(t);
  const id = randomBytes(32).toString("base64url");
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("base64url");
  const cookie = "__Host-nc-session=" + id + "." + token;
  const number = id.slice(0, 8);
  await f.store.write("students/v1/" + id + ".json", {
    key: randomBytes(32).toString("base64url"), saved: [], used: [],
    sessions: [{ hash, expires: Date.now() + 60_000 }],
  });
  assert.equal((await f.get(cookie)).user.method, "passkey");
  const begin = { action: "begin", mode: "delete", number };
  clientError(await f.post(begin));
  const result = await f.post(begin, cookie);
  assert.equal(result.body.options.userVerification, "required");
  clientError(await f.post({ action: "delete", number, password, confirm: true }, cookie));
  assert.equal((await f.get(cookie)).user.number, number);
});

test("mail is disabled without a secret and sends localized single-recipient messages when configured", async t => {
  assert.equal(resendDelivery(), null);
  assert.equal(resendDelivery("   "), null);
  const sent = [];
  t.mock.method(globalThis, "fetch", async (endpoint, options) => {
    assert.equal(endpoint, "https://api.resend.com/emails");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    sent.push(JSON.parse(options.body));
    return Response.json({ id: "mock-message" });
  });
  const deliver = resendDelivery("test-only");
  for (const lang of ["en", "es", "ru", "uk"]) {
    for (const purpose of ["verify", "reset"]) {
      await deliver({ lang, purpose, to: email, code: "01234567" });
      const mail = sent.at(-1);
      assert.equal(mail.from, "Nail Coach AI <no-reply@mail.nailcoachai.com>");
      assert.deepEqual(mail.to, [email]);
      assert.match(mail.text, /\b01234567\b/);
      assert.doesNotMatch(mail.subject, /01234567/);
      assert.doesNotMatch(mail.text, /test-only/);
    }
  }
  assert.equal(new Set(sent.map(entry => entry.subject)).size, 8);
});

test("mail provider errors do not count as delivered messages", async t => {
  const deliver = resendDelivery("test-only");
  const message = { lang: "ru", purpose: "verify", to: email, code: "01234567" };
  const results = [Response.json({}, { status: 429 }), Response.json({})];
  t.mock.method(globalThis, "fetch", async () => results.shift());
  await assert.rejects(deliver(message), /Mail delivery unavailable/);
  await assert.rejects(deliver(message), /Mail delivery unavailable/);
});
