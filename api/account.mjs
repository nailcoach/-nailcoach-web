import { BlobNotFoundError, del, get, head, put } from "@vercel/blob";
import { waitUntil } from "@vercel/functions";
import { resendDelivery } from "../server/account-mail.mjs";
import { createAccountHandler } from "../server/student-account.mjs";

// One private object per student. Never serve blobs or their URLs to the browser.
const store = {
  async read(path, { forUpdate = false } = {}) {
    // For writes take the API's version before the uncached read. If another
    // writer intervenes, ifMatch rejects the update without losing their data.
    let version;
    if (forUpdate) {
      try {
        version = (await head(path)).etag;
      } catch (error) {
        if (error instanceof BlobNotFoundError) return null;
        throw error;
      }
      if (!version) throw new Error("Missing record version");
    }
    const entry = await get(path, { access: "private", useCache: false });
    if (!entry) return null;
    if (entry.statusCode !== 200 || !entry.blob.etag) throw new Error("Unreadable student record");
    return { value: await new Response(entry.stream).json(), etag: version ?? entry.blob.etag };
  },
  async remove(path, etag) {
    if (!etag || !/^students\/v1\/[a-zA-Z0-9_-]{43}\.json$/.test(path)) throw new Error("Invalid record");
    await del(path, { ifMatch: etag });
  },
  async write(path, value, etag) {
    await put(path, JSON.stringify(value), {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/json",
      ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
    });
  },
};

// Don't share production students with preview deployments or other hostnames.
const enabled = process.env.VERCEL_ENV === "production" &&
  Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

const account = {
  fetch: createAccountHandler(
    "https://www.nailcoachai.com", enabled ? store : null,
    enabled ? resendDelivery(process.env.RESEND_API_KEY) : null, waitUntil,
  ),
};

export default account;
