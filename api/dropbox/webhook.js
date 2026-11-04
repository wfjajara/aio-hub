import { createDropboxWebhookHandler } from "../../src/dropbox/webhook.js";
import { enqueueDropboxNotification } from "../../src/adapters/queue.js";

const handler = createDropboxWebhookHandler({
  appSecret: process.env.DROPBOX_APP_SECRET,
  enqueueNotification: enqueueDropboxNotification
});

export default async function dropboxWebhook(request, response) {
  const result = await handler(request);
  response.status(result.status);
  for (const [key, value] of result.headers.entries()) response.setHeader(key, value);
  const body = await result.text();
  response.end(body || undefined);
}
