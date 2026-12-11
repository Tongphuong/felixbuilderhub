// One Story a Day (OSAD) homework, Step 1 (R2L-XMAS-OSAD, Lane H).
//
// The child watches an assigned story video, records a video of themselves
// (dub | retell), and submits. Everything here is server-side plumbing:
// catalogue access, "what is my homework today", submission records, the
// marks (R2L-HOMEWORK-V2: diamonds come only from the teacher marking the
// video, never on submit), and Range streaming from R2.
//
// PRIVACY: the repo is public. No story text, title list or video lives in it.
// The catalogue is a private R2 object (osad/catalogue/stories.json) written
// by scripts/osad/build-osad-catalogue.mjs; story videos live at
// osad/stories/{key}.mp4. Nothing here reads or writes the fenced legacy KV
// directly: submissions are plain account-store records (the READ2LEAD_CODES
// binding handed to a handler by the unified account gateway is the Durable
// Object SQL shim), keyed `osad_hw:{CODE}` like `portfolio:{CODE}`.

import { OSAD_STORY_KEY_PATTERN } from '../../api/_homework.js';
import { classKv, loadClassStore } from '../../api/admin/_classes.js';
import { BONUS_GAMES, STATION_GAMES } from './osad-homework-play.mjs';
import { GAMES_PREFIX } from './osad-games.mjs';
import { sayFromWake, wakeViewOf } from './osad-wake.mjs';

export const OSAD_CATALOGUE_KEY = 'osad/catalogue/stories.json';
export const OSAD_WAKE_CONFIG_KEY = 'osad/config/wake.json';
export const OSAD_RECORD_PREFIX = 'osad_hw:';
export const OSAD_MAX_SUBMISSIONS = 200;
export const OSAD_ASSIGN_PREFIX = 'osad_assign:';
export const OSAD_MAX_ASSIGNMENTS = 200;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const osadStoryVideoKey = (storyKey) => `osad/stories/${storyKey}.mp4`;
export const osadRecordKey = (code) => `${OSAD_RECORD_PREFIX}${String(code || '').trim().toUpperCase()}`;
export const isOsadStoryKey = (value) => OSAD_STORY_KEY_PATTERN.test(String(value || ''));

