// R2L-OSAD-HOMEWORK-PATH lane S: the admin week assignment (osad-week) and the class board (osad-board).
// SYNTHETIC fixtures only: the repo is public (tests/fixtures/osad-games/*, invented titles).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequestGet as weekGet, onRequestPost as weekPost, defaultAssignWeek } from '../functions/api/admin/classes/[id]/osad-week.js';
import { onRequestGet as boardGet } from '../functions/api/admin/classes/[id]/osad-board.js';
import { onRequestGet as kidWeek } from '../functions/api/read2lead-homework-week.js';
import { onRequestPost as kidPlay } from '../functions/api/read2lead-homework-play.js';
import { handleSubmit } from '../functions/api/read2lead-homework-submit.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';
import { OSAD_CATALOGUE_KEY, addDays, loadOsadRecord, saveOsadRecord, weekStartOf } from '../functions/lib/read2lead/osad-homework.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const games = JSON.parse(fx('games.json'));
const orig = JSON.parse(fx('orig.json'));
const clone = (v) => JSON.parse(JSON.stringify(v));

const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'x', beats: [] },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'x', beats: [] },
  { key: 'L1_Zzz_01', level: 1, month: 'Zzz', num: 1, title: 'Zork Fox', text: 'x', beats: [] },
  { key: 'L2_May_03', level: 2, month: 'May', num: 3, title: 'Quibble And The Clock', text: 'x', beats: [] },
] };
const PACK = (() => {
  const built = buildSentences('L1_Zzz_01', orig, { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(games), status: 'approved', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', approved_at: '2026-12-09T01:00:00.000Z', checks: [] };
})();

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
    objects, gets: [], lists: [],
    async get(key) { this.gets.push(key); const v = objects.get(key); return v == null ? null : { size: 1, async json() { return JSON.parse(v); }, async text() { return v; } }; },
    async list({ prefix = '' } = {}) { this.lists.push(prefix); return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    async put(key, value) { objects.set(key, value); },
    async delete(key) { objects.delete(key); },
  };
}

const KID1 = 'R2L-KIDAA-0001';
const KID2 = 'R2L-KIDBB-0002';
const KID3 = 'R2L-KIDCC-0003';
const W1 = '2026-12-07';
const W0 = '2026-11-30';
const Wm1 = '2026-11-23';
const W2 = '2026-12-14';
const at = (iso) => Date.parse(iso);
const WED = at('2026-12-09T03:00:00Z'); // Wed 9 Dec VN
const entry = (task_id, story_key, week_start, codes, extra = {}) => ({
  task_id, story_key, mode: 'retell', assigned_at: `${week_start}T03:00:00.000Z`, week_start, due_date: addDays(week_start, 6), codes, ...extra,
});

function world({ entries = [], students = [KID1, KID2, KID3], r2 = {} } = {}) {
  const bucket = fakeR2({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE), ...r2 });
  const kv = memoryKv({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: students }] },
    'osad_assign:class-a': { schema_version: 1, assignments: entries },
    [KID1]: { student_profile: { student_name: 'An' } },
    [KID2]: { student_profile: { student_name: 'Binh' } },
    [KID3]: { student_profile: { student_name: 'Chi' } },
  });
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket }, kv, bucket };
}
const stored = (kv) => JSON.parse(kv.values.get('osad_assign:class-a')).assignments;

async function getWeek(env, week, now = WED, id = 'class-a') {
  const res = await weekGet({ request: { url: `https://x.test/api/admin/classes/${id}/osad-week${week ? `?week=${week}` : ''}`, headers: new Headers() }, env, params: { id }, now });
  return { res, body: await res.json() };
}
async function postWeek(env, body, now = WED, id = 'class-a') {
  const res = await weekPost({ request: { json: async () => body }, env, params: { id }, now });
  return { res, body: await res.json() };
}
async function getBoard(env, week, now = WED, id = 'class-a') {
  const res = await boardGet({ request: { url: `https://x.test/api/admin/classes/${id}/osad-board${week ? `?week=${week}` : ''}`, headers: new Headers() }, env, params: { id }, now });
  return { res, body: await res.json() };
}

// ---- AC5: osad-week --------------------------------------------------------------

