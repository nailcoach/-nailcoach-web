import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { bindEmail } from "../server/student-contact.mjs";
import { directory } from "../server/student-admin-directory.mjs";
import { emailId } from "../server/student-password.mjs";

const secret = randomBytes(48).toString("base64url");
const email = "learner+one@example.com";
const addressId = emailId(email, secret);
const pathFor = id => "students/v1/" + id + ".json";
const registeredAt = Date.UTC(2025, 1, 1);
const lastActiveAt = registeredAt + 1_000;
const passwordProfile = {
  password: { hash: "sensitive", failures: [] }, challenge: { hash: "private" },
  saved: ["00.2", "04.4"], sessions: [], verified: true, registeredAt, lastActiveAt,
};

function metadata(row, lastLoginAt = null, saved = ["00.2", "04.4"]) {
  assert.match(row.ref, /^[A-Za-z0-9_-]{8}\.[A-Za-z0-9_-]{43}$/);
  return {
    ref: row.ref, saved, lastLoginAt,
    learning: { level: "unknown", current: null, completed: [], updatedAt: null },
    visits: { since: null, total: 0, lastSeenAt: null, starts: [] },
  };
}

function fixture() {
  const files = new Map();
  const stats = { calls: 0, paths: [], active: 0, peak: 0 };
  const store = {
    async list({ prefix, limit, cursor }) {
      assert.equal(prefix, "students/v1/");
      assert.equal(limit, 1000);
      stats.calls++;
      const offset = cursor ? Number(cursor.slice("internal:".length)) : 0;
      const end = offset + limit;
      const blobs = Array.from(files).slice(offset, end).map(([pathname, item]) =>
        ({ pathname, uploadedAt: new Date(item.modified), url: "private" }));
      return { blobs, hasMore: end < files.size, cursor: "internal:" + end };
    },
    async read(path) {
      stats.paths.push(path);
      stats.peak = Math.max(stats.peak, ++stats.active);
      await Promise.resolve();
      stats.active--;
      const value = files.get(path)?.value;
      return value ? { etag: "internal", value } : null;
    },
  };
  const add = (id, value = passwordProfile, modified = registeredAt) =>
    files.set(pathFor(id), { value, modified });
  const list = cursor => directory(store, secret, { action: "list", cursor });
  const lookup = email => directory(store, secret, { action: "lookup", email });
  return { add, files, store, stats, list, lookup };
}

test("exact email lookup works without enumerating, exposing credentials or mutating profiles", async () => {
  const f = fixture();
  const original = structuredClone(passwordProfile);
  f.add(addressId);
  const found = await f.lookup("  LEARNER+One@EXAMPLE.COM  ");
  const expected = { ...metadata(found.row), number: addressId.slice(0, 8), method: "password", verified: true,
    registeredAt, lastActiveAt, savedCount: 2 };
  assert.deepEqual(found, { row: expected });
  assert.deepEqual(f.stats.paths, [pathFor(addressId)]);
  assert.deepEqual(await f.lookup("other@example.com"), { row: null });
  assert.equal(f.stats.calls, 0);
  assert.deepEqual(await f.list(), { total: 1, rows: [expected], cursor: null });
  assert.deepEqual(passwordProfile, original);
  f.add(addressId, { key: "credential", saved: [], verified: true });
  assert.deepEqual(await f.lookup(email), { row: null });
});

test("only valid email profile names appear in the private directory and exact search", async () => {
  const f = fixture();
  const name = { firstName: "Марія-Луїза", lastName: "O’Neil García" };
  f.add(addressId, { ...passwordProfile, ...name, email, note: "private" });
  const plain = { ...metadata((await f.list()).rows[0]), number: addressId.slice(0, 8), method: "password", verified: true,
    registeredAt, lastActiveAt, savedCount: 2 };
  assert.deepEqual((await f.list()).rows, [{ ...plain, ...name }]);
  assert.deepEqual(await f.lookup(email), { row: { ...plain, ...name } });
  for (const invalid of [{ firstName: "Only" }, { ...name, firstName: { secret: true } },
    { ...name, lastName: "<b>untrusted</b>" }]) {
    f.add(addressId, { ...passwordProfile, ...invalid });
    assert.deepEqual((await f.list()).rows, [plain]);
    assert.deepEqual(await f.lookup(email), { row: plain });
  }
  f.add(addressId, { key: "credential", ...name });
  const [row] = (await f.list()).rows;
  assert.ok(!("firstName" in row || "lastName" in row));
});

