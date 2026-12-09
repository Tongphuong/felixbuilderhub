// R2L-OSAD-HOMEWORK-PATH lane S: the play endpoint (listen + game events), pay-once, the week window, the daily cap.
// Diamonds are asserted on the REAL progress state (loadProgressState), never on the response alone (rule 31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { onRequestPost as play } from '../functions/api/read2lead-homework-play.js';
import { loadProgressState } from '../functions/api/_read2lead-v2-state.js';
import { OSAD_CATALOGUE_KEY, addDays, loadOsadRecord, saveOsadRecord } from '../functions/lib/read2lead/osad-homework.mjs';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';
import {
  BONUS_GAMES,
  DAILY_EVENT_CAP,
  GAME_IDS,
  PAID_GAMES,
  STATION_GAMES,
  addPaid,
  applyGameResult,
  applyListen,
  cleanTap,
  cleanWrong,
  countEvent,
  payDelta,
  payTarget,
} from '../functions/lib/read2lead/osad-homework-play.mjs';

const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'x', beats: [] },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'x', beats: [] },
] };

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

const KID = 'R2L-KIDAA-0001';
const OTHER = 'R2L-OTHER-0003';
const W1 = '2026-12-07'; // Mon .. Sun 2026-12-13
const W0 = '2026-11-30';
const W2 = '2026-12-14';
const at = (iso) => Date.parse(iso);
const WED = at('2026-12-09T03:00:00Z');
const SUN_2359 = at('2026-12-13T16:59:00Z');
const MON_0000 = at('2026-12-13T17:00:00Z');

const entry = (task_id, story_key, week_start, codes = [KID]) => ({
  task_id, story_key, mode: 'retell', assigned_at: `${week_start}T03:00:00.000Z`, week_start, due_date: addDays(week_start, 6), codes,
});

function world(entries) {
  const kv = memoryKv({
    [OSAD_CATALOGUE_KEY]: 'unused',
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID, OTHER] }] },
    'osad_assign:class-a': { schema_version: 1, assignments: entries },
    [KID]: { student_profile: { student_name: 'Kid A' } },
    [OTHER]: { student_profile: { student_name: 'Other' } },
  });
  kv.values.delete(OSAD_CATALOGUE_KEY);
  const objects = new Map([[OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)]]);
  const R2L_MEDIA = { async get(key) { const v = objects.get(key); return v ? { async json() { return JSON.parse(v); } } : null; } };
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA }, kv };
}

const diamondsOf = async (env, code = KID) => (await loadProgressState(env, code, await env.READ2LEAD_CODES.get(code, { type: 'json' }))).diamonds;
async function send(env, body, now = WED) {
  const res = await play({ request: { json: async () => body, headers: new Headers() }, env, now });
  return { res, body: await res.json() };
}
const game = (env, task_id, g, stars, now, extra = {}) => send(env, { code: KID, task_id, event: 'game', game: g, stars, ...extra }, now);

// ---- pure rules --------------------------------------------------------------

test('play rules: ids, pay targets, item ids and the tap are exactly the spec', () => {
  assert.deepEqual([...STATION_GAMES], ['pic', 'boss', 'fix_mem', 'say']);
  assert.deepEqual([...BONUS_GAMES], ['rain', 'train', 'ghost', 'order', 'boss_hard']);
  assert.equal(GAME_IDS.length, 9);
  assert.deepEqual([...PAID_GAMES], ['pic', 'boss', 'fix_mem']);
  assert.deepEqual([0, 1, 2, 3].map(payTarget), [0, 0, 10, 15]);
  assert.equal(DAILY_EVENT_CAP, 400);
  assert.deepEqual(cleanWrong(['quiz.0', 'quiz.11', 'quiz.123', 'fix.0.3', 'fix.1.12', 'fix.2.1', 'quiz.x', '<b>', 7, 'quiz.0']), ['quiz.0', 'quiz.11', 'fix.0.3', 'fix.1.12']);
  assert.equal(cleanWrong('quiz.1').length, 0);
  assert.equal(cleanWrong(Array.from({ length: 50 }, (_, i) => `quiz.${i % 12}.`)).length, 0);
  assert.equal(cleanWrong(Array.from({ length: 40 }, (_, i) => `fix.0.${i}`)).length, 30, 'at most 30');
  assert.deepEqual([0, 50, 51, -1, 1.5, '3', undefined].map(cleanTap), [0, 50, undefined, undefined, undefined, undefined, undefined]);
});

