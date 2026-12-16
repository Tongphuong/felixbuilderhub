// R2L-OSAD-WAKE lane S: "Wake the Story" server side (switch, record, event + one-time pay, story view).
// SYNTHETIC fixtures only (repo is public). Diamonds are asserted on the REAL progress state.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequestGet as kidWeek } from '../functions/api/read2lead-homework-week.js';
import { onRequestPost as kidPlay } from '../functions/api/read2lead-homework-play.js';
import { onRequestGet as kidProgress } from '../functions/api/read2lead-progress.js';
import { onRequestGet as boardGet } from '../functions/api/admin/classes/[id]/osad-board.js';
import { handleSubmit } from '../functions/api/read2lead-homework-submit.js';
import { onRequestPost as gradePost } from '../functions/api/admin/classes/[id]/osad-grade.js';
import { loadProgressState } from '../functions/api/_read2lead-v2-state.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { OSAD_CATALOGUE_KEY, addDays, loadOsadRecord, loadWakeStories, saveOsadRecord } from '../functions/lib/read2lead/osad-homework.mjs';
import { gamePackKey } from '../functions/lib/read2lead/osad-games.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';
import * as W from '../functions/lib/read2lead/osad-wake.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const clone = (v) => JSON.parse(JSON.stringify(v));
const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Zzz_01', level: 1, month: 'Zzz', num: 1, title: 'Zork Fox', text: 'x', beats: [] },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'x', beats: [] },
] };
const PACK = (() => {
  const built = buildSentences('L1_Zzz_01', JSON.parse(fx('orig.json')), { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(JSON.parse(fx('games.json'))), status: 'approved', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', approved_at: '2026-12-09T01:00:00.000Z', checks: [] };
})();
const PANELS = W.panelsOf(PACK);
const NP = PANELS.length;
const STORY = 'L1_Zzz_01';

function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    values,
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      return (typeof options === 'string' ? options : options?.type) === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) { values.set(key, value); },
    async delete(key) { values.delete(key); },
  };
}
function fakeR2(initial = {}) {
  const objects = new Map(Object.entries(initial));
  return {
    objects, gets: [],
    async get(key) { this.gets.push(key); const v = objects.get(key); return v == null ? null : { size: 1, async json() { return JSON.parse(v); }, async text() { return v; } }; },
    async list({ prefix = '' } = {}) { return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    async put(key, value) { objects.set(key, value); },
    async delete(key) { objects.delete(key); },
  };
}

const KID = 'R2L-KIDAA-0001';
const OTHER = 'R2L-OTHER-0003';
const NOCLASS = 'R2L-NOCLS-0009';
const W1 = '2026-12-07'; // Mon .. Sun 2026-12-13
const W0 = '2026-11-30';
const at = (iso) => Date.parse(iso);
const WED = at('2026-12-09T03:00:00Z');
const SUN_2359 = at('2026-12-13T16:59:00Z');
const MON_0000 = at('2026-12-13T17:00:00Z');
const entry = (task_id, story_key, week_start, codes = [KID]) => ({
  task_id, story_key, mode: 'retell', assigned_at: `${week_start}T03:00:00.000Z`, week_start, due_date: addDays(week_start, 6), codes,
});

/** wake: undefined = no config object; a string = raw object body; an object = JSON. */
function world({ entries = [entry('a', STORY, W1)], wake, pack = PACK, extraObjects = {}, throwOnConfig = false } = {}) {
  const initial = { [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE), ...extraObjects };
  if (pack) initial[gamePackKey(STORY, 'data.json')] = JSON.stringify(pack);
  if (wake !== undefined) initial['osad/config/wake.json'] = typeof wake === 'string' ? wake : JSON.stringify(wake);
  const bucket = fakeR2(initial);
  const kv = memoryKv({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID, OTHER] }] },
    'osad_assign:class-a': { schema_version: 1, assignments: entries },
    [KID]: { student_profile: { student_name: 'Kid A' } },
    [OTHER]: { student_profile: { student_name: 'Other' } },
    [NOCLASS]: { student_profile: { student_name: 'Loner' } },
  });
  if (throwOnConfig) {
    const real = bucket.get.bind(bucket);
    bucket.get = async (key) => { if (key === 'osad/config/wake.json') throw new Error('r2 down'); return real(key); };
  }
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket }, kv, bucket };
}
const ON = { stories: [STORY], classes: ['class-a'] };