test('AC5: default week: next Monday on Friday..Sunday, otherwise this week\'s Monday', () => {
  assert.equal(defaultAssignWeek('2026-12-07'), W1, 'Monday');
  assert.equal(defaultAssignWeek('2026-12-10'), W1, 'Thursday');
  assert.equal(defaultAssignWeek('2026-12-11'), W2, 'Friday');
  assert.equal(defaultAssignWeek('2026-12-12'), W2, 'Saturday');
  assert.equal(defaultAssignWeek('2026-12-13'), W2, 'Sunday');
});

test('AC5: GET returns the class entries of the week (legacy ones included), default week by the VN clock, bad week 400', async () => {
  const legacy = { task_id: 'old', story_key: 'L1_Apr_02', mode: 'dub', assigned_at: '2026-12-09T20:00:00.000Z', due_date: '2026-12-09', codes: [KID1] }; // VN Thu 10 Dec -> week W1
  const { env } = world({ entries: [entry('a', 'L1_Apr_01', W1, [KID1]), legacy, entry('b', 'L1_Zzz_01', W0, [KID1])] });
  const wed = await getWeek(env);
  assert.deepEqual(wed.body, { ok: true, week_start: W1, due_date: '2026-12-13', stories: [{ task_id: 'a', story_key: 'L1_Apr_01', mode: 'retell' }, { task_id: 'old', story_key: 'L1_Apr_02', mode: 'dub' }] });
  assert.equal((await getWeek(env, null, at('2026-12-11T03:00:00Z'))).body.week_start, W2, 'Friday defaults to next Monday');
  assert.deepEqual((await getWeek(env, null, at('2026-12-11T03:00:00Z'))).body.stories, []);
  assert.deepEqual((await getWeek(env, W0)).body.stories.map((s) => s.task_id), ['b']);
  assert.equal((await getWeek(env, '2026-12-09')).body.week_start, W1, 'any date inside the week selects that week');
  assert.equal((await getWeek(env, 'soon')).res.status, 400);
  assert.equal((await getWeek(env, null, WED, 'nope')).res.status, 404);
});

test('AC5: POST validation: Monday, range, 1-2 distinct stories, catalogue, mode, class; every 400 is validation_failed + error_vi', async () => {
  const { env, kv } = world();
  const before = kv.values.get('osad_assign:class-a');
  const ok = [{ story_key: 'L1_Apr_01', mode: 'dub' }];
  const bad = async (body, label) => {
    const r = await postWeek(env, body);
    assert.equal(r.res.status, 400, label);
    assert.equal(r.body.error, 'validation_failed', label);
    assert.ok(r.body.error_vi && /[a-zà-ỹ]/i.test(r.body.error_vi), label);
    return r;
  };
  await bad({ week_start: '2026-12-09', stories: ok }, 'not a Monday');
  await bad({ week_start: 'x', stories: ok }, 'not a date');
  await bad({ week_start: undefined, stories: ok }, 'no week');
  await bad({ week_start: '2026-11-23', stories: ok }, 'this Monday - 14 days');
  await bad({ week_start: '2027-01-11', stories: ok }, 'this Monday + 35 days');
  await bad({ week_start: W1, stories: [] }, 'zero stories');
  await bad({ week_start: W1 }, 'no stories');
  await bad({ week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'dub' }, { story_key: 'L1_Apr_02', mode: 'dub' }, { story_key: 'L2_May_03', mode: 'dub' }] }, 'three stories');
  await bad({ week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'dub' }, { story_key: 'L1_Apr_01', mode: 'retell' }] }, 'duplicate');
  await bad({ week_start: W1, stories: [{ story_key: 'L1_Apr_09', mode: 'dub' }] }, 'not in the catalogue');
  await bad({ week_start: W1, stories: [{ story_key: '../x', mode: 'dub' }] }, 'bad key');
  await bad({ week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'film' }] }, 'bad mode');
  await bad({ week_start: W1, stories: [{ story_key: 'L1_Apr_01' }] }, 'no mode');
  await bad({ week_start: W1, stories: [null] }, 'null story');
  const noCat = { ...env, R2L_MEDIA: fakeR2() };
  assert.equal((await postWeek(noCat, { week_start: W1, stories: ok })).body.error, 'validation_failed');
  assert.equal((await postWeek(env, { week_start: W1, stories: ok }, WED, 'nope')).res.status, 404);
  assert.equal((await postWeek(env, { week_start: W1, stories: ok }, WED, 'nope')).body.error, 'class_not_found');
  const badJson = await weekPost({ request: { json: async () => { throw new Error('x'); } }, env, params: { id: 'class-a' }, now: WED });
  assert.equal(badJson.status, 400);
  assert.equal(kv.values.get('osad_assign:class-a'), before, 'a refused save writes nothing');
});

