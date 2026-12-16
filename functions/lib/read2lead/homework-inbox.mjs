// R2L-HW-ALERT: every homework video still waiting for the teacher's mark, across all classes.
// Pure account-store reads (no network): imported by the transactional submit handler (to count) and
// by the admin inbox route (to list). Keep it free of any outbound call.
import { classKv, loadClassStore } from '../../api/admin/_classes.js';
import {
  findClassIdForCode,
  kidAssignments,
  listGamePackFiles,
  loadOsadAssignments,
  loadOsadCatalogue,
  loadOsadRecord,
  loadWakeStories,
  osadAssignKey,
  osadRecordKey,
  publicMark,
} from './osad-homework.mjs';
import { storyResults } from './game-results.mjs';
import { BONUS_GAMES, STATION_GAMES } from './osad-homework-play.mjs';
import { readWake } from './osad-wake.mjs';

/** Reads one stored value as PLAIN TEXT and parses it here: a `get(..., {type:'json'})` that hits bad JSON marks the
 * whole account transaction as failed, so one damaged row would sink every answer. Resolves { ok, value }:
 * ok:false only when the text cannot be parsed. A store that THROWS still throws (a real failure, never an empty list). */
export async function readParsed(kv, key) {
  const raw = await kv.get(key);
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: true, value: raw };
  try { return { ok: true, value: JSON.parse(raw) }; } catch { return { ok: false, value: null }; }
}

/** Walks every kid of every class once. A code listed in two classes is read for its FIRST class only
 * (the same rule as findClassIdForCode). `visit({ klass, code, record, kv })` runs for each kid whose homework row
 * can be read; a kid whose row is damaged is skipped and counted. Resolves the number skipped. */
