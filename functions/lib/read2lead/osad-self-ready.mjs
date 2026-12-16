// R2L-SELF-READ: which library stories have an APPROVED game pack (data.json in R2), cached ONCE PER ISOLATE.
//
// Module-level on purpose: the account host builds a fresh R2 binding object for every request
// (account-service.mjs mediaReadBinding), so a cache keyed by the binding never hits. One paged list() of the
// whole games folder every 10 minutes per isolate; a failed list is never cached, and two requests that arrive
// together share one in-flight list, so a failure cannot leave a bad promise behind.
// Only the self-read routes import this file: read2lead-library-complete must not (small dependency set).
import { GAMES_PREFIX } from './osad-games.mjs';
import { storyKeyToId } from './osad-self-read.mjs';

export const READY_CACHE_MS = 10 * 60 * 1000;
let cache = null; // { at, promise, ids: Set|null (set once the list succeeded) }

async function listReady(bucket) {
  const ready = new Set();
  let cursor;
  do {
    const page = await bucket.list({ prefix: GAMES_PREFIX, cursor });
    for (const object of page?.objects || []) {
      const match = /^osad\/games\/([^/]+)\/data\.json$/.exec(object.key || '');
      const id = match ? storyKeyToId(match[1]) : null;
      if (id) ready.add(id);
    }
    cursor = page?.truncated ? page.cursor : undefined;
  } while (cursor);
  return ready;
}

const fresh = (nowMs) => Boolean(cache) && nowMs >= cache.at && nowMs - cache.at < READY_CACHE_MS;

/** The sorted ready ids, or null when R2 failed (or there is no bucket). */
export async function readyStories(bucket, nowMs) {
  if (!bucket) return null;
  if (fresh(nowMs)) {
    const ids = await cache.promise.catch(() => null);
    return ids ? [...ids].sort() : null;
  }
  const entry = { at: nowMs, ids: null, promise: null };
  entry.promise = listReady(bucket).then((ids) => { entry.ids = ids; return ids; });
  cache = entry;
  try {
    return [...(await entry.promise)].sort();
  } catch {
    if (cache === entry) cache = null;
    return null;
  }
}

/** True only when a FRESH, finished list says this story is approved. Never starts a list; false means "ask R2 about this story". */
export const isCachedReady = (storyId, nowMs) => fresh(nowMs) && Boolean(cache.ids?.has(storyId));

/** For tests. */
export function resetReadyCache() {
  cache = null;
}
