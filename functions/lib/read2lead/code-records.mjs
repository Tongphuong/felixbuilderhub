// R2L-ADMIN-TIDY: everything stored about ONE access code. The single delete and the clean-up share this list,
// and the codes list and the clean-up share the activity reading.
//
// Not covered here, on purpose:
//  - shared lists that only MENTION a code (gift queue, class attendance, honors, leaderboard cache).
//  - rows keyed by something else (rl:{ip}, convo-session:{id}: minutes-long).
import { isAccessCodeKey, progressKey, vietnamDateKey } from '../../api/_read2lead-v2-state.js';
import { linkKey } from '../../api/admin/codes/[code]/links.js';
import { loadClassStore, normalizeCode, todayVN } from '../../api/admin/_classes.js';
import { portfolioKey } from '../../api/parent/portfolio.js';
import { osadRecordKey } from './osad-homework.mjs';
import { normalizeSelfRecord, selfRecordKey } from './osad-self-read.mjs';

export const DORMANT_DAYS = 30;
// Keys that hold the code somewhere in their name and can only be found by listing.
const LISTED_PREFIXES = Object.freeze(['parent_tasks:', 'convo-daily:', 'dropoff:']);
// SELF_SAY_RATE_PREFIX / SAY_RATE_PREFIX, written out: importing those routes would pull the speech engines into
// every admin route. tests/admin-cleanup.test.mjs pins them to the originals.
export const SAY_COUNTER_PREFIXES = Object.freeze(['selfsay-rl:', 'hwsay-rl:']);
// The child's own files in R2 (R2L_MEDIA): homework videos and portfolio videos.
const codeFolders = (code) => [`osad/subs/${code}/`, `portfolio/${code}/`];
const R2_DELETE_BATCH = 1000;
export const FILES_FAILED = Object.freeze({ ok: false, error: 'storage_error', message: 'Chưa xóa được video của mã này nên mã vẫn còn. Thử lại nhé.' });
export class CodeFilesError extends Error {}
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const progressKv = (env) => env.READ2LEAD_PROGRESS || env.READ2LEAD_CODES;
const vnDate = (value) => (typeof value !== 'string' ? null : DATE.test(value) ? value : vietnamDateKey(value) || null);