test('AC5: POST range edges: this Monday - 7 days and + 28 days are accepted', async () => {
  const { env } = world();
  for (const week_start of ['2026-11-30', '2026-12-07', '2027-01-04']) {
    const r = await postWeek(env, { week_start, stories: [{ story_key: 'L1_Apr_01', mode: 'dub' }] });
    assert.equal(r.res.status, 200, week_start);
  }
});

test('AC5: POST writes a new week: new task ids, assigned_at = now, codes = the class, week_start + due_date', async () => {
  const { env, kv } = world({ students: [KID1, KID2] });
  const r = await postWeek(env, { week_start: W2, stories: [{ story_key: 'L1_Apr_02', mode: 'dub' }, { story_key: 'L2_May_03', mode: 'retell' }] });
  assert.equal(r.res.status, 200);
  assert.equal(r.body.week_start, W2);
  assert.equal(r.body.due_date, '2026-12-20');
  assert.deepEqual(r.body.kept, []);
  assert.deepEqual(r.body.stories.map((s) => [s.story_key, s.mode]), [['L1_Apr_02', 'dub'], ['L2_May_03', 'retell']]);
  assert.ok(r.body.stories.every((s) => /^ov_[a-z0-9]{10}$/.test(s.task_id)));
  const rows = stored(kv);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.week_start, W2);
    assert.equal(row.due_date, '2026-12-20');
    assert.equal(row.assigned_at, new Date(WED).toISOString());
    assert.deepEqual(row.codes, [KID1, KID2]);
  }
  assert.deepEqual(rows.map((x) => x.story_key), ['L1_Apr_02', 'L2_May_03'], 'chosen order is the assigned order');
  // GET sees it
  assert.deepEqual((await getWeek(env, W2)).body.stories.map((s) => s.task_id), r.body.stories.map((s) => s.task_id));
});

test('AC5: upsert keeps task ids and assigned_at, updates the mode, and unions codes with the class', async () => {
  const { env, kv } = world({ students: [KID1, KID2, KID3], entries: [entry('keep', 'L1_Apr_01', W1, [KID1], { mode: 'retell', assigned_at: '2026-12-01T00:00:00.000Z' })] });
  const r = await postWeek(env, { week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'dub' }, { story_key: 'L1_Zzz_01', mode: 'dub' }] });
  assert.equal(r.res.status, 200);
  const rows = stored(kv);
  assert.equal(rows[0].task_id, 'keep');
  assert.equal(rows[0].assigned_at, '2026-12-01T00:00:00.000Z');
  assert.equal(rows[0].mode, 'dub');
  assert.deepEqual([...rows[0].codes].sort(), [KID1, KID2, KID3].sort());
  assert.notEqual(rows[1].task_id, 'keep');
  assert.equal(rows[1].assigned_at, new Date(WED).toISOString());
  // saving the same choice again changes no id
  const again = await postWeek(env, { week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'dub' }, { story_key: 'L1_Zzz_01', mode: 'dub' }] });
  assert.deepEqual(again.body.stories.map((s) => s.task_id), rows.map((x) => x.task_id));
  assert.equal(stored(kv).length, 2);
});

test('AC5: a kid who left the class keeps their code on a kept entry; other weeks and other classes\' entries are untouched', async () => {
  const other = entry('w0', 'L1_Zzz_01', W0, [KID1]);
  const legacy = { task_id: 'legacy', story_key: 'L1_Apr_02', mode: 'dub', assigned_at: '2026-11-25T03:00:00.000Z', codes: [KID2] };
  const { env, kv } = world({ entries: [entry('a', 'L1_Apr_01', W1, [KID1, 'R2L-LEFT-0009']), other, legacy] });
  await postWeek(env, { week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'retell' }] });
  const rows = stored(kv);
  assert.deepEqual(rows.find((x) => x.task_id === 'a').codes.sort(), [KID1, KID2, KID3, 'R2L-LEFT-0009'].sort());
  assert.deepEqual(rows.find((x) => x.task_id === 'w0'), { ...other, week_start: W0, due_date: '2026-12-06' });
  const l = rows.find((x) => x.task_id === 'legacy');
  assert.deepEqual([l.week_start, l.due_date], [Wm1, '2026-11-29'], 'a legacy entry only gains its derived week');
});

