import { waitUntil } from "@vercel/functions";
import { resendDelivery } from "../server/account-mail.mjs";
import { productionPacket } from "../server/study-access.mjs";
import { createAccountHandler } from "../server/student-account.mjs";
import { ownerEmail, privateStore, schoolOrigin } from "../server/private-store.mjs";

const account = {
  fetch: createAccountHandler(
    schoolOrigin, privateStore,
    privateStore ? resendDelivery(process.env.RESEND_API_KEY) : null, waitUntil, ownerEmail, productionPacket,
  ),
};

export default account;
