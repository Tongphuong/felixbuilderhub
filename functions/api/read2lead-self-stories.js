// GET /api/read2lead-self-stories?code=<CODE>   (R2L-SELF-READ, spec 3)
//
// {ok, day:{paid,cap}, ready:[story_id...], mine:{[story_id]:{listens,pic,boss,fix_mem}}}.
// `ready` = library stories with an APPROVED data.json in R2, from ONE paged list() cached per isolate for
// 10 minutes. If the list fails: ready:[] + ready_unavailable:true, never an error page (and never cached).
// Works for a code with no class. Expired codes: same rule and message as read2lead-library-complete.
// `context.now` is the test clock seam; "today" is never a request value.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { GAMES_PREFIX } from '../lib/read2lead/osad-games.mjs';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import { CODE_EXPIRED, dayView, isCodeExpired, loadSelfRecord, mineView, storyKeyToId } from '../lib/read2lead/osad-self-read.mjs';
import { classKv } from './admin/_classes.js';

export const READY_CACHE_MS = 10 * 60 * 1000;
const caches = new WeakMap(); // R2 binding -> { at, promise }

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
  return [...ready].sort();
}

/** The ready ids, or null when R2 failed. Cached per isolate for 10 minutes; a failure is never cached. */
export async function readyStories(bucket, nowMs) {
  if (!bucket) return null;
  const hit = caches.get(bucket);
  if (hit && nowMs - hit.at < READY_CACHE_MS) return hit.promise.catch(() => null);
  const promise = listReady(bucket);
  caches.set(bucket, { at: nowMs, promise });
  try {
    return await promise;
  } catch {
    if (caches.get(bucket)?.promise === promise) caches.delete(bucket);
    return null;
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;
  const now = resolveNow(context.now);
  if (isCodeExpired(auth.codeRecord, now.toISOString())) return json({ ok: false, ...CODE_EXPIRED }, 403);

  try {
    const record = await loadSelfRecord(classKv(env), auth.code);
    const list = await readyStories(env.R2L_MEDIA, now.getTime());
    return json({
      ok: true,
      day: dayView(record, vietnamToday(now)),
      ready: list || [],
      ...(list ? {} : { ready_unavailable: true }),
      mine: mineView(record),
    });
  } catch {
    return json({ ok: false, error: 'storage_error', message: 'Chưa tải được dữ liệu. Con thử lại nhé.' }, 502);
  }
}