test('AC5: removing a story drops it, unless a kid already submitted its video: then it is kept and listed in `kept`', async () => {
  const { env, kv } = world({ entries: [entry('gone', 'L1_Apr_01', W1, [KID1, KID2]), entry('filmed', 'L1_Apr_02', W1, [KID1, KID2])] });
  const r1 = await loadOsadRecord(kv, KID2);
  await saveOsadRecord(kv, KID2, { ...r1, submissions: [{ id: 'sub_1', task_id: 'filmed', story_key: 'L1_Apr_02', submitted_at: '2026-12-08T00:00:00.000Z' }] });
  const r = await postWeek(env, { week_start: W1, stories: [{ story_key: 'L1_Zzz_01', mode: 'dub' }] });
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.body.kept, [{ task_id: 'filmed', story_key: 'L1_Apr_02', mode: 'retell' }]);
  const ids = stored(kv).map((x) => x.task_id);
  assert.ok(!ids.includes('gone'), 'no submission: removed');
  assert.ok(ids.includes('filmed'), 'a submission: kept');
  assert.equal(r.body.stories.length, 2);
  assert.ok(r.body.stories.some((s) => s.task_id === 'filmed'));
  // the kept entry still resolves for the kid and the video survives
  const rec = await loadOsadRecord(kv, KID2);
  assert.equal(rec.submissions.length, 1);
});

test('AC5: surface: a week saved by the admin is what the kid\'s week endpoint then shows (and next week stays hidden)', async () => {
  const { env } = world();
  await postWeek(env, { week_start: W1, stories: [{ story_key: 'L1_Apr_01', mode: 'dub' }, { story_key: 'L1_Apr_02', mode: 'retell' }] });
  await postWeek(env, { week_start: W2, stories: [{ story_key: 'L2_May_03', mode: 'dub' }] });
  const view = async (now) => (await (await kidWeek({ request: { url: `https://x.test/api/read2lead-homework-week?code=${KID1}`, headers: new Headers() }, env, now })).json());
  const wed = await view(WED);
  assert.deepEqual(wed.stories.map((s) => s.story_key), ['L1_Apr_01', 'L1_Apr_02']);
  assert.equal(wed.listens.goal, 20);
  const next = await view(at('2026-12-13T17:00:00Z'));
  assert.deepEqual(next.stories.map((s) => s.story_key), ['L2_May_03']);
  assert.deepEqual(next.owed.map((o) => o.story_key).sort(), ['L1_Apr_01', 'L1_Apr_02']);
  assert.equal(next.listens.goal, 10);
});

// ---- AC6: the board -------------------------------------------------------------------

async function playGame(env, code, task_id, game, stars, extra = {}, now = WED) {
  const res = await kidPlay({ request: { json: async () => ({ code, task_id, event: 'game', game, stars, ...extra }), headers: new Headers() }, env, now });
  assert.equal(res.status, 200);
  return res.json();
}
const quizText = (i) => games.quiz[i].q;

function boardWorld() {
  const { env, kv, bucket } = world({
    entries: [
      entry('zz', 'L1_Zzz_01', W1, [KID1, KID2, KID3]),
      entry('tea', 'L1_Apr_02', W1, [KID1, KID2]), // KID3 joined later: no cell
      entry('past', 'L1_Apr_01', W0, [KID1, KID2, KID3]),
      entry('past2', 'L2_May_03', Wm1, [KID1]),
    ],
    r2: {
      'osad/games/L1_Zzz_01/data.json': JSON.stringify(PACK), 'osad/games/L1_Zzz_01/a100.mp3': 'x',
      'osad/games/L1_Apr_02/draft.json': JSON.stringify({ ...PACK, status: 'draft' }),
    },
  });
  return { env, kv, bucket };
}

