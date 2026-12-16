// R2L-GAME-RESULTS (server half): storyResults, the admin osad-results route and the games part of the Telegram message.
// SYNTHETIC data only (public repo): invented names, titles, codes. State is built by the REAL production functions
// (the kid's play route, saveOsadRecord, applyWake path), never by hand-writing the expected answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { onRequestGet as resultsGet } from '../functions/api/admin/classes/[id]/osad-results.js';
import { onRequestGet as boardGet } from '../functions/api/admin/classes/[id]/osad-board.js';
import { onRequestGet as kidWeek } from '../functions/api/read2lead-homework-week.js';
import { onRequestPost as kidPlay } from '../functions/api/read2lead-homework-play.js';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';
import { GAME_TITLES, MAX_MISSED, WAKE_TITLE, itemText, storyResults } from '../functions/lib/read2lead/game-results.mjs';
import { buildHomeworkAlert } from '../functions/lib/read2lead/homework-alert.mjs';
import { buildSavedAlert } from '../functions/lib/read2lead/homework-inbox.mjs';
import { OSAD_CATALOGUE_KEY, addDays, loadOsadRecord, saveOsadRecord } from '../functions/lib/read2lead/osad-homework.mjs';
import { panelsOf } from '../functions/lib/read2lead/osad-wake.mjs';
import { GAME_INFO } from '../src/lib/osad-games/solo.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const games = JSON.parse(fx('games.json'));
const orig = JSON.parse(fx('orig.json'));
const clone = (v) => JSON.parse(JSON.stringify(v));

const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'x', beats: [] },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'x', beats: [] },
  { key: 'L1_Zzz_01', level: 1, month: 'Zzz', num: 1, title: 'Zork Fox', text: 'x', beats: [] },
] };
const PACK = (() => {
  const built = buildSentences('L1_Zzz_01', orig, { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(games), status: 'approved', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', approved_at: '2026-12-09T01:00:00.000Z', checks: [] };
})();
const PANELS = panelsOf(PACK);

function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    values, reads: [],
    async get(key, options) {
      this.reads.push(key);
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
    objects,
    async get(key) { const v = objects.get(key); return v == null ? null : { size: 1, async json() { return JSON.parse(v); }, async text() { return v; } }; },
    lists: [],
    async list({ prefix = '' } = {}) { this.lists.push(prefix); return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    async put(key, value) { objects.set(key, value); },
  };
}

const KID1 = 'R2L-KIDAA-0001';
const KID2 = 'R2L-KIDBB-0002';
const KID3 = 'R2L-KIDCC-0003'; // no name
const OUTSIDER = 'R2L-OUTSD-0009';
const W1 = '2026-12-07';
const W0 = '2026-11-30';
const WED = Date.parse('2026-12-09T03:00:00Z');
const entry = (task_id, story_key, week_start, codes) => ({ task_id, story_key, mode: 'retell', assigned_at: `${week_start}T03:00:00.000Z`, week_start, due_date: addDays(week_start, 6), codes });

function world({ wake = false, pack = true } = {}) {
  const r2 = { [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE) };
  if (pack) { r2['osad/games/L1_Zzz_01/data.json'] = JSON.stringify(PACK); r2['osad/games/L1_Zzz_01/a100.mp3'] = 'x'; }
  if (wake) r2['osad/config/wake.json'] = JSON.stringify({ stories: ['L1_Zzz_01'], classes: 'all' });
  const bucket = fakeR2(r2);
  const kv = memoryKv({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID1, KID2, KID3] }, { id: 'class-b', name: 'B', student_codes: [OUTSIDER] }] },
    'osad_assign:class-a': { schema_version: 1, assignments: [
      entry('zz', 'L1_Zzz_01', W1, [KID1, KID2, KID3]),
      entry('tea', 'L1_Apr_02', W1, [KID1]),
      entry('old', 'L1_Apr_01', W0, [KID1]),
      entry('only2', 'L1_Zzz_01', W1, [KID2]),
    ] },
    [KID1]: { student_profile: { student_name: 'An' } },
    [KID2]: { student_profile: { student_name: 'Binh' } },
    [KID3]: {},
    [OUTSIDER]: { student_profile: { student_name: 'Out' } },
  });
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket }, kv, bucket };
}
const play = async (env, code, task_id, game, stars, extra = {}) => {
  const res = await kidPlay({ request: { json: async () => ({ code, task_id, event: 'game', game, stars, ...extra }), headers: new Headers() }, env, now: WED });
  assert.equal(res.status, 200);
};
const wakeEvent = async (env, code, panel, voiced) => {
  const res = await kidPlay({ request: { json: async () => ({ code, task_id: 'zz', event: 'wake', panel, voiced }), headers: new Headers() }, env, now: WED });
  assert.equal(res.status, 200);
};
async function results(env, query, id = 'class-a') {
  const res = await resultsGet({ request: { url: `https://x.test/api/admin/classes/${id}/osad-results?${query}`, headers: new Headers() }, env, params: { id }, now: WED });
  return { res, body: await res.json() };
}
const stationsOf = (list) => list.map(({ id, best, plays, state }) => ({ id, best, plays, state }));

