import test from "node:test";
import assert from "node:assert/strict";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { passwordInput } from "../server/student-password.mjs";
import { createAccountHandler } from "../server/student-account.mjs";

const origin = "https://academy.example";
const url = origin + "/api/account";
const email = "student+one@example.com";
const password = "  Café sous les étoiles 🌙  ";
const name = { firstName: "Léa", lastName: "Ríos" };
const register = { action: "password", mode: "register", email, password, ...name };
const login = { action: "password", mode: "login", email, password };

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

function post(data, cookie = "", source = origin) {
  return new Request(url, {
    method: "POST",
    headers: { origin: source, "Content-Type": "application/json", cookie },
    body: JSON.stringify(data),
  });
}

async function signedIn(response, saved = [], address = email) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const session = response.headers.getSetCookie().find(item => item.startsWith("__Host-nc-session="));
  for (const flag of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"]) {
    assert.ok(session?.includes(flag));
  }
  const body = await response.json();
  const number = body.user.number;
  assert.match(number, /^[a-zA-Z0-9_-]{8}$/);
  assert.deepEqual(body, { user: { number, saved, email: address, method: "password", verified: false, ...name } });
  return { cookie: session.split(";")[0], number };
}

async function rejected(response, status, error) {
  assert.equal(response.status, status);
  assert.equal((await response.json()).error, error);
  assert.doesNotMatch(response.headers.get("set-cookie") ?? "", /__Host-nc-session=[^;]/);
}

test("password registration respects guest-only mode and origin restrictions", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const guest = createAccountHandler(origin, null);
  await rejected(await guest(post(register)), 503, "unavailable");
  await rejected(await api(post(register, "", "https://other.example")), 403, "denied");
  assert.equal(store.rows.size, 0);
});

test("registration validates the address and counts Unicode code points", async () => {
  const api = createAccountHandler(origin, memoryStore());
  for (const email of ["", "student", "a b@example.com", "a@@example.com", null]) {
    await rejected(await api(post({ ...register, email })), 400, "invalidEmail");
  }
  for (const password of ["", "🧡Small!", "🌙".repeat(129), null]) {
    await rejected(await api(post({ ...register, password })), 400, "invalidPassword");
  }
  await signedIn(await api(post({ ...register, password: "🌙Soft sunlight!" })));
  await signedIn(await api(post({ ...register, email: "long@example.com", password: "🧡Café".repeat(25) + "123" })), [], "long@example.com");
});

test("eight characters including a symbol allow registration and subsequent login", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  for (const password of ["Maple7!", "Pétale!", "Tierra#"]) {
    await rejected(await api(post({ ...register, password })), 400, "invalidPassword");
  }
  for (const password of ["Maple763", "Місто 42", "Étéchaud", "Café sous les étoiles"]) {
    await rejected(await api(post({ ...register, password })), 400, "missingSymbol");
  }
  assert.equal(store.rows.size, 0);
  for (const symbol of ["!", "@", "#", "$", "_", "€"]) {
    assert.equal(passwordInput({ ...register, password: "Maple76" + symbol }).error, undefined);
  }
  const password = "Maple76!";
  const { cookie, number } = await signedIn(await api(post({ ...register, password })));
  assert.equal((await api(post({ action: "logout", number }, cookie))).status, 200);
  assert.equal((await signedIn(await api(post({ ...login, password })))).number, number);
});

test("existing logins without a symbol still reach password verification", () => {
  const password = "Paper cranes over green fields";
  assert.deepEqual(passwordInput({ ...login, password }), { email, password, register: false });
});

test("a password profile keeps bookmarks after logout without exposing credentials", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const { cookie, number } = await signedIn(await api(post({ ...register, email: "  " + email.toUpperCase() + " " })));
  const records = JSON.stringify([...store.rows]);
  assert.ok(!records.toLowerCase().includes(email));
  assert.ok(!records.includes(password.trim()));
  assert.ok(!records.includes(cookie.split(".").at(-1)));

  const save = { action: "bookmark", number, save: true, lesson: "00.2" };
  const result = await api(post(save, cookie));
  assert.deepEqual(await result.json(), { user: { number, email, saved: ["00.2"], method: "password", verified: false, ...name } });
  assert.equal((await api(post({ action: "logout", number }, cookie))).status, 200);
  await rejected(await api(post(save, cookie)), 401, "expired");

  const fresh = createAccountHandler(origin, store);
  await rejected(await fresh(post({ ...login, password: password.trim() })), 401, "credentials");
  await rejected(await fresh(post({ ...login, email: "unknown@example.com" })), 401, "credentials");
  const next = await signedIn(await fresh(post({ ...login, password: password.normalize("NFD") })), ["00.2"]);
  assert.equal(next.number, number);
  assert.notEqual(next.cookie, cookie);
});

