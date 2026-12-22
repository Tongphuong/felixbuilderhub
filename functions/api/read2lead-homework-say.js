// POST /api/read2lead-homework-say  multipart {code, task_id, panel, round, unit, audio}  (R2L-OSAD-SAY-SOLO, spec 3.1-3.4)
//
// "Wake the Story": the machine scores one take of one sentence (rounds 1-2) or one picture (round 3).
// The kid's words come from the approved pack on the server, never from the request. The audio is listened to once and dropped:
// no audio, transcript, name or code is stored or logged, and the transcript is never returned.
// 200 rounds 1-2: { ok, pass, stars, correct, total, weak, words:[{t, s:'ok'|'near'|'none'}] }
// 200 round 3:    { ok, pass, stars, correct, total, weak, keys:[{t, on}] }
// Errors { ok:false, error, message }: 400 invalid_form | audio_invalid | panel_invalid | game_invalid, 403 task_not_assigned,
// 404 game_not_ready, 413 audio_too_large, 429 too_many, 503 scorer_unavailable, plus what authorizeParentCode returns.
//
// Split like the speaking check, so the slow part never holds the account queue:
//   readHomeworkSayForm   (outside the queue)  size + type limits, form fields
//   prepareHomeworkSay    (ONE short account run) code, assignment, rate counter. Nothing else is written.
//   completeHomeworkSay   (outside the queue)  switch, approved pack, speech engine (7 s cap), scoring.
// RATE COUNTER (the only write): KV `hwsay-rl:{CODE}` = { m:{k:minute index, n}, d:{k:Vietnam date, n} }, written only when the call is
// accepted (so it also counts a call that later fails with 400/404/503 in complete). A refused call writes nothing.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { findKidAssignment, loadHomeworkAccount, loadWakeStories } from '../lib/read2lead/osad-homework.mjs';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import { gamePackKey, validateGamePack } from '../lib/read2lead/osad-games.mjs';
import { properWordsOf, scoreSay } from '../lib/read2lead/homework-say.mjs';
import { buildPictures } from '../../src/lib/osad-games/wake.mjs';
import { transcribeAudio } from './read2lead-speaking-check.js';

export const SAY_MAX_BYTES = 1_600_000;
export const SAY_MIN_BYTES = 3_000;
export const SAY_PER_MINUTE = 30;
export const SAY_PER_DAY = 300;
export const SAY_ENGINE_CAP_MS = 7000;
export const SAY_RATE_PREFIX = 'hwsay-rl:';
const RATE_TTL_SECONDS = 172_800;

export const fail = (status, error, message) => json({ ok: false, error, message }, status);
const invalidForm = () => fail(400, 'invalid_form', 'Dữ liệu gửi lên không hợp lệ.');
export const unavailable = () => fail(503, 'scorer_unavailable', 'Minny chưa nghe được. Con đi tiếp nhé!');
const whole = (value) => (typeof value === 'string' && /^\d{1,6}$/.test(value.trim()) ? Number(value.trim()) : null);

/**
 * Step 1 (outside the account queue), shared with read2lead-self-say. `idField` = the form field that names the thing scored
 * ('task_id' here, 'story_id' for self-reading). -> { response } or { form:{code, id, panel, round, unit, blob} }.
 */
export async function readSayForm(request, idField) {
  const tooLarge = () => fail(413, 'audio_too_large', 'Bản ghi quá dài. Con nói ngắn hơn nhé.');
  const declared = Number(request.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > SAY_MAX_BYTES) return { response: tooLarge() };
  let data;
  try { data = await request.formData(); } catch { return { response: invalidForm() }; }
  const code = data.get('code');
  const taskId = data.get(idField);
  const panel = whole(data.get('panel'));
  const round = whole(data.get('round'));
  const rawUnit = data.get('unit');
  const unit = round === 3 && (rawUnit === null || whole(rawUnit) === null) ? 0 : whole(rawUnit);
  if (typeof code !== 'string' || !code.trim() || typeof taskId !== 'string' || !taskId.trim()
    || panel === null || ![1, 2, 3].includes(round) || unit === null) return { response: invalidForm() };
  const blob = data.get('audio');
  if (!blob || typeof blob === 'string' || typeof blob.arrayBuffer !== 'function') return { response: fail(400, 'audio_invalid', 'Bản ghi không hợp lệ.') };
  if (blob.size > SAY_MAX_BYTES) return { response: tooLarge() };
  if (blob.size < SAY_MIN_BYTES) return { response: fail(400, 'audio_invalid', 'Bản ghi không hợp lệ.') };
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const text = (from, to) => String.fromCharCode(...head.slice(from, to));
  if (head.length < 12 || text(0, 4) !== 'RIFF' || text(8, 12) !== 'WAVE') return { response: fail(400, 'audio_invalid', 'Bản ghi không hợp lệ.') };
  return { form: { code: code.trim(), id: taskId.trim(), panel, round, unit, blob } };
}

/** Step 1 of the homework route: { response } or { form:{code, taskId, panel, round, unit, blob} }. */
export async function readHomeworkSayForm(request) {
  const read = await readSayForm(request, 'task_id');
  if (read.response) return read;
  const { id, ...rest } = read.form;
  return { form: { ...rest, taskId: id } };
}

/** The rate counter's next state, or null when the call is refused. Pure. Limits default to the homework route's. */
export function nextRateState(stored, nowMs, today, limits = { perMinute: SAY_PER_MINUTE, perDay: SAY_PER_DAY }) {
  const minute = Math.floor(nowMs / 60_000);
  const m = stored?.m?.k === minute && Number.isInteger(stored.m.n) ? stored.m.n : 0;
  const d = stored?.d?.k === today && Number.isInteger(stored.d.n) ? stored.d.n : 0;
  if (m >= limits.perMinute || d >= limits.perDay) return null;
  return { m: { k: minute, n: m + 1 }, d: { k: today, n: d + 1 } };
}

