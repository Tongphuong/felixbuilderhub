// R2L-OSAD-HOMEWORK-PATH lane S: the week model, Bài nợ, the kid pack and assets, and the surfaces (progress, log).
// SYNTHETIC fixtures only: the repo is public, every title/sentence is invented (tests/fixtures/osad-games/*).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  OSAD_CATALOGUE_KEY,
  addDays,
  homeworkLogFor,
  homeworkWeekFor,
  kidAssignments,
  loadOsadRecord,
  saveOsadRecord,
  stationStates,
  weekStartOf,
} from '../functions/lib/read2lead/osad-homework.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';
import { onRequestGet as weekGet } from '../functions/api/read2lead-homework-week.js';
import { onRequestGet as packGet } from '../functions/api/read2lead-homework-pack.js';
import { onRequestGet as assetGet } from '../functions/api/read2lead-homework-asset.js';
import { onRequestGet as streamVideo } from '../functions/api/read2lead-osad-video.js';
import { onRequestGet as logGet } from '../functions/api/read2lead-homework-log.js';
import { onRequestGet as progressGet } from '../functions/api/read2lead-progress.js';
import { onRequestPost as grade } from '../functions/api/admin/classes/[id]/osad-grade.js';
import { handleSubmit } from '../functions/api/read2lead-homework-submit.js';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const games = JSON.parse(fx('games.json'));
const orig = JSON.parse(fx('orig.json'));
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---- fixtures ---------------------------------------------------------------

const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'x', beats: [] },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'x', beats: [] },
  { key: 'L1_Apr_03', level: 1, month: 'Apr', num: 3, title: 'Mip And The Drum', text: 'x', beats: [] },
  { key: 'L1_Zzz_01', level: 1, month: 'Zzz', num: 1, title: 'Zork Fox', text: 'x', beats: [] },
  { key: 'L2_May_03', level: 2, month: 'May', num: 3, title: 'Quibble And The Clock', text: 'x', beats: [] },
] };

function pack(status = 'approved') {
  const built = buildSentences('L1_Zzz_01', orig, { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(games), status, source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', checks: [] };
}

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
  const bucket = {
    objects, gets: [], lists: [],
    async get(key, options) {
      bucket.gets.push(key);
      const data = objects.get(key);
      if (data == null) return null;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      const object = { size: bytes.length, httpEtag: '"e"', writeHttpMetadata() {}, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } };
      const rangeHeader = options?.range?.get ? options.range.get('range') : null;
      if (rangeHeader) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
        return { ...object, range: { offset: start, length: end - start + 1 }, body: bytes.slice(start, end + 1) };
      }
      return { ...object, body: bytes };
    },
    async list({ prefix = '' } = {}) {
      bucket.lists.push(prefix);
      return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false };
    },
    async put(key, value) { objects.set(key, value); },
    async delete(key) { objects.delete(key); },
  };
  return bucket;
}

const KID = 'R2L-KIDAA-0001';
const KID2 = 'R2L-KIDBB-0002';
const OTHER = 'R2L-OTHER-0003';
const LONER = 'R2L-NOCLS-0004';

const W1 = '2026-12-07'; // Monday; Sunday 2026-12-13
const W0 = '2026-11-30';
const Wm1 = '2026-11-23';
const W2 = '2026-12-14';
const at = (iso) => Date.parse(iso);
const WED = at('2026-12-09T03:00:00Z'); // Wed 9 Dec VN, inside W1
const SUN_2359 = at('2026-12-13T16:59:00Z'); // Sun 23:59 VN
const MON_0000 = at('2026-12-13T17:00:00Z'); // Mon 00:00 VN = 14 Dec

const entry = (task_id, story_key, week_start, codes, extra = {}) => ({
  task_id, story_key, mode: 'retell', assigned_at: `${week_start}T03:00:00.000Z`, week_start, due_date: addDays(week_start, 6), codes, ...extra,
});