test("duplicate registration cannot replace credentials or mix two students' data", async () => {
  const api = createAccountHandler(origin, memoryStore());
  const first = await signedIn(await api(post(register)));
  const other = { ...register, password: "Paper cranes over green fields!" };
  await rejected(await api(post({ ...other, email: email.toUpperCase() })), 409, "taken");
  const second = await signedIn(await api(post({ ...other, email: "another@example.com" })), [], "another@example.com");
  const save = { action: "bookmark", number: first.number, save: true, lesson: "00.1" };
  await rejected(await api(post(save, second.cookie)), 409, "changed");
  assert.equal((await api(post(save, first.cookie))).status, 200);
  const state = await api(new Request(url, { headers: { cookie: second.cookie } }));
  assert.deepEqual(await state.json(), { enabled: true, user: { number: second.number, email: "another@example.com", saved: [], method: "password", verified: false, ...name } });
  assert.equal((await signedIn(await api(post(login)), ["00.1"])).number, first.number);
});

test("temporary sign-in limit survives a new handler and expires after 15 minutes", async t => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now);
  const first = await signedIn(await api(post(register)));
  for (let i = 0; i < 5; i++) {
    await rejected(await api(post({ ...login, password: password.trim() })), 401, "credentials");
  }
  const fresh = createAccountHandler(origin, store);
  await rejected(await fresh(post(login)), 429, "busy");
  clock.mock.mockImplementation(() => now + 15 * 60_000 + 1);
  assert.equal((await signedIn(await fresh(post(login)))).number, first.number);
});

test("registration rejects predictable choices before creating a record", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  for (const password of [email, " ".repeat(18), "NailCoachAI2027!", "123456789012345"]) {
    await rejected(await api(post({ ...register, password })), 400, "weakPassword");
  }
  assert.equal(store.rows.size, 0);
});

test("simultaneous signups for one address can only create one profile", async () => {
  const store = memoryStore();
  const first = createAccountHandler(origin, store);
  const second = createAccountHandler(origin, store);
  const responses = await Promise.all([first(post(register)), second(post(register))]);
  assert.deepEqual(responses.map(item => item.status).sort(), [200, 409]);
  const winner = await signedIn(responses.find(item => item.ok));
  assert.equal((await signedIn(await second(post(login)))).number, winner.number);
});

test("email registration requires two valid name fields before storing anything", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  for (const change of [
    { firstName: undefined }, { lastName: null }, { firstName: {} }, { lastName: "  " },
    { firstName: "123" }, { firstName: "-. ’" }, { firstName: "<img>" }, { lastName: "A\nB" },
    { lastName: "X".repeat(81) }, { firstName: "A\u202EB" },
  ]) {
    await rejected(await api(post({ ...register, ...change })), 400, "invalidName");
  }
  assert.equal(store.rows.size, 0);
});

test("multilingual names persist across login and cannot set privileges or overwrite on sign-in", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const response = await api(post({ ...register, firstName: "  Mari\u0301a  Jose\u0301  ",
    lastName: "O’Neill-Іванова", owner: true, verified: true }));
  const { user } = await response.json();
  assert.deepEqual(user, { number: user.number, email, firstName: "María José", lastName: "O’Neill-Іванова",
    method: "password", verified: false, saved: [] });
  const again = await api(post({ ...login, firstName: "New", lastName: "Name" }));
  assert.deepEqual((await again.json()).user, user);
});

test("a legacy account may add its name without disturbing verification, bookmarks or sessions", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const { cookie, number } = await signedIn(await api(post(register)));
  const [path, record] = [...store.rows].find(([key]) => key.startsWith("students/"));
  const data = record.value;
  delete data.firstName;
  delete data.lastName;
  delete data.registeredAt;
  delete data.contact;
  data.saved = ["00.2"];
  data.verified = true;
  const before = structuredClone(data);
  const edit = { action: "updateName", firstName: "李", lastName: "王", number, owner: true, verified: false, saved: [] };
  await rejected(await api(post(edit)), 401, "expired");
  await rejected(await api(post(edit, cookie, "https://other.example")), 403, "denied");
  await rejected(await api(post({ ...edit, number: "wrong" }, cookie)), 409, "changed");
  await rejected(await api(post({ ...edit, lastName: "" }, cookie)), 400, "invalidName");
  assert.deepEqual(store.rows.get(path).value, before);
  await rejected(await api(post(edit, cookie)), 400, "invalidEmail");
  await rejected(await api(post({ ...edit, email: "neighbor@example.com" }, cookie)), 400, "wrongEmail");
  assert.deepEqual(store.rows.get(path).value, before);
  const result = await api(post({ ...edit, email: email.toUpperCase() }, cookie));
  const user = (await result.json()).user;
  assert.deepEqual(user, { firstName: "李", lastName: "王", number, email, method: "password", verified: true, saved: ["00.2"] });
  const after = store.rows.get(path).value;
  assert.equal(typeof after.contact, "string");
  assert.ok(!JSON.stringify([...store.rows]).toLowerCase().includes(email));
  assert.deepEqual(after, { ...before, firstName: "李", lastName: "王", contact: after.contact,
    visits: { ...before.visits, lastSeenAt: after.visits.lastSeenAt }, lastActiveAt: after.lastActiveAt });
  assert.deepEqual((await (await api(new Request(url, { headers: { cookie } }))).json()).user, user);
});