/**
 * The stored counter. Read as plain text and parsed here: a damaged row (not JSON) is "no counter", never a failed read, because any
 * read error inside the account transaction turns the whole call into 503 and rolls it back. The next accepted call writes a good row.
 */
export async function readCounter(kv, key) {
  const raw = await kv.get(key);
  if (typeof raw !== 'string') return null;
  try { const value = JSON.parse(raw); return value && typeof value === 'object' ? value : null; } catch { return null; }
}

/**
 * Step 2: ONE short account run. context = { request, env, now }. Returns a Response (refused, nothing written for 403/429)
 * or { code, classId, storyKey, panel, round, unit, blob }.
 */
export async function prepareHomeworkSay(context, form) {
  const { env } = context;
  try {
    const auth = await authorizeParentCode(context, form.code);
    if (auth.response) return auth.response;
    // The story catalogue is never used here (only the class id and the assignments): no R2 read happens inside the account run.
    const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord, { catalogue: null });
    const entry = findKidAssignment(account, form.taskId);
    if (!entry) return fail(403, 'task_not_assigned', 'Bài này chưa được giao cho lớp của con.');
    const now = resolveNow(context.now);
    const key = `${SAY_RATE_PREFIX}${auth.code}`;
    const next = nextRateState(await readCounter(env.READ2LEAD_CODES, key), now.getTime(), vietnamToday(now));
    if (!next) return fail(429, 'too_many', 'Hôm nay con nói nhiều lắm rồi, nghỉ một chút nhé!');
    await env.READ2LEAD_CODES.put(key, JSON.stringify(next), { expirationTtl: RATE_TTL_SECONDS });
    return { code: auth.code, classId: account.class_id, storyKey: entry.story_key, panel: form.panel, round: form.round, unit: form.unit, blob: form.blob };
  } catch {
    return unavailable();
  }
}

export const LISTEN_HINT_MAX_NAMES = 12;

/**
 * The listener hint: the story's NAMES as the book writes them (first occurrence), at most 12, "Lily, Tan, Bo.". '' when the story
 * has no names. NEVER sentence text: the engine would "hear" the book when a child mumbles.
 */
export function listenHint(sentences) {
  const shownBy = new Map();
  const names = properWordsOf(sentences, shownBy);
  const shown = [...names].map(norm => String(shownBy.get(norm) || '').replace(/['’-].*$/, '')).filter(Boolean);
  const unique = [...new Set(shown)].slice(0, LISTEN_HINT_MAX_NAMES);
  return unique.length ? `${unique.join(', ')}.` : '';
}

/** The speech engine with a hard cap. A late answer is dropped; a throw or a missing engine is an error. */
export async function listen(env, blob, prompt = '') {
  if (!env.AI) throw Error('no_engine');
  let timer;
  // An engine answer without a text string is OUR failure (503), never an empty take; a real "" text stays a low take.
  const checked = { run: async (...args) => { const answer = await env.AI.run(...args); if (!answer || typeof answer.text !== 'string') throw Error('engine_bad_answer'); return answer; } };
  const work = Promise.resolve().then(() => transcribeAudio(blob, { ai: checked, prompt }));
  work.catch(() => {});
  const cap = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(Error('engine_timeout')), SAY_ENGINE_CAP_MS); });
  try { return await Promise.race([work, cap]); } finally { clearTimeout(timer); }
}

/** Step 3 + 4 + 5, outside the account queue. context = { env } with R2L_MEDIA (read) and AI. */
export async function completeHomeworkSay(context, prepared) {
  const { env } = context;
  const wakeStories = await loadWakeStories(env, prepared.classId);
  if (!wakeStories.has(prepared.storyKey)) return fail(400, 'game_invalid', 'Trò chơi không hợp lệ.');
  const pack = await loadApprovedPack(env, prepared.storyKey);
  if (!pack) {
    return fail(404, 'game_not_ready', 'Thầy Felix đang chuẩn bị trò chơi cho truyện này. Con nghe truyện và quay video trước nhé!');
  }
  return scorePackTake(env, pack, prepared);
}

/** The approved data.json of a story, or null when it is missing or invalid (a draft serves nothing). Shared with self-say. */
export async function loadApprovedPack(env, storyKey) {
  let pack = null;
  try {
    const object = await env.R2L_MEDIA.get(gamePackKey(storyKey, 'data.json'));
    if (object) pack = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
  } catch { pack = null; }
  return pack && validateGamePack(pack).ok ? pack : null;
}

/** Picture check, speech engine (7 s cap) and scoring of ONE take. prepared = { panel, round, unit, blob }. Shared with self-say. */
export async function scorePackTake(env, pack, prepared) {
  const picture = buildPictures(pack.sentences)[prepared.panel];
  if (!picture || picture.free || !picture.units.length || (prepared.round < 3 && !picture.units[prepared.unit])) {
    return fail(400, 'panel_invalid', 'Bức tranh không hợp lệ.');
  }
  let transcript;
  try { transcript = await listen(env, prepared.blob, listenHint(pack.sentences)); } catch { return unavailable(); }
  try {
    const result = scoreSay({
      round: prepared.round,
      units: picture.units,
      unit: prepared.unit,
      transcript,
      properWords: properWordsOf(pack.sentences),
    });
    return json({ ok: true, ...result });
  } catch {
    return unavailable();
  }
}

export async function onRequestPost(context) {
  const read = await readHomeworkSayForm(context.request);
  if (read.response) return read.response;
  const prepared = await prepareHomeworkSay(context, read.form);
  if (prepared instanceof Response) return prepared;
  return completeHomeworkSay(context, prepared);
}