async function eachKid(env, visit) {
  const store = await loadClassStore(env);
  const kv = classKv(env);
  const seen = new Set();
  let unreadable = 0;
  for (const klass of store.classes || []) {
    for (const raw of klass.student_codes || []) {
      const code = String(raw || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const row = await readParsed(kv, osadRecordKey(code));
      if (!row.ok) { unreadable++; continue; }
      await visit({ klass, code, record: await loadOsadRecord({ get: async () => row.value }, code), kv });
    }
  }
  return unreadable;
}

const isWaiting = (sub) => publicMark(sub?.mark) === null;
const kidName = (codeData) => String(codeData?.student_profile?.student_name || codeData?.progress?.student_name || '').trim();

/** Every unmarked submission, oldest first, plus how many kids were skipped for a damaged row:
 * { rows: [{ class_id, class_name, student_name, sub_id, title, mode, submitted_at }], unreadable }.
 * student_name falls back to the access code (admin screen only: never copy this field into a message). */
export async function inboxSnapshot(env, { catalogue } = {}) {
  const stories = catalogue === undefined ? await loadOsadCatalogue(env) : catalogue;
  const rows = [];
  const unreadable = await eachKid(env, async ({ klass, code, record, kv }) => {
    const waiting = record.submissions.filter(isWaiting);
    if (!waiting.length) return;
    const own = await readParsed(kv, code); // an unreadable kid record only costs the name
    const name = kidName(own.value) || code;
    for (const sub of waiting) {
      rows.push({
        class_id: klass.id,
        class_name: klass.name,
        student_name: name,
        sub_id: sub.id,
        title: stories?.stories?.get(sub.story_key)?.title || sub.story_key,
        mode: sub.mode,
        submitted_at: sub.submitted_at,
      });
    }
  });
  rows.sort((a, b) => String(a.submitted_at ?? '').localeCompare(String(b.submitted_at ?? '')) || String(a.sub_id).localeCompare(String(b.sub_id)));
  return { rows, unreadable };
}

/** Same as inboxSnapshot, rows only. */
export async function listWaiting(env, options) {
  return (await inboxSnapshot(env, options)).rows;
}

/** How many videos wait (kids with a damaged row are skipped). Does not read the story catalogue. */
export async function countWaiting(env) {
  let total = 0;
  await eachKid(env, ({ record }) => { total += record.submissions.filter(isWaiting).length; });
  return total;
}

const GAMES_R2_DEADLINE_MS = 1500;

/** Anything stored that says the kid played this story (a station, a bonus game or the wake record). Needs no R2. */
function playedAnything(record, storyKey) {
  const games = record.games?.[storyKey];
  if (!games || typeof games !== 'object') return false;
  return [...STATION_GAMES, ...BONUS_GAMES].some((id) => Number(games[id]?.plays) >= 1) || readWake(games).plays >= 1;
}

/** R2L-GAME-RESULTS: how the kid did in this story's games, plus one line for each other story of the same week.
 * { story: { title, stations:[{title,best,plays}] } | null, others:[{ title, passed, total, video_sent }] }, or
 * undefined when it cannot be built (the message is then exactly the old one). Runs inside the serial account queue, so:
 * every account (KV) read comes FIRST (plain text: a damaged row is "no games", never a storage error), then the R2 reads
 * (wake switch + pack file lists, in parallel) under ONE deadline; past it, no games. Never throws, never leaves a timer
 * or an unhandled rejection behind. */
async function alertGames(env, { code, classId, submission, catalogue, title }) {
  try {
    const kv = classKv(env);
    const row = await readParsed(kv, osadRecordKey(code));
    const history = await readParsed(kv, osadAssignKey(classId));
    if (!row.ok || !history.ok) return undefined;
    const record = await loadOsadRecord({ get: async () => row.value }, code);
    const mine = kidAssignments(await loadOsadAssignments({ get: async () => history.value }, classId), code);
    const here = mine.find((a) => a.task_id === submission.task_id);
    if (!here) return undefined;
    const entries = [here, ...mine.filter((a) => a.week_start === here.week_start && a.task_id !== here.task_id)];

    // R2 only from here. A played story is shown anyway, so its pack files are listed only when nothing was played in it.
    const r2 = (async () => {
      const wake = await loadWakeStories(env, classId); // an R2 object (osad/config/wake.json), not an account read
      const ready = new Map();
      await Promise.all(entries.filter((e) => !playedAnything(record, e.story_key)).map(async (e) => {
        let has = false;
        try { has = (await listGamePackFiles(env, e.story_key)).has('data.json'); } catch { has = false; }
        ready.set(e.story_key, has);
      }));
      return { wake, ready };
    })().catch(() => null); // a late rejection is swallowed here: nothing is left unhandled
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), GAMES_R2_DEADLINE_MS); });
    let got;
    try { got = await Promise.race([r2, late]); } finally { clearTimeout(timer); }
    if (!got) return undefined;
    const { wake, ready } = got;

    const view = (entry, entryTitle) => {
      const sent = record.submissions.some((s) => s.task_id === entry.task_id);
      const show = playedAnything(record, entry.story_key) || ready.get(entry.story_key) === true;
      const result = storyResults({ record, entry: { ...entry, title: entryTitle }, weekStart: entry.week_start, wakeOn: wake.has(entry.story_key), pack: null, gameReady: show, video: { status: sent ? 'submitted' : 'todo' } });
      return { result, show, sent };
    };
    const own = view(here, title);
    const games = {
      story: own.show ? { title, stations: own.result.stations.map(({ title: stationTitle, best, plays }) => ({ title: stationTitle, best, plays })) } : null,
      others: [],
    };
    for (const entry of entries.slice(1)) {
      const entryTitle = catalogue?.stories?.get(entry.story_key)?.title || entry.story_key;
      const other = view(entry, entryTitle);
      if (!other.show) continue;
      games.others.push({ title: entryTitle, passed: other.result.stations.filter((s) => s.state === 'passed').length, total: other.result.stations.length, video_sent: other.sent });
    }
    return games.story === null && !games.others.length ? undefined : games; // nothing to say: the alert stays exactly as before
  } catch {
    return undefined;
  }
}

/** The teacher's details for a saved homework video (the `alert` phase), or null when they cannot be built.
 * No access code inside. Read-only. `basic: true` (the gateway's second try) skips every games read. */
export async function buildSavedAlert(env, { code, codeRecord, submission, basic = false }) {
  try {
    const classId = await findClassIdForCode(env, code);
    if (!classId) return null;
    const klass = ((await loadClassStore(env)).classes || []).find((c) => c.id === classId);
    let title = submission.story_key;
    let catalogue = null;
    try { catalogue = await loadOsadCatalogue(env); title = catalogue?.stories?.get(submission.story_key)?.title || title; } catch { /* the story key stands in */ }
    let waiting = null;
    try { waiting = await countWaiting(env); } catch { waiting = null; }
    const games = basic === true ? undefined : await alertGames(env, { code, classId, submission, catalogue, title });
    return {
      ...(games ? { games } : {}),
      student_name: kidName(codeRecord) || 'Một bạn',
      class_id: classId,
      class_name: klass?.name || '',
      title,
      sub_id: submission.id,
      waiting,
    };
  } catch {
    return null;
  }
}
