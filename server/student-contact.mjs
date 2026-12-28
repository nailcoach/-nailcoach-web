import { hkdfSync } from "node:crypto";
import { sealData, unsealData } from "iron-session";
import { emailId, normalizeEmail } from "./student-password.mjs";
import { studentName } from "./student-name.mjs";

const experiences = new Set(["new", "learning", "working", "teaching"]);

export function invalidExperience(value) {
  return value != null && value !== "" && !experiences.has(value);
}

export function invalidYears(value) {
  return value != null && (!Number.isInteger(value) || value < 0 || value > 80);
}

export function identityFields(student) {
  return {
    ...studentName(student),
    ...(student?.years != null && !invalidYears(student.years) && { years: student.years }),
    ...(experiences.has(student?.experience) && { experience: student.experience }),
  };
}

// A lookup ID never contains the email in recoverable form. Store a separate,
// authenticated envelope in the same private object, removable with the account.
// Derive a purpose-specific key for each account, separate from the login cookie.
function options(id, lookupKey) {
  const secret = hkdfSync("sha256", lookupKey, id, "nailcoach/contacts/v1", 32);
  return { password: Buffer.from(secret).toString("base64url"), ttl: 0 };
}

export function matchesAddress(email, id, lookupKey) {
  return Boolean(email && lookupKey && emailId(email, lookupKey) === id);
}

export async function bindEmail(student, id, address, lookupKey) {
  const email = normalizeEmail(address);
  if (!matchesAddress(email, id, lookupKey)) throw new Error("Address mismatch");
  student.contact = await sealData({ email }, options(id, lookupKey));
}

// Never trust client-stored identity or a plaintext property on a legacy record.
export async function readEmail(student, id, lookupKey) {
  if (!lookupKey || typeof student.contact !== "string") return null;
  const info = await unsealData(student.contact, options(id, lookupKey)).catch(() => null);
  const email = normalizeEmail(info?.email);
  return matchesAddress(email, id, lookupKey) ? email : null;
}