const diamondsOf = async (env, code = KID) => (await loadProgressState(env, code, await env.READ2LEAD_CODES.get(code, { type: 'json' }))).diamonds;
async function send(env, body, now = WED) {
  const res = await kidPlay({ request: { json: async () => body, headers: new Headers() }, env, now });
  return { res, body: await res.json() };
}
const wake = (env, panel, voiced, extra = {}, now = WED, code = KID, task_id = 'a') => send(env, { code, task_id, event: 'wake', panel, voiced, ...extra }, now);
async function getWeek(env, task, code = KID, now = WED) {
  const res = await kidWeek({ request: { url: `https://x.test/api/read2lead-homework-week?code=${code}${task ? `&task=${task}` : ''}`, headers: new Headers() }, env, now });
  return { res, body: await res.json() };
}
async function getProgress(env, code = KID, now = WED) {
  const res = await kidProgress({ request: { url: `https://x.test/api/read2lead-progress?code=${code}`, headers: new Headers() }, env, now });
  return { res, body: await res.json() };
}
async function getBoard(env, now = WED) {
  const res = await boardGet({ request: { url: 'https://x.test/api/admin/classes/class-a/osad-board', headers: new Headers() }, env, params: { id: 'class-a' }, now });
  return { res, body: await res.json() };
}
const recordOf = (env, code = KID) => loadOsadRecord(env.READ2LEAD_CODES, code);
const snapshot = (kv) => JSON.stringify([...kv.values.entries()]);
const stripClock = (o) => { if (o && typeof o === 'object') { delete o.calculated_at; Object.values(o).forEach(stripClock); } return o; };

// ---- W1: OFF is byte-identical to the code at the base commit a08583c ---------------------------------
// GOLDEN = sha256 prefix of each endpoint's JSON, captured by running this exact scenario against `git archive a08583c`
// (the unmodified code). `calculated_at` (a wall-clock field in progress) is stripped on both sides.
const GOLDEN = {
  week: '6d9a3979535cba5c', weekTask: 'd8bc05fb22e6dd68', listen: '792be72de98f1129', say: 'd9dfc93596149cd7',
  pic: 'e2b72d1e45bbb6e1', weekAfter: '9ff8394820e3f5a8', progress: '105da4b7398da0b2', board: '42a62cc1be2fb193', record: 'e93eb404bf8cf435',
};
// R2L-SELF-READ (2026-12-16): progress and board hashes re-captured. The ONLY change is the two additive fields of
// the spec (progress `gifts_open`, board rows `self_read`); with those two lines removed the old hashes
// (progress 6793c14781243c59, board f3b2258d87be28c7) match again.
// /api/read2lead-progress reads the wall clock, so the golden hash was only right on the day it was captured
// (the progress hash matches only with the clock on Fri 2026-12-11; Wed 12-09 and every other day differ).
// The scenario therefore runs with Date frozen at that day (restored afterwards); no GOLDEN value changes.
const GOLDEN_CLOCK = Date.parse('2026-12-11T03:00:00Z');
async function offScenario(opts) {
  mock.timers.enable({ apis: ['Date'], now: GOLDEN_CLOCK });
  try { return await offScenarioFrozen(opts); } finally { mock.timers.reset(); }
}
async function offScenarioFrozen(opts) {
  const { env } = world(opts);
  const out = {};
  out.week = (await getWeek(env)).body;
  out.weekTask = (await getWeek(env, 'a')).body;
  out.listen = (await send(env, { code: KID, task_id: 'a', event: 'listen' })).body;
  out.say = (await send(env, { code: KID, task_id: 'a', event: 'game', game: 'say', stars: 2, tap: 3 })).body;
  out.pic = (await send(env, { code: KID, task_id: 'a', event: 'game', game: 'pic', stars: 3 })).body;
  out.weekAfter = (await getWeek(env, 'a')).body;
  out.progress = stripClock((await getProgress(env)).body);
  out.board = (await getBoard(env)).body;
  out.record = JSON.parse(env.READ2LEAD_CODES.values.get(`osad_hw:${KID}`));
  delete out.record.updated_at;
  return { out, env };
}
const hashes = (out) => Object.fromEntries(Object.entries(out).map(([k, v]) => [k, sha(v)]));

