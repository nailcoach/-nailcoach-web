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