test('play rules: applyGameResult is pure; best = max, plays + 1, wrong unioned and capped at 30, paid carried', () => {
  const base = { games: {}, missed: {} };
  const a = applyGameResult(base, { storyKey: 'S', game: 'pic', stars: 2, wrong: ['quiz.1'], nowIso: '2026-12-09T00:00:00.000Z' });
  assert.deepEqual(base, { games: {}, missed: {} }, 'the input is untouched');
  assert.deepEqual(a.games.S.pic, { best: 2, plays: 1, paid: 0, first_at: '2026-12-09T00:00:00.000Z', last_at: '2026-12-09T00:00:00.000Z' });
  const b = applyGameResult({ ...a, games: { S: { pic: { ...a.games.S.pic, paid: 10 } } } }, { storyKey: 'S', game: 'pic', stars: 1, wrong: ['quiz.1', 'fix.1.2'], nowIso: '2026-12-10T00:00:00.000Z' });
  assert.deepEqual(b.games.S.pic, { best: 2, plays: 2, paid: 10, first_at: '2026-12-09T00:00:00.000Z', last_at: '2026-12-10T00:00:00.000Z' });
  assert.deepEqual(b.missed.S, ['quiz.1', 'fix.1.2']);
  const full = applyGameResult({ games: {}, missed: { S: Array.from({ length: 29 }, (_, i) => `fix.0.${i}`) } }, { storyKey: 'S', game: 'boss', stars: 0, wrong: ['quiz.1', 'quiz.2'], nowIso: 'x' });
  assert.equal(full.missed.S.length, 30);
  const say = applyGameResult(base, { storyKey: 'S', game: 'say', stars: 3, tap: 4, nowIso: 'x' });
  assert.equal(say.games.S.say.tap, 4);
  assert.equal(applyGameResult(say, { storyKey: 'S', game: 'say', stars: 3, nowIso: 'y' }).games.S.say.tap, 4, 'an absent tap keeps the last one');
  assert.equal(applyGameResult(base, { storyKey: 'S', game: 'pic', stars: 3, tap: 4, nowIso: 'x' }).games.S.pic.tap, undefined, 'tap is say only');
});

test('play rules: payDelta is target - paid, never negative; addPaid adds only what really applied', () => {
  const rec = (best, paid) => ({ games: { S: { pic: { best, plays: 1, paid } } } });
  assert.deepEqual([rec(1, 0), rec(2, 0), rec(3, 0), rec(3, 10), rec(3, 15), rec(2, 15)].map((r) => payDelta(r, 'S', 'pic')), [0, 10, 15, 5, 0, 0]);
  assert.equal(payDelta({}, 'S', 'pic'), 0);
  assert.equal(addPaid(rec(3, 10), 'S', 'pic', 5).games.S.pic.paid, 15);
  assert.equal(addPaid(rec(3, 10), 'S', 'pic', 0).games.S.pic.paid, 10);
  assert.equal(addPaid(rec(3, 10), 'S', 'pic', -3).games.S.pic.paid, 10);
});

test('play rules: applyListen: 20-second guard per story, this week\'s bucket, newest 12 weeks kept', () => {
  let r = { listens: {}, listen_last: {} };
  const t0 = '2026-12-09T03:00:00.000Z';
  let out = applyListen(r, { storyKey: 'S', weekStart: W1, nowIso: t0 });
  assert.equal(out.counted, true);
  r = out.record;
  out = applyListen(r, { storyKey: 'S', weekStart: W1, nowIso: '2026-12-09T03:00:19.999Z' });
  assert.equal(out.counted, false);
  assert.equal(out.record, r, 'an ignored listen changes nothing');
  assert.equal(applyListen(r, { storyKey: 'T', weekStart: W1, nowIso: '2026-12-09T03:00:01.000Z' }).counted, true, 'the guard is per story');
  out = applyListen(r, { storyKey: 'S', weekStart: W1, nowIso: '2026-12-09T03:00:20.000Z' });
  assert.equal(out.counted, true);
  assert.equal(out.record.listens[W1].S, 2);
  let many = { listens: {}, listen_last: {} };
  for (let i = 0; i < 15; i += 1) many = applyListen(many, { storyKey: 'S', weekStart: addDays('2026-01-05', 7 * i), nowIso: new Date(Date.UTC(2026, 0, 1) + i * 3600000).toISOString() }).record;
  assert.equal(Object.keys(many.listens).length, 12);
  assert.ok(!('2026-01-05' in many.listens) && addDays('2026-01-05', 7 * 14) in many.listens);
});