const OFF_CASES = {
  'no config object': {},
  'malformed JSON': { wake: '{not json' },
  'unreadable (R2 throws)': { wake: ON, throwOnConfig: true },
  'stories only, no classes': { wake: { stories: [STORY] } },
  'classes not a list': { wake: { stories: [STORY], classes: 'class-a' } },
  'story listed but class NOT listed': { wake: { stories: [STORY], classes: ['class-z'] } },
  'class listed, story not listed': { wake: { stories: ['L1_Apr_02'], classes: ['class-a'] } },
  'stories not a list': { wake: { stories: STORY, classes: 'all' } },
  'bad story keys only': { wake: { stories: ['../x', 7, null], classes: 'all' } },
};
for (const [label, opts] of Object.entries(OFF_CASES)) {
  test(`W1: OFF (${label}) is byte-identical to the base commit on week, week?task, listen, game, progress, board`, async () => {
    const { out } = await offScenario(opts);
    assert.deepEqual(hashes(out), GOLDEN);
    assert.equal(JSON.stringify(out.weekAfter).includes('"wake"'), false);
    assert.equal(out.record.games[STORY].wake, undefined);
  });
}

test('W1: the scenario is not vacuous: switched on, the week view differs from the golden', async () => {
  const { out } = await offScenario({ wake: ON });
  assert.notEqual(sha(out.weekAfter), GOLDEN.weekAfter);
  assert.equal(out.weekAfter.focus.wake.enabled, true);
});

test('W1: a wake event while OFF (any off reason) is 400 game_invalid, changes nothing and pays nothing', async () => {
  for (const [label, opts] of Object.entries(OFF_CASES)) {
    const { env, kv } = world(opts);
    const before = snapshot(kv);
    const r = await wake(env, PANELS[0], true);
    assert.equal(r.res.status, 400, label);
    assert.equal(r.body.error, 'game_invalid', label);
    assert.equal(snapshot(kv), before, `${label}: store untouched`);
    assert.equal(await diamondsOf(env), 0, label);
  }
});

test('switch: loadWakeStories returns the stories for THAT class only; "all" = every class; no class = off; never throws', async () => {
  const get = async (cfg, classId) => [...(await loadWakeStories(world({ wake: cfg }).env, classId))];
  assert.deepEqual(await get(ON, 'class-a'), [STORY]);
  assert.deepEqual(await get(ON, 'class-b'), [], 'class not listed');
  assert.deepEqual(await get(ON, null), [], 'kid with no class');
  assert.deepEqual(await get(ON, undefined), []);
  assert.deepEqual(await get({ stories: [STORY], classes: 'all' }, 'class-b'), [STORY], 'all');
  assert.deepEqual(await get({ stories: [STORY, 'bad key', 5], classes: 'all' }, 'class-b'), [STORY], 'invalid keys ignored');
  assert.deepEqual(await get(undefined, 'class-a'), []);
  assert.equal((await loadWakeStories({}, 'class-a')).size, 0, 'no R2 binding');
});

test('switch: a kid with no class is off even with "all"; the event is refused', async () => {
  const { env, kv } = world({ wake: { stories: [STORY], classes: 'all' } });
  const before = snapshot(kv);
  const r = await wake(env, PANELS[0], true, {}, WED, NOCLASS);
  assert.ok([400, 403].includes(r.res.status));
  assert.equal(snapshot(kv), before);
});

test('switch: the wake object is read once per week request', async () => {
  const { env, bucket } = world({ wake: ON });
  await getWeek(env, 'a');
  assert.equal(bucket.gets.filter((k) => k === 'osad/config/wake.json').length, 1);
});