test('AC6: board shape: weeks, stories with game_ready (list), rows, states incl. locked, listens, owed ALL, summary', async () => {
  const { env, kv, bucket } = boardWorld();
  // KID1: pic 3 stars, boss 1 star twice (opens fix_mem), listens
  await playGame(env, KID1, 'zz', 'pic', 3);
  await playGame(env, KID1, 'zz', 'boss', 1, { wrong: ['quiz.0', 'quiz.1'] });
  await playGame(env, KID1, 'zz', 'boss', 1, { wrong: ['quiz.1'] });
  await playGame(env, KID1, 'zz', 'fix_mem', 2, { wrong: ['fix.1.0'] });
  await playGame(env, KID1, 'zz', 'say', 3, { tap: 2 });
  await playGame(env, KID2, 'zz', 'pic', 1, { wrong: ['quiz.1', 'fix.1.0'] });
  await kidPlay({ request: { json: async () => ({ code: KID1, task_id: 'zz', event: 'listen' }), headers: new Headers() }, env, now: WED });
  // KID2 filmed the zz video, KID1 filmed + got marked
  const submitFor = async (code, task_id) => {
    const form = { get: (k) => ({ code, task_id, video: new File([new Uint8Array(4)], 'v.mp4', { type: 'video/mp4' }) })[k] ?? null };
    return (await (await handleSubmit({ request: { headers: new Headers(), formData: async () => form }, env, now: WED })).json()).submission.id;
  };
  await submitFor(KID2, 'zz');
  const id1 = await submitFor(KID1, 'zz');
  const rec = await loadOsadRecord(kv, KID1);
  await saveOsadRecord(kv, KID1, { ...rec, submissions: rec.submissions.map((s) => (s.id === id1 ? { ...s, mark: { diamonds: 10, note: 'tốt', marked_at: '2026-12-09T05:00:00.000Z', paid: 10 } } : s)) });
  bucket.gets.length = 0;
  bucket.lists.length = 0;

  const { res, body } = await getBoard(env);
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.week_start, W1);
  assert.equal(body.due_date, '2026-12-13');
  assert.deepEqual(body.weeks, [W1, W0, Wm1]);
  assert.deepEqual(body.stories, [
    { task_id: 'zz', story_key: 'L1_Zzz_01', title: 'Zork Fox', mode: 'retell', game_ready: true },
    { task_id: 'tea', story_key: 'L1_Apr_02', title: 'The Purple Teapot', mode: 'retell', game_ready: false },
  ]);
  assert.ok(bucket.lists.includes('osad/games/L1_Apr_02/'), 'game_ready comes from list()');
  assert.ok(!bucket.gets.includes('osad/games/L1_Apr_02/draft.json'), 'a draft is never read');

  assert.deepEqual(body.rows.map((r) => [r.code, r.student_name]), [[KID1, 'An'], [KID2, 'Binh'], [KID3, 'Chi']]);
  const [r1, r2, r3] = body.rows;
  assert.deepEqual(r1.stories.zz.stations, {
    pic: { best: 3, plays: 1, state: 'passed' },
    boss: { best: 1, plays: 2, state: 'tried' },
    fix_mem: { best: 2, plays: 1, state: 'passed' },
    say: { best: 3, plays: 1, state: 'passed' },
  });
  assert.equal(r1.stories.zz.video.status, 'marked');
  assert.equal(r1.stories.zz.video.sub_id, id1);
  assert.equal(r1.stories.zz.video.mark.diamonds, 10);
  assert.ok(!('paid' in r1.stories.zz.video.mark));
  assert.equal(r1.stories.tea.video.status, 'todo');
  assert.deepEqual(r1.stories.tea.stations, { pic: { best: 0, plays: 0, state: 'open' }, boss: { best: 0, plays: 0, state: 'locked' }, fix_mem: { best: 0, plays: 0, state: 'locked' }, say: { best: 0, plays: 0, state: 'locked' } });
  assert.equal(r1.listens, 1);
  assert.deepEqual(r2.stories.zz.stations.boss.state, 'locked');
  assert.equal(r2.stories.zz.video.status, 'submitted');
  assert.deepEqual(Object.keys(r3.stories), ['zz'], 'a kid not in tea\'s codes has no cell for it');
  assert.deepEqual(r1.owed.map((o) => o.task_id), ['past', 'past2'], 'ALL owed (not capped at 2), newest first');
  assert.deepEqual(Object.keys(r1.owed[0]).sort(), ['story_key', 'task_id', 'title', 'week_start']);
  assert.deepEqual(r2.owed.map((o) => o.task_id), ['past']);
  assert.equal(r2.listens, 0);
  assert.deepEqual(body.summary, { students: 3, passed_all: 0, submitted: 0, unmarked: 1 });
});