test('play rules: countEvent: 400 per VN day, the 401st is refused, a new day starts at 0', () => {
  let r = { day: { date: '2026-12-09', n: 399 } };
  const a = countEvent(r, '2026-12-09');
  assert.deepEqual([a.ok, a.record.day.n], [true, 400]);
  const b = countEvent(a.record, '2026-12-09');
  assert.equal(b.ok, false);
  assert.equal(b.record, a.record);
  assert.deepEqual(countEvent(a.record, '2026-12-10').record.day, { date: '2026-12-10', n: 1 });
  assert.deepEqual(countEvent({}, '2026-12-10').record.day, { date: '2026-12-10', n: 1 });
});

// ---- AC3: pay once, only in an open week -----------------------------------------

test('AC3: first 2 stars +10, first 3 stars +5 more, a replay 0, a worse replay 0 (real progress state)', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  assert.equal(await diamondsOf(env), 0);
  const two = await game(env, 'a', 'pic', 2);
  assert.equal(two.res.status, 200);
  assert.equal(two.body.diamonds_awarded, 10);
  assert.equal(await diamondsOf(env), 10);
  assert.equal(two.body.diamonds, 10);
  assert.deepEqual(two.body.game, { best: 2, plays: 1, paid: 10 });
  const three = await game(env, 'a', 'pic', 3);
  assert.equal(three.body.diamonds_awarded, 5);
  assert.equal(await diamondsOf(env), 15);
  assert.deepEqual(three.body.game, { best: 3, plays: 2, paid: 15 });
  for (const stars of [3, 2, 1, 0]) {
    const again = await game(env, 'a', 'pic', stars);
    assert.equal(again.body.diamonds_awarded, 0, `replay ${stars}`);
  }
  assert.equal(await diamondsOf(env), 15);
  assert.equal((await loadOsadRecord(env.READ2LEAD_CODES, KID)).games.L1_Apr_01.pic.plays, 6);
});

test('AC3: a first 3 stars pays 15 at once; 1 star pays nothing and a later 2 pays 10', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  assert.equal((await game(env, 'a', 'boss', 1)).body.diamonds_awarded, 0);
  assert.equal(await diamondsOf(env), 0);
  assert.equal((await game(env, 'a', 'boss', 2)).body.diamonds_awarded, 10);
  const { env: env2 } = world([entry('a', 'L1_Apr_01', W1)]);
  assert.equal((await game(env2, 'a', 'fix_mem', 3)).body.diamonds_awarded, 15);
  assert.equal(await diamondsOf(env2), 15);
});

test('AC3: the three paid games pay independently: 45 per story at most', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  for (const g of ['pic', 'boss', 'fix_mem']) await game(env, 'a', g, 3);
  assert.equal(await diamondsOf(env), 45);
  for (const g of ['pic', 'boss', 'fix_mem']) await game(env, 'a', g, 3);
  assert.equal(await diamondsOf(env), 45);
});

test('AC3 cross product (rule 30): {paid, say/bonus} x {week open, closed} x {first, repeat} on the real diamonds', async () => {
  const cases = [];
  for (const game_ of ['pic', 'boss', 'fix_mem', 'say', 'rain', 'train', 'ghost', 'order', 'boss_hard']) {
    for (const open of [true, false]) {
      for (const repeat of [false, true]) cases.push({ game_, open, repeat });
    }
  }
  for (const { game_, open, repeat } of cases) {
    const { env } = world([entry('t', 'L1_Apr_01', open ? W1 : W0)]);
    const label = `${game_} open=${open} repeat=${repeat}`;
    const paying = PAID_GAMES.includes(game_) && open;
    const first = await game(env, 't', game_, 3);
    assert.equal(first.res.status, 200, label);
    assert.equal(first.body.diamonds_awarded, paying ? 15 : 0, `first ${label}`);
    assert.equal(await diamondsOf(env), paying ? 15 : 0, `balance after first ${label}`);
    if (repeat) {
      const again = await game(env, 't', game_, 3);
      assert.equal(again.body.diamonds_awarded, 0, `repeat ${label}`);
      assert.equal(await diamondsOf(env), paying ? 15 : 0, `balance after repeat ${label}`);
      assert.equal(again.body.game.plays, 2, label);
    }
    // stars are saved either way
    assert.equal(first.body.game.best, 3, label);
    assert.equal(first.body.story.open, open, label);
  }
});

