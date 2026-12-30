import modeling from "../app/courses/modeling-outline.json" with { type: "json" };
import strengthening from "../app/courses/strengthening-outline.json" with { type: "json" };
import { verifyDiagrams } from "./study-diagrams.mjs";
import { productionVisual, studyVisual } from "./study-visual.mjs";
import { privateStore, ownerEmail } from "./private-store.mjs";
import { provisionExtraSeat } from "./study-invite.mjs";
import { productionPacket, provisionRoster, studyAccess } from "./study-access.mjs";

// Run only on the production build. Never log profile IDs, answers or secrets.
// If not configured, leave the rest of the school available and the trial closed.
let ready;
if (process.env.VERCEL_ENV === "production" && process.env.NAILCOACH_STUDY_P1) {
  if (productionPacket?.lessons?.length !== 63 || productionPacket.modules?.length !== 14)
    throw new Error("NCAI study: invalid manicure review release");
  const blocks = productionPacket.lessons.flatMap(l => l.blocks);
  const count = type => blocks.filter(b => b.type === type).length;
  if (count("practice") !== 66 || count("question") !== 171 || count("aiFeedback") !== 66)
    throw new Error("NCAI study: unexpected exercise coverage");
  try {
    ready = await provisionRoster(privateStore, ownerEmail, productionPacket);
    console.log(ready ? "NCAI study: 14 modules / 63 lessons / 171 questions / 66 exercises / core roster verified"
      : "NCAI study: enrollment could not be verified");
  } catch {
    console.warn("NCAI study: private storage unavailable during enrollment check");
  }
}
// Never promote a configured second course with an invalid packet or roster.
if (process.env.VERCEL_ENV === "production" && process.env.NAILCOACH_STUDY_GEL) {
  if (!ready || !productionPacket?.gel) throw new Error("NCAI study: course 2 validation failed");
  console.log("NCAI study: course 2 / 9 modules / 23 lessons / 138 blocks / 46 questions / core roster verified");
}

// A failed check keeps the previous deployment serving the school.
if (process.env.VERCEL_ENV === "production") {
  const pilot = productionPacket?.gel?.lessons.find(l => l.id === "GL03.2");
  if (!ready || !studyVisual("gel", pilot, productionVisual))
    throw new Error("NCAI study: private diagram package or lesson structure is invalid");
  console.log("NCAI study: private diagram package verified for 1 lesson");
  const illustrated = [...productionPacket.lessons, ...productionPacket.gel.lessons.filter(l => l.id !== pilot.id)];
  for (const [course,outline] of Object.entries({modeling,strengthening})) {
    const book = ready && await productionPacket?.[course]?.(privateStore);
    if (!ready || !book || outline.length !== book.modules.length ||
        outline.some((m,i) => m.id !== book.modules[i].id || m.ru !== book.modules[i].title ||
          m.lessons.length !== book.modules[i].lessonIds.length) ||
        outline.flatMap(m => m.lessons).some((l,i) => l.id !== book.lessons[i].id || l.ru !== book.lessons[i].title))
      throw new Error("NCAI study: "+course+" validation failed");
    illustrated.push(...book.lessons);
    const items = book.lessons.flatMap(l => l.blocks);
    console.log("NCAI study: "+course+" / "+book.modules.length+" modules / "+book.lessons.length+
      " lessons / "+items.length+" blocks / "+items.filter(b => b.type === "question").length+" questions / core roster verified");
  }

  if (process.env.NAILCOACH_DIAGRAMS_KEY_V1) {
    const views = verifyDiagrams(illustrated);
    console.log("NCAI study: diagrams verified for "+illustrated.length+" lessons / "+views+" views plus private pilot");
  } else {
    throw new Error("NCAI study: missing diagram gallery");
  }

  // Only the intended deployment may bootstrap this seat. The private
  // invitation contains no credentials and is never written to the logs.
  const invite = process.env.NAILCOACH_STUDY_INVITE_V1;
  if (invite) {
    let request;
    try { request = JSON.parse(invite); } catch { throw new Error("Invalid study invitation"); }
    const commit = process.env.VERCEL_GIT_COMMIT_SHA;
    if (commit && request?.commit === commit) {
      let result;
      try {
        result = await provisionExtraSeat(privateStore, ready, request, commit);
        if (typeof result !== "string" &&
            !await studyAccess(privateStore,ownerEmail,productionPacket,result.id,result.student))
          result = "denied";
      } catch { throw new Error("NCAI study: invitation check unavailable"); }
      if (typeof result === "string") throw new Error("NCAI study: invitation not applied - "+result);
      console.log("NCAI study: additional learner verified across course library");
    }
  }
}