test("legacy profiles use actual session issue time and never use upload time for registration", async () => {
  const f = fixture();
  const id = "a".repeat(43);
  const sessions = [lastActiveAt, registeredAt].map(time => ({ expires: time + 12 * 60 * 60_000 }));
  sessions.push({ expires: "bad" }, { expires: Date.now() + 24 * 60 * 60_000 });
  f.add(id, { key: "credential", publicKey: "private", verified: true, sessions, saved: [] }, lastActiveAt);
  f.add(addressId, { password: {}, saved: [], sessions: [] });
  const rows = (await f.list()).rows;
  assert.deepEqual(rows, [
    { ...metadata(rows[0], lastActiveAt, []), number: id.slice(0, 8), method: "passkey", verified: false,
      registeredAt: null, lastActiveAt, savedCount: 0 },
    { ...metadata(rows[1], null, []), number: addressId.slice(0, 8), method: "password", verified: false,
      registeredAt: null, lastActiveAt: null, savedCount: 0 },
  ]);
});

test("directory rejects bad arguments and cannot be directed to arbitrary files", async () => {
  const f = fixture();
  for (const cursor of ["", 0, -1, null, {}, "../", "1." + "a".repeat(22), addressId]) {
    assert.deepEqual(await f.list(cursor), { error: "invalid" });
  }
  for (const invalid of ["", {}, "../", "not-an-address", null]) {
    assert.deepEqual(await f.lookup(invalid), { error: "invalidEmail" });
  }
  assert.deepEqual(await directory(f.store, secret, { action: "read" }), { error: "invalid" });
  assert.equal(f.stats.calls, 0);
  assert.deepEqual(await f.list(), { total: 0, rows: [], cursor: null });
  for (const path of ["configuration/v1/tickets.json", "students/v1/.json", pathFor("../" + addressId),
    pathFor(addressId) + ".bak", pathFor(addressId + "a"), null]) {
    f.files.set(path, { value: passwordProfile });
  }
  f.add(addressId);
  assert.equal((await f.list()).total, 1);
  assert.deepEqual(f.stats.paths, [pathFor(addressId)]);
});

test("large directories use metadata for totals and read only one bounded page at a time", async () => {
  const f = fixture();
  for (let i = 0; i < 1001; i++) f.add(String(i).padStart(8, "0").padEnd(43, "a"), passwordProfile, registeredAt + i);
  const first = await f.list();
  assert.equal(f.stats.calls, 2);
  assert.equal(first.total, 1001);
  assert.equal(first.rows.length, 24);
  assert.equal(first.rows[0].number, "00001000");
  assert.equal(f.stats.paths.length, 24);
  assert.ok(f.stats.peak <= 6);
  assert.doesNotMatch(first.cursor, /internal|[A-Za-z0-9_-]{43}/);
  const second = await f.list(first.cursor);
  assert.equal(second.rows[0].number, "00000976");
  assert.equal(new Set([...first.rows, ...second.rows].map(r => r.number)).size, 48);
  assert.equal(f.stats.paths.length, 48);
  f.add(addressId, passwordProfile, registeredAt + 2000);
  assert.deepEqual(await f.list(second.cursor), { error: "changed" });
  assert.equal(f.stats.paths.length, 48);
});

test("a deletion between listing and reading leaves no row or stale count", async () => {
  const f = fixture();
  f.add(addressId);
  f.add("b".repeat(43), null);
  const data = await f.list();
  assert.equal(data.total, 1);
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].number, addressId.slice(0, 8));
  assert.equal(data.cursor, null);
});

test("duplicate metadata is counted once and a stuck storage cursor cannot loop", async () => {
  const f = fixture();
  f.add(addressId);
  const blob = { pathname: pathFor(addressId), uploadedAt: new Date(registeredAt) };
  f.store.list = async () => ({ blobs: [blob, blob], hasMore: false });
  assert.equal((await f.list()).total, 1);
  assert.equal(f.stats.paths.length, 1);
  f.store.list = async () => ({ blobs: [blob], hasMore: true, cursor: "stuck" });
  await assert.rejects(f.list(), /pagination/);
});

test("a bound passkey email and experience are visible to the owner only for the matching record", async () => {
  const f = fixture();
  const record = { key: "device", verified: true, firstName: "Chloé", lastName: "Chen",
    years: 0, experience: "learning", saved: ["00.2", "00.2", "unknown"] };
  await bindEmail(record, addressId, email, secret);
  assert.ok(!JSON.stringify(record).includes(email));
  f.add(addressId, record);
  const { row } = await f.lookup(email);
  assert.deepEqual(row, { ...metadata(row, null, ["00.2"]), number: addressId.slice(0, 8),
    email, firstName: "Chloé", lastName: "Chen", experience: "learning", years: 0, method: "passkey",
    verified: true, registeredAt: null, lastActiveAt: null, savedCount: 1 });
  assert.deepEqual((await f.list()).rows, [row]);
  const another = "another@example.com";
  f.add(emailId(another, secret), record);
  assert.deepEqual(await f.lookup(another), { row: null });
  f.add(addressId, { ...record, contact: "broken", email });
  assert.deepEqual(await f.lookup(email), { row: null });
});