test('AC3: the window is Monday 00:00 .. Sunday 23:59 VN: Sunday 23:59 pays, Monday 00:00 (next week) does not', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  assert.equal((await game(env, 'a', 'pic', 3, SUN_2359)).body.diamonds_awarded, 15);
  const { env: late } = world([entry('a', 'L1_Apr_01', W1)]);
  const r = await game(late, 'a', 'pic', 3, MON_0000);
  assert.equal(r.body.diamonds_awarded, 0);
  assert.equal(r.body.game.best, 3, 'stars still saved');
  assert.equal(await diamondsOf(late), 0);
  // the Monday before the week opens does not pay either (a future entry is not open)
  const { env: early } = world([entry('a', 'L1_Apr_01', W2)]);
  const future = await game(early, 'a', 'pic', 3, SUN_2359);
  assert.equal(future.body.diamonds_awarded, 0);
  assert.equal(future.body.story.open, false);
});

test('AC3: a story assigned again in a later week never pays twice; one never paid (closed) can still pay once when open again', async () => {
  const { env } = world([entry('new', 'L1_Apr_01', W1), entry('old', 'L1_Apr_01', W0)]);
  // the OLD week is closed: stars only
  assert.equal((await game(env, 'old', 'pic', 3)).body.diamonds_awarded, 0);
  // the NEW week is open and the story has never been paid: pays once, keyed by story_key
  assert.equal((await game(env, 'new', 'pic', 3)).body.diamonds_awarded, 15);
  assert.equal((await game(env, 'new', 'pic', 3)).body.diamonds_awarded, 0);
  assert.equal(await diamondsOf(env), 15);

  // paid in week 1; the same story assigned again in week 2 pays nothing
  const { env: e2 } = world([entry('w1', 'L1_Apr_02', W1)]);
  assert.equal((await game(e2, 'w1', 'boss', 3)).body.diamonds_awarded, 15);
  const history = JSON.parse(e2.READ2LEAD_CODES.values.get('osad_assign:class-a'));
  history.assignments.unshift(entry('w2', 'L1_Apr_02', W2));
  e2.READ2LEAD_CODES.values.set('osad_assign:class-a', JSON.stringify(history));
  assert.equal((await game(e2, 'w2', 'boss', 3, MON_0000)).body.diamonds_awarded, 0);
  assert.equal(await diamondsOf(e2), 15);
});

test('AC3: idempotent: the same result twice pays once, concurrent saves included (real transaction runner)', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
    const objects = new Map([[OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)]]);
    const R2L_MEDIA = { async get(key) { const v = objects.get(key); return v ? { async json() { return JSON.parse(v); } } : null; }, async list() { return { objects: [] }; } };
    const forbidden = { async get() { throw Error('legacy KV must not be reached'); }, async put() { throw Error('legacy KV must not be reached'); } };
    const service = createRead2LeadAccountService({ db, transaction, infrastructure: { READ2LEAD_CODES: forbidden, READ2LEAD_PROGRESS: forbidden, R2L_MEDIA } });
    await service(new Request('https://x.test/api/read2lead-osad-video?code=NONE&story=L1_Apr_01'));
    const put = (key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', key, JSON.stringify(value));
    put('admin:classes:v1', { classes: [{ id: 'class-a', name: 'A', student_codes: [KID] }] });
    // an entry assigned "now" (the gateway uses the real clock): the current VN week
    const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const ws = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    put('osad_assign:class-a', { schema_version: 1, assignments: [entry('a', 'L1_Apr_01', ws)] });
    put(KID, { student_profile: { student_name: 'Kid A', level: 'L1' }, progress: { current_level: 'L1' } });

    const send3 = () => service(new Request('https://x.test/api/read2lead-homework-play', { method: 'POST', body: JSON.stringify({ code: KID, task_id: 'a', event: 'game', game: 'pic', stars: 3 }) }));
    const responses = await Promise.all([send3(), send3(), send3()]);
    const bodies = await Promise.all(responses.map((r) => r.json()));
    assert.deepEqual(responses.map((r) => r.status), [200, 200, 200], JSON.stringify(bodies));
    assert.deepEqual(bodies.map((b) => b.diamonds_awarded).sort((x, y) => x - y), [0, 0, 15]);
    const rec = JSON.parse(db.prepare("SELECT value FROM read2lead_account_kv WHERE key=?").get(`osad_hw:${KID}`).value);
    assert.deepEqual([rec.games.L1_Apr_01.pic.plays, rec.games.L1_Apr_01.pic.paid], [3, 15]);
    assert.equal(JSON.parse(db.prepare("SELECT value FROM read2lead_account_kv WHERE key=?").get(`progress:${KID}`).value).diamonds, 15);
  } finally {
    db.close();
  }
});

