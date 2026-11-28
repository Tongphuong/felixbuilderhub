// One Story a Day (OSAD) homework, Step 1 (R2L-XMAS-OSAD, Lane H).
//
// The child watches an assigned story video, records a video of themselves
// (dub | retell), and submits. Everything here is server-side plumbing:
// catalogue access, "what is my homework today", submission records, the
// once-per-assignment 20-diamond reward, and Range streaming from R2.
//
// PRIVACY: the repo is public. No story text, title list or video lives in it.
// The catalogue is a private R2 object (osad/catalogue/stories.json) written
// by scripts/osad/build-osad-catalogue.mjs; story videos live at
// osad/stories/{key}.mp4. Nothing here reads or writes the fenced legacy KV
// directly: submissions are plain account-store records (the READ2LEAD_CODES
// binding handed to a handler by the unified account gateway is the Durable
// Object SQL shim), keyed `osad_hw:{CODE}` like `portfolio:{CODE}`.

import { normalizeHomeworkRecord, OSAD_STORY_KEY_PATTERN } from '../../api/_homework.js';
import { loadProgressState, saveProgressState } from '../../api/_read2lead-v2-state.js';
import { classKv, loadClassStore } from '../../api/admin/_classes.js';

export const OSAD_HOMEWORK_DIAMONDS = 20;
export const OSAD_CATALOGUE_KEY = 'osad/catalogue/stories.json';
export const OSAD_RECORD_PREFIX = 'osad_hw:';
export const OSAD_MAX_SUBMISSIONS = 200;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const osadStoryVideoKey = (storyKey) => `osad/stories/${storyKey}.mp4`;
export const osadRecordKey = (code) => `${OSAD_RECORD_PREFIX}${String(code || '').trim().toUpperCase()}`;
export const isOsadStoryKey = (value) => OSAD_STORY_KEY_PATTERN.test(String(value || ''));

/** Vietnam calendar date (UTC+7) for an epoch-ms value. `now` is a test seam, never a request parameter. */
export function vnDateFromMs(ms) {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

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

export async function loadOsadRecord(kv, code) {
  const raw = await kv.get(osadRecordKey(code), { type: 'json' });
  const submissions = Array.isArray(raw?.submissions) ? raw.submissions.filter((s) => s && typeof s.task_id === 'string') : [];
  return { schema_version: 1, submissions };
}

export async function saveOsadRecord(kv, code, record) {
  const submissions = (record.submissions || []).slice(0, OSAD_MAX_SUBMISSIONS);
  await kv.put(osadRecordKey(code), JSON.stringify({ schema_version: 1, submissions, updated_at: new Date().toISOString() }));
}

// ---------------------------------------------------------------------------
// Account view + homeworkTodayFor
// ---------------------------------------------------------------------------

/** The class id a code belongs to, or null. */
export async function findClassIdForCode(env, code) {
  const store = await loadClassStore(env);
  const clean = String(code || '').trim().toUpperCase();
  const klass = (store.classes || []).find((c) => c.student_codes.includes(clean));
  return klass ? klass.id : null;
}

/**
 * Loads everything homeworkTodayFor needs for one child:
 * { code, codeData, class_id, submissions[], catalogue }.
 * `catalogue` may be passed in to avoid a second R2 read.
 */
export async function loadHomeworkAccount(env, code, codeData, { catalogue } = {}) {
  const kv = classKv(env);
  const record = await loadOsadRecord(kv, code);
  return {
    code: String(code || '').trim().toUpperCase(),
    codeData,
    class_id: await findClassIdForCode(env, code),
    submissions: record.submissions,
    catalogue: catalogue === undefined ? await loadOsadCatalogue(env) : catalogue,
  };
}

/** osad_video tasks in the child's CURRENT homework, in order. [] when none, or no class. */
export function assignedOsadTasks(account) {
  if (!account || !account.class_id) return [];
  const homework = normalizeHomeworkRecord(account.codeData?.homework);
  if (!homework) return [];
  return (homework.tasks || []).filter(
    (task) => task && task.type === 'osad_video' && typeof task.id === 'string' && isOsadStoryKey(task.story_key),
  );
}

/** The submission for an assignment (task id), or undefined. */
export function findSubmission(account, taskId) {
  return (account?.submissions || []).find((s) => s.task_id === taskId);
}

/**
 * The child's homework card for home:
 *   { task_id, story_key, title, mode, status: 'todo'|'submitted', due_date?, submitted_at? }
 * or null (no class, no osad_video task, or the story is not in the catalogue).
 * First task still to do wins; if everything is submitted, the first task is
 * returned as 'submitted'.
 * @param {{code?:string, codeData?:object, class_id:string|null, submissions:object[], catalogue:{stories:Map}|null}} account
 */
export function homeworkTodayFor(account) {
  const stories = account?.catalogue?.stories;
  if (!stories) return null;
  const cards = [];
  for (const task of assignedOsadTasks(account)) {
    const story = stories.get(task.story_key);
    if (!story) continue;
    const sub = findSubmission(account, task.id);
    cards.push({
      task_id: task.id,
      story_key: task.story_key,
      title: story.title,
      mode: task.mode,
      status: sub ? 'submitted' : 'todo',
      ...(task.due_date ? { due_date: task.due_date } : {}),
      ...(sub ? { submitted_at: sub.submitted_at } : {}),
    });
  }
  return cards.find((c) => c.status === 'todo') || cards[0] || null;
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
// Reward: 20 diamonds, once per assignment
// ---------------------------------------------------------------------------

/**
 * Adds the homework diamonds to the child's progress state (the same balance
 * the library, gifts and chests use). The caller must already have established
 * that this assignment has no submission record: that record IS the
 * once-per-assignment guard. Returns the new balance.
 */
export async function payOsadHomework(env, code, codeData) {
  const state = await loadProgressState(env, code, codeData);
  const diamonds = (Number(state.diamonds) || 0) + OSAD_HOMEWORK_DIAMONDS;
  const saved = await saveProgressState(env, code, { ...state, diamonds });
  return Number(saved.diamonds) || 0;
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