// ---- 4.1 / 4.2 record + event ---------------------------------------------------------------------------
test('record + event: shape, awake/voiced sorted unique, voiced subset of awake, plays, np, secs, timestamps', async () => {
  const { env } = world({ wake: ON });
  const r1 = await wake(env, PANELS[1], false, { secs: 12 });
  assert.equal(r1.res.status, 200);
  assert.deepEqual(r1.body.wake, { awake: [PANELS[1]], voiced: [], np: NP, paid: 0, done: NP === 1 });
  await wake(env, PANELS[0], true, { secs: 5 }, WED + 1000);
  await wake(env, PANELS[0], true, { secs: 5 }, WED + 2000);
  const rec = (await recordOf(env)).games[STORY].wake;
  assert.deepEqual(rec.awake, [...new Set([PANELS[0], PANELS[1]])].sort((a, b) => a - b));
  assert.deepEqual(rec.voiced, [PANELS[0]]);
  assert.deepEqual([rec.np, rec.plays, rec.paid, rec.secs], [NP, 3, 0, 22]);
  assert.equal(rec.first_at, new Date(WED).toISOString());
  assert.equal(rec.last_at, new Date(WED + 2000).toISOString());
  assert.ok(rec.voiced.every((p) => rec.awake.includes(p)));
});

test('record: secs is an integer >= 0 capped at 1800 per event; anything else is ignored', async () => {
  const { env } = world({ wake: ON });
  for (const secs of [99999, -5, 1.5, '30', null, NaN, {}, 0]) await wake(env, PANELS[0], false, { secs });
  await wake(env, PANELS[0], false);
  assert.equal((await recordOf(env)).games[STORY].wake.secs, 1800);
  assert.equal(W.cleanSecs(1800), 1800);
  assert.equal(W.cleanSecs(1801), 1800);
  assert.equal(W.cleanSecs(7), 7);
  assert.equal(W.cleanSecs(-1), 0);
});

test('np = the DISTINCT si values of the approved pack (not the highest index + 1)', async () => {
  const sparse = clone(PACK);
  const picks = [0, 2, 3];
  sparse.sentences.forEach((s, i) => { s.si = picks[i % picks.length]; });
  const { env } = world({ wake: ON, pack: sparse });
  assert.deepEqual(W.panelsOf(sparse), [0, 2, 3]);
  assert.equal((await wake(env, 1, true)).body.error, 'panel_invalid', 'a hole is not a picture');
  const r = await wake(env, 2, true);
  assert.equal(r.res.status, 200);
  assert.equal(r.body.wake.np, 3);
  for (const p of [0, 3]) await wake(env, p, true);
  assert.equal(await diamondsOf(env), 10, 'pays when all 3 distinct pictures are voiced');
});

test('response: {ok, wake, diamonds_awarded, diamonds, story} and story carries the wake view', async () => {
  const { env } = world({ wake: ON });
  const r = await wake(env, PANELS[0], true);
  assert.deepEqual(Object.keys(r.body).sort(), ['diamonds', 'diamonds_awarded', 'ok', 'story', 'wake']);
  assert.equal(r.body.story.story_key, STORY);
  assert.deepEqual(r.body.story.wake, { enabled: true, ...r.body.wake });
});

// ---- W2: pay ---------------------------------------------------------------------------------------------
async function wakeAll(env, { voiced = true, now = WED } = {}) {
  let last;
  for (const p of PANELS) last = await wake(env, p, voiced, {}, now);
  return last;
}

test('W2: 10 diamonds exactly once, only when voiced covers every picture (real progress state)', async () => {
  const { env } = world({ wake: ON });
  for (const p of PANELS.slice(0, -1)) {
    const r = await wake(env, p, true);
    assert.equal(r.body.diamonds_awarded, 0);
  }
  assert.equal(await diamondsOf(env), 0);
  const last = await wake(env, PANELS.at(-1), true);
  assert.equal(last.body.diamonds_awarded, 10);
  assert.equal(last.body.diamonds, 10);
  assert.equal(last.body.wake.paid, 10);
  assert.equal(last.body.wake.done, true);
  assert.equal(await diamondsOf(env), 10);
  assert.equal((await recordOf(env)).games[STORY].wake.paid, 10);
  for (const p of PANELS) assert.equal((await wake(env, p, true)).body.diamonds_awarded, 0, 'replays never pay again');
  assert.equal(await diamondsOf(env), 10);
});

