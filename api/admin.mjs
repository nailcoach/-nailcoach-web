import { productionPacket } from "../server/study-access.mjs";
import { createAdminHandler } from "../server/admin.mjs";
import { resendDelivery } from "../server/account-mail.mjs";
import { ownerEmail, privateStore, schoolOrigin } from "../server/private-store.mjs";

const admin = {
  fetch: createAdminHandler(
    schoolOrigin, privateStore,
    privateStore ? resendDelivery(process.env.RESEND_API_KEY) : null, ownerEmail, productionPacket,
  ),
};

export default admin;