test('route: play is a transactional POST (media-read, for the catalogue title) in the account gateway', () => {
  const r = ACCOUNT_ROUTES.find((x) => x.pattern === '/api/read2lead-homework-play');
  assert.equal(r.state, 'transactional');
  assert.deepEqual([...r.methods], ['POST']);
  assert.equal(typeof r.handlers.onRequestPost, 'function');
});

// ---- the rest of the play contract ---------------------------------------------

test('response shape: ok, game, diamonds_awarded, diamonds, story (StoryView with the updated stations)', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  await game(env, 'a', 'pic', 2);
  const r = await game(env, 'a', 'boss', 3, WED, { wrong: ['quiz.3', 'nope', 'fix.1.2'] });
  assert.deepEqual(Object.keys(r.body).sort(), ['diamonds', 'diamonds_awarded', 'game', 'ok', 'story']);
  assert.equal(r.body.diamonds, 25);
  assert.equal(r.body.story.title, 'Zorp Visits The Moon');
  assert.equal(r.body.story.stations.pic.state, 'passed');
  assert.deepEqual(r.body.story.stations.boss, { best: 3, plays: 1, paid: 15, state: 'passed' });
  assert.equal(r.body.story.stations.fix_mem.state, 'open');
  assert.equal(r.body.story.done, 2);
  assert.deepEqual((await loadOsadRecord(env.READ2LEAD_CODES, KID)).missed.L1_Apr_01, ['quiz.3', 'fix.1.2']);
  // a game that pays nothing reports the current balance
  const bonus = await game(env, 'a', 'rain', 3);
  assert.equal(bonus.body.diamonds, 25);
  assert.equal(bonus.body.story.bonus.rain.best, 3);
});

test('validation: game_invalid, stars_invalid, event_invalid, invalid_json, 403 for a task that is not the kid\'s; nothing changes', async () => {
  const { env, kv } = world([entry('a', 'L1_Apr_01', W1), entry('theirs', 'L1_Apr_02', W1, [OTHER])]);
  const snapshot = () => JSON.stringify([...kv.values].filter(([k]) => !k.startsWith('rl:'))); // rl: = the unknown-code failure counter
  const before = snapshot();
  for (const bad of ['', 'quiz', 'PIC', 'draft', undefined, 7]) {
    const r = await game(env, 'a', bad, 3);
    assert.equal(r.res.status, 400, String(bad));
    assert.equal(r.body.error, 'game_invalid');
  }
  for (const bad of [4, -1, 1.5, '3', null, undefined, NaN]) {
    const r = await game(env, 'a', 'pic', bad);
    assert.equal(r.res.status, 400, String(bad));
    assert.equal(r.body.error, 'stars_invalid');
  }
  assert.equal((await send(env, { code: KID, task_id: 'a', event: 'win' })).body.error, 'event_invalid');
  assert.equal((await send(env, { code: KID, task_id: 'a' })).res.status, 400);
  const theirs = await game(env, 'theirs', 'pic', 3);
  assert.equal(theirs.res.status, 403);
  assert.equal(theirs.body.error, 'task_not_assigned');
  assert.equal((await game(env, 'nope', 'pic', 3)).res.status, 403);
  assert.equal((await send(env, { code: KID, event: 'game', game: 'pic', stars: 3 })).res.status, 403, 'no task_id');
  const badJson = await play({ request: { json: async () => { throw new Error('bad'); }, headers: new Headers() }, env, now: WED });
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error, 'invalid_json');
  assert.equal((await send(env, { code: 'R2L-NOPE-9999', task_id: 'a', event: 'listen' })).res.status, 404);
  assert.equal((await send(env, { task_id: 'a', event: 'listen' })).res.status, 400);
  assert.equal(snapshot(), before, 'a refused request changes nothing');
});

test('validation: wrong ids are cleaned (invalid dropped, at most 30), tap only on say and 0..50', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  await game(env, 'a', 'pic', 1, WED, { wrong: [...Array.from({ length: 40 }, (_, i) => `fix.0.${i}`), 'junk'] });
  const rec = await loadOsadRecord(env.READ2LEAD_CODES, KID);
  assert.equal(rec.missed.L1_Apr_01.length, 30);
  assert.ok(rec.missed.L1_Apr_01.every((id) => /^fix\.0\.\d+$/.test(id)));
  await game(env, 'a', 'say', 2, WED, { tap: 7 });
  await game(env, 'a', 'say', 2, WED, { tap: 99 });
  assert.equal((await loadOsadRecord(env.READ2LEAD_CODES, KID)).games.L1_Apr_01.say.tap, 7, 'an out-of-range tap is ignored');
  await game(env, 'a', 'pic', 2, WED, { tap: 5 });
  assert.equal((await loadOsadRecord(env.READ2LEAD_CODES, KID)).games.L1_Apr_01.pic.tap, undefined);
});