// ---- 2.1 storyResults -------------------------------------------------------------------------

test('titles are server constants equal to GAME_INFO of the kid games', () => {
  for (const [id, title] of Object.entries(GAME_TITLES)) assert.equal(title, GAME_INFO[id].title, id);
  assert.deepEqual(Object.keys(GAME_TITLES).sort(), Object.keys(GAME_INFO).sort());
});

test('R4: the stars and states are the board\'s and the kid\'s own path, Wake off and on, for every state', async () => {
  for (const wake of [false, true]) {
    const { env } = world({ wake });
    // KID1: pic 3, boss tried twice (opens fix_mem), fix_mem passed, say / wake in progress. KID2: pic once (boss locked). KID3: nothing.
    await play(env, KID1, 'zz', 'pic', 3);
    await play(env, KID1, 'zz', 'boss', 1, { wrong: ['quiz.1'] });
    await play(env, KID1, 'zz', 'boss', 1, { wrong: ['quiz.1'] });
    await play(env, KID1, 'zz', 'fix_mem', 2);
    await play(env, KID1, 'zz', 'rain', 2);
    if (wake) { await wakeEvent(env, KID1, PANELS[0], true); await wakeEvent(env, KID1, PANELS[1], false); } else await play(env, KID1, 'zz', 'say', 2, { tap: 1 });
    await play(env, KID2, 'zz', 'pic', 1, { wrong: ['quiz.2'] });
    const board = await (await boardGet({ request: { url: 'https://x.test/api/admin/classes/class-a/osad-board?week=' + W1, headers: new Headers() }, env, params: { id: 'class-a' }, now: WED })).json();
    for (const row of board.rows) {
      const answer = await results(env, `code=${row.code}&task=zz`);
      assert.equal(answer.res.status, 200);
      const story = answer.body.stories[0];
      const fromBoard = Object.entries(row.stories.zz.stations).map(([id, s]) => ({ id, best: s.best, plays: s.plays, state: s.state }));
      assert.deepEqual(stationsOf(story.stations), fromBoard, `${row.code} wake=${wake}: same as the board`);
      const kidView = await (await kidWeek({ request: { url: `https://x.test/api/read2lead-homework-week?code=${row.code}`, headers: new Headers() }, env, now: WED })).json();
      const kidStory = kidView.stories.find((s) => s.task_id === 'zz');
      assert.deepEqual(stationsOf(story.stations), Object.entries(kidStory.stations).map(([id, s]) => ({ id, best: s.best, plays: s.plays, state: s.state })), `${row.code} wake=${wake}: same as the kid's own path`);
      assert.equal(story.stations[3].title, wake ? WAKE_TITLE : 'Say it like the book');
    }
  }
});

test('storyResults: path order, bonus only when played, listens of that week and story, video shapes', () => {
  const record = {
    submissions: [], missed: {},
    games: { L1_Zzz_01: { pic: { best: 3, plays: 2 }, rain: { best: 2, plays: 1 }, ghost: { best: 0, plays: 0 }, train: { best: 1, plays: 3 } } },
    listens: { [W1]: { L1_Zzz_01: 4, L1_Apr_01: 9 }, [W0]: { L1_Zzz_01: 7 } },
  };
  const base = { record, entry: { task_id: 'zz', story_key: 'L1_Zzz_01', title: 'Zork Fox' }, weekStart: W1, wakeOn: false, pack: null, gameReady: true };
  const r = storyResults({ ...base, video: { status: 'todo' } });
  assert.deepEqual(r.stations.map((s) => s.id), ['pic', 'boss', 'fix_mem', 'say']);
  assert.deepEqual(r.bonus, [{ id: 'rain', title: 'Word Rain', best: 2, plays: 1 }, { id: 'train', title: 'Story Train', best: 1, plays: 3 }]);
  assert.equal(r.listens, 4);
  assert.deepEqual(storyResults({ ...base, weekStart: W0, video: { status: 'todo' } }).listens, 7);
  assert.deepEqual(r.video, { status: 'todo' });
  assert.deepEqual(storyResults({ ...base, video: { status: 'submitted', sub_id: 'sub_x', submitted_at: 'now' } }).video, { status: 'submitted' });
  assert.deepEqual(storyResults({ ...base, video: { status: 'marked', sub_id: 'sub_x', mark: { diamonds: 7, note: 'private note', marked_at: 'x', paid: 7 } } }).video, { status: 'marked', mark: { diamonds: 7 } });
  assert.equal(JSON.stringify(r).includes('sub_x'), false);
  assert.equal(storyResults({ ...base, entry: { task_id: 'zz', story_key: 'L1_Zzz_01' }, video: { status: 'todo' } }).title, 'L1_Zzz_01', 'no title: the key stands in');
});