test('W2: all awake but not voiced pays nothing; a skipped picture done later with the voice completes the pay', async () => {
  const { env } = world({ wake: ON });
  await wakeAll(env, { voiced: false });
  assert.equal(await diamondsOf(env), 0);
  assert.equal((await recordOf(env)).games[STORY].wake.paid, 0);
  for (const p of PANELS.slice(1)) await wake(env, p, true);
  assert.equal(await diamondsOf(env), 0, 'the first picture is still unvoiced');
  const r = await wake(env, PANELS[0], true);
  assert.equal(r.body.diamonds_awarded, 10);
  assert.equal(await diamondsOf(env), 10);
});

test('W2: the week must be open: Sunday 23:59 VN pays, Monday 00:00 (closed) does not and does not mark paid', async () => {
  const a = world({ wake: ON });
  await wakeAll(a.env, { now: SUN_2359 });
  assert.equal(await diamondsOf(a.env), 10);
  const b = world({ wake: ON });
  await wakeAll(b.env, { now: MON_0000 });
  assert.equal(await diamondsOf(b.env), 0);
  assert.equal((await recordOf(b.env)).games[STORY].wake.paid, 0);
  const c = world({ wake: ON, entries: [entry('a', STORY, addDays(W1, 14))] }); // a week that has not started
  await wakeAll(c.env);
  assert.equal(await diamondsOf(c.env), 0);
});

test('W2: a re-assigned story never pays twice; a story finished in a closed week can still pay once when assigned open again', async () => {
  const again = world({ wake: ON, entries: [entry('a', STORY, W1), entry('b', STORY, W0)] });
  await wakeAll(again.env);
  assert.equal(await diamondsOf(again.env), 10);
  for (const p of PANELS) await wake(again.env, p, true, {}, WED, KID, 'b');
  await wake(again.env, PANELS[0], true, {}, at('2026-12-02T03:00:00Z'), KID, 'b');
  assert.equal(await diamondsOf(again.env), 10, 'second task of the same story: no second pay');

  const late = world({ wake: ON, entries: [entry('old', STORY, W0), entry('a', STORY, W1)] });
  await wakeAll(late.env, { now: WED }); // task a is open: this pays
  const closedFirst = world({ wake: ON, entries: [entry('old', STORY, W0)] });
  for (const p of PANELS) await wake(closedFirst.env, p, true, {}, WED, KID, 'old'); // W0 is closed on WED
  assert.equal(await diamondsOf(closedFirst.env), 0);
  closedFirst.kv.values.set('osad_assign:class-a', JSON.stringify({ schema_version: 1, assignments: [entry('old', STORY, W0), entry('a', STORY, W1)] }));
  assert.equal((await wake(closedFirst.env, PANELS[0], true)).body.diamonds_awarded, 10);
  assert.equal((await wake(closedFirst.env, PANELS[0], true)).body.diamonds_awarded, 0);
  assert.equal(await diamondsOf(closedFirst.env), 10);
});

test('W2: the amount is what rewardStudent really applied (paid records it)', async () => {
  const { env } = world({ wake: ON });
  await wakeAll(env);
  const rec = (await recordOf(env)).games[STORY].wake;
  assert.equal(rec.paid, await diamondsOf(env));
});

