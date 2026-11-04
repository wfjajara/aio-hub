const encoder = new TextEncoder();
const DEFAULT_MAX_PAGE_BYTES = 8 * 1024 * 1024;
const DROPBOX_UPLOAD_URL = "https://content.dropboxapi.com/2/files/upload";
const DROPBOX_DOWNLOAD_URL = "https://content.dropboxapi.com/2/files/download";

function toHex(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(bytes) {
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}

function safeSegment(value, label) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) {
    throw new TypeError(label + " must contain only letters, numbers, underscore or hyphen");
  }
  return value;
}

function normalizeRootPath(rootPath) {
  if (typeof rootPath !== "string" || !rootPath.startsWith("/") || rootPath === "/") {
    throw new TypeError("rootPath must be an explicit absolute Dropbox folder path");
  }
  const segments = rootPath.split("/").filter(Boolean);
  if (!segments.length || segments.some((part) => part === "." || part === "..")) {
    throw new TypeError("rootPath contains an invalid path segment");
  }
  return "/" + segments.join("/");
}

function responseError(response, body) {
  const summary = typeof body === "string" ? body.slice(0, 300) : JSON.stringify(body).slice(0, 300);
  return new Error("DROPBOX_API_" + response.status + ": " + summary);
}

async function readErrorBody(response) {
  try { return await response.json(); } catch {
    try { return await response.text(); } catch { return ""; }
  }
}

async function pageBytes(page) {
  if (!page || page.format !== "aio-d1-backup-page" || page.schemaVersion !== 1 ||
      typeof page.sessionId !== "string" || typeof page.accountId !== "string" ||
      typeof page.table !== "string" || !Array.isArray(page.records) ||
      typeof page.checksum !== "string" || !/^[a-f0-9]{64}$/.test(page.checksum)) {
    throw new TypeError("Invalid AIO D1 backup page");
  }
  const { checksum, ...unsigned } = page;
  if (await sha256(encoder.encode(JSON.stringify(unsigned))) !== checksum) {
    throw new Error("BACKUP_CHECKSUM_MISMATCH");
  }
  return encoder.encode(JSON.stringify(page));
}

export function createDropboxOffsiteBackupSink({
  accessToken,
  rootPath,
  fetchImpl = fetch,
  maxPageBytes = DEFAULT_MAX_PAGE_BYTES
} = {}) {
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new TypeError("A Dropbox access token is required");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");
  if (!Number.isSafeInteger(maxPageBytes) || maxPageBytes < 1) throw new TypeError("maxPageBytes must be a positive safe integer");

  const root = normalizeRootPath(rootPath);

  function pathFor(page) {
    const sessionId = safeSegment(page.sessionId, "sessionId");
    const accountId = safeSegment(page.accountId.replace(/[^a-zA-Z0-9_-]/g, "_"), "accountId");
    const table = safeSegment(page.table, "table");
    const checksum = page.checksum;
    const after = page.after === null ? "first" : safeSegment(String(page.after).replace(/[^a-zA-Z0-9_-]/g, "_"), "after");
    return root + "/" + accountId + "/" + sessionId + "/" + table + "--" + after + "--" + checksum + ".json";
  }

  async function download(path) {
    const response = await fetchImpl(DROPBOX_DOWNLOAD_URL, {
      method: "POST",
      headers: {
        authorization: "Bearer " + accessToken,
        "dropbox-api-arg": JSON.stringify({ path })
      }
    });
    if (!response.ok) throw responseError(response, await readErrorBody(response));
    return new Uint8Array(await response.arrayBuffer());
  }

  async function verifyStoredPage(path, expectedBytes, expectedChecksum) {
    const storedBytes = await download(path);
    const actualChecksum = await sha256(storedBytes);
    const expectedPageChecksum = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(expectedBytes)).checksum;
    if (actualChecksum !== expectedChecksum || !expectedPageChecksum) throw new Error("OFFSITE_READBACK_SHA256_MISMATCH");
    if (storedBytes.byteLength !== expectedBytes.byteLength ||
        storedBytes.some((byte, index) => byte !== expectedBytes[index])) {
      throw new Error("OFFSITE_IMMUTABLE_CONTENT_CONFLICT");
    }
    return { verified: true, sha256: actualChecksum, bytes: storedBytes.byteLength };
  }

  return {
    pathFor,
    async uploadPage(page) {
      const bytes = await pageBytes(page);
      if (bytes.byteLength > maxPageBytes) throw new Error("OFFSITE_PAGE_TOO_LARGE");
      const checksum = await sha256(bytes);
      const path = pathFor(page);
      const args = {
        path,
        mode: "add",
        autorename: false,
        mute: true,
        strict_conflict: true
      };
      const response = await fetchImpl(DROPBOX_UPLOAD_URL, {
        method: "POST",
        headers: {
          authorization: "Bearer " + accessToken,
          "content-type": "application/octet-stream",
          "dropbox-api-arg": JSON.stringify(args)
        },
        body: bytes
      });

      let outcome = "uploaded";
      if (!response.ok) {
        const error = await readErrorBody(response);
        const conflict = response.status === 409 &&
          (error?.error?.[".tag"] === "path" || JSON.stringify(error).includes("conflict"));
        if (!conflict) throw responseError(response, error);
        outcome = "existing";
      }

      // Always read back the canonical path. A conflict is idempotent only
      // when the existing bytes are exactly the bytes requested.
      const readback = await verifyStoredPage(path, bytes, checksum);
      return { path, outcome, checksum, ...readback };
    },
    async deliverAndAcknowledge({ page, backupStore }) {
      if (!backupStore || typeof backupStore.acknowledgeExportPage !== "function") {
        throw new TypeError("backupStore.acknowledgeExportPage is required");
      }
      const stored = await this.uploadPage(page);
      const acknowledgement = await backupStore.acknowledgeExportPage({
        sessionId: page.sessionId,
        page
      });
      return { ...stored, acknowledgement };
    },
    async readPage(path) {
      if (typeof path !== "string" || !path.startsWith(root + "/")) {
        throw new TypeError("Requested backup path is outside the configured rootPath");
      }
      const bytes = await download(path);
      const page = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      const { checksum, ...unsigned } = page;
      const pageDigest = await sha256(encoder.encode(JSON.stringify(unsigned)));
      if (pageDigest !== checksum) throw new Error("BACKUP_CHECKSUM_MISMATCH");
      return page;
    }
  };
}