test('missed: pack order, unknown ids dropped, no repeats, at most 30, damaged or missing pack gives []', () => {
  const ids = ['fix.1.0', 'quiz.3', 'quiz.0', 'quiz.99', 'fix.9.9', 'bogus', 7, 'quiz.0'];
  const base = { entry: { task_id: 'zz', story_key: 'L1_Zzz_01' }, weekStart: W1, wakeOn: false, gameReady: true, video: { status: 'todo' } };
  const r = storyResults({ ...base, record: { games: {}, missed: { L1_Zzz_01: ids } }, pack: PACK });
  assert.deepEqual(r.missed.map((m) => m.item), ['quiz.0', 'quiz.3', 'fix.1.0']);
  assert.deepEqual(r.missed[0], { item: 'quiz.0', ...itemText(PACK, 'quiz.0') });
  assert.equal(r.missed[0].text, games.quiz[0].q);
  const big = clone(PACK);
  big.extra.quiz = Array.from({ length: 50 }, (_, i) => ({ q: `Q${i}?`, a: [`A${i}`] }));
  const all = Array.from({ length: 50 }, (_, i) => `quiz.${i}`);
  assert.equal(storyResults({ ...base, record: { games: {}, missed: { L1_Zzz_01: all } }, pack: big }).missed.length, MAX_MISSED);
  for (const pack of [null, undefined, {}, 'damaged', { extra: 5 }]) assert.deepEqual(storyResults({ ...base, record: { games: {}, missed: { L1_Zzz_01: ids } }, pack }).missed, [], String(pack));
});

// ---- 2.2 the route ------------------------------------------------------------------------------

test('route, task mode: one story with everything, any week (also an owed one), video states', async () => {
  const { env, kv } = world();
  await play(env, KID1, 'zz', 'pic', 3, { wrong: ['quiz.2', 'fix.1.0'] });
  await play(env, KID1, 'zz', 'boss', 2, { wrong: ['quiz.0'] });
  await play(env, KID1, 'zz', 'rain', 2);
  const rec = await loadOsadRecord(kv, KID1);
  await saveOsadRecord(kv, KID1, { ...rec, listens: { [W1]: { L1_Zzz_01: 6 } } });
  const { res, body } = await results(env, `code=${KID1}&task=zz`);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(body), ['ok', 'student_name', 'stories']);
  assert.equal(body.student_name, 'An');
  assert.equal(body.stories.length, 1);
  const s = body.stories[0];
  assert.deepEqual(Object.keys(s), ['task_id', 'story_key', 'title', 'game_ready', 'stations', 'bonus', 'listens', 'missed', 'video']);
  assert.equal(s.title, 'Zork Fox');
  assert.equal(s.game_ready, true);
  assert.equal(s.listens, 6);
  assert.deepEqual(s.bonus.map((b) => [b.id, b.best, b.plays]), [['rain', 2, 1]]);
  assert.deepEqual(s.missed.map((m) => m.item), ['quiz.0', 'quiz.2', 'fix.1.0']);
  assert.deepEqual(s.video, { status: 'todo' });
  // an owed story of an earlier week, game not ready (no pack for it)
  const owed = (await results(env, `code=${KID1}&task=old`)).body.stories[0];
  assert.equal(owed.game_ready, false);
  assert.equal(owed.title, 'Zorp Visits The Moon');
  assert.deepEqual(owed.missed, []);
  // submitted then marked
  await saveOsadRecord(kv, KID1, { ...(await loadOsadRecord(kv, KID1)), submissions: [{ id: 'sub_aaa', task_id: 'zz', story_key: 'L1_Zzz_01', submitted_at: '2026-12-09T01:00:00.000Z', video_key: `osad/subs/${KID1}/x.mp4` }] });
  assert.deepEqual((await results(env, `code=${KID1}&task=zz`)).body.stories[0].video, { status: 'submitted' });
  await saveOsadRecord(kv, KID1, { ...(await loadOsadRecord(kv, KID1)), submissions: [{ id: 'sub_aaa', task_id: 'zz', story_key: 'L1_Zzz_01', submitted_at: 'x', video_key: `osad/subs/${KID1}/x.mp4`, mark: { diamonds: 8, note: 'rất tốt', marked_at: '2026-12-09T05:00:00.000Z', paid: 8 } }] });
  assert.deepEqual((await results(env, `code=${KID1}&task=zz`)).body.stories[0].video, { status: 'marked', mark: { diamonds: 8 } });
});