test('W2: two simultaneous events through the real account service pay once', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
    const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const ws = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    const objects = new Map([[OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)], [gamePackKey(STORY, 'data.json'), JSON.stringify(PACK)], ['osad/config/wake.json', JSON.stringify(ON)]]);
    const R2L_MEDIA = {
      async get(key) { const v = objects.get(key); return v ? { async json() { return JSON.parse(v); }, async text() { return v; } } : null; },
      async list() { return { objects: [] }; },
    };
    const forbidden = { async get() { throw Error('legacy KV must not be reached'); }, async put() { throw Error('legacy KV must not be reached'); } };
    const service = createRead2LeadAccountService({ db, transaction, infrastructure: { READ2LEAD_CODES: forbidden, READ2LEAD_PROGRESS: forbidden, R2L_MEDIA } });
    await service(new Request('https://x.test/api/read2lead-osad-video?code=NONE&story=L1_Apr_01'));
    const put = (key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', key, JSON.stringify(value));
    put('admin:classes:v1', { classes: [{ id: 'class-a', name: 'A', student_codes: [KID] }] });
    put('osad_assign:class-a', { schema_version: 1, assignments: [entry('a', STORY, ws)] });
    put(KID, { student_profile: { student_name: 'Kid A', level: 'L1' }, progress: { current_level: 'L1' } });
    const ev = (panel) => service(new Request('https://x.test/api/read2lead-homework-play', { method: 'POST', body: JSON.stringify({ code: KID, task_id: 'a', event: 'wake', panel, voiced: true }) }));
    for (const p of PANELS.slice(0, -1)) assert.equal((await ev(p)).status, 200);
    const last = PANELS.at(-1);
    const responses = await Promise.all([ev(last), ev(last), ev(last)]);
    const bodies = await Promise.all(responses.map((r) => r.json()));
    assert.deepEqual(responses.map((r) => r.status), [200, 200, 200], JSON.stringify(bodies));
    assert.deepEqual(bodies.map((b) => b.diamonds_awarded).sort((x, y) => x - y), [0, 0, 10]);
    const rec = JSON.parse(db.prepare('SELECT value FROM read2lead_account_kv WHERE key=?').get(`osad_hw:${KID}`).value);
    assert.equal(rec.games[STORY].wake.paid, 10);
    assert.equal(rec.games[STORY].wake.plays, NP + 2);
    assert.equal(JSON.parse(db.prepare('SELECT value FROM read2lead_account_kv WHERE key=?').get(`progress:${KID}`).value).diamonds, 10);
  } finally {
    db.close();
  }
});

// ---- W3: validation ----------------------------------------------------------------------------------------
test('W3: bad panel / voiced are 400 panel_invalid (Vietnamese) and change nothing', async () => {
  const { env, kv } = world({ wake: ON });
  const before = snapshot(kv);
  const bad = [[-1, true], [NP + 50, true], [1.5, true], ['0', true], [null, true], [undefined, true], [PANELS[0], 'yes'], [PANELS[0], 1], [PANELS[0], undefined], [PANELS[0], null]];
  for (const [panel, voiced] of bad) {
    const r = await send(env, { code: KID, task_id: 'a', event: 'wake', panel, voiced });
    assert.equal(r.res.status, 400, JSON.stringify([panel, voiced]));
    assert.equal(r.body.error, 'panel_invalid');
    assert.equal(r.body.message, 'Bức tranh không hợp lệ.');
  }
  assert.equal(snapshot(kv), before);
  assert.equal(await diamondsOf(env), 0);
});

test('W3: another kid\'s task is 403 task_not_assigned; a draft-only / invalid pack is 404 game_not_ready; nothing changes', async () => {
  const { env, kv } = world({ wake: ON });
  const before = snapshot(kv);
  const other = await wake(env, PANELS[0], true, {}, WED, OTHER);
  assert.equal(other.res.status, 403);
  assert.equal(other.body.error, 'task_not_assigned');
  const unknown = await wake(env, PANELS[0], true, {}, WED, KID, 'nope');
  assert.equal(unknown.res.status, 403);
  assert.equal(snapshot(kv), before);

  const draftOnly = world({ wake: ON, pack: null, extraObjects: { [gamePackKey(STORY, 'draft.json')]: JSON.stringify(PACK) } });
  const b2 = snapshot(draftOnly.kv);
  const d = await wake(draftOnly.env, PANELS[0], true);
  assert.equal(d.res.status, 404);
  assert.equal(d.body.error, 'game_not_ready');
  assert.equal(snapshot(draftOnly.kv), b2);

  const broken = clone(PACK);
  broken.extra.quiz = [];
  const bad = world({ wake: ON, pack: broken });
  const b3 = snapshot(bad.kv);
  const d2 = await wake(bad.env, PANELS[0], true);
  assert.equal(d2.res.status, 404);
  assert.equal(snapshot(bad.kv), b3);
  assert.equal(await diamondsOf(draftOnly.env), 0);
});

