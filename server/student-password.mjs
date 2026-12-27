import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
// Version 1 fixes the work factors, so stored data never controls memory use.
const cost = { N: 2 ** 15, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const failureWindow = 15 * 60 * 1000;
const invalidLogin = { error: "credentials", status: 401 };

export function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim();
  if (email.length > 254 || /[^\x21-\x7e]/.test(email)) return null;
  const [local, domain, extra] = email.split("@");
  if (extra !== undefined || !domain || !local || local.length > 64 ||
      local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
      !/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+$/i.test(local)) return null;
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null;
  // Treat the address only as a login name. Never infer ownership or merge profiles.
  return email.toLowerCase();
}

function predictable(value, email) {
  const candidate = value.trim().toLowerCase();
  return !candidate || candidate === email || candidate === email.split("@")[0] ||
    /^(?:password|пароль|contraseña|nail[ ._-]?coach(?:[ ._-]?ai)?|qwerty(?:uiop)?|iloveyou|letmein|administrator)[\d!@#$%._-]*$/u.test(candidate) ||
    /^(?:1234567890?){1,14}\d{0,8}$/.test(candidate) ||
    /^(.{1,5})\1+$/u.test(candidate);
}

export function passwordInput(body) {
  const email = normalizeEmail(body.email);
  if (!email) return { error: "invalidEmail", status: 400 };
  const register = body.mode === "register";
  const password = typeof body.password === "string" ? body.password.normalize("NFC") : "";
  const length = Array.from(password).length;
  if (length < 8 || length > 128 || !password.isWellFormed() || /[\r\n]/.test(password)) {
    return register ? { error: "invalidPassword", status: 400 } : invalidLogin;
  }
  if (register && predictable(password, email)) return { error: "weakPassword", status: 400 };
  // Apply new requirements at registration only. Existing profiles keep their original password.
  if (register && !/[\p{P}\p{S}]/u.test(password)) return { error: "missingSymbol", status: 400 };
  return { email, password, register };
}

// The same secret is used for the lifetime of the student records.
export const emailId = (email, lookupKey) => createHmac("sha256", lookupKey).update(email).digest("base64url");

export async function newPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, cost);
  return { version: 1, salt: salt.toString("base64url"), hash: hash.toString("base64url"), failures: [] };
}

// Login and deletion share a durable limit. Never apply new password rules to an old credential.
export async function checkPassword(entry, supplied, store, path) {
  const record = entry?.value.password;
  const recent = record?.failures.filter(time => time > Date.now() - failureWindow) ?? [];
  if (recent.length >= 5) return { error: "busy", status: 429 };
  if (typeof supplied !== "string" || !supplied.isWellFormed() || supplied.length > 1024) return invalidLogin;
  // Run the same work for an unknown address. Only actual records can sign in.
  const salt = record ? Buffer.from(record.salt, "base64url") : randomBytes(16);
  const result = await derive(supplied.normalize("NFC"), salt, 32, cost);
  if (record?.version !== 1) return invalidLogin;
  if (!timingSafeEqual(result, Buffer.from(record.hash, "base64url"))) {
    record.failures = [...recent, Date.now()];
    await store.write(path, entry.value, entry.etag);
    return invalidLogin;
  }
  record.failures = [];
  return null;
}

export async function passwordStudent(input, lookupKey, store, studentFile) {
  const { email, password, register } = input;
  const id = emailId(email, lookupKey);
  const path = studentFile(id);
  const entry = await store.read(path, { forUpdate: !register });
  if (register) {
    const record = await newPassword(password);
    if (entry) return { error: "taken", status: 409 };
    return { id, student: { password: record, saved: [], sessions: [] } };
  }
  const error = await checkPassword(entry, password, store, path);
  return error ?? { id, student: entry.value, etag: entry.etag };
}
