import { createHmac, timingSafeEqual } from "node:crypto";

const text = (value) => (typeof value === "string" ? value : "");

export function createDropboxWebhookHandler({ appSecret, enqueueNotification }) {
  return async function handleDropboxWebhook(request) {
    const url = new URL(request.url);

    if (request.method === "GET") {
      const challenge = url.searchParams.get("challenge");
      if (challenge === null) return new Response("Missing challenge", { status: 400 });
      return new Response(challenge, { status: 200, headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store"
      }});
    }

    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, POST" } });
    if (!text(appSecret) || typeof enqueueNotification !== "function") return new Response("Webhook receiver is not configured", { status: 503 });

    const rawBody = Buffer.from(await request.arrayBuffer());
    const supplied = request.headers.get("x-dropbox-signature") ?? "";
    const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
    if (!/^[a-f0-9]{64}$/i.test(supplied)) return new Response("Invalid signature", { status: 403 });
    const suppliedBytes = Buffer.from(supplied, "hex");
    const expectedBytes = Buffer.from(expected, "hex");
    if (suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) return new Response("Invalid signature", { status: 403 });

    let payload;
    try { payload = JSON.parse(rawBody.toString("utf8")); }
    catch { return new Response("Invalid JSON", { status: 400 }); }

    const accounts = payload?.list_folder?.accounts;
    if (!Array.isArray(accounts) || accounts.some((id) => typeof id !== "string" || id.length === 0)) {
      return new Response("Invalid Dropbox notification payload", { status: 400 });
    }

    try {
      await enqueueNotification({ provider: "dropbox", accountIds: [...new Set(accounts)], receivedAt: new Date().toISOString() });
    } catch {
      return new Response("Unable to persist notification", { status: 503 });
    }
    return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
  };
}