test('listen: counts into this week\'s bucket, the 20-second guard ignores a quick repeat, never pays', async () => {
  const { env } = world([entry('a', 'L1_Apr_01', W1)]);
  const listen = (now) => send(env, { code: KID, task_id: 'a', event: 'listen' }, now);
  const first = await listen(WED);
  assert.equal(first.res.status, 200);
  assert.equal(first.body.counted, true);
  assert.equal(first.body.diamonds_awarded, 0);
  assert.equal('game' in first.body, false);
  assert.equal((await listen(WED + 19000)).body.counted, false);
  assert.equal((await listen(WED + 20000)).body.counted, true);
  const rec = await loadOsadRecord(env.READ2LEAD_CODES, KID);
  assert.equal(rec.listens[W1].L1_Apr_01, 2);
  assert.equal(await diamondsOf(env), 0);
});

test('listen: an owed (past-week) story counts in THIS week\'s bucket and still pays nothing', async () => {
  const { env } = world([entry('past', 'L1_Apr_02', W0), entry('cur', 'L1_Apr_01', W1)]);
  assert.equal((await send(env, { code: KID, task_id: 'past', event: 'listen' })).body.counted, true);
  const rec = await loadOsadRecord(env.READ2LEAD_CODES, KID);
  assert.deepEqual(rec.listens, { [W1]: { L1_Apr_02: 1 } });
  assert.equal(await diamondsOf(env), 0);
});

test('cap: 400 events per VN day, the 401st is 429 too_many (Vietnamese) and changes nothing; tomorrow starts fresh', async () => {
  const { env, kv } = world([entry('a', 'L1_Apr_01', W1)]);
  const rec = await loadOsadRecord(kv, KID);
  await saveOsadRecord(kv, KID, { ...rec, day: { date: '2026-12-09', n: 399 } });
  assert.equal((await game(env, 'a', 'rain', 1)).res.status, 200);
  const before = kv.values.get(`osad_hw:${KID}`);
  const over = await game(env, 'a', 'pic', 3);
  assert.equal(over.res.status, 429);
  assert.equal(over.body.error, 'too_many');
  assert.equal(over.body.message, 'Hôm nay con chơi nhiều lắm rồi, mai chơi tiếp nhé!');
  assert.equal((await send(env, { code: KID, task_id: 'a', event: 'listen' })).res.status, 429, 'listens count toward the same cap');
  assert.equal(kv.values.get(`osad_hw:${KID}`), before);
  assert.equal(await diamondsOf(env), 0, 'nothing was paid over the cap');
  assert.equal((await game(env, 'a', 'pic', 3, WED + 24 * 3600 * 1000)).res.status, 200, 'the next VN day');
});

test('cap: the day is the VN date (Sunday 23:59 and Monday 00:00 VN are different days)', async () => {
  const { env, kv } = world([entry('a', 'L1_Apr_01', W1), entry('b', 'L1_Apr_02', W2)]);
  const rec = await loadOsadRecord(kv, KID);
  await saveOsadRecord(kv, KID, { ...rec, day: { date: '2026-12-13', n: 400 } });
  assert.equal((await game(env, 'a', 'rain', 1, SUN_2359)).res.status, 429);
  assert.equal((await game(env, 'b', 'rain', 1, MON_0000)).res.status, 200);
});

test('a kid with no class cannot play; a storage failure is a calm 502', async () => {
  const { env, kv } = world([entry('a', 'L1_Apr_01', W1)]);
  kv.values.set('R2L-NOCLS-0004', JSON.stringify({ student_profile: {} }));
  assert.equal((await send(env, { code: 'R2L-NOCLS-0004', task_id: 'a', event: 'listen' })).res.status, 403);
  const broken = { ...env, READ2LEAD_CODES: { ...kv, async put() { throw new Error('db down'); }, get: kv.get, delete: kv.delete } };
  const r = await send(broken, { code: KID, task_id: 'a', event: 'listen' });
  assert.equal(r.res.status, 502);
  assert.equal(r.body.error, 'storage_error');
});
