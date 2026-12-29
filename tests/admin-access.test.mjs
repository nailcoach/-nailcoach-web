import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { createAccountHandler } from "../server/student-account.mjs";
import { createProgressHandler } from "../server/student-progress.mjs";
import { createAdminHandler } from "../server/admin.mjs";
import { digest, studentFile } from "../server/account-session.mjs";
import { emailId } from "../server/student-password.mjs";
import manicure from "../app/courses/lessons.json" with { type: "json" };
import gel from "../app/courses/gel-outline.json" with { type: "json" };
import modeling from "../app/courses/modeling-outline.json" with { type: "json" };
import strengthening from "../app/courses/strengthening-outline.json" with { type: "json" };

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
  assert.deepEqual(self.learning, row.learning);
  for (const field of ["ref", "contact", "owner", "visits"]) assert.ok(!(field in self));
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

// The native client deliberately has no access to browser cookies or profile data.
function progressFixture(t) {
  const f = fixture(t);
  const handler = createProgressHandler(origin, f.store);
  async function app(body, token, extra = {}) {
    const headers = { "Content-Type": "application/json", ...extra };
    if (token) headers.Authorization = "Bearer " + token;
    const response = await handler(new Request(origin + "/api/progress", {
      method: "POST", headers, body: JSON.stringify(body),
    }));
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(response.headers.has("set-cookie"), false);
    return { status: response.status, body: await response.json() };
  }
  const issue = ({ session, number }) => f.req(session, { action: "linkApp", number }, f.account);
  const unlink = ({ session, number }) => f.req(session, { action: "unlinkApps", number }, f.account);
  const pair = code => app({ action: "pair", code });
  const read = token => app({ action: "read" }, token);
  const self = async ({ session }) => (await f.req(session, undefined, f.account)).body.user;
  async function connect(student) {
    const generated = await issue(student);
    assert.equal(generated.status, 200);
    const result = await pair(generated.body.code);
    assert.equal(result.status, 200);
    assert.equal(result.body.number, student.number);
    assert.ok(result.body.token);
    return result.body.token;
  }
  return { ...f, app, issue, unlink, pair, read, self, connect };
}

const blankProgress = { current: null, step: null, completed: [], updatedAt: null };
const sync = { action: "sync", baseUpdatedAt: null, current: "00.2", step: 2, completed: ["00.1"] };

const outlines = [gel, modeling, strengthening].map(course =>
  course.flatMap(module => module.lessons.map(lesson => lesson.id)));
const bookmarkIds = [...manicure.map(lesson => lesson.id), ...outlines.flat()];

test("all four public outlines can be bookmarked and reopened without enrollment", async t => {
  const f = progressFixture(t);
  const teacher = await f.confirmed();
  const full = await f.grant(teacher.session);
  const student = await f.confirmed(other);
  const lookup = async () => (await f.req(full, { action: "lookup", email: other })).body.row;
  const original = await lookup();
  const save = (lesson, save = true) => f.req(student.session,
    { action: "bookmark", number: student.number, lesson, save }, f.account);
  assert.deepEqual([manicure.length, ...outlines.map(ids => ids.length)], [63, 23, 16, 14]);
  assert.equal(new Set(bookmarkIds).size, 116);
  for (const lesson of bookmarkIds) assert.equal((await save(lesson)).status, 200);
  const expected = [...bookmarkIds].reverse();
  const loggedInAgain = await f.login(other, false);
  const profile = await f.self(loggedInAgain);
  assert.deepEqual(profile.saved, expected);
  assert.equal(profile.studyAccess, undefined);
  assert.equal(profile.progress, undefined);
  assert.equal(profile.learning, undefined);
  assert.deepEqual((await f.self(teacher)).saved, []);
  const row = await lookup();
  assert.deepEqual(row.saved, expected);
  assert.equal(row.savedCount, 116);
  assert.equal(row.ref, original.ref);
  const directory = (await f.req(full, list)).body.rows;
  assert.deepEqual(directory.find(r => r.number === student.number), row);
  assert.equal(directory.find(r => r.number === teacher.number).savedCount, 0);

  for (const lesson of ["00.1", ...outlines.map(ids => ids[0])]) {
    const moved = (await save(lesson)).body.user.saved;
    expected.splice(expected.indexOf(lesson), 1);
    assert.deepEqual(moved, [lesson, ...expected]);
    assert.deepEqual((await save(lesson, false)).body.user.saved, expected);
  }
  assert.deepEqual((await f.self(loggedInAgain)).saved, expected);
  assert.deepEqual((await lookup()).saved, expected);
  assert.equal((await lookup()).savedCount, 112);
});