test('AC6: missed: counts kids per item, `of` = kids who played the story, text/answer from the approved data only, top 6', async () => {
  const { env } = boardWorld();
  await playGame(env, KID1, 'zz', 'boss', 1, { wrong: ['quiz.0', 'quiz.1', 'fix.1.0'] });
  await playGame(env, KID2, 'zz', 'pic', 1, { wrong: ['quiz.1', 'fix.1.0'] });
  await playGame(env, KID3, 'zz', 'rain', 2, { wrong: ['quiz.1'] });
  await playGame(env, KID1, 'tea', 'pic', 1, { wrong: ['quiz.5'] }); // no approved data for tea: no missed row
  const { body } = await getBoard(env);
  const f = games.fix[1][0];
  const sentence = PACK.sentences[f.s].text;
  assert.deepEqual(body.missed, [
    { task_id: 'zz', story_key: 'L1_Zzz_01', item: 'quiz.1', text: quizText(1), answer: games.quiz[1].a[0], kids: 3, of: 3 },
    { task_id: 'zz', story_key: 'L1_Zzz_01', item: 'fix.1.0', text: `“${f.fake}” → “${f.word}”`, answer: sentence, kids: 2, of: 3 },
    { task_id: 'zz', story_key: 'L1_Zzz_01', item: 'quiz.0', text: quizText(0), answer: games.quiz[0].a[0], kids: 1, of: 3 },
  ]);
});

test('AC6: missed is capped at the 6 most-missed rows; an item that no longer exists in the pack is skipped', async () => {
  const { env, kv } = boardWorld();
  for (const [code, items] of [[KID1, ['quiz.0', 'quiz.1', 'quiz.2', 'quiz.3', 'quiz.4', 'quiz.5', 'quiz.6', 'quiz.99']], [KID2, ['quiz.6', 'quiz.5']]]) {
    const rec = await loadOsadRecord(kv, code);
    await saveOsadRecord(kv, code, { ...rec, games: { L1_Zzz_01: { pic: { best: 1, plays: 1, paid: 0 } } }, missed: { L1_Zzz_01: items } });
  }
  const { body } = await getBoard(env);
  assert.equal(body.missed.length, 6);
  assert.deepEqual(body.missed.slice(0, 2).map((m) => [m.item, m.kids]), [['quiz.5', 2], ['quiz.6', 2]], 'most kids first');
  assert.ok(!body.missed.some((m) => m.item === 'quiz.99'));
});

test('AC6: summary: passed_all needs pic+boss+fix_mem passed for every story; submitted = every video of the week; unmarked = submitted not marked', async () => {
  const { env, kv } = world({ entries: [entry('x1', 'L1_Apr_01', W1, [KID1, KID2, KID3]), entry('x2', 'L1_Apr_02', W1, [KID1, KID2, KID3])] });
  const passed = { pic: { best: 2, plays: 1, paid: 10 }, boss: { best: 3, plays: 1, paid: 15 }, fix_mem: { best: 2, plays: 1, paid: 10 } };
  const sub = (task_id, extra = {}) => ({ id: `sub_${task_id}`, task_id, story_key: 'L1_Apr_01', submitted_at: '2026-12-08T00:00:00.000Z', ...extra });
  const save = async (code, g, submissions) => { const rec = await loadOsadRecord(kv, code); await saveOsadRecord(kv, code, { ...rec, games: g, submissions }); };
  await save(KID1, { L1_Apr_01: passed, L1_Apr_02: passed }, [sub('x1'), sub('x2', { mark: { diamonds: 5, note: '', marked_at: '2026-12-09T00:00:00.000Z', paid: 5 } })]);
  await save(KID2, { L1_Apr_01: passed }, [sub('x1')]);
  const { body } = await getBoard(env);
  assert.deepEqual(body.summary, { students: 3, passed_all: 1, submitted: 1, unmarked: 2 });
});

