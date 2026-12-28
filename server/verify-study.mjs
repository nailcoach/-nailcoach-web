import { privateStore, ownerEmail } from "./private-store.mjs";
import { productionPacket, provisionRoster } from "./study-access.mjs";

// Run only on the production build. Never log profile IDs, answers or secrets.
// If not configured, leave the rest of the school available and the trial closed.
if (process.env.VERCEL_ENV === "production" && process.env.NAILCOACH_STUDY_P1) {
  try {
    const ready = await provisionRoster(privateStore, ownerEmail, productionPacket);
    console.log(ready ? "NCAI study: 6 lessons / 52 blocks / 17 questions / 2 verified profiles"
      : "NCAI study: enrollment could not be verified");
  } catch {
    console.warn("NCAI study: private storage unavailable during enrollment check");
  }
}