/** Vietnam calendar date (UTC+7) for an epoch-ms value. `now` is a test seam, never a request parameter. */
export function vnDateFromMs(ms) {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const isDateString = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
/** `date` (YYYY-MM-DD) plus n days. */
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** The Monday on or before `date` (a Vietnam calendar date). */
export const weekStartOf = (date) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
/** The Sunday of the week that starts on `weekStart`. */
export const weekDueDate = (weekStart) => addDays(weekStart, 6);

// ---------------------------------------------------------------------------
// Catalogue (private R2 object)
// ---------------------------------------------------------------------------

/**
 * Reads the private catalogue. Returns {stories: Map<key, story>} or null when
 * the object is missing/unreadable (callers treat that as "no homework").
 * The R2L_MEDIA binding is the existing one; reads need only get().
 */
export async function loadOsadCatalogue(env) {
  if (!env?.R2L_MEDIA) return null;
  let object;
  try {
    object = await env.R2L_MEDIA.get(OSAD_CATALOGUE_KEY);
  } catch {
    return null;
  }
  if (!object) return null;
  let parsed;
  try {
    parsed = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
  } catch {
    return null;
  }
  const rows = Array.isArray(parsed?.stories) ? parsed.stories : [];
  const stories = new Map();
  for (const row of rows) {
    if (row && isOsadStoryKey(row.key) && typeof row.title === 'string') stories.set(row.key, row);
  }
  return { stories };
}

/**
 * The "Wake the Story" switch (R2L-OSAD-WAKE spec 3): private R2 object osad/config/wake.json
 * `{"stories":[key...], "classes":[classId...] | "all"}`. Returns the Set of story keys switched on for THIS class.
 * Empty (= OFF, today's behaviour) when there is no class, the object is missing/unreadable/malformed, or the class
 * is not listed. Never throws. One R2 get per call.
 */
export async function loadWakeStories(env, classId) {
  const off = new Set();
  if (!env?.R2L_MEDIA || !classId) return off;
  try {
    const object = await env.R2L_MEDIA.get(OSAD_WAKE_CONFIG_KEY);
    if (!object) return off;
    const parsed = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
    const classes = parsed?.classes;
    const classOn = classes === 'all' || (Array.isArray(classes) && classes.includes(classId));
    if (!classOn || !Array.isArray(parsed?.stories)) return off;
    return new Set(parsed.stories.filter((key) => isOsadStoryKey(key)));
  } catch {
    return new Set();
  }
}

/** Admin/kid-safe view of a story: never carries `text` or `beats`. */
export function publicOsadStory(story) {
  return {
    key: story.key,
    level: story.level,
    month: story.month,
    num: story.num,
    title: story.title,
  };
}

// ---------------------------------------------------------------------------
// Submission records (account store)
// ---------------------------------------------------------------------------

const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const RECORD_EXTRAS = ['games', 'missed', 'listens', 'listen_last', 'day'];

/** The `osad_hw:{CODE}` record: submissions plus the homework-path game state (R2L-OSAD-HOMEWORK-PATH, spec 4.3). */
export async function loadOsadRecord(kv, code) {
  const raw = await kv.get(osadRecordKey(code), { type: 'json' });
  const submissions = Array.isArray(raw?.submissions) ? raw.submissions.filter((s) => s && typeof s.task_id === 'string') : [];
  const day = plain(raw?.day);
  return {
    schema_version: 1,
    submissions,
    games: plain(raw?.games),
    missed: plain(raw?.missed),
    listens: plain(raw?.listens),
    listen_last: plain(raw?.listen_last),
    day: { date: typeof day.date === 'string' ? day.date : null, n: Number.isInteger(day.n) ? day.n : 0 },
  };
}

/**
 * Saves the record. A caller that passes only `{submissions}` (osad-grade) must not wipe the game state:
 * every extra field it leaves `undefined` is kept from what is stored.
 */
export async function saveOsadRecord(kv, code, record) {
  const submissions = (record.submissions || []).slice(0, OSAD_MAX_SUBMISSIONS);
  const out = { schema_version: 1, submissions };
  const missing = RECORD_EXTRAS.filter((field) => record[field] === undefined);
  const stored = missing.length ? await loadOsadRecord(kv, code) : null;
  for (const field of RECORD_EXTRAS) out[field] = record[field] === undefined ? stored[field] : record[field];
  await kv.put(osadRecordKey(code), JSON.stringify({ ...out, updated_at: new Date().toISOString() }));
}

// ---------------------------------------------------------------------------
// Account view (the kid's week is built by homeworkWeekFor, below)
// ---------------------------------------------------------------------------

/** The class id a code belongs to, or null. */
export async function findClassIdForCode(env, code) {
  const store = await loadClassStore(env);
  const clean = String(code || '').trim().toUpperCase();
  const klass = (store.classes || []).find((c) => c.student_codes.includes(clean));
  return klass ? klass.id : null;
}

/**
 * Loads everything the homework views need for one child:
 * { code, codeData, class_id, record, submissions[], assignments[] (the kid's, newest week first), catalogue }.
 * `catalogue` may be passed in to avoid a second R2 read. The class assignment history is the ONLY source of
 * a kid's stories (spec 4.1): the general homework record is not read.
 */
export async function loadHomeworkAccount(env, code, codeData, { catalogue } = {}) {
  const kv = classKv(env);
  const clean = String(code || '').trim().toUpperCase();
  const record = await loadOsadRecord(kv, clean);
  const classId = await findClassIdForCode(env, clean);
  const history = classId ? await loadOsadAssignments(kv, classId) : [];
  return {
    code: clean,
    codeData,
    class_id: classId,
    record,
    submissions: record.submissions,
    assignments: kidAssignments(history, clean),
    catalogue: catalogue === undefined ? await loadOsadCatalogue(env) : catalogue,
  };
}

/** A kid's assignment (any week, past or current) by task id, or undefined. */
export function findKidAssignment(account, taskId) {
  return (account?.assignments || []).find((a) => a.task_id === taskId);
}

/** The submission for an assignment (task id), or undefined. */
export function findSubmission(account, taskId) {
  return (account?.submissions || []).find((s) => s.task_id === taskId);
}

// ---------------------------------------------------------------------------
// Weeks (R2L-OSAD-HOMEWORK-PATH, spec 4.1-4.2)
// ---------------------------------------------------------------------------

/**
 * The entries of `assignments` whose `codes` include `code`, with `week_start`/`due_date` filled in, newest week
 * first (ties keep stored order). A legacy entry (no week_start) takes the Vietnam Monday of `assigned_at` and
 * due = +6; its old stored due_date is ignored. An entry with no usable week is dropped. Pure.
 */
export function kidAssignments(assignments, code) {
  const clean = String(code || '').trim().toUpperCase();
  const rows = classWeekEntries(assignments)
    .map((a, index) => ({ a, index }))
    .filter(({ a }) => a.codes.includes(clean));
  rows.sort((x, y) => y.a.week_start.localeCompare(x.a.week_start) || x.index - y.index);
  return rows.map(({ a }) => a);
}

/**
 * Every usable entry of a class history in stored order, with `week_start`/`due_date` filled in (legacy entries
 * derive them, spec 4.1). An entry with no usable week is dropped. Pure; used by kidAssignments and the admin
 * week/board endpoints.
 */
export function classWeekEntries(assignments) {
  const rows = [];
  for (const a of Array.isArray(assignments) ? assignments : []) {
    if (!a || typeof a.task_id !== 'string' || !Array.isArray(a.codes)) continue;
    if (isDateString(a.week_start)) {
      rows.push({ ...a, week_start: a.week_start, due_date: isDateString(a.due_date) ? a.due_date : weekDueDate(a.week_start) });
      continue;
    }
    const ms = Date.parse(a.assigned_at);
    if (!Number.isFinite(ms)) continue;
    const week_start = weekStartOf(vnDateFromMs(ms));
    rows.push({ ...a, week_start, due_date: weekDueDate(week_start) });
  }
  return rows;
}

/**
 * The station state rule (spec 4.2). ONE function, used by the kid's week view and the admin board.
 * `pic` is never locked; station n+1 is locked unless station n has best >= 2 or plays >= 2;
 * an unlocked station is passed (best >= 2), tried (plays >= 1) or open.
 * @param {object} storyGames  record.games[story_key]
 * @returns {{pic:object, boss:object, fix_mem:object, say:object}} each {best, plays, paid, state}
 */
export function stationStates(storyGames) {
  const games = plain(storyGames);
  const out = {};
  let prev = null;
  for (const name of STATION_GAMES) {
    const g = plain(games[name]);
    const best = Number.isInteger(g.best) ? g.best : 0;
    const plays = Number.isInteger(g.plays) ? g.plays : 0;
    const paid = Number.isInteger(g.paid) ? g.paid : 0;
    const locked = prev !== null && !(prev.best >= 2 || prev.plays >= 2);
    const state = locked ? 'locked' : best >= 2 ? 'passed' : plays >= 1 ? 'tried' : 'open';
    out[name] = { best, plays, paid, state };
    prev = { best, plays };
  }
  return out;
}

const titleOf = (catalogue, storyKey) => catalogue?.stories?.get(storyKey)?.title || storyKey;

function videoOf(sub) {
  if (!sub) return { status: 'todo' };
  const mark = publicMark(sub.mark);
  return { status: mark ? 'marked' : 'submitted', sub_id: sub.id, submitted_at: sub.submitted_at, ...(mark ? { mark } : {}) };
}

/**
 * One story card (spec 4.2 StoryView). `entry` is one of kidAssignments' rows.
 * open = week_start <= today <= due_date.
 */
export function storyViewFor({ entry, record, submissions, catalogue, today, wake }) {
  const stations = stationStates(plain(record?.games)[entry.story_key]);
  // Wake the Story (spec 4.3): for a switched-on story the 4th station comes from the wake record, never locked.
  const wakeOn = wake instanceof Set && wake.has(entry.story_key);
  if (wakeOn) stations.say = sayFromWake(plain(record?.games)[entry.story_key]);
  const sub = (submissions || []).find((s) => s.task_id === entry.task_id);
  const video = videoOf(sub);
  const storyGames = plain(plain(record?.games)[entry.story_key]);
  const bonus = {};
  for (const name of BONUS_GAMES) bonus[name] = { best: Number.isInteger(plain(storyGames[name]).best) ? storyGames[name].best : 0 };
  return {
    task_id: entry.task_id,
    story_key: entry.story_key,
    title: titleOf(catalogue, entry.story_key),
    mode: entry.mode,
    week_start: entry.week_start,
    due_date: entry.due_date,
    open: entry.week_start <= today && today <= entry.due_date,
    stations,
    bonus,
    ...(wakeOn ? { wake: wakeViewOf(storyGames) } : {}),
    video,
    done: STATION_GAMES.filter((name) => stations[name].state === 'passed').length + (video.status === 'todo' ? 0 : 1),
  };
}

/** ALL of a kid's owed entries (due_date < today, no submission), newest week first. */
export function owedFor({ assignments, record, code, catalogue, today }) {
  const submitted = new Set((record?.submissions || []).map((s) => s.task_id));
  return kidAssignments(assignments, code)
    .filter((a) => a.due_date < today && !submitted.has(a.task_id))
    .map((a) => ({ task_id: a.task_id, story_key: a.story_key, title: titleOf(catalogue, a.story_key), mode: a.mode, week_start: a.week_start }));
}

/**
 * The kid's homework week (spec 4.2). `today` is the Vietnam date. Pure.
 * @returns {{week_start, due_date, stories:object[], owed:object[], owed_total:number,
 *   listens:{count:number, goal:number}, latest_mark?:object}}
 */
export function homeworkWeekFor({ assignments, record, code, catalogue, today, wake }) {
  const week_start = weekStartOf(today);
  const due_date = weekDueDate(week_start);
  const mine = kidAssignments(assignments, code);
  const submissions = record?.submissions || [];
  const stories = mine
    .filter((a) => a.week_start === week_start)
    .map((entry) => storyViewFor({ entry, record, submissions, catalogue, today, wake }));
  const owedAll = owedFor({ assignments: mine, record, code, catalogue, today });
  const bucket = plain(plain(record?.listens)[week_start]);
  const count = Object.values(bucket).reduce((sum, n) => sum + (Number.isInteger(n) ? n : 0), 0);

  // Newest mark of the last 14 days (by the Vietnam date of marked_at).
  const since = addDays(today, -14);
  let latest = null;
  for (const sub of submissions) {
    const mark = publicMark(sub.mark);
    if (!mark || !mark.marked_at) continue;
    const ms = Date.parse(mark.marked_at);
    if (!Number.isFinite(ms) || vnDateFromMs(ms) < since) continue;
    if (!latest || ms > latest.ms) latest = { ms, sub, mark };
  }
  return {
    week_start,
    due_date,
    stories,
    owed: owedAll.slice(0, 2),
    owed_total: owedAll.length,
    listens: { count, goal: 10 * stories.length },
    ...(latest
      ? {
          latest_mark: {
            sub_id: latest.sub.id,
            task_id: latest.sub.task_id,
            title: titleOf(catalogue, latest.sub.story_key),
            diamonds: latest.mark.diamonds,
            note: latest.mark.note,
            marked_at: latest.mark.marked_at,
          },
        }
      : {}),
  };
}

/**
 * ONE list() of the story's pack folder: which files exist (spec 4.4, S-2 follow-up 1: never get() for existence).
 * @returns {Promise<Set<string>>} the file names present, e.g. 'data.json', 'a100.mp3'. Rejects when R2 fails.
 */
export async function listGamePackFiles(env, storyKey) {
  const prefix = `${GAMES_PREFIX}${storyKey}/`;
  const listed = await env.R2L_MEDIA.list({ prefix });
  return new Set((listed?.objects || []).map((o) => String(o.key)).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
}

/**
 * Admin-side guard for homework.js (phase 2 wires it): returns
 * {ok:true, keys} or {ok:false, error_vi}. Fetches the catalogue only when the
 * payload actually contains an osad_video task.
 */
export async function osadStoryKeysForTasks(env, tasks) {
  const has = Array.isArray(tasks) && tasks.some((t) => t && t.type === 'osad_video');
  if (!has) return { ok: true, keys: null };
  const catalogue = await loadOsadCatalogue(env);
  if (!catalogue) return { ok: false, error_vi: 'Chưa có thư viện truyện One Story a Day. Hãy tải thư viện lên trước.' };
  return { ok: true, keys: new Set(catalogue.stories.keys()) };
}

// ---------------------------------------------------------------------------
// Marks (R2L-HOMEWORK-V2): the teacher grades the video; nothing is paid on submit
// ---------------------------------------------------------------------------

/** The kid/parent-safe view of a stored mark ({diamonds, note, marked_at}), or null. Never carries `paid`. */
export function publicMark(mark) {
  if (!mark || typeof mark !== 'object' || !Number.isInteger(mark.diamonds)) return null;
  return { diamonds: mark.diamonds, note: typeof mark.note === 'string' ? mark.note : '', marked_at: mark.marked_at || null };
}

// ---------------------------------------------------------------------------
// Assignment history (account store, key osad_assign:{CLASS_ID})
// ---------------------------------------------------------------------------

export const osadAssignKey = (classId) => `${OSAD_ASSIGN_PREFIX}${String(classId || '').trim()}`;

/** The class history, newest first: [{task_id, story_key, mode, assigned_at, due_date?, codes[]}]. */
export async function loadOsadAssignments(kv, classId) {
  const raw = await kv.get(osadAssignKey(classId), { type: 'json' });
  const rows = Array.isArray(raw?.assignments) ? raw.assignments : [];
  return rows.filter((a) => a && typeof a.task_id === 'string' && Array.isArray(a.codes));
}

/**
 * Upserts one entry per osad_video task. Same task_id: `codes` are merged
 * (union) and the original `assigned_at` is kept. `codes` is the set actually
 * updated in this save. Newest first, capped at 200. Returns the saved list.
 */
export async function recordOsadAssignments(kv, classId, tasks, codes, nowIso) {
  const osad = (Array.isArray(tasks) ? tasks : []).filter(
    (t) => t && t.type === 'osad_video' && typeof t.id === 'string' && isOsadStoryKey(t.story_key),
  );
  const cleanCodes = [...new Set((codes || []).map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))];
  const existing = await loadOsadAssignments(kv, classId);
  if (!osad.length || !cleanCodes.length) return existing;
  const byId = new Map(existing.map((a) => [a.task_id, a]));
  for (const task of osad) {
    const prev = byId.get(task.id);
    byId.set(task.id, {
      task_id: task.id,
      story_key: task.story_key,
      mode: task.mode,
      assigned_at: prev?.assigned_at || nowIso,
      // A week entry (written by osad-week) keeps its week; a legacy re-save keeps the old shape.
      ...(prev?.week_start ? { week_start: prev.week_start, due_date: prev.due_date } : task.due_date ? { due_date: task.due_date } : {}),
      codes: [...new Set([...(prev?.codes || []), ...cleanCodes])],
    });
  }
  const assignments = [...byId.values()]
    .sort((a, b) => String(b.assigned_at).localeCompare(String(a.assigned_at)))
    .slice(0, OSAD_MAX_ASSIGNMENTS);
  await kv.put(osadAssignKey(classId), JSON.stringify({ schema_version: 1, assignments }));
  return assignments;
}

/**
 * One row per assigned story for one child (pure), newest week first. Status: submitted / marked when a
 * submission exists; otherwise `todo` while today <= due_date, else `missed`. A week that has not started
 * yet (week_start > today) is not listed: it stays hidden until Monday. `today` is the Vietnam date.
 * @param {{assignments:object[], submissions:object[], code:string, catalogue:{stories:Map}|null, today?:string}} input
 */
export function homeworkLogFor({ assignments, submissions, code, catalogue, today } = {}) {
  const day = isDateString(today) ? today : vnDateFromMs(Date.now());
  const subs = new Map((submissions || []).map((s) => [s.task_id, s]));
  const weeks = kidAssignments(assignments, code)
    .filter((a) => a.week_start <= day)
    .map((a) => {
      const sub = subs.get(a.task_id);
      const mark = sub ? publicMark(sub.mark) : null;
      const status = sub ? (mark ? 'marked' : 'submitted') : day <= a.due_date ? 'todo' : 'missed';
      return {
        task_id: a.task_id,
        story_key: a.story_key,
        title: titleOf(catalogue, a.story_key),
        mode: a.mode,
        assigned_at: a.assigned_at,
        week_start: a.week_start,
        due_date: a.due_date,
        status,
        ...(sub ? { sub_id: sub.id, submitted_at: sub.submitted_at } : {}),
        ...(mark ? { mark } : {}),
      };
    });
  return {
    weeks,
    totals: {
      weeks: weeks.length,
      submitted: weeks.filter((w) => w.status === 'submitted' || w.status === 'marked').length,
      marked: weeks.filter((w) => w.status === 'marked').length,
      diamonds: weeks.reduce((sum, w) => sum + (w.mark ? w.mark.diamonds : 0), 0),
    },
  };
}

// ---------------------------------------------------------------------------
// Range streaming from R2 (pattern: functions/api/parent/video.js)
// ---------------------------------------------------------------------------

function parsedRange(rangeHeader, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader || '').trim());
  if (!match || (!match[1] && !match[2]) || !Number.isFinite(size) || size <= 0) return null;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    const start = Math.max(0, size - suffix);
    return { start, end: size - 1, length: size - start };
  }
  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isInteger(start) || !Number.isInteger(requestedEnd) || start >= size || requestedEnd < start) return null;
  const end = Math.min(size - 1, requestedEnd);
  return { start, end, length: end - start + 1 };
}

