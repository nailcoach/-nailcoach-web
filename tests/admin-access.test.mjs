import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { createAccountHandler } from "../server/student-account.mjs";
import { createAdminHandler } from "../server/admin.mjs";
import { digest, studentFile } from "../server/account-session.mjs";
import { emailId } from "../server/student-password.mjs";

const origin = "https://school.example";
const owner = "owner@example.org";
const other = "pupil@example.org";
const password = "Blue frost!78";
const list = { action: "list" };
const send = { action: "send", lang: "ru", email: other };
const verify = code => ({ action: "verify", code });

function fixture(t) {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const rows = new Map();
  const mail = [];
  const deliver = async msg => mail.push(msg);
  const store = {
    async read(path) { return structuredClone(rows.get(path)) ?? null; },
    async write(path, value, etag) {
      if (rows.get(path)?.etag !== etag) throw new BlobPreconditionFailedError();
      rows.set(path, { value: structuredClone(value), etag: randomUUID() });
    },
    async remove(path, etag) {
      assert.equal(rows.get(path)?.etag, etag);
      rows.delete(path);
    },
    async list({ prefix }) {
      assert.equal(prefix, "students/v1/");
      return { blobs: [...rows.keys()].filter(key => key.startsWith(prefix)).map(pathname => ({ pathname })) };
    },
  };
  const account = createAccountHandler(origin, store, deliver, null, owner);
  const admin = createAdminHandler(origin, store, deliver, owner);
  async function req(cookie = "", body, handler = admin, headers = {}, url = origin) {
    const response = await handler(new Request(url + (handler === account ? "/api/account" : "/api/admin"), {
      method: body ? "POST" : "GET",
      headers: { cookie, origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }));
    assert.match(response.headers.get("cache-control"), /no-store/);
    const cookies = response.headers.getSetCookie();
    return { body: await response.json(), status: response.status, cookies,
      token: cookies.find(c => /^__Host-nc-(admin|session)=[^;]/.test(c))?.split(";")[0] };
  }
  async function login(email = owner, register = true) {
    const fields = register ? { firstName: "Nadia", lastName: "O’Reilly" } : {};
    const result = await req("", { action: "password", mode: register ? "register" : "login", email, password, ...fields }, account);
    assert.equal(result.status, 200);
    assert.ok(result.token);
    return { session: result.token, number: result.body.user.number };
  }
  async function confirmed(email = owner) {
    const { session, number } = await login(email);
    const result = await req(session, { ...verify(mail.at(-1).code), number }, account);
    assert.equal(result.status, 200);
    assert.equal(result.body.user.owner, email === owner ? true : undefined);
    return { session, number };
  }
  async function grant(session) {
    assert.equal((await req(session, send)).status, 200);
    const result = await req(session, verify(mail.at(-1).code));
    assert.equal(result.body.state, "ready");
    assert.match(result.cookies[0], /Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=900$/);
    return session + "; " + result.token;
  }
  return { login, confirmed, grant, account, admin, rows, store, deliver, req, mail, advance(ms) { now += ms; } };
}

test("anonymous, passkey, unverified, and other verified accounts never reach the directory", async t => {
  const f = fixture(t);
  const student = await f.confirmed(other);
  const unverified = await f.login();
  const id = randomBytes(32).toString("base64url");
  const token = randomBytes(32).toString("base64url");
  await f.store.write(studentFile(id), { key: "passkey", verified: true, owner: true,
    sessions: [{ hash: digest(token), expires: Date.now() + 60000 }] });
  const spy = t.mock.method(f.store, "list");
  for (const cookie of ["", student.session, unverified.session, "__Host-nc-session=" + id + "." + token]) {
    assert.deepEqual((await f.req(cookie)).body, { state: "locked" });
    assert.ok(!(await f.req(cookie, undefined, f.account)).body.user?.owner);
    for (const body of [list, { action: "lookup", email: owner }, send, verify("00000000")]) {
      const result = await f.req(cookie, { ...body, role: "admin", owner: true, number: unverified.number });
      assert.equal(result.status, 403);
      assert.deepEqual(result.body, { error: "denied" });
    }
  }
  assert.deepEqual(f.mail.map(msg => msg.purpose), ["verify", "verify"]);
  assert.equal(spy.mock.callCount(), 0);
});

test("a fresh owner proof is bound to one session and can be used only once", async t => {
  const f = fixture(t);
  const a = await f.confirmed();
  const b = await f.login(owner, false);
  assert.deepEqual((await f.req(a.session)).body, { state: "challenge" });
  assert.equal((await f.req(a.session, list)).status, 401);
  const start = await f.req(a.session, send);
  assert.deepEqual(start.body, { ok: true });
  const { code, purpose, lang, to } = f.mail.at(-1);
  assert.deepEqual([purpose, lang, to], ["admin", "ru", owner]);
  assert.match(code, /^\d{8}$/);
  assert.ok(!JSON.stringify([...f.rows]).includes('"' + code + '"'));
  assert.equal((await f.req(b.session, verify(code))).body.error, "invalidCode");
  assert.equal((await f.req(b.session, send)).status, 429);
  const verified = await f.req(a.session, verify(code));
  assert.equal(verified.body.expiresAt, Date.now() + 900000);
  assert.equal((await f.req(a.session, verify(code))).body.error, "invalidCode");
  const full = a.session + "; " + verified.token;
  assert.deepEqual((await f.req(full)).body, verified.body);
  assert.equal((await f.req(b.session + "; " + verified.token, list)).status, 401);
  assert.equal((await f.req(a.session, list)).status, 401);
  assert.equal((await f.req(verified.token, list)).status, 403);
  assert.equal((await f.req(full, list)).status, 200);
  f.advance(900000);
  assert.equal((await f.req(full, list)).status, 401);
  assert.equal((await f.req(full)).body.state, "challenge");
});

test("owner sees limited metadata and accurate results for legacy accounts", async t => {
  const f = fixture(t);
  const { session } = await f.confirmed();
  const full = await f.grant(session);
  const student = await f.confirmed(other);
  const key = f.rows.get("configuration/v1/password-lookup.json").value.secret;
  const id = emailId(other, key);
  const entry = f.rows.get(studentFile(id));
  delete entry.value.firstName;
  delete entry.value.lastName;
  delete entry.value.registeredAt;
  delete entry.value.lastActiveAt;
  const result = await f.req(full, list);
  assert.equal(result.body.total, 2);
  assert.equal(result.body.rows.find(r => r.number !== student.number).lastName, "O’Reilly");
  const row = result.body.rows.find(r => r.number === student.number);
  assert.deepEqual(row, { method: "password", number: student.number, savedCount: 0,
    verified: true, registeredAt: null, lastActiveAt: Date.now() });
  const lookup = email => f.req(full, { action: "lookup", email });
  assert.deepEqual((await lookup(other.toUpperCase())).body, { row });
  assert.deepEqual((await lookup("missing@example.org")).body, { row: null });
  assert.equal((await lookup("broken")).body.error, "invalidEmail");
  assert.equal((await f.req(full, { ...list, cursor: "broken" })).status, 400);
  const serialized = JSON.stringify(result.body);
  for (const item of [owner, other, id, key, "sessions", "challenge", "hash", "adminCheck"]) {
    assert.ok(!serialized.includes(item));
  }
  assert.equal((await f.req(student.session + "; " + full.split("; ")[1], list)).status, 403);
});

test("missing settings, a different host, cross-origin requests and text bodies fail closed", async t => {
  const f = fixture(t);
  const { session } = await f.confirmed();
  const full = await f.grant(session);
  for (const handler of [createAdminHandler(origin, f.store, f.deliver, null),
    createAdminHandler(origin, f.store, f.deliver, other), createAdminHandler(origin, null, f.deliver, owner),
    createAdminHandler(origin, f.store, null, owner)]) {
    assert.deepEqual((await f.req(full, undefined, handler)).body, { state: "locked" });
    assert.equal((await f.req(full, list, handler)).status, 403);
  }
  for (const headers of [{ origin: "" }, { origin: "https://elsewhere.example" },
    { "sec-fetch-site": "same-site" }, { "content-type": "text/plain" }]) {
    assert.equal((await f.req(full, list, f.admin, headers)).status, 403);
  }
  assert.equal((await f.req(full, list, f.admin, {}, "https://preview.example")).status, 403);
  assert.equal((await f.req(full, { action: "delete" })).status, 400);
});

test("invalid attempts are bounded, also across instances, and old codes expire", async t => {
  const f = fixture(t);
  const { session } = await f.confirmed();
  await f.req(session, send);
  const { code } = f.mail.at(-1);
  const wrong = code === "00000000" ? "00000001" : "00000000";
  for (let i = 0; i < 5; i++) {
    assert.equal((await f.req(session, verify(wrong))).body.error, "invalidCode");
  }
  const another = createAdminHandler(origin, f.store, f.deliver, owner);
  assert.equal((await f.req(session, verify(code), another)).body.error, "invalidCode");
  assert.equal((await f.req(session, send, another)).status, 429);
  for (let i = 0; i < 4; i++) {
    f.advance(60001);
    assert.equal((await f.req(session, send)).status, 200);
  }
  f.advance(600001);
  assert.equal((await f.req(session, verify(f.mail.at(-1).code))).body.error, "invalidCode");
  assert.equal((await f.req(session, send, another)).status, 429);
});

test("closing either session or resetting the password revokes access immediately", async t => {
  const f = fixture(t);
  const { session, number } = await f.confirmed();
  const full = await f.grant(session);
  const result = await f.req(full, { action: "logout" });
  assert.match(result.cookies[0], /Max-Age=0/);
  assert.equal((await f.req(full, list)).status, 401);
  assert.equal((await f.req(full)).body.state, "challenge");
  f.advance(60001);
  const next = await f.grant(session);
  assert.equal((await f.req(next, { action: "logout", number }, f.account)).status, 200);
  assert.equal((await f.req(next, list)).status, 403);
  f.advance(60001);
  const again = await f.grant((await f.login(owner, false)).session);
  await f.req("", { action: "forgot", email: owner }, f.account);
  const reset = await f.req("", { action: "reset", email: owner, code: f.mail.at(-1).code, password: "New ice#12" }, f.account);
  assert.equal(reset.status, 200);
  assert.equal((await f.req(again, list)).status, 403);
});

test("a logout during a directory read suppresses the pending page", async t => {
  const f = fixture(t);
  const { session } = await f.confirmed();
  const full = await f.grant(session);
  const listFiles = f.store.list;
  f.store.list = async opts => {
    assert.equal((await f.req(full, { action: "logout" })).status, 200);
    return listFiles(opts);
  };
  assert.deepEqual((await f.req(full, list)).body, { error: "expired" });
});

test("only one concurrent use of a code can create a grant, which dies with the account", async t => {
  const f = fixture(t);
  const { session, number } = await f.confirmed();
  await f.req(session, send);
  const submit = verify(f.mail.at(-1).code);
  const pair = await Promise.all([f.req(session, submit), f.req(session, submit)]);
  assert.equal(pair.filter(r => r.status === 200).length, 1);
  const second = pair.find(r => r.status !== 200);
  assert.ok([400, 409].includes(second.status));
  assert.equal(second.cookies.length, 0);
  const full = session + "; " + pair.find(r => r.status === 200).token;
  assert.equal((await f.req(full, list)).status, 200);
  assert.equal((await f.req(full, { action: "delete", number, password, confirm: true }, f.account)).status, 200);
  assert.equal((await f.req(full, list)).status, 403);
  const replacement = await f.login();
  assert.deepEqual((await f.req(replacement.session)).body, { state: "locked" });
});

test("a mail failure is reported without exposing the recipient or creating a grant", async t => {
  const f = fixture(t);
  const { session } = await f.confirmed();
  const down = createAdminHandler(origin, f.store, async msg => { throw new Error(JSON.stringify(msg)); }, owner);
  const result = await f.req(session, send, down);
  assert.equal(result.status, 503);
  assert.deepEqual(result.body, { error: "mailUnavailable" });
  assert.equal(result.cookies.length, 0);
  assert.equal((await f.req(session, list)).status, 401);
});
