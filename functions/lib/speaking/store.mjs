// SPK-HW: everything that touches the private SPEAKING_MEDIA bucket as JSON.
// Rule: every read-modify-write of a JSON object uses onlyIf (etagMatches, or etagDoesNotMatch:'*' to create),
// 3 tries with a fresh read each time, then the caller answers 409 busy_retry.
import { ID, isDate } from './validate.mjs';

export class BadRoster extends Error {}
export class BadPlan extends Error {}

const TRIES = 3;

export function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomBase64Url(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let s = '';
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function randomId(prefix, chars) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const buf = new Uint8Array(chars);
  crypto.getRandomValues(buf);
  return prefix + Array.from(buf, (b) => alphabet[b % alphabet.length]).join('');
}
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Slides are stored under a derived id, never under the Google file id, so the id cannot leak through a media URL. */
export async function deckStoreId(doc) {
  return (await sha256Hex(`speaking-deck:${doc}`)).slice(0, 40);
}

/** { state:'missing'|'ok'|'bad', value, etag } -- a damaged object is 'bad', never a throw. */
export async function readJson(bucket, key) {
  const obj = await bucket.get(key);
  if (!obj) return { state: 'missing', value: null, etag: null };
  let value;
  try { value = JSON.parse(await obj.text()); } catch { return { state: 'bad', value: null, etag: obj.etag }; }
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.v !== 1) return { state: 'bad', value: null, etag: obj.etag };
  return { state: 'ok', value, etag: obj.etag };
}

/**
 * mutate(current|null, meta) -> { write, result? } | { abort: anything }.
 * Resolves { ok, value, result } | { aborted, result } | { busy }.
 */
export async function updateJson(bucket, key, mutate) {
  for (let i = 0; i < TRIES; i++) {
    const cur = await readJson(bucket, key);
    const out = await mutate(cur.state === 'ok' ? cur.value : null, cur);
    if (!out || 'abort' in out) return { aborted: true, result: out?.abort };
    const onlyIf = cur.state === 'missing' ? { etagDoesNotMatch: '*' } : { etagMatches: cur.etag };
    const put = await bucket.put(key, JSON.stringify(out.write), { onlyIf, httpMetadata: { contentType: 'application/json' } });
    if (put) return { ok: true, value: out.write, result: out.result };
  }
  return { busy: true };
}

// ---- roster ----
export const emptyRoster = () => ({ v: 1, classes: [], students: [] });
function rosterShapeOk(r) {
  return Array.isArray(r.classes) && Array.isArray(r.students) &&
    r.classes.every((c) => c && ID.cls.test(c.id)) && r.students.every((s) => s && ID.student.test(s.id) && typeof s.token === 'string');
}
/** Missing roster = empty. A damaged one throws BadRoster (the route answers 503). */
export async function loadRoster(bucket) {
  const r = await readJson(bucket, 'config/roster.json');
  if (r.state === 'missing') return emptyRoster();
  if (r.state === 'bad' || !rosterShapeOk(r.value)) throw new BadRoster('roster');
  return r.value;
}
/** mutate(roster) -> { write: roster, result? } | { abort }. Never overwrites a damaged roster. */
export function updateRoster(bucket, mutate) {
  return updateJson(bucket, 'config/roster.json', (cur, meta) => {
    if (meta.state === 'bad' || (cur && !rosterShapeOk(cur))) throw new BadRoster('roster');
    return mutate(cur ?? emptyRoster());
  });
}

// ---- plan ----
export const planKey = (classId) => `plan/${classId}.json`;
function weekShapeOk(w) {
  return w && typeof w.id === 'string' && ID.week.test(w.id) && isDate(w.starts) && Array.isArray(w.decks) &&
    (w.kind === 'lesson' || w.kind === 'mock');
}
/** Damaged or missing plan = no weeks (a bad week is skipped, never breaks the rest). */
export async function loadPlan(bucket, classId) {
  const r = await readJson(bucket, planKey(classId));
  if (r.state !== 'ok' || !Array.isArray(r.value.weeks)) return [];
  return r.value.weeks.filter(weekShapeOk);
}
/** A missing plan is empty; a damaged one throws BadPlan (never overwritten, so opened_at is never lost). */
export const updatePlan = (bucket, classId, mutate) => updateJson(bucket, planKey(classId), (cur, meta) => {
  if (meta.state === 'bad' || (cur && !Array.isArray(cur.weeks))) throw new BadPlan('plan');
  return mutate(cur?.weeks ?? []);
});

/** Newest first (starts, then id). */
export const newestFirst = (weeks) => [...weeks].sort((a, b) => (a.starts < b.starts ? 1 : a.starts > b.starts ? -1 : a.id < b.id ? 1 : -1));
export const openedWeeks = (weeks) => newestFirst(weeks.filter((w) => w.opened_at));
/** The newest opened week that has a task. */
export const currentWeek = (weeks) => openedWeeks(weeks).find((w) => w.task) ?? null;