test('W3: invalid_json / event_invalid keep their shapes; the daily cap still applies to wake events', async () => {
  const { env } = world({ wake: ON });
  assert.equal((await send(env, { code: KID, task_id: 'a', event: 'dance' })).body.error, 'event_invalid');
  assert.equal((await send(env, { code: KID, task_id: 'a', event: 'game', game: 'nope', stars: 1 })).body.error, 'game_invalid');
  env.READ2LEAD_CODES.values.set(`osad_hw:${KID}`, JSON.stringify({ schema_version: 1, submissions: [], day: { date: '2026-12-09', n: 400 } }));
  const capped = await wake(env, PANELS[0], true);
  assert.equal(capped.res.status, 429);
  assert.equal(capped.body.error, 'too_many');
  assert.equal((await recordOf(env)).games[STORY], undefined);
});

// ---- 4.3 story view ----------------------------------------------------------------------------------------
test('view: switched-on story: wake block + stations.say from the wake record, never locked, done counts it', async () => {
  const { env } = world({ wake: ON });
  let focus = (await getWeek(env, 'a')).body.focus;
  assert.deepEqual(focus.wake, { enabled: true, awake: [], voiced: [], np: 5, paid: 0, done: false });
  assert.deepEqual(focus.stations.say, { best: 0, plays: 0, paid: 0, state: 'open' }, 'open although pic/boss/fix_mem are untouched');
  const base = focus.done;
  await wake(env, PANELS[0], false);
  focus = (await getWeek(env, 'a')).body.focus;
  assert.deepEqual([focus.stations.say.best, focus.stations.say.plays, focus.stations.say.state], [0, 1, 'tried']);
  await wakeAll(env, { voiced: false });
  focus = (await getWeek(env, 'a')).body.focus;
  assert.deepEqual([focus.stations.say.best, focus.stations.say.state, focus.wake.done], [1, 'tried', true]);
  assert.equal(focus.done, base);
  await wakeAll(env, { voiced: true });
  const week = (await getWeek(env, 'a')).body;
  assert.deepEqual([week.focus.stations.say.best, week.focus.stations.say.state, week.focus.stations.say.paid], [3, 'passed', 10]);
  assert.equal(week.focus.done, base + 1);
  assert.equal(week.stories[0].wake.done, true, 'the week list carries it too');
  assert.equal(week.stories[0].stations.say.state, 'passed');
});

test('view: np is the stored picture count, else 5; old `say` results stay stored but are not shown; POST game:say still works', async () => {
  const { env } = world({ wake: ON });
  await send(env, { code: KID, task_id: 'a', event: 'game', game: 'say', stars: 3, tap: 2 });
  const stored = (await recordOf(env)).games[STORY].say;
  assert.equal(stored.best, 3);
  const focus = (await getWeek(env, 'a')).body.focus;
  assert.equal(focus.stations.say.best, 0, 'not shown while wake is on');
  assert.equal(focus.stations.say.state, 'open');
  assert.equal(W.wakeViewOf({ wake: { np: 3 } }).np, 3);
  assert.equal(W.wakeViewOf({}).np, 5);
});

test('view: progress home card and the class board use the wake say; a class not listed shows today\'s say', async () => {
  const on = world({ wake: ON });
  await wakeAll(on.env);
  const home = (await getProgress(on.env)).body.homework_week.stories[0];
  assert.equal(home.wake.enabled, true);
  assert.equal(home.stations.say.state, 'passed');
  const board = (await getBoard(on.env)).body;
  const cell = board.rows.find((r) => r.code === KID).stories.a;
  assert.deepEqual(cell.stations.say, { best: 3, plays: NP, state: 'passed' });
  const other = board.rows.find((r) => r.code === OTHER);
  assert.equal(other.stories.a, undefined, 'a class-mate without the task has no cell');

  const off = world({ wake: { stories: [STORY], classes: ['class-z'] } });
  await send(off.env, { code: KID, task_id: 'a', event: 'game', game: 'say', stars: 3 });
  assert.equal((await getProgress(off.env)).body.homework_week.stories[0].wake, undefined);
  assert.equal((await getBoard(off.env)).body.rows.find((r) => r.code === KID).stories.a.stations.say.best, 3);
});