test("guests cannot write server bookmarks and a learner cannot save invalid or foreign entries", async t => {
  const f = progressFixture(t);
  const student = await f.confirmed(other);
  const teacher = await f.confirmed();
  const bookmark = { action: "bookmark", number: student.number, lesson: "GL01.1", save: true };
  assert.equal(await f.self({ session: "" }), null);
  assert.equal((await f.req("", bookmark, f.account)).status, 401);
  assert.equal((await f.req(teacher.session, bookmark, f.account)).status, 409);
  for (const lesson of [null, 1, {}, ["00.1"], "", "GL01", "gl01.1", "MD01.99", "ST01.1 ", "99.1"]) {
    for (const save of [true, false]) {
      const res = await f.req(student.session, { ...bookmark, lesson, save }, f.account);
      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: "invalid" });
    }
  }
  assert.equal((await f.req(student.session, { ...bookmark, save: "true" }, f.account)).status, 400);
  assert.deepEqual((await f.self(student)).saved, []);
  assert.deepEqual((await f.self(teacher)).saved, []);
});

test("extra bookmark IDs do not expand teacher marks or the mobile progress packet", async t => {
  const f = progressFixture(t);
  const full = await f.grant((await f.confirmed()).session);
  const student = await f.confirmed(other);
  const token = await f.connect(student);
  const lookup = async () => (await f.req(full, { action: "lookup", email: other })).body.row;
  const original = await lookup();
  const base = { action: "saveLearning", level: "beginner", ref: original.ref, current: null, completed: [] };
  for (const id of outlines.flat()) {
    f.advance(4000); // Keep simulated instructor requests within the existing rate limit.
    for (const fields of [{ current: id }, { completed: [id] }]) {
      assert.equal((await f.req(full, { ...base, ...fields })).status, 400);
    }
    for (const fields of [{ current: id, step: 1 }, { completed: [id] }]) {
      assert.equal((await f.app({ ...sync, ...fields }, token)).status, 400);
    }
  }
  assert.deepEqual(await lookup(), original);
  assert.deepEqual((await f.read(token)).body.progress, blankProgress);
  assert.equal((await f.app(sync, token)).status, 200);
  const edited = await f.req(full, { ...base, current: "13.1", completed: ["00.1"] });
  assert.equal(edited.status, 200);
  const { learning, progress } = edited.body.row;
  for (const lesson of outlines.map(ids => ids[0])) {
    const res = await f.req(student.session, { action: "bookmark", lesson, number: student.number, save: true }, f.account);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user.learning, learning);
    assert.deepEqual(res.body.user.progress, progress);
  }
  const final = await lookup();
  assert.equal(final.savedCount, 3);
  assert.deepEqual(final.learning, learning);
  assert.deepEqual(final.progress, progress);
});

function deniedApp(response) {
  assert.ok(response.status >= 400 && response.status < 500, "expected client error, got " + response.status);
  assert.equal(response.body.progress, undefined);
  assert.equal(response.body.token, undefined);
}

test("only a verified student can issue a one-time code for their own device", async t => {
  const f = progressFixture(t);
  const student = await f.confirmed(other);
  const pending = await f.login();
  deniedApp(await f.issue(pending));
  deniedApp(await f.issue({ ...student, session: "" }));
  deniedApp(await f.issue({ ...student, number: pending.number }));
  deniedApp(await f.unlink({ ...student, number: pending.number }));
  deniedApp(await f.app({ action: "read" }, null, { cookie: student.session }));

  const first = await f.issue(student);
  assert.equal(first.status, 200);
  assert.equal(first.body.expiresAt, Date.now() + 600_000);
  f.advance(600_000);
  deniedApp(await f.pair(first.body.code));

  const { code } = (await f.issue(student)).body;
  assert.ok(code);
  assert.ok(!JSON.stringify([...f.rows]).includes(code));
  const paired = await f.pair(code);
  assert.equal(paired.status, 200);
  const { token } = paired.body;
  assert.ok(token && token !== code);
  assert.deepEqual(paired.body, { token, number: student.number, progress: blankProgress });
  deniedApp(await f.pair(code));
  deniedApp(await f.read(code));
  deniedApp(await f.read(token + "z"));
  assert.deepEqual((await f.read(token)).body, { number: student.number, progress: blankProgress });
  assert.ok(!JSON.stringify([...f.rows]).includes(token));
  const self = await f.self(student);
  assert.equal(self.devices, 1);
  for (const secret of [code, token]) assert.ok(!JSON.stringify(self).includes(secret));
});