// ---- records ----
export const recordKey = (sid, weekId) => `work/${sid}/${weekId}/record.json`;
export const uploadsKey = (sid, date) => `work/${sid}/uploads-${date}.json`;
const WORK_KEY_OK = /^work\/s_[a-z0-9]{10}\/w\d{2}\/r_[a-z0-9]{12}\.[a-z0-9]{2,4}$/;
const workKeyOk = (key, sid, weekId) => typeof key === 'string' && WORK_KEY_OK.test(key) && key.startsWith(`work/${sid}/${weekId}/`);
const LOOP_STATES = ['open', 'done', 'help', 'heard_wrong', 'no_check'];
const TRY_STATUS = ['pending', 'checked', 'check_failed'];
const checkOk = (c) => c && typeof c.id === 'string' && typeof c.met === 'boolean' && typeof c.quote === 'string';
function loopShapeOk(loop, sid, weekId) {
  const numberOk = (n) => n === null || (Number.isInteger(n) && n >= 1 && n <= loop.tries.length);
  return loop && LOOP_STATES.includes(loop.state) && (loop.ended_at === null || typeof loop.ended_at === 'string') &&
    Array.isArray(loop.tries) && loop.tries.length >= 1 && loop.tries.length <= 3 && loop.first === 1 && numberOk(loop.best) &&
    loop.tries.every((t, i) => t && t.n === i + 1 && ID.rec.test(t.id) && (t.key === null || workKeyOk(t.key, sid, weekId)) &&
      typeof t.type === 'string' && Number.isFinite(t.size) && Number.isFinite(t.duration_s) && typeof t.sent_at === 'string' &&
      TRY_STATUS.includes(t.status) && (t.transcript === null || typeof t.transcript === 'string') &&
      (t.checks === null ? t.status !== 'checked' : Array.isArray(t.checks) && t.checks.every(checkOk)) &&
      (t.fix === null || (t.fix && typeof t.fix.en === 'string' && typeof t.fix.vi === 'string')));
}
export function recordShapeOk(r, sid, weekId) {
  return r && ID.rec.test(r.id) && workKeyOk(r.key, sid, weekId) && (r.loop === undefined || loopShapeOk(r.loop, sid, weekId)) &&
    typeof r.type === 'string' && Number.isFinite(r.size) && typeof r.sent_at === 'string' && Number.isInteger(r.tries) &&
    Number.isFinite(r.duration_s) && (r.mark === null || (r.mark && typeof r.mark === 'object' && typeof r.mark.fix === 'string'));
}
/** { state:'missing'|'ok'|'bad', record, etag }. A record pointing at another child's file is 'bad'. */
export async function loadRecord(bucket, sid, weekId) {
  const r = await readJson(bucket, recordKey(sid, weekId));
  if (r.state === 'ok' && !recordShapeOk(r.value, sid, weekId)) return { state: 'bad', record: null, etag: r.etag };
  return { state: r.state, record: r.state === 'ok' ? r.value : null, etag: r.etag };
}

// ---- slides ----
export const manifestKey = (storeId) => `slides/${storeId}/manifest.json`;
export const slideKey = (storeId, version, n) => `slides/${storeId}/${version}/${n}.webp`;
export async function loadManifest(bucket, doc, storeId) {
  const r = await readJson(bucket, manifestKey(storeId ?? await deckStoreId(doc)));
  const m = r.value;
  if (r.state !== 'ok' || !ID.version.test(String(m.version)) || !Number.isInteger(m.count) || m.count < 1 || !Number.isInteger(m.w) || !Number.isInteger(m.h)) return null;
  return m;
}

// ---- media key ----
export async function getMediaKey(bucket) {
  for (let i = 0; i < TRIES; i++) {
    const o = await bucket.get('config/media-key');
    if (o) {
      const t = String(await o.text()).trim();
      if (/^[0-9a-f]{64}$/.test(t)) return t;
      throw new Error('media_key_damaged');
    }
    const hex = randomHex(32);
    const put = await bucket.put('config/media-key', hex, { onlyIf: { etagDoesNotMatch: '*' } });
    if (put) return hex;
  }
  throw new Error('media_key_busy');
}

/** Every media file a record points at (top-level and each kept try). */
export const recordKeys = (r) => [...new Set([r?.key, ...(Array.isArray(r?.loop?.tries) ? r.loop.tries.map((t) => t?.key) : [])].filter((k) => typeof k === 'string'))];
export async function deleteKeys(bucket, keys) {
  for (const key of keys) { try { await bucket.delete(key); } catch { /* unreferenced private object */ } }
}

/** The opened week with a task, or null. */
export async function openTaskWeek(bucket, classId, weekId) {
  if (!ID.week.test(weekId)) return null;
  const week = (await loadPlan(bucket, classId)).find((w) => w.id === weekId);
  return week?.opened_at && week.task ? week : null;
}

async function childLoop(loop, urlFor) {
  return {
    state: loop.state, ended_at: loop.ended_at, best: loop.best,
    tries: await Promise.all(loop.tries.map(async (t) => ({
      n: t.n, sent_at: t.sent_at, duration_s: t.duration_s, status: t.status, transcript: t.transcript, checks: t.checks, fix: t.fix,
      media_url: t.key ? await urlFor(t.key) : null,
    }))),
  };
}

/** The record as the child sees it (ChildWeek.record). `loop` only on rubric weeks. */
export async function childRecord(record, urlFor) {
  return {
    sent_at: record.sent_at, duration_s: record.duration_s, type: record.type, media_url: await urlFor(record.key),
    locked: record.mark !== null,
    ...(record.loop ? { loop: await childLoop(record.loop, urlFor) } : {}),
    mark: record.mark ? {
      good: record.mark.good ?? '', fix: record.mark.fix, level: record.mark.level ?? null, correct10: record.mark.correct10 ?? null,
      weakest: record.mark.weakest ?? null, band: record.mark.band ?? null,
    } : null,
  };
}