test('AC6: passed_all is pinned: a kid who passed pic but NOT boss/fix_mem does not count', async () => {
  const { env, kv } = world({ entries: [entry('x1', 'L1_Apr_01', W1, [KID1, KID2, KID3])] });
  const passed = { pic: { best: 2, plays: 1, paid: 10 }, boss: { best: 3, plays: 1, paid: 15 }, fix_mem: { best: 2, plays: 1, paid: 10 } };
  const save = async (code, g) => { const rec = await loadOsadRecord(kv, code); await saveOsadRecord(kv, code, { ...rec, games: g }); };
  await save(KID1, { L1_Apr_01: passed });                                             // all three passed: counts
  await save(KID2, { L1_Apr_01: { pic: passed.pic } });                                // pic only: must NOT count
  await save(KID3, { L1_Apr_01: { pic: passed.pic, boss: { best: 1, plays: 1, paid: 0 } } });   // pic passed, boss only tried: must NOT count
  const { body } = await getBoard(env);
  assert.equal(body.summary.students, 3);
  assert.equal(body.summary.passed_all, 1);
});

test('AC6: a past week clamps to its due date (states and listens of THAT week); the future week works too; default is the current week', async () => {
  const { env, kv } = boardWorld();
  const rec = await loadOsadRecord(kv, KID1);
  await saveOsadRecord(kv, KID1, {
    ...rec,
    games: { L1_Apr_01: { pic: { best: 2, plays: 1, paid: 0 }, boss: { best: 0, plays: 0, paid: 0 } } },
    listens: { [W0]: { L1_Apr_01: 4 }, [W1]: { L1_Zzz_01: 9 } },
  });
  const past = (await getBoard(env, W0)).body;
  assert.equal(past.week_start, W0);
  assert.equal(past.due_date, '2026-12-06');
  assert.deepEqual(past.stories.map((s) => s.task_id), ['past']);
  assert.equal(past.rows[0].stories.past.stations.pic.state, 'passed');
  assert.equal(past.rows[0].stories.past.stations.boss.state, 'open');
  assert.equal(past.rows[0].listens, 4, 'the past week\'s own listens, not this week\'s');
  assert.deepEqual(past.rows[0].owed.map((o) => o.task_id), ['past', 'past2'], 'owed is as of today');
  assert.deepEqual(past.weeks, [W1, W0, Wm1]);
  const future = (await getBoard(env, W2)).body;
  assert.equal(future.week_start, W2);
  assert.deepEqual(future.stories, []);
  assert.deepEqual(future.weeks, [W2, W1, W0, Wm1].slice(1), 'only weeks with entries + the current week');
  assert.equal((await getBoard(env)).body.week_start, W1);
  assert.equal((await getBoard(env, 'x')).res.status, 400);
  assert.equal((await getBoard(env, null, WED, 'nope')).res.status, 404);
});

test('AC6: weeks lists at most 12, newest first, always including the current week', async () => {
  const entries = Array.from({ length: 15 }, (_, i) => entry(`e${i}`, 'L1_Apr_01', addDays('2026-08-31', 7 * i), [KID1]));
  const { env } = world({ entries });
  const { body } = await getBoard(env, null, at('2027-03-01T03:00:00Z'));
  assert.equal(body.weeks.length, 12);
  assert.equal(body.weeks[0], weekStartOf('2027-03-01'), 'the current week with no entries');
  assert.deepEqual(body.weeks, [...body.weeks].sort().reverse());
});

test('AC6: a class with no kids or no week entries gives an empty, valid board', async () => {
  const { env } = world({ students: [] });
  const { res, body } = await getBoard(env);
  assert.equal(res.status, 200);
  assert.deepEqual([body.stories, body.rows, body.missed, body.summary], [[], [], [], { students: 0, passed_all: 0, submitted: 0, unmarked: 0 }]);
  assert.deepEqual(body.weeks, [W1]);
});

// ---- the routes, through the real account gateway ----------------------------------------

