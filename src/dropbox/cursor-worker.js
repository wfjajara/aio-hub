/**
 * Provider-agnostic cursor worker.
 * Every page commit must durably persist manifest entries and cursor atomically.
 * Incomplete reset snapshots are resumed from their last committed D1 checkpoint.
 */
export async function processDropboxAccountChanges({ accountId, cursorStore, dropboxClient, manifestStore, lease, now = () => new Date().toISOString() }) {
  if (!accountId || !cursorStore || !dropboxClient || !manifestStore || !lease) throw new TypeError("Missing required cursor-worker dependency");

  return lease.withAccountLock(accountId, async ({ renew = async () => {} } = {}) => {
    let pages = 0;
    let entriesSeen = 0;

    if (typeof manifestStore.getActiveSnapshot === "function") {
      const active = await manifestStore.getActiveSnapshot(accountId);
      if (active?.snapshotId) {
        let firstPage;
        try {
          await renew();
          firstPage = active.cursor
            ? await dropboxClient.listFolderContinue({ cursor: active.cursor })
            : await dropboxClient.listFolder({ path: "", recursive: true });
        } catch (error) {
          if (!isCursorReset(error)) throw error;
          await renew();
          const replacement = await manifestStore.beginSnapshot({ accountId, reason: "SNAPSHOT_CHECKPOINT_RESET", observedAt: now() });
          await renew();
          firstPage = await dropboxClient.listFolder({ path: "", recursive: true });
          const recovered = await drainSnapshot({ accountId, snapshot: replacement, firstPage, dropboxClient, manifestStore, now, renew });
          return { accountId, ...recovered, bootstrapped: true, recoveredFromReset: true, resumedSnapshot: true };
        }
        const resumed = await drainSnapshot({
          accountId, snapshot: { snapshotId: active.snapshotId }, firstPage,
          dropboxClient, manifestStore, now, renew
        });
        return { accountId, ...resumed, bootstrapped: true, recoveredFromReset: true, resumedSnapshot: true };
      }
    }

    let cursor = await cursorStore.get(accountId);
    if (cursor === null || cursor === undefined) {
      await renew();
      const initial = await dropboxClient.listFolder({ path: "", recursive: true });
      await renew();
      await manifestStore.persistPageAndAdvanceCursor({ accountId, entries: initial.entries ?? [], cursor: initial.cursor, observedAt: now(), bootstrap: true });
      cursor = initial.cursor;
      pages += 1;
      entriesSeen += (initial.entries ?? []).length;
      if (initial.has_more) {
        const next = await drainContinue({ accountId, cursor, dropboxClient, manifestStore, now, renew });
        cursor = next.cursor; pages += next.pages; entriesSeen += next.entriesSeen;
      }
      return { accountId, pages, entriesSeen, cursor, bootstrapped: true };
    }

    let hasMore = true;
    while (hasMore) {
      let page;
      try {
        await renew();
        page = await dropboxClient.listFolderContinue({ cursor });
      } catch (error) {
        if (isCursorReset(error)) {
          await renew();
          const firstPage = await dropboxClient.listFolder({ path: "", recursive: true });
          if (typeof manifestStore.beginSnapshot === "function" && typeof manifestStore.persistSnapshotPageAndAdvanceCursor === "function") {
            const snapshot = await manifestStore.beginSnapshot({ accountId, reason: "CURSOR_RESET", observedAt: now() });
            const recovered = await drainSnapshot({ accountId, snapshot, firstPage, dropboxClient, manifestStore, now, renew });
            return { accountId, ...recovered, bootstrapped: true, recoveredFromReset: true };
          }
          await manifestStore.reconcileSnapshotAndAdvanceCursor({
            accountId, entries: firstPage.entries ?? [], cursor: firstPage.cursor,
            observedAt: now(), reason: "CURSOR_RESET"
          });
          let recovered = { pages: 1, entriesSeen: (firstPage.entries ?? []).length, cursor: firstPage.cursor };
          if (firstPage.has_more) {
            const next = await drainContinue({ accountId, cursor: firstPage.cursor, dropboxClient, manifestStore, now, renew });
            recovered = { pages: recovered.pages + next.pages, entriesSeen: recovered.entriesSeen + next.entriesSeen, cursor: next.cursor };
          }
          return { accountId, ...recovered, bootstrapped: true, recoveredFromReset: true };
        }
        throw error;
      }

      const entries = page.entries ?? [];
      await renew();
      await manifestStore.persistPageAndAdvanceCursor({ accountId, entries, cursor: page.cursor, observedAt: now(), bootstrap: false });
      cursor = page.cursor; pages += 1; entriesSeen += entries.length;
      hasMore = page.has_more === true;
    }
    return { accountId, pages, entriesSeen, cursor, bootstrapped: false };
  });
}

function isCursorReset(error) {
  return error?.code === "RESET" || error?.error?.[".tag"] === "reset";
}

async function drainSnapshot({ accountId, snapshot, firstPage, dropboxClient, manifestStore, now, renew = async () => {} }) {
  let current = firstPage, cursor = null, pages = 0, entriesSeen = 0;
  while (true) {
    const hasMore = current.has_more === true;
    await renew();
    await manifestStore.persistSnapshotPageAndAdvanceCursor({
      accountId, snapshotId: snapshot.snapshotId, entries: current.entries ?? [],
      cursor: current.cursor, hasMore, observedAt: now()
    });
    cursor = current.cursor; pages += 1; entriesSeen += (current.entries ?? []).length;
    if (!hasMore) break;
    try {
      await renew();
      current = await dropboxClient.listFolderContinue({ cursor });
    } catch (error) {
      if (!isCursorReset(error)) throw error;
      await renew();
      const replacement = await manifestStore.beginSnapshot({ accountId, reason: "SNAPSHOT_PAGE_CURSOR_RESET", observedAt: now() });
      snapshot = replacement;
      await renew();
      current = await dropboxClient.listFolder({ path: "", recursive: true });
    }
  }
  return { pages, entriesSeen, cursor };
}

async function drainContinue({ accountId, cursor, dropboxClient, manifestStore, now, renew = async () => {} }) {
  let current = cursor, pages = 0, entriesSeen = 0, hasMore = true;
  while (hasMore) {
    await renew();
    const page = await dropboxClient.listFolderContinue({ cursor: current });
    const entries = page.entries ?? [];
    await renew();
    await manifestStore.persistPageAndAdvanceCursor({ accountId, entries, cursor: page.cursor, observedAt: now(), bootstrap: false });
    current = page.cursor; pages += 1; entriesSeen += entries.length; hasMore = page.has_more === true;
  }
  return { cursor: current, pages, entriesSeen };
}