function objectRange(object, rangeHeader) {
  const size = Number(object.size || 0);
  const range = object.range;
  if (range && Number.isFinite(range.offset)) {
    const start = Number(range.offset);
    const length = Number.isFinite(range.length) ? Number(range.length) : Math.max(0, size - start);
    return { start, end: Math.min(size - 1, start + length - 1), length };
  }
  if (range && Number.isFinite(range.suffix)) {
    const length = Math.min(size, Number(range.suffix));
    return { start: size - length, end: size - 1, length };
  }
  return parsedRange(rangeHeader, size);
}

const jsonResponse = (body, status) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' } });

/** Streams one R2 object with HTTP Range support. Vietnamese errors. */
export async function streamR2Video(env, request, objectKey, contentType = 'video/mp4') {
  if (!env.R2L_MEDIA) {
    return jsonResponse({ ok: false, error: 'config_error', message: 'Hệ thống video chưa được cấu hình.' }, 500);
  }
  const rangeHeader = request.headers.get('range');
  let object;
  try {
    object = await env.R2L_MEDIA.get(objectKey, rangeHeader ? { range: request.headers } : undefined);
  } catch {
    if (rangeHeader) {
      return new Response(null, { status: 416, headers: { 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=0' } });
    }
    return jsonResponse({ ok: false, error: 'storage_error', message: 'Chưa tải được video. Con thử lại nhé.' }, 502);
  }
  if (!object || !('body' in object)) {
    return jsonResponse({ ok: false, error: 'video_not_found', message: 'Chưa có video cho bài này. Con báo thầy giúp nhé.' }, 404);
  }
  const headers = new Headers();
  if (typeof object.writeHttpMetadata === 'function') object.writeHttpMetadata(headers);
  headers.set('Content-Type', contentType || headers.get('Content-Type') || 'video/mp4');
  headers.set('Cache-Control', 'private, max-age=0');
  headers.set('Accept-Ranges', 'bytes');
  if (object.httpEtag) headers.set('ETag', object.httpEtag);
  let status = 200;
  if (rangeHeader) {
    const range = objectRange(object, rangeHeader);
    if (!range) {
      headers.set('Content-Range', `bytes */${object.size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${range.start}-${range.end}/${object.size}`);
    headers.set('Content-Length', String(range.length));
    status = 206;
  } else if (Number.isFinite(object.size)) {
    headers.set('Content-Length', String(object.size));
  }
  return new Response(object.body, { status, headers });
}