test("sync validates the app course, step and data shape before writing anything", async t => {
  const f = progressFixture(t);
  const token = await f.connect(await f.confirmed(other));
  const write = t.mock.method(f.store, "write");
  for (const invalid of [
    { current: "99.9" }, { current: "00.1" }, { current: "00.3" }, { step: 0 },
    { step: -1 }, { step: 9 }, { step: 1.5 }, { step: 9000 }, { step: "1" }, { current: null, step: 1 },
    { completed: ["00.1", "00.1"] }, { completed: ["00.3"] }, { completed: ["99.9"] },
    { completed: null }, { completed: {} }, { baseUpdatedAt: -1 }, { baseUpdatedAt: "yesterday" },
    { level: "advanced" }, { owner: true }, { email: owner }, { number: "01234567" },
    { learning: {} }, { visits: [] }, { saved: [] }, { token },
  ]) {
    deniedApp(await f.app({ ...sync, ...invalid }, token));
  }
  deniedApp(await f.app(sync));
  deniedApp(await f.app(sync, token, { "Content-Type": "text/plain" }));
  deniedApp(await f.app({ action: "list" }, token));
  assert.equal(write.mock.callCount(), 0);
  assert.deepEqual((await f.read(token)).body.progress, blankProgress);
});

test("app progress stays separate from instructor edits, bookmarks, visits and other students", async t => {
  const f = progressFixture(t);
  const teacher = await f.confirmed();
  const full = await f.grant(teacher.session);
  const student = await f.confirmed(other);
  const lookup = async () => (await f.req(full, { action: "lookup", email: other })).body.row;
  const token = await f.connect(student);
  const original = await lookup();
  f.advance(1000);
  const sent = await f.app(sync, token);
  const progress = { current: "00.2", step: 2, completed: ["00.1"], updatedAt: Date.now() };
  assert.deepEqual(sent, { status: 200, body: { number: student.number, progress } });
  const active = await lookup();
  assert.deepEqual(active.progress, progress);
  assert.deepEqual(active.learning, original.learning);
  assert.deepEqual(active.visits, original.visits);
  assert.equal(active.ref, original.ref);
  assert.deepEqual(active.saved, []);
  assert.ok(!JSON.stringify(active).includes(token));
  assert.equal((await f.self(teacher)).progress, undefined);
  f.advance(1000);
  const input = { level: "intermediate", current: "02.2", completed: ["00.1", "04.4"] };
  const edited = await f.req(full, { action: "saveLearning", ref: original.ref, ...input });
  assert.equal(edited.status, 200);
  const learning = { ...input, updatedAt: Date.now() };
  assert.deepEqual(edited.body.row.learning, learning);
  assert.deepEqual(edited.body.row.progress, progress);
  const self = await f.self(student);
  assert.deepEqual(self.progress, progress);
  assert.deepEqual(self.learning, learning);
  assert.deepEqual((await f.read(token)).body, { number: student.number, progress });
  assert.equal((await f.req(student.session, { action: "bookmark", number: student.number, lesson: "04.2", save: true }, f.account)).status, 200);
  const after = await lookup();
  assert.deepEqual(after.saved, ["04.2"]);
  assert.deepEqual(after.progress, progress);
  assert.deepEqual(after.learning, learning);
});

test("two devices merge offline completions, never rewinding a newer position or writing retries", async t => {
  const f = progressFixture(t);
  const student = await f.confirmed(other);
  const phone = await f.connect(student);
  const tablet = await f.connect(student);
  const first = (await f.app(sync, phone)).body.progress;
  const second = await f.app({ ...sync, current: "04.2", step: 1, baseUpdatedAt: first.updatedAt }, tablet);
  assert.equal(second.status, 200);
  assert.ok(second.body.progress.updatedAt > first.updatedAt);
  const offline = { ...sync, current: "01.1", completed: ["00.1", "00.2"], baseUpdatedAt: first.updatedAt };
  const merged = await f.app(offline, phone);
  assert.equal(merged.status, 200);
  const { progress } = merged.body;
  assert.equal(progress.current, "04.2");
  assert.equal(progress.step, 1);
  assert.deepEqual(progress.completed, ["00.1", "00.2"]);
  const spy = t.mock.method(f.store, "write");
  assert.deepEqual((await f.app(offline, phone)).body, merged.body);
  // Resuming an already completed lesson on an outdated device must not clear the cloud pointer.
  assert.deepEqual((await f.app({ ...sync, baseUpdatedAt: progress.updatedAt }, phone)).body, merged.body);
  assert.deepEqual((await f.read(tablet)).body, merged.body);
  assert.equal(spy.mock.callCount(), 0);
  const done = await f.app({ ...sync, current: null, step: null,
    completed: ["04.2", "04.4", "01.1", "02.2"], baseUpdatedAt: progress.updatedAt }, tablet);
  assert.equal(done.status, 200);
  assert.equal(done.body.progress.current, null);
  assert.equal(done.body.progress.step, null);
  assert.deepEqual(done.body.progress.completed.sort(), ["00.1", "00.2", "01.1", "02.2", "04.2", "04.4"]);
});

