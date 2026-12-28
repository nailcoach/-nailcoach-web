import { ownerEmail, privateStore, schoolOrigin } from "../server/private-store.mjs";
import { productionPacket } from "../server/study-access.mjs";
import { createStudyHandler } from "../server/student-study.mjs";

const study = { fetch: createStudyHandler(schoolOrigin, privateStore, ownerEmail, productionPacket) };

export default study;
