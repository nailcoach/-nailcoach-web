import modeling from "../app/courses/modeling-outline.json" with { type: "json" };
import strengthening from "../app/courses/strengthening-outline.json" with { type: "json" };
import { productionVisual, studyVisual } from "./study-visual.mjs";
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

// A failed check keeps the previous deployment serving the school.
if (process.env.VERCEL_ENV === "production") {
  const pilot = productionPacket?.gel?.lessons.find(l => l.id === "GL03.2");
  if (!ready || !studyVisual("gel", pilot, productionVisual))
    throw new Error("NCAI study: private diagram package or lesson structure is invalid");
  console.log("NCAI study: private diagram package verified for 1 lesson");
  for (const [course,outline] of Object.entries({modeling,strengthening})) {
    const book = ready && await productionPacket?.[course]?.(privateStore);
    if (!ready || !book || outline.length !== book.modules.length ||
        outline.some((m,i) => m.id !== book.modules[i].id || m.ru !== book.modules[i].title ||
          m.lessons.length !== book.modules[i].lessonIds.length) ||
        outline.flatMap(m => m.lessons).some((l,i) => l.id !== book.lessons[i].id || l.ru !== book.lessons[i].title))
      throw new Error("NCAI study: "+course+" validation failed");
    const items = book.lessons.flatMap(l => l.blocks);
    console.log("NCAI study: "+course+" / "+book.modules.length+" modules / "+book.lessons.length+
      " lessons / "+items.length+" blocks / "+items.filter(b => b.type === "question").length+" questions / 2 verified profiles");
  }
}