test("a successful legacy login stores only the authenticated address and preserves existing data", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  const { cookie, number } = await signedIn(await api(post(register)));
  const [path, { value }] = [...store.rows].find(([key]) => key.startsWith("students/"));
  delete value.contact;
  delete value.registeredAt;
  value.verified = true;
  value.saved = ["00.1"];
  value.experience = "working";
  value.years = 5;
  const before = structuredClone(value);
  const get = async () => (await (await api(new Request(url, { headers: { cookie } }))).json()).user;
  const expected = { number, method: "password", verified: true, saved: ["00.1"], ...name, experience: "working", years: 5 };
  assert.deepEqual(await get(), expected);
  await rejected(await api(post({ ...login, password: "wrong-password!" })), 401, "credentials");
  assert.equal(store.rows.get(path).value.contact, undefined);
  const fresh = createAccountHandler(origin, store);
  const result = await fresh(post({ ...login, email: "  " + email.toUpperCase(), firstName: "Other",
    lastName: "Name", verified: false, owner: true, saved: [], experience: "teaching", years: 24 }));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { user: { ...expected, email } });
  assert.deepEqual(await get(), { ...expected, email });
  const after = store.rows.get(path).value;
  assert.equal(typeof after.contact, "string");
  assert.ok(!JSON.stringify([...store.rows]).toLowerCase().includes(email));
  assert.equal(after.sessions.length, 2);
  assert.deepEqual(after, { ...before, contact: after.contact, sessions: [...before.sessions, after.sessions.at(-1)],
    visits: { ...before.visits, lastSeenAt: after.visits.lastSeenAt },
    lastLoginAt: after.lastLoginAt, lastActiveAt: after.lastActiveAt });
});

test("experience and years are optional and editable, bounded, and cannot change email or privileges", async () => {
  const store = memoryStore();
  const api = createAccountHandler(origin, store);
  for (const experience of ["owner", ["working"], {}, true]) {
    await rejected(await api(post({ ...register, experience })), 400, "invalidExperience");
  }
  const invalid = [-1, 81, 0.5, "8", true, {}];
  for (const years of invalid) {
    await rejected(await api(post({ ...register, years })), 400, "invalidYears");
  }
  assert.equal(store.rows.size, 0);
  const response = await api(post({ ...register, experience: "new", years: 0 }));
  assert.equal(response.status, 200);
  const cookie = response.headers.getSetCookie().find(x => x.startsWith("__Host-nc-session=")).split(";")[0];
  const { user } = await response.json();
  const base = { number: user.number, method: "password", verified: false, saved: [], email, ...name };
  assert.deepEqual(user, { ...base, experience: "new", years: 0 });
  const edit = { action: "updateName", number: user.number, ...name, owner: true, verified: true };
  assert.deepEqual((await (await api(new Request(url, { headers: { cookie } }))).json()).user, user);
  const rowsBefore = structuredClone(store.rows);
  for (const years of invalid) {
    await rejected(await api(post({ ...edit, years }, cookie)), 400, "invalidYears");
  }
  await rejected(await api(post({ ...edit, email: "another@example.com" }, cookie)), 400, "wrongEmail");
  assert.deepEqual(store.rows, rowsBefore);
  for (const [experience, years] of [["learning", 1], ["working", 5], ["teaching", 80]]) {
    const result = await api(post({ ...edit, experience, years }, cookie));
    assert.deepEqual(await result.json(), { user: { ...base, experience, years } });
  }
  const again = await api(post(login));
  assert.deepEqual(await again.json(), { user: { ...base, experience: "teaching", years: 80 } });
  const cleared = await api(post({ ...edit, experience: "", years: null }, cookie));
  assert.deepEqual(await cleared.json(), { user: base });
  const fresh = createAccountHandler(origin, store);
  const state = await fresh(new Request(url, { headers: { cookie } }));
  assert.deepEqual(await state.json(), { enabled: true, user: base });
  assert.ok(!JSON.stringify([...store.rows]).toLowerCase().includes(email));
});
