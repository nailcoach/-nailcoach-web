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
      assert.match(prefix, /^students\/v1\/(?:[a-zA-Z0-9_-]{8})?$/);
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
    for (const body of [list, { action: "saveLearning" }, { action: "lookup", email: owner }, send, verify("00000000")]) {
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
  assert.equal(result.body.rows.find(r => r.number !== student.number).email, owner);
  assert.match(row.ref, /^[a-zA-Z0-9_-]{8}\.[a-zA-Z0-9_-]{43}$/);
  assert.deepEqual(row, { method: "password", number: student.number, savedCount: 0,
    email: other, saved: [], lastLoginAt: Date.now(), ref: row.ref,
    learning: { level: "unknown", current: null, completed: [], updatedAt: null },
    visits: { since: Date.now(), lastSeenAt: Date.now(), total: 1, starts: [Date.now()] },
    verified: true, registeredAt: null, lastActiveAt: Date.now() });
  const lookup = email => f.req(full, { action: "lookup", email });
  assert.deepEqual((await lookup(other.toUpperCase())).body, { row });
  assert.deepEqual((await lookup("missing@example.org")).body, { row: null });
  assert.equal((await lookup("broken")).body.error, "invalidEmail");
  assert.equal((await f.req(full, { ...list, cursor: "broken" })).status, 400);
  const serialized = JSON.stringify(result.body);
  for (const item of [entry.value.contact, entry.value.password.salt, id, key, "sessions", "challenge", "hash", "adminCheck"]) {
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

test("only a current owner grant can record lessons, separately from bookmarks and learner identity", async t => {
  const f = fixture(t);
  const { session } = await f.confirmed();
  const full = await f.grant(session);
  const student = await f.confirmed(other);
  const lookup = async () => (await f.req(full, { action: "lookup", email: other })).body.row;
  const original = await lookup();
  const payload = { action: "saveLearning", ref: original.ref, current: "00.2", completed: ["00.1"], level: "intermediate" };
  assert.equal((await f.req(session, payload)).status, 401);
  assert.equal((await f.req(student.session, payload)).status, 403);
  assert.equal((await f.req(student.session, payload, f.account)).status, 400);
  for (const invalid of [{ ref: "bad" }, { level: "expert" }, { current: "99" }, { current: "00.1" },
    { completed: ["00.1", "00.1"] }, { completed: ["99"] }, { completed: {} }]) {
    assert.equal((await f.req(full, { ...payload, ...invalid })).status, 400);
  }
  assert.equal((await f.req(full, { ...payload, ref: student.number + "." + "a".repeat(43) })).status, 409);
  assert.deepEqual(await lookup(), original);
  f.advance(3000);
  const bookmark = { action: "bookmark", number: student.number, lesson: "04.4", save: true };
  assert.equal((await f.req(student.session, bookmark, f.account)).status, 200);
  const active = await lookup();
  assert.equal(active.ref, original.ref);
  f.advance(1000);
  const result = await f.req(full, { ...payload, owner: true, email: owner, verified: false, visits: {}, firstName: "Fake" });
  assert.equal(result.status, 200);
  const { row } = result.body;
  assert.notEqual(row.ref, original.ref);
  assert.deepEqual(row, { ...active, ref: row.ref,
    learning: { current: "00.2", completed: ["00.1"], level: "intermediate", updatedAt: Date.now() } });
  assert.deepEqual(row.saved, ["04.4"]);
  assert.equal((await f.req(full, { ...payload, level: "beginner" })).status, 409);
  assert.deepEqual(await lookup(), row);
  const self = (await f.req(student.session, undefined, f.account)).body.user;
  assert.equal(self.email, other);
  for (const field of ["learning", "ref", "contact", "owner", "visits"]) assert.ok(!(field in self));
  f.advance(900000);
  assert.equal((await f.req(full, { ...payload, ref: row.ref })).status, 401);
});

test("instructor edits stop on a profile collision, grant revoked during lookup, or a concurrent write", async t => {
  const f = fixture(t);
  const full = await f.grant((await f.confirmed()).session);
  const student = await f.confirmed(other);
  const { row } = (await f.req(full, { action: "lookup", email: other })).body;
  const payload = { action: "saveLearning", ref: row.ref, current: null, completed: [], level: "beginner" };
  const path = studentFile(emailId(other, f.rows.get("configuration/v1/password-lookup.json").value.secret));
  const collision = studentFile(student.number + "z".repeat(35));
  await f.store.write(collision, { key: "other" });
  assert.equal((await f.req(full, payload)).status, 409);
  f.rows.delete(collision);
  const write = f.store.write;
  f.store.write = async (...args) => {
    f.rows.get(path).etag = randomUUID();
    return write(...args);
  };
  assert.equal((await f.req(full, payload)).status, 409);
  f.store.write = write;
  const listFiles = f.store.list;
  f.store.list = async opts => {
    assert.equal((await f.req(full, { action: "logout" })).status, 200);
    return listFiles(opts);
  };
  assert.equal((await f.req(full, payload)).status, 401);
  assert.equal(f.rows.get(path).value.learning, undefined);
});

test("legacy owner has their configured email before the next login, without revealing other unbound addresses", async t => {
  const f = fixture(t);
  const { session, number } = await f.confirmed();
  const full = await f.grant(session);
  await f.confirmed(other);
  for (const [path, { value }] of f.rows) {
    if (!path.startsWith("students/")) continue;
    delete value.contact;
    delete value.firstName;
    delete value.lastName;
  }
  const { rows } = (await f.req(full, list)).body;
  assert.equal(rows.find(r => r.number === number).email, owner);
  assert.equal(rows.find(r => r.number !== number).email, undefined);
  assert.equal((await f.req(session, undefined, f.account)).body.user.email, owner);
  const edit = { action: "updateName", number, firstName: "Anna", lastName: "Lee" };
  const edited = await f.req(session, edit, f.account);
  assert.equal(edited.status, 200);
  assert.equal(edited.body.user.email, owner);
  assert.equal(edited.body.user.owner, true);
  assert.equal((await f.req(full, list)).body.rows.find(r => r.number === number).firstName, "Anna");
});
