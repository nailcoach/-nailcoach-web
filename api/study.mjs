import { ownerEmail, privateStore, schoolOrigin } from "../server/private-store.mjs";
import { productionPacket } from "../server/study-access.mjs";
import { createStudyHandler } from "../server/student-study.mjs";

const handle = createStudyHandler(schoolOrigin, privateStore, ownerEmail, productionPacket);
const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12);

// Reuse the existing session checks, including when a mobile tab is restored.
const study = {
  async fetch(req) {
    const response = await handle(req);
    if (build && /^[a-f0-9]{12}$/.test(build)) response.headers.set("X-Study-Build", build);
    return response;
  },
};

export default study;
