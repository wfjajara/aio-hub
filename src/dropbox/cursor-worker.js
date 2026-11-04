/**
 * Provider-agnostic cursor worker.
 * persistPageAndAdvanceCursor must durably store entries and advance cursor atomically.
 */
export async function processDropboxAccountChanges({ accountId, cursorStore, dropboxClient, manifestStore, lease, now = () => new Date().toISOString() }) {
  if (!accountId || !cursorStore || !dropboxClient || !manifestStore || !lease) throw new TypeError("Missing required cursor-worker dependency");

  return lease.withAccountLock(accountId, async () => {
    let cursor = await cursorStore.get(accountId);
    let pages = 0;
    let entriesSeen = 0;

    if (cursor === null || cursor === undefined) {
      const initial = await dropboxClient.listFolder({ path: "", recursive: true });
      await manifestStore.persistPageAndAdvanceCursor({ accountId, entries: initial.entries ?? [], cursor: initial.cursor, observedAt: now(), bootstrap: true });
      cursor = initial.cursor;
      pages += 1;
      entriesSeen += (initial.entries ?? []).length;
      if (initial.has_more) {
        const next = await drainContinue({ accountId, cursor, dropboxClient, manifestStore, now });
        cursor = next.cursor; pages += next.pages; entriesSeen += next.entriesSeen;
      }
      return { accountId, pages, entriesSeen, cursor, bootstrapped: true };
    }

    let hasMore = true;
    while (hasMore) {
      let page;
      try {
        page = await dropboxClient.listFolderContinue({ cursor });
      } catch (error) {
        if (error?.code === "RESET" || error?.error?.[".tag"] === "reset") {
          const reset = await dropboxClient.listFolder({ path: "", recursive: true });
          if (typeof manifestStore.beginSnapshot === "function" && typeof manifestStore.persistSnapshotPageAndAdvanceCursor === "function") {
            const snapshot = await manifestStore.beginSnapshot({ accountId, reason: "CURSOR_RESET", observedAt: now() });
            let current = reset, snapshotCursor = reset.cursor;
            while (true) {
              const hasMore = current.has_more === true;
              await manifestStore.persistSnapshotPageAndAdvanceCursor({
                accountId, snapshotId: snapshot.snapshotId, entries: current.entries ?? [],
                cursor: current.cursor, hasMore, observedAt: now()
              });
              snapshotCursor = current.cursor; pages += 1; entriesSeen += (current.entries ?? []).length;
              if (!hasMore) break;
              current = await dropboxClient.listFolderContinue({ cursor: snapshotCursor });
            }
            cursor = snapshotCursor;
          } else {
            await manifestStore.reconcileSnapshotAndAdvanceCursor({ accountId, entries: reset.entries ?? [], cursor: reset.cursor, observedAt: now(), reason: "CURSOR_RESET" });
            cursor = reset.cursor; pages += 1; entriesSeen += (reset.entries ?? []).length;
            if (reset.has_more) {
              const next = await drainContinue({ accountId, cursor, dropboxClient, manifestStore, now });
              cursor = next.cursor; pages += next.pages; entriesSeen += next.entriesSeen;
            }
          }
          return { accountId, pages, entriesSeen, cursor, bootstrapped: true, recoveredFromReset: true };
        }
        throw error;
      }

      const entries = page.entries ?? [];
      await manifestStore.persistPageAndAdvanceCursor({ accountId, entries, cursor: page.cursor, observedAt: now(), bootstrap: false });
      cursor = page.cursor; pages += 1; entriesSeen += entries.length;
      hasMore = page.has_more === true;
    }
    return { accountId, pages, entriesSeen, cursor, bootstrapped: false };
  });
}

async function drainContinue({ accountId, cursor, dropboxClient, manifestStore, now }) {
  let current = cursor, pages = 0, entriesSeen = 0, hasMore = true;
  while (hasMore) {
    const page = await dropboxClient.listFolderContinue({ cursor: current });
    const entries = page.entries ?? [];
    await manifestStore.persistPageAndAdvanceCursor({ accountId, entries, cursor: page.cursor, observedAt: now(), bootstrap: false });
    current = page.cursor; pages += 1; entriesSeen += entries.length; hasMore = page.has_more === true;
  }
  return { cursor: current, pages, entriesSeen };
}
