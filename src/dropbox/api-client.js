const API_BASE = "https://api.dropboxapi.com/2";

export function createDropboxApiClient({ getAccessToken, fetchImpl = fetch }) {
  if (typeof getAccessToken !== "function" || typeof fetchImpl !== "function") {
    throw new TypeError("getAccessToken and fetchImpl are required");
  }

  async function post(path, payload) {
    const token = await getAccessToken();
    if (typeof token !== "string" || token.length === 0) {
      const error = new Error("Dropbox access token unavailable");
      error.code = "AUTH_UNAVAILABLE";
      throw error;
    }

    const response = await fetchImpl(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const raw = await response.text();
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch {}

    if (!response.ok) {
      const error = new Error(body?.error_summary ?? `Dropbox API request failed: ${response.status}`);
      error.status = response.status;
      error.code = response.status === 401 ? "AUTH_REVOKED_OR_EXPIRED" : "DROPBOX_API_ERROR";
      error.dropboxError = body?.error;
      throw error;
    }
    return body;
  }

  return {
    listFolder: ({ path = "", recursive = true } = {}) =>
      post("/files/list_folder", {
        path, recursive, include_deleted: true,
        include_mounted_folders: true,
        include_non_downloadable_files: true
      }),
    listFolderContinue: ({ cursor }) => {
      if (typeof cursor !== "string" || cursor.length === 0) throw new TypeError("A non-empty Dropbox cursor is required");
      return post("/files/list_folder/continue", { cursor });
    }
  };
}