test("conflicting writes preserve the stored profile and only one device can claim a code", async t => {
  const f = progressFixture(t);
  const student = await f.confirmed(other);
  const { code } = (await f.issue(student)).body;
  const results = await Promise.all([f.pair(code), f.pair(code)]);
  const success = results.filter(r => r.status === 200);
  assert.equal(success.length, 1);
  deniedApp(results.find(r => r.status !== 200));
  assert.equal((await f.self(student)).devices, 1);
  const token = success[0].body.token;
  const write = f.store.write;
  f.store.write = async (...args) => {
    const row = f.rows.get(args[0]);
    row.etag = randomUUID();
    row.value.saved = ["04.4"];
    return write(...args);
  };
  assert.equal((await f.app(sync, token)).status, 409);
  f.store.write = write;
  assert.deepEqual((await f.read(token)).body.progress, blankProgress);
  assert.equal((await f.app(sync, token)).status, 200);
  assert.deepEqual((await f.self(student)).saved, ["04.4"]);
});

test("device revocation, unlinking and password reset preserve synced lessons but invalidate grants", async t => {
  const f = progressFixture(t);
  const student = await f.confirmed(other);
  const first = await f.connect(student);
  const second = await f.connect(student);
  const snapshot = (await f.app(sync, first)).body.progress;
  assert.ok(snapshot);
  assert.deepEqual((await f.app({ action: "disconnect" }, first)).body, { ok: true });
  deniedApp(await f.read(first));
  assert.deepEqual((await f.read(second)).body.progress, snapshot);
  const challenge = (await f.issue(student)).body.code;
  assert.deepEqual((await f.unlink(student)).body, { ok: true });
  deniedApp(await f.read(second));
  deniedApp(await f.pair(challenge));
  const user = await f.self(student);
  assert.equal(user.devices ?? 0, 0);
  assert.deepEqual(user.progress, snapshot);

  const third = await f.connect(student);
  const pending = (await f.issue(student)).body.code;
  await f.req("", { action: "forgot", email: other }, f.account);
  const reset = await f.req("", { action: "reset", email: other, code: f.mail.at(-1).code, password: "New ice#12" }, f.account);
  assert.equal(reset.status, 200);
  deniedApp(await f.pair(pending));
  deniedApp(await f.read(third));
  const result = await f.req("", { action: "password", mode: "login", email: other, password: "New ice#12" }, f.account);
  assert.deepEqual(result.body.user.progress, snapshot);
});

test("only the newest five devices are active and expire after 90 days", async t => {
  const f = progressFixture(t);
  const student = await f.confirmed(other);
  const devices = [];
  for (let i = 0; i < 6; i++) devices.push(await f.connect(student));
  assert.equal((await f.self(student)).devices, 5);
  deniedApp(await f.read(devices[0]));
  f.advance(90 * 86400_000 - 1);
  assert.equal((await f.read(devices[1])).status, 200);
  f.advance(1);
  deniedApp(await f.read(devices[1]));
  deniedApp(await f.app(sync, devices[5]));
});

test("mentor reviews require the same live owner grant and never enter student records", async t => {
  const f = fixture(t);
  const student = await f.confirmed(other);
  const ownerAccount = await f.confirmed();
  const full = await f.grant(ownerAccount.session);
  const read = { action: "reviews" };
  const draft = { action: "saveReview", course: "general", lang: "ru", lesson: "",
    question: "Private question", answer: "Original", correction: "Replacement", source: "Lesson" };
  const actions = [read, draft, ...["approveReview","reopenReview","dismissReview"].map(action => ({ action }))];
  for (const action of actions) {
    for (const cookie of ["", student.session, student.session + "; " + full.split("; ")[1]]) {
      assert.equal((await f.req(cookie, action)).status, 403);
    }
    assert.equal((await f.req(ownerAccount.session, action)).status, 401);
    assert.equal((await f.req(full, action, f.admin, {origin:"https://another.example"})).status, 403);
  }
  assert.deepEqual((await f.req(full, read)).body, {items:[]});
  const before = structuredClone([...f.rows]);
  const result = await f.req(full, draft);
  assert.equal(result.status, 200);
  const { id, version } = result.body.items[0];
  const approve = { action:"approveReview", id, version };
  assert.equal((await f.req(full, approve)).body.items[0].status, "approved");
  assert.equal((await f.req(full, approve)).status, 409);
  for (const [path, original] of before) assert.deepEqual(f.rows.get(path), original);
  for (const data of [(await f.req(full, list)).body, (await f.req(student.session, undefined, f.account)).body]) {
    assert.doesNotMatch(JSON.stringify(data), /Private question|Replacement/);
  }
  assert.equal((await f.req(full, read)).body.items[0].correction, draft.correction);
  f.advance(901000);
  for (const action of actions) assert.equal((await f.req(full, action)).status, 401);
});