function world({ entries = [], r2Extra = {}, noClass = false } = {}) {
  const bucket = fakeR2({
    [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE),
    'osad/stories/L1_Apr_01.mp4': 'A'.repeat(100),
    'osad/stories/L1_Apr_02.mp4': 'B'.repeat(100),
    'osad/stories/L1_Apr_03.mp4': 'C'.repeat(100),
    ...r2Extra,
  });
  const kv = memoryKv({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: noClass ? [OTHER] : [KID, KID2, OTHER] }] },
    'osad_assign:class-a': { schema_version: 1, assignments: entries },
    [KID]: { student_profile: { student_name: 'Kid A' } },
    [KID2]: { student_profile: { student_name: 'Kid B' } },
    [OTHER]: { student_profile: { student_name: 'Other' } },
    [LONER]: { student_profile: { student_name: 'Loner' } },
  });
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket }, kv, bucket };
}

const req = (path, headers = {}) => ({ url: `https://x.test${path}`, headers: new Headers(headers) });
const call = async (handler, env, path, now = WED, headers) => {
  const res = await handler({ request: req(path, headers), env, now });
  const type = res.headers.get('Content-Type') || '';
  return { res, body: type.includes('json') ? await res.json() : null };
};

const catalogueMap = { stories: new Map(CATALOGUE.stories.map((s) => [s.key, s])) };

// ---- AC1: the week model (pure) -------------------------------------------------

