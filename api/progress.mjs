import { createProgressHandler } from "../server/student-progress.mjs";
import { privateStore, schoolOrigin } from "../server/private-store.mjs";

const progress = { fetch: createProgressHandler(schoolOrigin, privateStore) };

export default progress;
