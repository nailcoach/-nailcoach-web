import { randomUUID } from "node:crypto";

// Private owner-only editorial queue. No student identifiers, session data or
// automatic publication to courses/mentor. Keep the initial review set bounded.
const path = "mentor/v1/reviews.json";
const capacity = 100;
const courses = ["general", "trial", "gel", "modeling", "strengthening"];
const languages = ["ru", "en", "es", "uk"];
const limits = { lesson: 60, question: 1000, answer: 2400, correction: 2400, source: 300 };
const fields = ["course", "lang", ...Object.keys(limits)];
const reference = ["id", "version"];
const record = [...fields, ...reference, "createdAt", "updatedAt", "status"];
const invalid = { error: "invalid" };
const changed = { error: "changed" };

function exact(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function validReference(value) {
  return typeof value.id === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.id) &&
    Number.isSafeInteger(value.version) && value.version > 0;
}

function details(value) {
  if (!courses.includes(value.course) || !languages.includes(value.lang)) return null;
  const data = { course: value.course, lang: value.lang };
  for (const [field, limit] of Object.entries(limits)) {
    const raw = value[field];
    if (typeof raw !== "string" || raw.length > limit ||
        /[\p{Cc}\p{Cs}]/u.test(raw.replace(/[\t\n\r]/g, ""))) return null;
    data[field] = raw.replace(/\r\n?/g, "\n").trim();
  }
  return data.question && data.answer ? data : null;
}

function canApprove(item) {
  const normalized = text => text.normalize("NFC").replace(/\s+/gu, " ");
  return item.source && item.correction && normalized(item.answer) !== normalized(item.correction);
}

function validRecord(item) {
  if (!exact(item, record) || !validReference(item)) return false;
  const data = details(item);
  return data && fields.every(key => item[key] === data[key]) &&
    Number.isSafeInteger(item.createdAt) && item.createdAt > 0 &&
    Number.isSafeInteger(item.updatedAt) && item.updatedAt >= item.createdAt &&
    ["draft", "approved", "dismissed"].includes(item.status) &&
    (item.status !== "approved" || canApprove(item));
}

function readItems(entry) {
  if (entry === null) return [];
  const value = entry?.value;
  if (typeof entry?.etag !== "string" || !entry.etag || !exact(value, ["schema", "items"]) || value.schema !== 1 ||
      !Array.isArray(value.items) || value.items.length > capacity || !value.items.every(validRecord) ||
      new Set(value.items.map(item => item.id)).size !== value.items.length) {
    throw new Error("Invalid mentor review collection");
  }
  return [...value.items].sort((a, b) => b.updatedAt - a.updatedAt);
}

// Called only behind the existing owner + short-lived admin grant checks.
// A version protects the editor's draft; the blob etag protects the whole set.
export async function mentorReviews(store, body, stillAuthorized) {
  const action = body?.action;
  const listing = action === "reviews";
  const saving = action === "saveReview";
  const creating = saving && !Object.hasOwn(body, "id");
  if (!listing && !saving && !["approveReview", "dismissReview", "reopenReview"].includes(action)) return invalid;
  const referenced = !listing && !creating;
  if (!exact(body, ["action", ...(saving ? fields : []), ...(referenced ? reference : [])]) ||
      (referenced && !validReference(body))) return invalid;
  const data = saving ? details(body) : null;
  if (saving && !data) return invalid;

  const entry = await store.read(path, { forUpdate: !listing });
  const items = readItems(entry);
  if (listing) return { items };

  const now = Date.now();
  let next;
  if (creating) {
    if (items.length >= capacity) return { error: "full" };
    next = { ...data, id: randomUUID(), version: 1, createdAt: now, updatedAt: now, status: "draft" };
  } else {
    const prior = items.find(item => item.id === body.id);
    if (!prior || prior.version !== body.version) return changed;
    const allowed = action === "reopenReview" ? prior.status !== "draft" : prior.status === "draft";
    if (!allowed || prior.version === Number.MAX_SAFE_INTEGER) return invalid;
    if (saving && (data.question !== prior.question || data.answer !== prior.answer)) return invalid;
    if (action === "approveReview" && !canApprove(prior)) return invalid;
    const status = action === "approveReview" ? "approved" : action === "dismissReview" ? "dismissed" : "draft";
    next = { ...prior, ...data, version: prior.version + 1, updatedAt: Math.max(now, prior.updatedAt), status };
  }
  // On mutation the first item identifies the saved draft, independent of clock skew.
  const updated = [next, ...items.filter(item => item.id !== next.id)];
  if (!await stillAuthorized()) return { error: "expired" };
  try {
    await store.write(path, { schema: 1, items: updated }, entry?.etag);
  } catch (error) {
    // A concurrent first write can fail as an existing-file error rather
    // than an ifMatch failure. Never retry with overwrite enabled.
    if (!entry && await store.read(path)) return changed;
    throw error;
  }
  return { items: updated };
}