test('AC1: week_start helpers: the Monday on or before a VN date', () => {
  assert.equal(weekStartOf('2026-12-07'), '2026-12-07');
  assert.equal(weekStartOf('2026-12-13'), '2026-12-07');
  assert.equal(weekStartOf('2026-12-14'), '2026-12-14');
  assert.equal(weekStartOf('2026-12-09'), '2026-12-07');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('AC1: Sunday 23:59 VN is still open; Monday 00:00 VN is the next week', () => {
  const assignments = [entry('t1', 'L1_Apr_01', W1, [KID]), entry('t2', 'L1_Apr_02', W2, [KID])];
  const view = (ms) => homeworkWeekFor({ assignments, record: { submissions: [] }, code: KID, catalogue: catalogueMap, today: new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10) });
  const sun = view(SUN_2359);
  assert.equal(sun.week_start, W1);
  assert.equal(sun.due_date, '2026-12-13');
  assert.deepEqual(sun.stories.map((s) => [s.task_id, s.open]), [['t1', true]]);
  assert.equal(sun.owed_total, 0);
  const mon = view(MON_0000);
  assert.equal(mon.week_start, W2);
  assert.deepEqual(mon.stories.map((s) => [s.task_id, s.open]), [['t2', true]]);
  assert.deepEqual(mon.owed.map((o) => o.task_id), ['t1'], 'last week unsubmitted -> Bài nợ');
});

test('AC1: two stories in a week in assigned order; goal = 10 x stories; next week stays hidden until Monday', () => {
  const assignments = [
    entry('a', 'L1_Apr_01', W1, [KID]), entry('b', 'L1_Apr_02', W1, [KID]),
    entry('later', 'L1_Apr_03', W2, [KID]),
  ];
  const v = homeworkWeekFor({ assignments, record: {}, code: KID, catalogue: catalogueMap, today: '2026-12-09' });
  assert.deepEqual(v.stories.map((s) => s.task_id), ['a', 'b']);
  assert.deepEqual(v.listens, { count: 0, goal: 20 });
  assert.ok(!JSON.stringify(v).includes('later'), 'next week is not there at all');
  const one = homeworkWeekFor({ assignments: [entry('c', 'L2_May_03', W1, [KID])], record: {}, code: KID, catalogue: catalogueMap, today: '2026-12-09' });
  assert.equal(one.listens.goal, 10);
  const none = homeworkWeekFor({ assignments, record: {}, code: KID, catalogue: catalogueMap, today: '2026-12-01' });
  assert.deepEqual(none.stories, []);
  assert.equal(none.listens.goal, 0);
});

test('AC1: legacy entries (no week_start) take the VN Monday of assigned_at, due +6, and ignore an old due_date', () => {
  // 2026-12-09T20:00Z = Thu 10 Dec 03:00 VN -> week of 7 Dec. A Sunday-evening UTC stamp already belongs to the next VN day.
  const legacy = { task_id: 'old', story_key: 'L1_Apr_01', mode: 'dub', assigned_at: '2026-12-09T20:00:00.000Z', due_date: '2026-12-09', codes: [KID] };
  const edge = { task_id: 'edge', story_key: 'L1_Apr_02', mode: 'dub', assigned_at: '2026-12-06T18:00:00.000Z', codes: [KID] }; // Mon 7 Dec 01:00 VN
  const [first, second] = kidAssignments([legacy, edge], KID);
  assert.deepEqual([first.task_id, first.week_start, first.due_date], ['old', '2026-12-07', '2026-12-13']);
  assert.deepEqual([second.task_id, second.week_start, second.due_date], ['edge', '2026-12-07', '2026-12-13']);
  assert.deepEqual(kidAssignments([{ ...legacy, assigned_at: 'not a date' }], KID), [], 'no usable week -> dropped');
});

test('AC1: kidAssignments: only my entries, newest week first, ties keep stored order; a kid not in codes sees nothing', () => {
  const assignments = [
    entry('x1', 'L1_Apr_01', W0, [KID]), entry('x2', 'L1_Apr_02', W1, [KID]), entry('x3', 'L1_Apr_03', W1, [KID]),
    entry('mine-not', 'L1_Apr_01', W1, [OTHER]),
  ];
  assert.deepEqual(kidAssignments(assignments, KID.toLowerCase()).map((a) => a.task_id), ['x2', 'x3', 'x1']);
  assert.deepEqual(kidAssignments(assignments, KID2), []);
  const view = homeworkWeekFor({ assignments, record: {}, code: KID2, catalogue: catalogueMap, today: '2026-12-09' });
  assert.deepEqual([view.stories, view.owed, view.owed_total], [[], [], 0]);
});

test('AC1: the station state rule: pic never locked; n+1 locked unless n has best >= 2 or plays >= 2', () => {
  const states = (g) => Object.fromEntries(Object.entries(stationStates(g)).map(([k, v]) => [k, v.state]));
  assert.deepEqual(states({}), { pic: 'open', boss: 'locked', fix_mem: 'locked', say: 'locked' });
  assert.deepEqual(states({ pic: { best: 1, plays: 1 } }), { pic: 'tried', boss: 'locked', fix_mem: 'locked', say: 'locked' });
  assert.deepEqual(states({ pic: { best: 1, plays: 2 } }), { pic: 'tried', boss: 'open', fix_mem: 'locked', say: 'locked' }, '2 tries open the next');
  assert.deepEqual(states({ pic: { best: 2, plays: 1 }, boss: { best: 3, plays: 1 }, fix_mem: { best: 0, plays: 1 } }), { pic: 'passed', boss: 'passed', fix_mem: 'tried', say: 'locked' });
  assert.deepEqual(states({ pic: { best: 2, plays: 1 }, boss: { best: 0, plays: 0 }, fix_mem: { best: 2, plays: 3 } }), { pic: 'passed', boss: 'open', fix_mem: 'locked', say: 'open' }, 'the literal rule: only the direct predecessor counts (fix_mem plays >= 2 opens say even while fix_mem is locked)');
});

test('AC1: StoryView carries stations, bonus, video and done (stations passed + video)', async () => {
  const { env } = world();
  const record = await loadOsadRecord(env.READ2LEAD_CODES, KID);
  record.games = { L1_Apr_01: { pic: { best: 3, plays: 1, paid: 15 }, boss: { best: 2, plays: 2, paid: 10 }, rain: { best: 2, plays: 1 } } };
  record.submissions = [{ id: 'sub_1', task_id: 'a', story_key: 'L1_Apr_01', submitted_at: '2026-12-08T00:00:00.000Z', mark: { diamonds: 5, note: 'tốt', marked_at: '2026-12-09T00:00:00.000Z', paid: 5 } }];
  const v = homeworkWeekFor({ assignments: [entry('a', 'L1_Apr_01', W1, [KID])], record, code: KID, catalogue: catalogueMap, today: '2026-12-09' });
  const s = v.stories[0];
  assert.equal(s.title, 'Zorp Visits The Moon');
  assert.deepEqual(s.stations.pic, { best: 3, plays: 1, paid: 15, state: 'passed' });
  assert.equal(s.stations.say.state, 'locked');
  assert.deepEqual(s.bonus, { rain: { best: 2 }, train: { best: 0 }, ghost: { best: 0 }, order: { best: 0 }, boss_hard: { best: 0 } });
  assert.deepEqual(s.video.mark, { diamonds: 5, note: 'tốt', marked_at: '2026-12-09T00:00:00.000Z' });
  assert.equal(s.video.status, 'marked');
  assert.equal(s.done, 3);
  assert.deepEqual(v.latest_mark, { sub_id: 'sub_1', task_id: 'a', title: 'Zorp Visits The Moon', diamonds: 5, note: 'tốt', marked_at: '2026-12-09T00:00:00.000Z' });
  const old = homeworkWeekFor({ assignments: [entry('a', 'L1_Apr_01', W1, [KID])], record, code: KID, catalogue: catalogueMap, today: '2026-12-24' });
  assert.equal(old.latest_mark, undefined, 'a mark older than 14 days is not "latest"');
});

// ---- AC2: Bài nợ ---------------------------------------------------------------

test('AC2: owed = ended and unsubmitted; the kid gets 2 newest, owed_total counts all; a submitted one is not owed', () => {
  const assignments = [
    entry('o4', 'L1_Apr_01', '2026-11-02', [KID]), entry('o3', 'L1_Apr_02', '2026-11-09', [KID]),
    entry('o2', 'L1_Apr_03', Wm1, [KID]), entry('o1', 'L2_May_03', W0, [KID]),
    entry('cur', 'L1_Apr_01', W1, [KID]),
  ];
  const record = { submissions: [{ id: 's', task_id: 'o3', submitted_at: '2026-11-10T00:00:00.000Z' }] };
  const v = homeworkWeekFor({ assignments, record, code: KID, catalogue: catalogueMap, today: '2026-12-09' });
  assert.deepEqual(v.owed.map((o) => o.task_id), ['o1', 'o2']);
  assert.equal(v.owed_total, 3);
  assert.deepEqual(Object.keys(v.owed[0]).sort(), ['mode', 'story_key', 'task_id', 'title', 'week_start']);
  assert.equal(v.owed[0].title, 'Quibble And The Clock');
  assert.deepEqual(v.stories.map((s) => s.task_id), ['cur']);
});

test('AC2: submit and the story video are accepted for owed (even hidden) and past tasks, refused 403 for a task that is not the kid\'s', async () => {
  const { env } = world({ entries: [
    entry('o3', 'L1_Apr_01', '2026-11-02', [KID]), entry('o2', 'L1_Apr_02', Wm1, [KID]), entry('o1', 'L1_Apr_03', W0, [KID]),
    entry('cur', 'L1_Apr_01', W1, [KID]), entry('theirs', 'L2_May_03', W1, [OTHER]),
  ] });
  const send = async (fields) => {
    const form = { get: (k) => fields[k] ?? null };
    const res = await handleSubmit({ request: { headers: new Headers(), formData: async () => form }, env, now: WED });
    return { res, body: await res.json() };
  };
  const video = () => new File([new Uint8Array(10)], 'v.mp4', { type: 'video/mp4' });
  for (const task_id of ['o3', 'o2', 'o1', 'cur']) {
    const r = await send({ code: KID, task_id, video: video() });
    assert.equal(r.res.status, 201, task_id);
    assert.equal(r.body.diamonds_awarded, 0, 'submit never pays');
  }
  const refused = await send({ code: KID, task_id: 'theirs', video: video() });
  assert.equal(refused.res.status, 403);
  assert.equal(refused.body.error, 'task_not_assigned');
  const record = await loadOsadRecord(env.READ2LEAD_CODES, KID);
  assert.deepEqual(record.submissions.map((s) => s.task_id).sort(), ['cur', 'o1', 'o2', 'o3']);
  // the owed list shrinks as they are filmed
  const v = homeworkWeekFor({ assignments: [entry('o1', 'L1_Apr_03', W0, [KID])], record, code: KID, catalogue: catalogueMap, today: '2026-12-09' });
  assert.equal(v.owed_total, 0);

  const streamFor = (code, story) => streamVideo({ request: req(`/api/read2lead-osad-video?code=${code}&story=${story}`), env });
  assert.equal((await streamFor(KID, 'L1_Apr_03')).status, 200, 'an owed story (past week) streams');
  assert.equal((await streamFor(KID, 'L2_May_03')).status, 403, 'only the other kid has it');
  assert.equal((await streamFor(KID2, 'L1_Apr_01')).status, 403, 'a kid not in codes');
});

test('AC2: submitting a story that is not in the history but sits in the general homework record is refused', async () => {
  const { env, kv } = world({ entries: [entry('cur', 'L1_Apr_01', W1, [KID])] });
  kv.values.set(KID, JSON.stringify({ student_profile: {}, homework: { tasks: [{ id: 'ov_stale001', type: 'osad_video', story_key: 'L1_Apr_02', mode: 'dub' }] } }));
  const form = { get: (k) => ({ code: KID, task_id: 'ov_stale001', video: new File([new Uint8Array(4)], 'v.mp4', { type: 'video/mp4' }) })[k] ?? null };
  const res = await handleSubmit({ request: { headers: new Headers(), formData: async () => form }, env, now: WED });
  assert.equal(res.status, 403);
});

// ---- AC4: week endpoint, kid pack and assets --------------------------------------

test('AC4: week endpoint: pack {ready, audio} per story via ONE list() each and never a get() of a pack file', async () => {
  const { env, bucket } = world({
    entries: [entry('a', 'L1_Zzz_01', W1, [KID]), entry('b', 'L1_Apr_02', W1, [KID]), entry('o', 'L1_Apr_03', W0, [KID])],
    r2Extra: {
      'osad/games/L1_Zzz_01/data.json': JSON.stringify(pack()), 'osad/games/L1_Zzz_01/a100.mp3': 'x',
      'osad/games/L1_Apr_02/draft.json': JSON.stringify(pack('draft')), 'osad/games/L1_Apr_02/a100.mp3': 'x',
    },
  });
  const { res, body } = await call(weekGet, env, `/api/read2lead-homework-week?code=${KID}`);
  assert.equal(res.status, 200);
  assert.deepEqual(body.stories.map((s) => [s.task_id, s.pack]), [['a', { ready: true, audio: true }], ['b', { ready: false, audio: true }]]);
  assert.deepEqual(body.owed.map((o) => [o.task_id, o.pack]), [['o', { ready: false, audio: false }]]);
  assert.equal(body.week_start, W1);
  assert.deepEqual(bucket.lists.sort(), ['osad/games/L1_Apr_02/', 'osad/games/L1_Apr_03/', 'osad/games/L1_Zzz_01/']);
  assert.ok(!bucket.gets.some((k) => k.startsWith('osad/games/')), 'existence is never a get()');
  assert.equal(body.focus, undefined);
});

test('AC4: week endpoint: task= returns a focus for ANY of the kid\'s assignments (past weeks too); an unknown task is 403', async () => {
  const { env } = world({ entries: [entry('cur', 'L1_Apr_01', W1, [KID]), entry('past', 'L1_Zzz_01', Wm1, [KID]), entry('theirs', 'L1_Apr_02', W1, [OTHER])],
    r2Extra: { 'osad/games/L1_Zzz_01/data.json': JSON.stringify(pack()) } });
  const past = await call(weekGet, env, `/api/read2lead-homework-week?code=${KID}&task=past`);
  assert.equal(past.body.focus.task_id, 'past');
  assert.equal(past.body.focus.open, false);
  assert.deepEqual(past.body.focus.pack, { ready: true, audio: false });
  assert.ok(past.body.focus.stations && past.body.focus.video);
  const bad = await call(weekGet, env, `/api/read2lead-homework-week?code=${KID}&task=theirs`);
  assert.equal(bad.res.status, 403);
  assert.equal(bad.body.error, 'task_not_assigned');
  assert.equal((await call(weekGet, env, `/api/read2lead-homework-week?code=${KID}&task=nope`)).res.status, 403);
  assert.equal((await call(weekGet, env, '/api/read2lead-homework-week?code=')).res.status, 400);
  assert.equal((await call(weekGet, env, '/api/read2lead-homework-week?code=R2L-NOPE-9999')).res.status, 404);
});

test('AC4: week endpoint: a kid with no class gets an empty week, never an error', async () => {
  const { env } = world();
  const { res, body } = await call(weekGet, env, `/api/read2lead-homework-week?code=${LONER}`);
  assert.equal(res.status, 200);
  assert.deepEqual([body.stories, body.owed, body.owed_total, body.week_start], [[], [], 0, W1]);
});

test('AC4: pack endpoint serves data.json ONLY: a draft-only pack is 404 game_not_ready and draft.json is never read', async () => {
  const { env, bucket } = world({
    entries: [entry('a', 'L1_Zzz_01', W1, [KID]), entry('b', 'L1_Apr_02', W1, [KID])],
    r2Extra: { 'osad/games/L1_Zzz_01/data.json': JSON.stringify(pack()), 'osad/games/L1_Zzz_01/draft.json': JSON.stringify({ ...pack('draft'), sentences: [{ s: 0, e: 1, si: 0, text: 'DRAFT ONLY WORDS' }, { s: 1, e: 2, si: 1, text: 'more' }] }),
      'osad/games/L1_Apr_02/draft.json': JSON.stringify(pack('draft')) },
  });
  const ok = await call(packGet, env, `/api/read2lead-homework-pack?code=${KID}&task=a`);
  assert.equal(ok.res.status, 200);
  assert.equal(ok.body.story_key, 'L1_Zzz_01');
  assert.equal(ok.body.title, 'Zork Fox');
  assert.deepEqual(Object.keys(ok.body).sort(), ['extra', 'ok', 'sentences', 'story_key', 'title']);
  assert.deepEqual(Object.keys(ok.body.extra).sort(), ['fix', 'quiz']);
  assert.ok(!JSON.stringify(ok.body).includes('DRAFT ONLY'));
  assert.ok(ok.body.extra.quiz.length >= 8);
  const draftOnly = await call(packGet, env, `/api/read2lead-homework-pack?code=${KID}&task=b`);
  assert.equal(draftOnly.res.status, 404);
  assert.equal(draftOnly.body.error, 'game_not_ready');
  assert.match(draftOnly.body.message, /Thầy Felix đang chuẩn bị trò chơi/);
  assert.ok(!bucket.gets.includes('osad/games/L1_Apr_02/draft.json'), 'draft.json is never fetched for a kid');
  assert.ok(!bucket.gets.includes('osad/games/L1_Zzz_01/draft.json'));
});

test('AC4: pack endpoint: an invalid data.json is not served; another kid\'s task is 403', async () => {
  const bad = pack();
  bad.extra.quiz = bad.extra.quiz.slice(0, 2);
  const { env } = world({ entries: [entry('a', 'L1_Zzz_01', W1, [KID]), entry('t', 'L1_Apr_02', W1, [OTHER])], r2Extra: { 'osad/games/L1_Zzz_01/data.json': JSON.stringify(bad) } });
  assert.equal((await call(packGet, env, `/api/read2lead-homework-pack?code=${KID}&task=a`)).res.status, 404);
  assert.equal((await call(packGet, env, `/api/read2lead-homework-pack?code=${KID}&task=t`)).res.status, 403);
  assert.equal((await call(packGet, env, `/api/read2lead-homework-pack?code=${KID}&task=`)).res.status, 403);
  const corrupt = world({ entries: [entry('a', 'L1_Zzz_01', W1, [KID])], r2Extra: { 'osad/games/L1_Zzz_01/data.json': '{not json' } });
  assert.equal((await call(packGet, corrupt.env, `/api/read2lead-homework-pack?code=${KID}&task=a`)).res.status, 404);
});

test('AC4: asset endpoint: streams for a DRAFT-only pack (200, 206 Range, right type); existence by list(), never get()', async () => {
  const bytes = new Uint8Array(64).map((_, i) => i);
  const { env, bucket } = world({ entries: [entry('a', 'L1_Apr_02', W1, [KID])], r2Extra: { 'osad/games/L1_Apr_02/draft.json': '{}', 'osad/games/L1_Apr_02/a100.mp3': bytes, 'osad/games/L1_Apr_02/pic.jpg': new Uint8Array(8) } });
  const full = await call(assetGet, env, `/api/read2lead-homework-asset?code=${KID}&task=a&name=a100.mp3`);
  assert.equal(full.res.status, 200);
  assert.equal(full.res.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(full.res.headers.get('Accept-Ranges'), 'bytes');
  const part = await call(assetGet, env, `/api/read2lead-homework-asset?code=${KID}&task=a&name=a100.mp3`, WED, { range: 'bytes=10-19' });
  assert.equal(part.res.status, 206);
  assert.equal(part.res.headers.get('Content-Range'), 'bytes 10-19/64');
  assert.equal((await call(assetGet, env, `/api/read2lead-homework-asset?code=${KID}&task=a&name=pic.jpg`)).res.headers.get('Content-Type'), 'image/jpeg');
  // a missing asset never reaches get(): list() says no
  const getsBefore = bucket.gets.length;
  const missing = await call(assetGet, env, `/api/read2lead-homework-asset?code=${KID}&task=a&name=a85.mp3`);
  assert.equal(missing.res.status, 404);
  assert.equal(missing.body.error, 'asset_not_found');
  assert.equal(bucket.gets.length, getsBefore, 'no get() for an asset that list() did not show');
  assert.ok(bucket.lists.includes('osad/games/L1_Apr_02/'));
});

test('AC4: asset endpoint: a bad name is 400, another kid\'s task 403, a past week\'s task is served, R2 failure is calm', async () => {
  const { env } = world({ entries: [entry('a', 'L1_Apr_02', W1, [KID]), entry('p', 'L1_Zzz_01', Wm1, [KID]), entry('t', 'L1_Apr_01', W1, [OTHER])],
    r2Extra: { 'osad/games/L1_Apr_02/a100.mp3': 'x', 'osad/games/L1_Zzz_01/a100.mp3': 'y', 'osad/games/L1_Apr_01/a100.mp3': 'z' } });
  const url = (task, name) => `/api/read2lead-homework-asset?code=${KID}&task=${task}&name=${name}`;
  for (const name of ['draft.json', 'data.json', '../a100.mp3', 'a100.mp3/x', '', 'A100.MP3']) {
    const r = await call(assetGet, env, url('a', encodeURIComponent(name)));
    assert.equal(r.res.status, 400, name);
    assert.equal(r.body.error, 'asset_invalid');
  }
  assert.equal((await call(assetGet, env, url('t', 'a100.mp3'))).res.status, 403);
  assert.equal((await call(assetGet, env, url('p', 'a100.mp3'))).res.status, 200);
  const broken = { ...env, R2L_MEDIA: { ...env.R2L_MEDIA, list: async () => { throw new Error('r2 down'); } } };
  assert.equal((await call(assetGet, broken, url('a', 'a100.mp3'))).res.status, 502);
});

// ---- AC7: the surfaces (rule 31) ---------------------------------------------------

test('AC7: progress.homework_week replaces homework_today, carries the same view the week endpoint does, and no pack', async () => {
  const { env } = world({ entries: [entry('a', 'L1_Apr_01', W1, [KID]), entry('b', 'L1_Apr_02', W1, [KID]), entry('o', 'L1_Apr_03', W0, [KID])] });
  const p = await call(progressGet, env, `/api/read2lead-progress?code=${KID}`);
  assert.equal(p.res.status, 200);
  assert.equal('homework_today' in p.body, false);
  const w = await call(weekGet, env, `/api/read2lead-homework-week?code=${KID}`);
  const noPack = (rows) => rows.map(({ pack, ...rest }) => rest);
  assert.deepEqual(p.body.homework_week, { week_start: w.body.week_start, due_date: w.body.due_date, stories: noPack(w.body.stories), owed: noPack(w.body.owed), owed_total: w.body.owed_total, listens: w.body.listens });
  assert.ok(p.body.homework_week.stories.every((s) => !('pack' in s)));
  const loner = await call(progressGet, env, `/api/read2lead-progress?code=${LONER}`);
  assert.equal(loner.body.homework_week, null);
});

test('AC7: the log: several stories = several rows, todo -> missed at Monday 00:00 VN, submitted/marked win, future weeks hidden', async () => {
  const { env } = world({ entries: [
    entry('a', 'L1_Apr_01', W1, [KID]), entry('b', 'L1_Apr_02', W1, [KID]), entry('p', 'L1_Apr_03', W0, [KID]), entry('f', 'L2_May_03', W2, [KID]),
  ] });
  const sunday = (await call(logGet, env, `/api/read2lead-homework-log?code=${KID}`, SUN_2359)).body;
  assert.deepEqual(sunday.weeks.map((w) => [w.task_id, w.status]), [['a', 'todo'], ['b', 'todo'], ['p', 'missed']]);
  assert.equal(sunday.weeks[0].week_start, W1);
  assert.equal(sunday.weeks[0].due_date, '2026-12-13');
  const monday = (await call(logGet, env, `/api/read2lead-homework-log?code=${KID}`, MON_0000)).body;
  assert.deepEqual(monday.weeks.map((w) => [w.task_id, w.status]), [['f', 'todo'], ['a', 'missed'], ['b', 'missed'], ['p', 'missed']]);
  // a submission wins over the clock; a mark shows the diamonds
  const form = { get: (k) => ({ code: KID, task_id: 'a', video: new File([new Uint8Array(4)], 'v.mp4', { type: 'video/mp4' }) })[k] ?? null };
  const sub = await (await handleSubmit({ request: { headers: new Headers(), formData: async () => form }, env, now: WED })).json();
  const marked = await grade({ request: { json: async () => ({ code: KID, sub_id: sub.submission.id, diamonds: 20, note: 'Giỏi!' }) }, env, params: { id: 'class-a' }, now: WED });
  assert.equal(marked.status, 200);
  const after = (await call(logGet, env, `/api/read2lead-homework-log?code=${KID}`, MON_0000)).body;
  assert.deepEqual(after.weeks.map((w) => [w.task_id, w.status]), [['f', 'todo'], ['a', 'marked'], ['b', 'missed'], ['p', 'missed']]);
  assert.deepEqual(after.totals, { weeks: 4, submitted: 1, marked: 1, diamonds: 20 });
  assert.equal(after.weeks[1].mark.diamonds, 20);
  // the home celebration keys on latest_mark (sub_id + marked_at)
  const p = await call(progressGet, env, `/api/read2lead-progress?code=${KID}`, WED);
  assert.equal(p.body.homework_week.latest_mark.sub_id, sub.submission.id);
  assert.equal(p.body.homework_week.latest_mark.diamonds, 20);
  assert.equal(p.body.homework_week.latest_mark.title, 'Zorp Visits The Moon');
  assert.ok(p.body.homework_week.latest_mark.marked_at);
});

test('AC7: homeworkLogFor with no today falls back to the real clock and never throws; an empty input is an empty log', () => {
  assert.deepEqual(homeworkLogFor({}).weeks, []);
  assert.equal(homeworkLogFor({ assignments: [entry('a', 'L1_Apr_01', '2000-01-03', [KID])], code: KID }).weeks[0].status, 'missed');
});

test('record: grading (which saves only submissions) must not wipe the homework-path game state', async () => {
  const { env, kv } = world({ entries: [entry('a', 'L1_Apr_01', W1, [KID])] });
  const record = await loadOsadRecord(kv, KID);
  await saveOsadRecord(kv, KID, { ...record, games: { L1_Apr_01: { pic: { best: 3, plays: 1, paid: 15 } } }, missed: { L1_Apr_01: ['quiz.1'] }, listens: { [W1]: { L1_Apr_01: 2 } } });
  const form = { get: (k) => ({ code: KID, task_id: 'a', video: new File([new Uint8Array(4)], 'v.mp4', { type: 'video/mp4' }) })[k] ?? null };
  const sub = await (await handleSubmit({ request: { headers: new Headers(), formData: async () => form }, env, now: WED })).json();
  await grade({ request: { json: async () => ({ code: KID, sub_id: sub.submission.id, diamonds: 10, note: '' }) }, env, params: { id: 'class-a' }, now: WED });
  const after = await loadOsadRecord(kv, KID);
  assert.equal(after.games.L1_Apr_01.pic.paid, 15);
  assert.deepEqual(after.missed.L1_Apr_01, ['quiz.1']);
  assert.equal(after.listens[W1].L1_Apr_01, 2);
  assert.equal(after.submissions.length, 1);
});