test('route, week mode: the kid\'s stories of that week in the board\'s order, with week_start and due_date', async () => {
  const { env } = world();
  const week = await results(env, `code=${KID1}&week=2026-12-09`); // any date of the week selects it
  assert.equal(week.res.status, 200);
  assert.equal(week.body.week_start, W1);
  assert.equal(week.body.due_date, '2026-12-13');
  assert.deepEqual(week.body.stories.map((s) => s.task_id), ['zz', 'tea']);
  const board = await (await boardGet({ request: { url: `https://x.test/api/admin/classes/class-a/osad-board?week=${W1}`, headers: new Headers() }, env, params: { id: 'class-a' }, now: WED })).json();
  assert.deepEqual(week.body.stories.map((s) => s.task_id), board.stories.map((s) => s.task_id).filter((t) => t !== 'only2'), 'board order, minus the story given to another kid');
  assert.deepEqual((await results(env, `code=${KID2}&week=${W1}`)).body.stories.map((s) => s.task_id), ['zz', 'only2']);
  assert.deepEqual((await results(env, `code=${KID3}&week=${W0}`)).body.stories, []);
});

test('R5: wrong class, wrong kid, task not given to that kid, bad input: 404 / 400 with error_vi and no internal message', async () => {
  const { env } = world();
  const cases = [
    [`code=${KID1}&task=zz`, 'nope', 404, 'class_not_found'],
    [`code=${OUTSIDER}&task=zz`, 'class-a', 404, 'student_not_found'],
    [`code=R2L-GHOST-0000&task=zz`, 'class-a', 404, 'student_not_found'],
    [`code=${KID3}&task=old`, 'class-a', 404, 'task_not_found'],
    [`code=${KID1}&task=nope`, 'class-a', 404, 'task_not_found'],
    [`code=${KID1}&week=soon`, 'class-a', 400, 'validation_failed'],
    [`code=${KID1}&week=2026-02-30`, 'class-a', 400, 'validation_failed'],
    [`code=${KID1}`, 'class-a', 400, 'validation_failed'],
    [`code=${KID1}&task=zz&week=${W1}`, 'class-a', 400, 'validation_failed'],
    [`task=zz`, 'class-a', 400, 'validation_failed'],
    [`code=a%20b&task=zz`, 'class-a', 400, 'validation_failed'],
    [`code=${KID1}&task=${'x'.repeat(80)}`, 'class-a', 400, 'validation_failed'],
  ];
  for (const [query, id, status, error] of cases) {
    const { res, body } = await results(env, query, id);
    assert.equal(res.status, status, query);
    assert.equal(body.error, error, query);
    assert.match(body.error_vi, /\S/, query);
    assert.equal('message' in body, false, query);
    assert.equal(body.ok, false);
  }
  assert.equal((await results(env, `code=${KID1.toLowerCase()}&task=zz`)).res.status, 200, 'the code is case-insensitive like everywhere');
});

test('R5: a damaged kid row or assignment row answers 200 unreadable, read as text (no storage error); a damaged or missing pack empties missed', async () => {
  const { env, kv, bucket } = world();
  await play(env, KID1, 'zz', 'pic', 1, { wrong: ['quiz.1'] });
  // damaged pack: bad JSON, then a pack that does not validate, then missing
  for (const body of ['{not json', JSON.stringify({ status: 'approved' })]) {
    bucket.objects.set('osad/games/L1_Zzz_01/data.json', body);
    const s = (await results(env, `code=${KID1}&task=zz`)).body.stories[0];
    assert.deepEqual(s.missed, [], body);
    assert.equal(s.game_ready, true);
    assert.equal(s.stations[0].plays, 1);
  }
  bucket.objects.delete('osad/games/L1_Zzz_01/data.json');
  assert.deepEqual((await results(env, `code=${KID1}&task=zz`)).body.stories[0].missed, []);
  // damaged kid row
  const realGet = kv.get.bind(kv);
  kv.get = async (key, options) => { if ((typeof options === 'string' ? options : options?.type) === 'json' && /^osad_/.test(key)) throw new Error('storage would fail on JSON read'); return realGet(key, options); };
  kv.values.set(`osad_hw:${KID1}`, '{broken');
  const damaged = await results(env, `code=${KID1}&task=zz`);
  assert.equal(damaged.res.status, 200);
  assert.deepEqual(damaged.body, { ok: true, unreadable: true, stories: [] });
  kv.values.set(`osad_hw:${KID1}`, JSON.stringify({ submissions: [] }));
  kv.values.set('osad_assign:class-a', '[broken');
  assert.deepEqual((await results(env, `code=${KID1}&week=${W1}`)).body, { ok: true, unreadable: true, stories: [] });
  // a kid with no row at all is simply "nothing played"
  kv.values.set('osad_assign:class-a', JSON.stringify({ assignments: [entry('zz', 'L1_Zzz_01', W1, [KID3])] }));
  assert.equal((await results(env, `code=${KID3}&task=zz`)).body.stories[0].stations[0].plays, 0);
});

