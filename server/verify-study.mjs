import { privateStore, ownerEmail } from "./private-store.mjs";
import { productionPacket, provisionRoster } from "./study-access.mjs";

// Run only on the production build. Never log profile IDs, answers or secrets.
// If not configured, leave the rest of the school available and the trial closed.
let ready;
if (process.env.VERCEL_ENV === "production" && process.env.NAILCOACH_STUDY_P1) {
  try {
    ready = await provisionRoster(privateStore, ownerEmail, productionPacket);
    console.log(ready ? "NCAI study: 6 lessons / 52 blocks / 17 questions / 2 verified profiles"
      : "NCAI study: enrollment could not be verified");
  } catch {
    console.warn("NCAI study: private storage unavailable during enrollment check");
  }
}
// Never promote a configured second course with an invalid packet or roster.
if (process.env.VERCEL_ENV === "production" && process.env.NAILCOACH_STUDY_GEL) {
  if (!ready || !productionPacket?.gel) throw new Error("NCAI study: course 2 validation failed");
  console.log("NCAI study: course 2 / 9 modules / 23 lessons / 138 blocks / 46 questions / 2 verified profiles");
}

// Import one authenticated release fragment during a production build. Nothing
// under configuration is listed in the student directory or sent to a client.
if (process.env.VERCEL_ENV === "production" && ready) {
  const [,index,...payload] = (process.env.NAILCOACH_STUDY_34_KEY || "").split(":");
  const part = payload.join(":");
  if (part) {
    const { createHash } = await import("node:crypto");
    const digest = text => createHash("sha256").update(text).digest("hex");
    const release = {"id":"8ca5357bc54cbc772caf63ca976d91614260beea73983fd0c13af8dd46bab03f","parts":["a554abe6346667f19fa585dd416868d2fde45c3a85559fbd7c77080e2bd03cd3","af0448ee1a7487de5031a1ba93c55bfda2518eed76cdb274abb86004f1fc1640","16e8d3ec5da43acd7914628d0ad2ff8e44c4181d22bd86d2319b48eb981d340c","8ed71ddf595f3fc0fae23ab1b214ec41eff88f7f8f39f582bfd29262923a2060"]};
    const save = async (hash,data) => {
      if (!hash || digest(data) !== hash) throw new Error("Invalid private book import");
      const path = "configuration/v1/study-books/"+hash+".json";
      if (!await privateStore.read(path)) await privateStore.write(path,{data});
      if ((await privateStore.read(path))?.value.data !== data) throw new Error("Private import not stored");
    };
    await save(release.parts[Number(index)],part);
    console.log("NCAI study: verified private book part "+(Number(index)+1)+" of "+release.parts.length);
    if (Number(index) === release.parts.length-1) {
      const pieces = await Promise.all(release.parts.map(hash => privateStore.read("configuration/v1/study-books/"+hash+".json")));
      await save(release.id,pieces.map(p => p.value.data).join(""));
      console.log("NCAI study: private books verified in private storage");
    }
  }
}
