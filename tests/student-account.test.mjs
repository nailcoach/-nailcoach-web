import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { createAccountHandler } from "../server/student-account.mjs";

const origin = "https://academy.example";
const url = origin + "/api/account";
const enroll = { action: "begin", mode: "register", email: "learner@example.com", firstName: "Inés", lastName: "López" };
const post = data => new Request(url, {
  method: "POST",
  headers: { origin, "Content-Type": "application/json" },
  body: JSON.stringify(data),
});

function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async read(path) {
      return structuredClone(rows.get(path) ?? null);
    },
    async write(path, value, previous) {
      if (rows.get(path)?.etag !== previous) throw new BlobPreconditionFailedError();
      rows.set(path, { etag: crypto.randomUUID(), value: structuredClone(value) });
    },
  };
}

test("guest-only configuration never creates a student or a session", async () => {
  const api = createAccountHandler(origin, null);
  const state = await api(new Request(url));
  assert.deepEqual(await state.json(), { enabled: false });
  assert.match(state.headers.get("cache-control"), /no-store/);
  const result = await api(post(enroll));
  assert.equal(result.status, 503);
  assert.equal(result.headers.has("set-cookie"), false);
});

test("a missing or unreadable store cannot advertise registration", async () => {
  const api = createAccountHandler(origin, {
    async read() { return null; },
    async write() {},
  });
  assert.equal((await api(new Request(url))).status, 503);
});

test("independent instances share a single persisted configuration", async () => {
  const store = memoryStore();
  const first = createAccountHandler(origin, store);
  const second = createAccountHandler(origin, store);
  const results = await Promise.all([first(new Request(url)), second(new Request(url))]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.equal(store.rows.size, 1);
  for (const response of results) assert.deepEqual(await response.json(), { enabled: true, user: null });
});

test("passkey registration requires email and both names before issuing a challenge", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  for (const [change, error] of [
    [{ email: undefined }, "invalidEmail"], [{ email: "invalid" }, "invalidEmail"],
    [{ firstName: undefined }, "invalidName"], [{ lastName: undefined }, "invalidName"],
    [{ firstName: "   " }, "invalidName"], [{ lastName: "<img>" }, "invalidName"],
    [{ years: 81 }, "invalidYears"], [{ years: 1.5 }, "invalidYears"],
  ]) {
    const response = await api(post({ ...enroll, ...change }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error });
    assert.equal(response.headers.has("set-cookie"), false);
  }
  assert.equal(store.rows.size, 0);
  const signIn = await api(post({ action: "begin", mode: "login" }));
  assert.equal(signIn.status, 200);
  assert.equal((await signIn.json()).options.userVerification, "required");
});

test("registration requires a discoverable key and user verification", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const result = await api(post({ ...enroll, experience: "learning", years: 0 }));
  assert.equal(result.status, 200);
  const { options } = await result.json();
  assert.equal(options.rp.id, "academy.example");
  assert.equal(options.authenticatorSelection.residentKey, "required");
  assert.equal(options.authenticatorSelection.userVerification, "required");
  assert.equal(options.user.id.length, 43);
  const ticket = result.headers.get("set-cookie");
  assert.ok(ticket.startsWith("__Host-nc-ticket="));
  assert.ok(!JSON.stringify([options, ticket, ...store.rows]).includes(enroll.email));
  assert.ok(![...store.rows.keys()].some(key => key.startsWith("students/")));
  for (const flag of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/", "Max-Age=120"]) {
    assert.ok(ticket.includes(flag));
  }
});

test("bookmark writes require a live student session", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const result = await api(post({ action: "bookmark", save: true, lesson: "00.2" }));
  assert.equal(result.status, 401);
  assert.equal(store.rows.size, 0);
});

test("a bookmark uses the write version and preserves concurrent changes", async () => {
  const id = randomBytes(32).toString("base64url");
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("base64url");
  const path = `students/v1/${id}.json`;
  const store = memoryStore();
  await store.write(path, { sessions: [{ hash, expires: Date.now() + 60000 }], saved: [] });
  const versions = [];
  const api = createAccountHandler(origin, {
    async read(key, options) {
      const row = await store.read(key);
      if (!options?.forUpdate) return { ...row, etag: "read-only" };
      versions.push(row.etag);
      if (versions.length === 2) {
        await store.write(key, { ...row.value, saved: ["00.1", "00.2"] }, row.etag);
      }
      return row;
    },
    write: store.write,
  });
  const bookmark = async (lesson) => {
    const req = post({ action: "bookmark", number: id.slice(0, 8), lesson, save: true });
    req.headers.set("cookie", `__Host-nc-session=${id}.${token}`);
    return api(req);
  };
  assert.equal((await bookmark("00.2")).status, 200);
  assert.deepEqual((await store.read(path)).value.saved, ["00.2"]);
  assert.equal((await bookmark("04.2")).status, 409);
  assert.deepEqual((await store.read(path)).value.saved, ["00.1", "00.2"]);
  assert.equal(versions.length, 2);
});