test('R3: the answer never holds an access code or a video key; a kid with no name is "" (never the code)', async () => {
  const { env, kv } = world();
  await play(env, KID3, 'zz', 'pic', 2, { wrong: ['quiz.1'] });
  await saveOsadRecord(kv, KID3, { ...(await loadOsadRecord(kv, KID3)), submissions: [{ id: 'sub_zzz', task_id: 'zz', story_key: 'L1_Zzz_01', submitted_at: 'x', video_key: `osad/subs/${KID3}/2026-12-09-sub_zzz.mp4`, mark: { diamonds: 3, note: 'n', marked_at: 'y' } }] });
  for (const code of [KID1, KID2, KID3]) {
    for (const query of [`code=${code}&task=zz`, `code=${code}&week=${W1}`]) {
      const { body, res } = await results(env, query);
      assert.equal(res.status, 200);
      const text = JSON.stringify(body);
      for (const secret of [KID1, KID2, KID3, 'osad/subs', 'video_key', '.mp4']) assert.equal(text.includes(secret), false, `${query} holds ${secret}`);
    }
  }
  assert.equal((await results(env, `code=${KID3}&task=zz`)).body.student_name, '');
});

test('route: registered as a transactional media-read GET and does not write', async () => {
  const route = ACCOUNT_ROUTES.find((r) => r.pattern === '/api/admin/classes/[id]/osad-results');
  assert.ok(route);
  assert.equal(route.state, 'transactional');
  assert.equal(route.execution, 'media-read');
  assert.deepEqual([...route.methods], ['GET']);
  assert.equal(typeof route.handlers.onRequestGet, 'function');
  const { env, kv, bucket } = world();
  await play(env, KID1, 'zz', 'pic', 1);
  const before = JSON.stringify([...kv.values]) + JSON.stringify([...bucket.objects.keys()]);
  await results(env, `code=${KID1}&task=zz`);
  await results(env, `code=${KID1}&week=${W1}`);
  assert.equal(JSON.stringify([...kv.values]) + JSON.stringify([...bucket.objects.keys()]), before);
});

// ---- 2.3 / 2.4 the message ------------------------------------------------------------------------

const CHAT = '777000111';
const ORIGIN = 'https://x.test';
const SAMPLE = { student_name: 'Testa', class_id: 'class-a', class_name: 'Lớp Sao Mai', title: 'Zorp Visits The Moon', sub_id: 'sub_abcdef123456', replaced: false, waiting: 2 };
const st = (title, best, plays) => ({ title, best, plays });
const FULL = (over = {}) => ({ title: 'Zorp Visits The Moon', stations: [st('Which picture?', 3, 2), st('Boss Battle', 2, 1), st('Fix the Story', 0, 1), st('Say it like the book', 0, 0)], ...over });
const build = (games, alert = {}) => buildHomeworkAlert({ alert: { ...SAMPLE, ...alert, ...(games === undefined ? {} : { games }) }, chatId: CHAT, origin: ORIGIN });
const boldParts = (b) => b.entities.map((e) => b.text.slice(e.offset, e.offset + e.length));

test('R1: the four station cases, exactly as the approved picture', () => {
  const b = build({ story: FULL(), others: [] });
  assert.equal(b.text, [
    '🎬 Testa (Lớp Sao Mai) vừa nộp video',
    '“Zorp Visits The Moon” · Đang chờ chấm: 2 video',
    '🎮 Zorp Visits The Moon',
    'Which picture? ⭐⭐⭐',
    'Boss Battle ⭐⭐',
    'Fix the Story: đã chơi, chưa có sao',
    'Say it like the book: chưa chơi',
  ].join('\n'));
  assert.deepEqual(boldParts(b), ['Testa', 'Zorp Visits The Moon']);
  assert.equal('parse_mode' in b, false);
  // 1 star, and locked / open with no plays read the same as "chưa chơi"
  const one = build({ story: FULL({ stations: [st('Which picture?', 1, 1), st('Boss Battle', 0, 0), st('Fix the Story', 0, 0), st('Wake the Story', 3, 4)] }), others: [] });
  assert.ok(one.text.includes('\nWhich picture? ⭐\n'));
  assert.ok(one.text.includes('\nBoss Battle: chưa chơi\n'));
  assert.ok(one.text.endsWith('\nWake the Story ⭐⭐⭐'));
});

