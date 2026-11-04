/**
 * Deliberately unconfigured adapter. A durable queue must be selected,
 * provisioned, and tested before live Dropbox notifications are accepted.
 * Never replace this with in-memory state in a serverless runtime.
 */
export async function enqueueDropboxNotification() {
  throw new Error("SYNC_QUEUE_NOT_CONFIGURED");
}
