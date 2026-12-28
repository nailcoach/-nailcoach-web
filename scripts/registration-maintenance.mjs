import { digest, isOwner } from "../server/account-session.mjs";
import { ownerEmail, privateStore } from "../server/private-store.mjs";

// Closed set, reviewed by the owner. The admin font renders capital I
// and lowercase l alike. Require an unambiguous, one-to-one match.
const expected = [
  "4bUI4fQoEDiYx97JpLmz2EU-MNSapR-4JkFZ11l0Zbk",
  "vduuWiiqfxnKhFPo644jy9oSfv-6IcTIHX0HEHZepoI",
  "-EmMf_s_ydoo7gE0P36PqZWqpjQviAdk0Isu6iRScHA",
  "VjHR_63IXOtaeu0gGMQjxHBScWVl2l_FoKZQWJ51ZDA",
  "B4R8TnNRrom93_UoCDmzI_XSUUeVIAgsuXw_ve8bFsc",
  "TpLr9l6k0jce8rOxyXv-d2b-L3hoPMO8LJl9JpbStbc"
];
const keyFor = id => digest(id.substring(0, 8).replace(/[Il]/g, "I"));
const expires = Date.parse("2026-12-28T09:00:00Z");

async function snapshot(store, owner) {
  const listing = await store.list({ prefix: "students/v1/", limit: 100 });
  if (listing.hasMore || ![2, 6].includes(listing.blobs.length)) return { stop: "unexpected count" };
  const ids = listing.blobs.map(blob => /^students\/v1\/([a-zA-Z0-9_-]{43})\.json$/.exec(blob.pathname)?.[1]);
  if (ids.some(id => !id)) return { stop: "unknown record" };
  const slots = ids.map(id => expected.indexOf(keyFor(id)));
  const missing = expected.slice(0,ids.length).map((_, i) => i).filter(i => !slots.includes(i));
  if (missing.length) return { stop: "screen mismatch in slot " + missing.join(",") };
  const secret = (await store.read("configuration/v1/password-lookup.json"))?.value?.secret;
  if (!owner || typeof secret !== "string" || secret.length !== 64) return { stop: "owner information unavailable" };
  const records = [];
  for (let n = 0; n < slots.length; n++) {
    const index = slots.indexOf(n);
    const id = ids[index];
    const path = listing.blobs[index].pathname;
    const entry = await store.read(path, { forUpdate: true });
    const v = entry?.value;
    if (!entry?.etag || !v || !Array.isArray(v.saved)) return { stop: "incomplete" };
    if (isOwner(id, v, owner, secret) !== (n === 0)) return { stop: "owner mismatch" };
    if (n < 2) {
      if (!v.password || v.verified !== true) return { stop: "protected profile mismatch" };
    } else {
      if (Boolean(v.password) !== (n < 4) || Boolean(v.key) !== (n >= 4) ||
          (v.verified !== false && v.verified !== undefined) || v.saved.length ||
          v.registeredAt != null || v.lastActiveAt != null || v.firstName != null || v.lastName != null ||
          !Array.isArray(v.sessions) || v.sessions.some(s => !Number.isFinite(s.expires) || s.expires > Date.now())) {
        return { stop: "changed test profile in slot " + n };
      }
    }
    records.push({ id, path, etag: entry.etag, version: digest(JSON.stringify(v)), bookmarks: digest(JSON.stringify(v.saved)) });
  }
  // Only the aggregate fingerprint can leave the server. Bind all six full
  // identities, all bookmarks and the exact four reviewed record versions.
  const fingerprint = digest(JSON.stringify(records.map(({id,etag,version,bookmarks},n) =>
    n < 2 ? [id,bookmarks] : [id,etag,version])));
  return { records, fingerprint };
}

async function run(store, owner) {
  const before = await snapshot(store, owner);
  if (before.stop) return "stopped " + before.stop;
  if (before.records.length === 2) return "remaining=2 verified=2 owner=1";
  if (before.fingerprint !== "2lCZ2HVeYoHO9Bny7_lCYswN1ylorhKlZ_nQtQVj218" || before.records.length !== 6) return "stopped stale roster";
  const protectedRows = before.records.slice(0, 2);
  const selected = before.records.slice(2);
  let removed = 0;
  for (const [i, record] of selected.entries()) {
    if (Date.now() >= expires || expected.indexOf(keyFor(record.id)) !== i + 2 ||
        protectedRows.some(row => row.id === record.id) || record.path !== "students/v1/" + record.id + ".json") {
      return "stopped guard removed=" + removed;
    }
    const live = await store.read(record.path, { forUpdate: true });
    if (live?.etag !== record.etag || digest(JSON.stringify(live.value)) !== record.version) {
      return "stopped concurrent edit removed=" + removed;
    }
    await store.remove(record.path, record.etag);
    removed++;
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 1500));
    const after = await snapshot(store, owner);
    if (after.records?.length === 2 && after.records.every((row, i) =>
      row.id === protectedRows[i].id && row.bookmarks === protectedRows[i].bookmarks)) {
      return "removed=" + removed + " remaining=2 verified=2 owner=1 bookmarks=preserved";
    }
  }
  return "removed=" + removed + " recheck required";
}

if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_GIT_COMMIT_REF === "main" &&
    (!process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT_ID === "prj_mX8LzNDJ7AYSBvVZvskYCLmUfZke") &&
    privateStore && Date.now() < expires) {
  console.log("NCAI " + await run(privateStore, ownerEmail).catch(() => "stopped storage error"));
} else {
  console.log("NCAI skipped outside scoped deployment");
}

