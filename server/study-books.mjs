import { createDecipheriv, createHash } from "node:crypto";

// Course keys, storage fields and prefixes are a closed list. All courses use
// the same private study access check, including future additions.
export const books = Object.freeze({
  gel: { prefix:"GL", bucket:"studyGel", lengths:[3,3,2,2,2,2,2,4,3] },
  modeling: { prefix:"MD", bucket:"studyModeling", lengths:[2,2,2,2,2,2,2,2] },
  strengthening: { prefix:"ST", bucket:"studyStrengthening", lengths:[2,3,3,2,2,2] },
});

export function courseAccess(packet) {
  return Object.fromEntries(Object.keys(books).filter(key => packet[key]).map(key => [key+"Access",true]));
}

// Only the release digest belongs in the repository. The production-only
// secret is separate from all student records and from the enrollment packet.
export function openBook(course, key, data) {
  if (!Object.hasOwn(books,course) || !key || !data) return null;
  try {
    const raw = Buffer.from(data,"base64");
    const decoder = createDecipheriv("aes-256-gcm",Buffer.from(key,"base64"),raw.subarray(0,12),{authTagLength:16});
    decoder.setAAD(Buffer.from("ncai-study-v1/"+course));
    decoder.setAuthTag(raw.subarray(12,28));
    return Buffer.concat([decoder.update(raw.subarray(28)), decoder.final()]);
  } catch { return null; }
}

// Load the immutable, private release only after a membership check. Cache
// content within a warm process, never students, sessions or progress.
export function privateBooks(key, decode, revision = "8ca5357bc54cbc772caf63ca976d91614260beea73983fd0c13af8dd46bab03f") {
  if (!key) return {};
  let pending;
  const load = async store => {
    const row = await store.read("configuration/v1/study-books/"+revision+".json");
    const data = row?.value?.data;
    if (typeof data !== "string" || createHash("sha256").update(data).digest("hex") !== revision)
      throw new Error("Private release unavailable");
    const sealed = JSON.parse(data);
    const result = {};
    for (const course of ["modeling","strengthening"]) {
      result[course] = decode(course,openBook(course,key,sealed[course]));
      if (!result[course]) throw new Error("Invalid private book");
    }
    return result;
  };
  const reader = course => async store => {
    pending ??= load(store).catch(err => { pending = undefined; throw err; });
    return (await pending)[course];
  };
  return {modeling:reader("modeling"),strengthening:reader("strengthening")};
}