test('R1: 0, 1 and 2 other stories; "chưa nộp video" only when not sent; bold covers exactly the titles', () => {
  const o = (title, passed, video_sent) => ({ title, passed, total: 4, video_sent });
  assert.equal(build({ story: FULL(), others: [] }).text.split('\n').length, 7);
  const one = build({ story: FULL(), others: [o('Yellow', 4, true)] });
  assert.ok(one.text.endsWith('\n🎮 Yellow: qua 4/4 game'));
  const two = build({ story: FULL(), others: [o('Yellow', 4, true), o('The Purple Teapot', 2, false)] });
  assert.ok(two.text.endsWith('\n🎮 Yellow: qua 4/4 game\n🎮 The Purple Teapot: qua 2/4 game, chưa nộp video'));
  assert.deepEqual(boldParts(two), ['Testa', 'Zorp Visits The Moon', 'Yellow', 'The Purple Teapot']);
  // story null: only the others
  const onlyOthers = build({ story: null, others: [o('Yellow', 1, false)] });
  assert.equal(onlyOthers.text.split('\n').slice(2).join('\n'), '🎮 Yellow: qua 1/4 game, chưa nộp video');
  assert.deepEqual(boldParts(onlyOthers), ['Testa', 'Yellow']);
});

test('R1: a replaced video, names with emoji and long titles keep every entity exact (UTF-16 units)', () => {
  const b = build({ story: FULL({ title: '🌟Moon Fox🌟' }), others: [{ title: '🐙 Octo\nTale', passed: 1, total: 4, video_sent: false }] }, { replaced: true, student_name: '🌟Mia🌟' });
  assert.ok(b.text.startsWith('🎬 🌟Mia🌟 (Lớp Sao Mai) vừa nộp lại video\n'));
  assert.deepEqual(boldParts(b), ['🌟Mia🌟', '🌟Moon Fox🌟', '🐙 Octo Tale']);
  for (const e of b.entities) assert.equal(e.length, b.text.slice(e.offset, e.offset + e.length).length);
  assert.doesNotMatch(b.text, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  const long = build({ story: FULL({ title: '🌟'.repeat(200) }), others: [] });
  assert.equal(boldParts(long)[1], '🌟'.repeat(120));
});

test('R1: no games (absent, null, nothing to say, malformed) gives byte for byte the message of today', () => {
  const today = build(undefined);
  assert.equal(today.text, '🎬 Testa (Lớp Sao Mai) vừa nộp video\n“Zorp Visits The Moon” · Đang chờ chấm: 2 video');
  assert.deepEqual(today.entities, [{ type: 'bold', offset: 3, length: 5 }]);
  const same = (games) => assert.equal(JSON.stringify(build(games)), JSON.stringify(today), JSON.stringify(games));
  for (const games of [null, 'x', 5, [], {}, { story: null, others: [] }, { story: { title: 'T', stations: 'no' }, others: [] }, { story: { title: 'T', stations: [{ title: 'A', best: 'x', plays: 1 }] }, others: [] }, { story: null, others: [{ title: 'Y', passed: 'a', total: 4 }] }, { story: { title: '  ', stations: [] }, others: [] }]) same(games);
});

test('R1: the whole text stays under 4096: others are dropped first, then the games', () => {
  const others = Array.from({ length: 80 }, (_, i) => ({ title: `Story ${i} ${'x'.repeat(100)}`, passed: 1, total: 4, video_sent: false }));
  const b = build({ story: FULL(), others });
  assert.ok(b.text.length < 4096);
  assert.ok(b.text.includes('🎮 Zorp Visits The Moon'), 'the story itself stays');
  assert.equal(b.text.includes('Story 0 '), false, 'others dropped');
  assert.deepEqual(boldParts(b), ['Testa', 'Zorp Visits The Moon']);
  const huge = build({ story: FULL({ stations: Array.from({ length: 80 }, () => st('G'.repeat(120), 1, 1)) }), others: [] });
  assert.equal(huge.text, build(undefined).text, 'nothing fits: the message of today');
});

test('R3: no access code or video key in any message, whatever the games hold', () => {
  const b = build({ story: FULL(), others: [{ title: 'Yellow', passed: 2, total: 4, video_sent: true }] });
  const text = JSON.stringify(b);
  for (const secret of [KID1, 'osad/subs', 'video_key']) assert.equal(text.includes(secret), false);
});

// ---- 2.3 what the account puts into `games` (real reads, real functions) ---------------------------

async function alertFor(env, code, task_id, extra = {}) {
  const record = await loadOsadRecord(env.READ2LEAD_CODES, code);
  const submission = record.submissions.find((s) => s.task_id === task_id);
  return buildSavedAlert(env, { code, codeRecord: await env.READ2LEAD_CODES.get(code, { type: 'json' }), submission, ...extra });
}
const withSub = async (kv, code, task_id, story_key) => {
  const rec = await loadOsadRecord(kv, code);
  await saveOsadRecord(kv, code, { ...rec, submissions: [...rec.submissions, { id: `sub_${task_id}`, task_id, story_key, submitted_at: '2026-12-09T01:00:00.000Z', video_key: `osad/subs/${code}/${task_id}.mp4` }] });
};

test('alert games: this story, the other stories of the same week only, the ones with nothing to show left out', async () => {
  const { env, kv } = world();
  await play(env, KID1, 'zz', 'pic', 3);
  await play(env, KID1, 'zz', 'boss', 2);
  await play(env, KID1, 'zz', 'fix_mem', 0);
  await withSub(kv, KID1, 'zz', 'L1_Zzz_01');
  const alert = await alertFor(env, KID1, 'zz');
  assert.deepEqual(alert.games.story, { title: 'Zork Fox', stations: [st('Which picture?', 3, 1), st('Boss Battle', 2, 1), st('Fix the Story', 0, 1), st('Say it like the book', 0, 0)] });
  assert.deepEqual(alert.games.others, [], 'tea has no game and nothing played; old is another week');
  await play(env, KID1, 'tea', 'pic', 2);
  await withSub(kv, KID1, 'tea', 'L1_Apr_02');
  const again = await alertFor(env, KID1, 'zz');
  assert.deepEqual(again.games.others, [{ title: 'The Purple Teapot', passed: 1, total: 4, video_sent: true }]);
  assert.equal(JSON.stringify(again).includes(KID1), false);
  // the message from this real alert
  const text = buildHomeworkAlert({ alert: again, chatId: CHAT, origin: ORIGIN }).text;
  assert.ok(text.includes('\n🎮 Zork Fox\nWhich picture? ⭐⭐⭐\nBoss Battle ⭐⭐\nFix the Story: đã chơi, chưa có sao\nSay it like the book: chưa chơi\n🎮 The Purple Teapot: qua 1/4 game'));
});

test('alert games: a story with no game and nothing played is null; nothing at all to say leaves the alert exactly as before; Wake on titles the 4th row', async () => {
  const { env, kv } = world({ pack: false });
  await withSub(kv, KID1, 'tea', 'L1_Apr_02');
  const none = await alertFor(env, KID1, 'tea');
  assert.equal('games' in none, false);
  const w = world({ wake: true });
  await withSub(w.kv, KID1, 'zz', 'L1_Zzz_01');
  const wakeAlert = await alertFor(w.env, KID1, 'zz');
  assert.equal(wakeAlert.games.story.stations[3].title, 'Wake the Story');
  assert.equal(wakeAlert.games.story.stations.every((s) => s.plays === 0), true, 'game ready, nothing played: still shown');
});

test('alert games: `basic` skips every new read; a damaged row means no games, never a throw', async () => {
  const { env, kv } = world();
  await play(env, KID1, 'zz', 'pic', 1);
  await withSub(kv, KID1, 'zz', 'L1_Zzz_01');
  const readsOf = async (extra) => { kv.reads.length = 0; const a = await alertFor(env, KID1, 'zz', extra); return { a, reads: [...kv.reads].filter((k) => k.startsWith('osad_assign:')) }; };
  const full = await readsOf({});
  assert.ok(full.reads.length >= 1 && 'games' in full.a);
  const basic = await readsOf({ basic: true });
  assert.deepEqual(basic.reads.filter((k) => k === 'osad_assign:class-a').length, 0, 'basic: no assignment read for games');
  assert.equal('games' in basic.a, false);
  kv.values.set('osad_assign:class-a', '[broken');
  const damaged = await alertFor(env, KID1, 'zz');
  assert.equal(damaged === null || !('games' in damaged), true);
});

test('R2: any failure while building games (a read that throws) leaves the alert without games, never without the alert', async () => {
  const { env, kv } = world();
  await play(env, KID1, 'zz', 'pic', 2);
  await withSub(kv, KID1, 'zz', 'L1_Zzz_01');
  const realGet = kv.get.bind(kv);
  kv.get = async (key, options) => { if (key === 'osad_assign:class-a') throw new Error('synthetic storage failure'); return realGet(key, options); };
  const alert = await alertFor(env, KID1, 'zz');
  assert.ok(alert, 'the alert is still built');
  assert.equal('games' in alert, false);
  assert.equal(alert.student_name, 'An');
  assert.equal(alert.title, 'Zork Fox');
});

// ---- review round: the R2 deadline, fewer reads, the lenient `others` ---------------------------------------------

test('alert games: the pack files of a PLAYED story are not listed (it is shown anyway); an unplayed one is', async () => {
  const { env, kv, bucket } = world();
  await play(env, KID1, 'zz', 'pic', 2);
  await withSub(kv, KID1, 'zz', 'L1_Zzz_01');
  bucket.lists.length = 0;
  const alert = await alertFor(env, KID1, 'zz');
  assert.ok(alert.games.story);
  assert.deepEqual(bucket.lists, ['osad/games/L1_Apr_02/'], 'only the other story (nothing played in it) is listed');
  await play(env, KID1, 'tea', 'pic', 1);
  bucket.lists.length = 0;
  assert.equal((await alertFor(env, KID1, 'zz')).games.others.length, 1);
  assert.deepEqual(bucket.lists, [], 'both stories played: no list at all');
});

test('alert games: a PLAYED story of another week never appears in `others` (same-week filter)', async () => {
  const { env, kv } = world();
  await play(env, KID1, 'zz', 'pic', 2);
  await withSub(kv, KID1, 'zz', 'L1_Zzz_01');
  await saveOsadRecord(kv, KID1, { ...(await loadOsadRecord(kv, KID1)), games: { ...(await loadOsadRecord(kv, KID1)).games, L1_Apr_01: { pic: { best: 3, plays: 2, paid: 0 } } } }); // task `old`, week W0
  const alert = await alertFor(env, KID1, 'zz');
  assert.deepEqual(alert.games.others, []);
});

test('alert games: a hanging pack list or wake config -> no games after ONE 1.5 s deadline; a late rejection touches nothing (no unhandled rejection)', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const hang of ['list', 'wake', 'rejects-late']) {
      const { env, kv, bucket } = world();
      await withSub(kv, KID1, 'zz', 'L1_Zzz_01');
      if (hang === 'list') bucket.list = () => new Promise(() => {});
      if (hang === 'rejects-late') bucket.list = () => new Promise((_, reject) => setTimeout(() => reject(new Error('late r2 failure')), 1700));
      if (hang === 'wake') { const real = bucket.get.bind(bucket); bucket.get = (key) => (key === 'osad/config/wake.json' ? new Promise(() => {}) : real(key)); }
      const started = Date.now();
      const alert = await alertFor(env, KID1, 'zz');
      const took = Date.now() - started;
      assert.ok(alert, 'the alert itself is still built');
      assert.equal('games' in alert, false, hang);
      assert.ok(took >= 1400 && took < 2200, `${hang}: answered at the deadline, took ${took} ms`);
      if (hang === 'rejects-late') await new Promise((res) => setTimeout(res, 400)); // let the late rejection happen
    }
    await new Promise((res) => setImmediate(res));
    assert.deepEqual(unhandled, []);
  } finally { process.off('unhandledRejection', onUnhandled); }
});

test('R1: a missing `others` counts as none; one malformed "other" is skipped; a malformed story still drops the whole games part', () => {
  const o = (title, passed, video_sent) => ({ title, passed, total: 4, video_sent });
  const missing = build({ story: FULL() });
  assert.equal(missing.text, build({ story: FULL(), others: [] }).text);
  assert.ok(missing.text.includes('🎮 Zorp Visits The Moon'));
  const mixed = build({ story: FULL(), others: [{ title: 'Bad', passed: 'x', total: 4 }, null, { title: '  ', passed: 1, total: 4 }, o('Yellow', 4, true)] });
  assert.ok(mixed.text.endsWith('\n🎮 Yellow: qua 4/4 game'));
  assert.equal(mixed.text.includes('Bad'), false);
  assert.deepEqual(boldParts(mixed), ['Testa', 'Zorp Visits The Moon', 'Yellow']);
  const badStory = build({ story: { title: 'T', stations: [{ title: 'A', best: 'x', plays: 1 }] }, others: [o('Yellow', 4, true)] });
  assert.equal(badStory.text, build(undefined).text);
});