/** A JSON value, or null when the stored text is damaged. A storage failure is not swallowed. */
async function readJson(kv, key) {
  try {
    return await kv.get(key, { type: 'json' });
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/**
 * The keys that can be named from the code and its record, in delete order (the code record itself is LAST, so a
 * delete that stops halfway can be run again). `space` = which binding holds the key.
 */
export function codeRecordKeys(code, record, linkTokens = []) {
  const upper = normalizeCode(code);
  const pack = record?.progress?.current_pack;
  const taskId = pack?.task_id || pack?.generation_task_id;
  return [
    ...linkTokens.map(linkKey),
    ...new Set([`r2l_links:${code}`, `r2l_links:${upper}`]),
    selfRecordKey(upper),
    osadRecordKey(upper),
    portfolioKey(upper),
    `flagged-words:${upper}`,
    `shd-rl:${upper}`,
    ...SAY_COUNTER_PREFIXES.map((prefix) => `${prefix}${upper}`),
    ...(taskId ? [`task:${taskId}`] : []),
  ].map((key) => ({ space: 'codes', key }))
    .concat({ space: 'progress', key: progressKey(upper) }, { space: 'codes', key: code });
}

/** One pass over the listed families: Map(CODE -> [key]) for the wanted codes only. */
export async function scanCodeKeys(kv, codes) {
  const wanted = new Set([...codes].map(normalizeCode));
  const found = new Map();
  for (const prefix of LISTED_PREFIXES) {
    let cursor;
    do {
      const page = await kv.list({ prefix, cursor });
      for (const { name } of page.keys || []) {
        if (!name.startsWith(prefix)) continue;
        // parent_tasks:{CODE}:{week} · convo-daily:{CODE}:{date} · dropoff:{day}:{CODE}:{pack}
        const owner = normalizeCode(name.split(':')[prefix === 'dropoff:' ? 2 : 1]);
        if (!wanted.has(owner)) continue;
        if (!found.has(owner)) found.set(owner, []);
        found.get(owner).push(name);
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
  }
  return found;
}

/**
 * Removes the child's R2 files and returns how many there were. A missing binding or any R2 failure throws
 * CodeFilesError: the caller must not go on to delete the records, or the files would be left with nothing
 * pointing at them. The trailing slash keeps ABC from matching ABCD.
 */
async function deleteCodeFiles(env, code) {
  try {
    const bucket = env.R2L_MEDIA;
    const keys = [];
    for (const prefix of codeFolders(normalizeCode(code))) {
      let cursor;
      do {
        const page = await bucket.list({ prefix, cursor });
        keys.push(...page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix)));
        cursor = page.truncated ? page.cursor : null;
      } while (cursor);
    }
    for (let i = 0; i < keys.length; i += R2_DELETE_BATCH) await bucket.delete(keys.slice(i, i + R2_DELETE_BATCH));
    return keys.length;
  } catch (cause) {
    throw new CodeFilesError('code_files_not_deleted', { cause });
  }
}

/**
 * Deletes every file and record of one child: R2 files first, the code record last. `scanned` = scanCodeKeys()
 * output. Returns { removed: keys that existed, files_removed }.
 */
export async function deleteCodeRecords(env, code, record, scanned) {
  const kv = env.READ2LEAD_CODES;
  const filesRemoved = await deleteCodeFiles(env, code);
  const index = await readJson(kv, `r2l_links:${code}`);
  const tokens = (Array.isArray(index) ? index : []).map((entry) => entry?.token).filter(Boolean);
  const listed = (scanned.get(normalizeCode(code)) || []).map((key) => ({ space: 'codes', key }));
  let removed = 0;
  for (const { space, key } of [...listed, ...codeRecordKeys(code, record, tokens)]) {
    const store = space === 'progress' ? progressKv(env) : kv;
    if (await store.get(key) === null) continue;
    await store.delete(key);
    removed += 1;
  }
  return { removed, files_removed: filesRemoved };
}

/** Map(CODE -> class) of every child who is in a class. */
export async function classByCode(env) {
  const store = await loadClassStore(env);
  const out = new Map();
  for (const klass of store.classes) for (const code of klass.student_codes) if (!out.has(code)) out.set(code, klass);
  return out;
}

/**
 * How much a child has used the app, from every record that says so. Never throws: an unreadable source counts as
 * nothing and sets `damaged`, so the clean-up never calls such a child unused.
 */
export async function loadCodeActivity(env, code, record) {
  let damaged = false;
  const safe = async (read, fallback) => {
    try {
      return await read();
    } catch {
      damaged = true;
      return fallback;
    }
  };
  const kv = env.READ2LEAD_CODES;
  const progress = await safe(() => progressKv(env).get(progressKey(code), { type: 'json' }), null);
  const hasProgress = await safe(async () => await progressKv(env).get(progressKey(code)) !== null, true);
  const self = normalizeSelfRecord(await safe(() => kv.get(selfRecordKey(code), { type: 'json' }), null));
  const index = await safe(() => kv.get(`r2l_links:${code}`, { type: 'json' }), null);
  // Class homework: what the child did (never `marked_at`, which is the teacher).
  const homework = await safe(() => kv.get(osadRecordKey(code), { type: 'json' }), null);

  const stamps = [
    progress?.last_activity_at || record?.progress?.last_activity_at,
    self.day.date,
    record?.last_used_at,
    ...Object.values(self.games).flatMap((byGame) => Object.values(byGame).map((g) => g.last_at)),
    ...Object.values(self.wake).map((w) => w.last_at),
    homework?.day?.date,
    ...(Array.isArray(homework?.submissions) ? homework.submissions : []).map((s) => s?.submitted_at),
    ...Object.values(homework?.listen_last || {}),
    ...Object.values(homework?.games || {}).flatMap((byGame) => Object.values(byGame || {}).flatMap((g) => [g?.first_at, g?.last_at])),
  ];
  for (const entry of Array.isArray(index) ? index : []) {
    if (!entry?.token) continue;
    const link = await safe(() => kv.get(linkKey(entry.token), { type: 'json' }), null);
    stamps.push(link?.last_used_at);
  }

  const days = new Set([...self.days_seen, ...stamps.map(vnDate).filter(Boolean)]);
  const completed = Array.isArray(progress?.completed_pack_ids) ? progress.completed_pack_ids : [];
  const stories = new Set([
    ...completed.filter((id) => typeof id === 'string').map((id) => id.replace(/^library:/, '')),
    ...Object.keys(self.listens),
    ...Object.keys(self.games),
  ]);
  return {
    last_active: [...days].sort().at(-1) || null,
    stories_done: stories.size,
    active_days: days.size,
    has_progress: hasProgress,
    student_name: String(record?.student_profile?.student_name || record?.progress?.student_name || progress?.student_name || '').trim(),
    damaged,
  };
}

const daysAgo = (today, n) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

/**
 * The clean-up rule: { group: 'test' | 'expired' | 'dormant', item } or null. `classes` = classByCode(): a child
 * in a class is never picked. `dormant` follows scripts/cleanup-dormant-codes.mjs (not imported: that file needs
 * node:child_process, which the Worker cannot bundle), plus "no sign of use".
 */
export async function cleanupCandidate(env, code, record, classes, today = todayVN()) {
  if (!isAccessCodeKey(code) || !record || typeof record !== 'object' || classes.has(normalizeCode(code))) return null;
  const expires = String(record.expires_at || '').slice(0, 10);
  const issued = String(record.issued_at || '').slice(0, 10);
  let group = null;
  if (record.is_test === true) group = 'test';
  else if (DATE.test(expires) && expires < today) group = 'expired';
  const oldSelfServe = record.origin === 'self_serve' && DATE.test(issued) && issued < daysAgo(today, DORMANT_DAYS);
  if (!group && !oldSelfServe) return null;

  const activity = await loadCodeActivity(env, code, record);
  if (!group) {
    const used = activity.damaged || activity.last_active || activity.stories_done
      || activity.has_progress || (record.progress?.packs_created || 0) !== 0;
    if (used) return null;
    group = 'dormant';
  }
  return {
    group,
    item: {
      code,
      student_name: activity.student_name,
      issued_at: record.issued_at || null,
      expires_at: record.expires_at || null,
      last_active: activity.last_active,
      origin: record.origin || null,
    },
  };
}