// ---- W4: the record survives every other save -------------------------------------------------------------
test('W4: wake survives osad-grade, submit, a say game, a listen and a submissions-only save', async () => {
  const { env, kv } = world({ wake: ON });
  await wakeAll(env);
  const wakeBefore = clone((await recordOf(env)).games[STORY].wake);
  assert.equal(wakeBefore.paid, 10);

  const form = { get: (k) => ({ code: KID, task_id: 'a', video: new File([new Uint8Array(4)], 'v.mp4', { type: 'video/mp4' }) })[k] ?? null };
  const sub = await (await handleSubmit({ request: { headers: new Headers(), formData: async () => form }, env, now: WED })).json();
  assert.equal(sub.ok, true, JSON.stringify(sub));
  assert.deepEqual((await recordOf(env)).games[STORY].wake, wakeBefore, 'after submit');

  const graded = await gradePost({ request: { json: async () => ({ code: KID, sub_id: sub.submission.id, diamonds: 5, note: 'tốt' }) }, env, params: { id: 'class-a' }, now: WED });
  assert.equal(graded.status, 200);
  assert.deepEqual((await recordOf(env)).games[STORY].wake, wakeBefore, 'after osad-grade');

  await send(env, { code: KID, task_id: 'a', event: 'game', game: 'say', stars: 2 });
  await send(env, { code: KID, task_id: 'a', event: 'game', game: 'pic', stars: 2 });
  await send(env, { code: KID, task_id: 'a', event: 'listen' });
  assert.deepEqual((await recordOf(env)).games[STORY].wake, wakeBefore, 'after play events');

  await saveOsadRecord(kv, KID, { submissions: (await recordOf(env)).submissions });
  assert.deepEqual((await recordOf(env)).games[STORY].wake, wakeBefore, 'after a submissions-only save');
});

test('W4: a story whose wake is later switched OFF keeps its record (nothing deletes it)', async () => {
  const { env } = world({ wake: ON });
  await wakeAll(env);
  env.R2L_MEDIA.objects.delete('osad/config/wake.json');
  await send(env, { code: KID, task_id: 'a', event: 'listen' });
  assert.equal((await recordOf(env)).games[STORY].wake.paid, 10);
});

// ---- the pure module ------------------------------------------------------------------------------------------
test('pure module: applyWake is pure and carries paid; wakeDelta needs open + unpaid + voiced-all; addWakePaid adds only positives', () => {
  const rec = { games: {} };
  const panels = [0, 1, 2];
  const a = W.applyWake(rec, { storyKey: 'K', panels, panel: 1, voiced: true, secs: 3, nowIso: 'T1' });
  assert.deepEqual(rec, { games: {} });
  assert.deepEqual(a.games.K.wake, { awake: [1], voiced: [1], np: 3, plays: 1, paid: 0, secs: 3, first_at: 'T1', last_at: 'T1' });
  let r = a;
  for (const p of [0, 2]) r = W.applyWake(r, { storyKey: 'K', panels, panel: p, voiced: true, nowIso: 'T2' });
  assert.equal(W.wakeDelta(r, { storyKey: 'K', panels, open: true }), 10);
  assert.equal(W.wakeDelta(r, { storyKey: 'K', panels, open: false }), 0, 'closed week');
  assert.equal(W.wakeDelta(W.addWakePaid(r, 'K', 10), { storyKey: 'K', panels, open: true }), 0, 'already paid');
  assert.equal(W.wakeDelta(a, { storyKey: 'K', panels, open: true }), 0, 'not all voiced');
  assert.equal(W.wakeDelta(r, { storyKey: 'K', panels: [], open: true }), 0, 'no pictures');
  assert.equal(W.addWakePaid(r, 'K', 0).games.K.wake.paid, 0);
  assert.equal(W.addWakePaid(r, 'K', -4).games.K.wake.paid, 0);
  assert.equal(W.addWakePaid(r, 'K', 7).games.K.wake.paid, 7);
  assert.deepEqual(W.applyWake(r, { storyKey: 'K', panels, panel: 0, voiced: false, nowIso: 'T3' }).games.K.wake.voiced, [0, 1, 2], 'voiced:false never removes');
});
