const MAX_BODY_BYTES = 64 * 1024;

const jsonResponse = (body, status, extraHeaders = {}) => new Response(body, {
  status,
  headers: {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...extraHeaders
  }
});

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  if (!/^[a-f0-9]{64}$/i.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function constantTimeEqual(left, right) {
  if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) difference |= left[i] ^ right[i];
  return difference === 0;
}

async function verifyDropboxSignature(secret, rawBody, suppliedHex) {
  const supplied = hexToBytes(suppliedHex);
  if (!supplied || typeof secret !== "string" || secret.length === 0) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, rawBody));
  const expected = hexToBytes(bytesToHex(digest));
  return constantTimeEqual(supplied, expected);
}

export function createDropboxCloudflareHandler() {
  return async function handle(request, env = {}) {
    const url = new URL(request.url);

    if (request.method === "GET") {
      const challenge = url.searchParams.get("challenge");
      if (challenge === null) return jsonResponse("Missing challenge", 400, { "content-type": "text/plain; charset=utf-8" });
      return jsonResponse(challenge, 200, { "content-type": "text/plain; charset=utf-8" });
    }

    if (request.method !== "POST") {
      return jsonResponse("Method not allowed", 405, { allow: "GET, POST", "content-type": "text/plain; charset=utf-8" });
    }

    const secret = env.DROPBOX_APP_SECRET;
    const queue = env.DROPBOX_NOTIFICATIONS_QUEUE;
    const db = env.DROPBOX_SYNC_DB;
    if (typeof secret !== "string" || secret.length === 0 || !queue || typeof queue.send !== "function" || !db || typeof db.prepare !== "function" || typeof db.batch !== "function") {
      return jsonResponse("Webhook receiver is not configured", 503, { "content-type": "text/plain; charset=utf-8" });
    }

    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonResponse("Payload too large", 413, { "content-type": "text/plain; charset=utf-8" });
    }

    const rawBody = await request.arrayBuffer();
    if (rawBody.byteLength > MAX_BODY_BYTES) {
      return jsonResponse("Payload too large", 413, { "content-type": "text/plain; charset=utf-8" });
    }

    const valid = await verifyDropboxSignature(secret, rawBody, request.headers.get("x-dropbox-signature") ?? "");
    if (!valid) return jsonResponse("Invalid signature", 403, { "content-type": "text/plain; charset=utf-8" });

    let payload;
    try {
      payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawBody));
    } catch {
      return jsonResponse("Invalid JSON", 400, { "content-type": "text/plain; charset=utf-8" });
    }

    const accounts = payload?.list_folder?.accounts;
    if (!Array.isArray(accounts) || accounts.some((id) => typeof id !== "string" || id.length === 0)) {
      return jsonResponse("Invalid Dropbox notification payload", 400, { "content-type": "text/plain; charset=utf-8" });
    }

    const accountIds = [...new Set(accounts)];
    const receivedAt = new Date().toISOString();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", rawBody));
    const notificationHash = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    try {
      const statements = [];
      for (const accountId of accountIds) {
        statements.push(db.prepare("INSERT OR IGNORE INTO sync_accounts(account_id,updated_at) VALUES(?,?)").bind(accountId,receivedAt));
        statements.push(db.prepare("INSERT OR IGNORE INTO dropbox_notification_inbox(account_id,notification_hash,received_at) VALUES(?,?,?)").bind(accountId,notificationHash,receivedAt));
      }
      if (statements.length) await db.batch(statements);
    } catch {
      return jsonResponse("Unable to persist notification", 503, { "content-type": "text/plain; charset=utf-8" });
    }

    try {
      await queue.send({ provider: "dropbox", accountIds, notificationHash, receivedAt });
    } catch {
      // The durable D1 inbox is committed. Return 503 so Dropbox retries;
      // duplicate webhook delivery is idempotent and a scheduled replay can recover it.
      return jsonResponse("Notification stored; Queue wake-up failed", 503, { "content-type": "text/plain; charset=utf-8" });
    }

    return jsonResponse(null, 200);
  };
}

const handler = createDropboxCloudflareHandler();

export default {
  fetch(request, env) {
    return handler(request, env);
  }
};
