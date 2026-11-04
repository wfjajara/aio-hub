import { createHash } from "node:crypto";

export function createDropboxEntryIdempotencyKey({ accountId, cursor, fileId, rev = "", tag }) {
  for (const [name, value] of Object.entries({ accountId, cursor, fileId, tag })) {
    if (typeof value !== "string" || value.length === 0) throw new TypeError(`${name} must be a non-empty string`);
  }
  const canonical = JSON.stringify([accountId, cursor, fileId, rev, tag]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