test('routes: all 7 new routes are registered (week, pack, asset, board media-read; play, osad-week transactional)', () => {
  const find = (p) => ACCOUNT_ROUTES.find((r) => r.pattern === p);
  for (const [pattern, methods] of [
    ['/api/read2lead-homework-week', ['GET']], ['/api/read2lead-homework-pack', ['GET']], ['/api/read2lead-homework-asset', ['GET']],
    ['/api/read2lead-homework-play', ['POST']], ['/api/admin/classes/[id]/osad-week', ['GET', 'POST']], ['/api/admin/classes/[id]/osad-board', ['GET']],
  ]) {
    const r = find(pattern);
    assert.ok(r, pattern);
    assert.equal(r.state, 'transactional', pattern);
    assert.deepEqual([...r.methods], methods, pattern);
    for (const m of methods) assert.equal(typeof r.handlers[`onRequest${m[0]}${m.slice(1).toLowerCase()}`], 'function', `${pattern} ${m}`);
  }
});

test('gateway: assign a week as the admin, the kid plays and is paid, the board shows it (real account host, Basic Auth, R2 read-only)', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const transaction = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const objects = new Map([[OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)], ['osad/games/L1_Zzz_01/data.json', JSON.stringify(PACK)], ['osad/games/L1_Zzz_01/a100.mp3', new Uint8Array(32)]]);
  const bucket = {
    async get(key) { const v = objects.get(key); if (v == null) return null; const bytes = typeof v === 'string' ? new TextEncoder().encode(v) : v; return { size: bytes.length, body: bytes, httpEtag: '"e"', writeHttpMetadata() {}, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } }; },
    async list({ prefix = '' } = {}) { return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    async put() { throw new Error('a media-read route must not reach put'); },
  };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { ADMIN_PASSWORD: 'pw', R2L_MEDIA: bucket } });
  const auth = { Authorization: 'Basic ' + btoa('x:pw') };
  await service(new Request('https://x.test/api/read2lead-osad-video?code=NONE&story=L1_Apr_01')); // creates the tables
  const put = (key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', key, JSON.stringify(value));
  put('admin:classes:v1', { classes: [{ id: 'class-a', name: 'A', student_codes: [KID1] }] });
  put(KID1, { student_profile: { student_name: 'An', level: 'L1' }, progress: { current_level: 'L1' } });

  const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const monday = weekStartOf(today);
  const assigned = await service(new Request('https://x.test/api/admin/classes/class-a/osad-week', { method: 'POST', headers: auth, body: JSON.stringify({ week_start: monday, stories: [{ story_key: 'L1_Zzz_01', mode: 'dub' }] }) }));
  assert.equal(assigned.status, 200);
  const { stories } = await assigned.json();
  assert.equal((await service(new Request('https://x.test/api/admin/classes/class-a/osad-week', { method: 'POST', body: '{}' }))).status, 401, 'Basic Auth gates admin');

  const week = await (await service(new Request(`https://x.test/api/read2lead-homework-week?code=${KID1}`))).json();
  assert.deepEqual(week.stories.map((s) => [s.task_id, s.pack]), [[stories[0].task_id, { ready: true, audio: true }]]);
  const pack = await service(new Request(`https://x.test/api/read2lead-homework-pack?code=${KID1}&task=${stories[0].task_id}`));
  assert.equal(pack.status, 200);
  const asset = await service(new Request(`https://x.test/api/read2lead-homework-asset?code=${KID1}&task=${stories[0].task_id}&name=a100.mp3`));
  assert.equal(asset.status, 200);
  assert.equal(asset.headers.get('Content-Type'), 'audio/mpeg');
  const played = await (await service(new Request('https://x.test/api/read2lead-homework-play', { method: 'POST', body: JSON.stringify({ code: KID1, task_id: stories[0].task_id, event: 'game', game: 'pic', stars: 3, wrong: ['quiz.2'] }) }))).json();
  assert.equal(played.diamonds_awarded, 15);
  assert.equal(played.diamonds, 15);
  const board = await (await service(new Request('https://x.test/api/admin/classes/class-a/osad-board', { headers: auth }))).json();
  assert.equal(board.rows[0].stories[stories[0].task_id].stations.pic.state, 'passed');
  assert.equal(board.rows[0].stories[stories[0].task_id].stations.boss.state, 'open');
  assert.deepEqual(board.missed.map((m) => [m.item, m.kids, m.of]), [['quiz.2', 1, 1]]);
});
