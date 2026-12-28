import assert from "node:assert/strict";
import test from "node:test";
import { recordVisit, visitStats } from "../server/student-visits.mjs";
import { createAccountHandler } from "../server/student-account.mjs";
import { digest, session, studentFile } from "../server/account-session.mjs";

const start = Date.UTC(2026, 1, 8);
const min = 60_000;
const day = 24 * 60 * min;

test("inactivity is measured since the last activity, not the login or the start of the visit", () => {
  const student = { registeredAt: start - day, lastActiveAt: start - min };
  assert.deepEqual(visitStats(student, start), { since: null, total: 0, lastSeenAt: null, starts: [] });
  recordVisit(student, start);
  assert.equal(recordVisit(student, start + 500, true), false);
  for (const offset of [12, 28, 48, 77]) recordVisit(student, start + offset * min);
  assert.deepEqual(visitStats(student, start + 77 * min), {
    since: start, total: 1, lastSeenAt: start + 77 * min, starts: [start],
  });
  recordVisit(student, start + 107 * min);
  assert.equal(student.visits.total, 2);
  assert.deepEqual(student.visits.starts, [start, start + 107 * min]);
});

test("old visits roll out of the chart while the original date and total are retained", () => {
  const student = {};
  for (let i = 0; i < 60; i++) recordVisit(student, start + i * day);
  assert.equal(student.visits.starts.length, 32);
  const stats = visitStats(student, start + 95 * day);
  assert.deepEqual(stats, { since: start, total: 60, starts: [], lastSeenAt: start + 59 * day });
  recordVisit(student, start + 95 * day);
  assert.equal(student.visits.total, 61);
  assert.deepEqual(student.visits.starts, [start + 95 * day]);
});

test("visits require a live same-origin session and use only the session identity and server clock", async t => {
  let now = start;
  t.mock.method(Date, "now", () => now);
  const id = "a".repeat(43);
  const token = "b".repeat(43);
  const student = { sessions: [{ hash: digest(token), expires: start + day }], saved: ["00.1"] };
  let writes = 0;
  const store = {
    async read(path) {
      assert.equal(path, studentFile(id));
      return { value: structuredClone(student), etag: "v1" };
    },
    async write(path, next, etag) {
      assert.equal(etag, "v1");
      assert.equal(path, studentFile(id));
      writes++;
      Object.assign(student, next);
    },
  };
  const origin = "https://school.example";
  const handler = createAccountHandler(origin, store);
  const post = (cookie, source = origin) => handler(new Request(origin + "/api/account", {
    method: "POST", headers: { cookie, origin: source, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "visit", number: "other", total: 999, lastSeenAt: 14, visits: {} }),
  }));
  const cookie = session + "=" + id + "." + token;
  assert.equal((await post("")).status, 401);
  assert.equal((await post(cookie, "https://other.example")).status, 403);
  assert.equal(writes, 0);
  assert.deepEqual(await (await post(cookie)).json(), { ok: true });
  assert.equal((await post(cookie)).status, 200);
  assert.equal(writes, 1);
  now += 31 * min;
  assert.equal((await post(cookie)).status, 200);
  assert.deepEqual(student.visits, { since: start, lastSeenAt: now, total: 2, starts: [start, now] });
  assert.deepEqual(student.saved, ["00.1"]);
  now += day;
  assert.equal((await post(cookie)).status, 401);
  assert.equal(writes, 2);
});
