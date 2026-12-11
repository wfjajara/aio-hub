import { createHash } from "node:crypto";

export const GOOGLE_DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
export const GOOGLE_DRIVE_METADATA_SCOPE =
  "https://www.googleapis.com/auth/drive.metadata.readonly";
export const GOOGLE_DRIVE_FILE_FIELDS =
  "files(id,name,mimeType,modifiedTime,size,webViewLink,parents),nextPageToken,incompleteSearch";
export const GOOGLE_DRIVE_SINGLE_FILE_FIELDS =
  "id,name,mimeType,modifiedTime,size,webViewLink,parents";

function requireText(value, code) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(code);
  return value.trim();
}

function normalizeTokenResult(result) {
  if (!result || typeof result.accessToken !== "string" || !result.accessToken) {
    throw new Error("GOOGLE_DRIVE_ACCESS_TOKEN_UNAVAILABLE");
  }
  if (!Array.isArray(result.scopes) || !result.scopes.includes(GOOGLE_DRIVE_METADATA_SCOPE)) {
    throw new Error("GOOGLE_DRIVE_METADATA_SCOPE_NOT_GRANTED");
  }
  return result.accessToken;
}

function canonicalMetadata(file) {
  const metadata = {
    id: file.id,
    name: file.name ?? null,
    mimeType: file.mimeType ?? null,
    modifiedTime: file.modifiedTime ?? null,
    size: file.size ?? null,
    webViewLink: file.webViewLink ?? null,
    parents: Array.isArray(file.parents) ? [...file.parents].sort() : []
  };
  return JSON.stringify(metadata);
}

export function createGoogleDriveReadOnlyClient({
  tokenProvider,
  fetchImpl = globalThis.fetch
} = {}) {
  if (typeof tokenProvider !== "function") {
    throw new TypeError("GOOGLE_DRIVE_TOKEN_PROVIDER_REQUIRED");
  }
  if (typeof fetchImpl !== "function") {
    throw new TypeError("GOOGLE_DRIVE_FETCH_IMPLEMENTATION_REQUIRED");
  }

  async function request(path, params = {}) {
    const accessToken = normalizeTokenResult(await tokenProvider({
      scopes: [GOOGLE_DRIVE_METADATA_SCOPE],
      service: "google-drive"
    }));
    const url = new URL(`${GOOGLE_DRIVE_API_BASE}/${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
    const response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" }
    });
    if (!response || typeof response.ok !== "boolean") {
      throw new Error("GOOGLE_DRIVE_INVALID_HTTP_RESPONSE");
    }
    if (!response.ok) {
      const error = new Error(`GOOGLE_DRIVE_API_HTTP_${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  return Object.freeze({
    async listFiles({ query, pageSize = 100, pageToken, orderBy = "modifiedTime desc" } = {}) {
      const params = {
        pageSize: Math.min(Math.max(Number(pageSize) || 100, 1), 1000),
        fields: GOOGLE_DRIVE_FILE_FIELDS,
        orderBy
      };
      if (query !== undefined) params.q = requireText(query, "GOOGLE_DRIVE_QUERY_INVALID");
      if (pageToken !== undefined) params.pageToken = requireText(pageToken, "GOOGLE_DRIVE_PAGE_TOKEN_INVALID");
      return request("files", params);
    },

    async getFileMetadata({ fileId } = {}) {
      const id = requireText(fileId, "GOOGLE_DRIVE_FILE_ID_REQUIRED");
      return request(`files/${encodeURIComponent(id)}`, {
        fields: GOOGLE_DRIVE_SINGLE_FILE_FIELDS
      });
    },

    async readback({ fileId, expectedMetadataSha256 } = {}) {
      const file = await this.getFileMetadata({ fileId });
      const metadataSha256 = createHash("sha256")
        .update(canonicalMetadata(file))
        .digest("hex");
      if (expectedMetadataSha256 && metadataSha256 !== expectedMetadataSha256) {
        return { verified: false, authorityId: "google-drive", file, metadataSha256 };
      }
      return { verified: true, authorityId: "google-drive", file, metadataSha256 };
    },

    async mutate() {
      const error = new Error("GOOGLE_DRIVE_READ_ONLY_CLIENT_MUTATIONS_BLOCKED");
      error.code = "GOOGLE_DRIVE_READ_ONLY_CLIENT_MUTATIONS_BLOCKED";
      throw error;
    }
  });
}

export function createGoogleDriveEvidence(file) {
  if (!file || typeof file !== "object") throw new TypeError("GOOGLE_DRIVE_FILE_METADATA_REQUIRED");
  const canonical = canonicalMetadata(file);
  return Object.freeze({
    authorityId: "google-drive",
    fileId: requireText(file.id, "GOOGLE_DRIVE_FILE_ID_REQUIRED"),
    metadata: JSON.parse(canonical),
    metadataSha256: createHash("sha256").update(canonical).digest("hex")
  });
}
