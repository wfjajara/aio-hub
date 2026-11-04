import { createDropboxWebhookHandler } from "../../src/dropbox/webhook.js";
import { adaptVercelNodeRequest } from "../../src/dropbox/vercel-adapter.js";
import { enqueueDropboxNotification } from "../../src/adapters/queue.js";

export const config = { api: { bodyParser: false } };

const handler = createDropboxWebhookHandler({
  appSecret: process.env.DROPBOX_APP_SECRET,
  enqueueNotification: enqueueDropboxNotification
});

export default async function dropboxWebhook(request, response) {
  const webRequest = await adaptVercelNodeRequest(request);
  const result = await handler(webRequest);
  response.statusCode = result.status;
  for (const [key, value] of result.headers.entries()) response.setHeader(key, value);
  const body = await result.text();
  response.end(body || undefined);
}
