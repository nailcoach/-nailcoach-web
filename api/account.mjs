import { get, put } from "@vercel/blob";
import { createAccountHandler } from "../server/student-account.mjs";

// One private object per student. Never serve blobs or their URLs to the browser.
const store = {
  async read(path) {
    const entry = await get(path, { access: "private", useCache: false });
    if (!entry) return null;
    if (entry.statusCode !== 200 || !entry.blob.etag) throw new Error("Unreadable student record");
    return { value: await new Response(entry.stream).json(), etag: entry.blob.etag };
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
  fetch: createAccountHandler("https://www.nailcoachai.com", enabled ? store : null),
};

export default account;
