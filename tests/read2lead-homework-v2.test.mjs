// R2L-HOMEWORK-V2-R1, lane S (server): no pay on submit, replace until marked,
// the teacher's mark pays the difference, weekly assignment history and log.
// SYNTHETIC fixtures only (the repo is public). Real handlers, real rewardStudent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { buildHomeworkRecord } from '../functions/api/_homework.js';
import {
  OSAD_CATALOGUE_KEY,
  homeworkLogFor,
  homeworkWeekFor,
  loadHomeworkAccount,
  loadOsadAssignments,
  recordOsadAssignments,
} from '../functions/lib/read2lead/osad-homework.mjs';
import { handleSubmit } from '../functions/api/read2lead-homework-submit.js';
import { onRequestPost as saveHomework } from '../functions/api/admin/classes/[id]/homework.js';
import { onRequestPost as grade } from '../functions/api/admin/classes/[id]/osad-grade.js';
import { onRequestGet as adminSubmissions } from '../functions/api/admin/classes/[id]/osad-submissions.js';
import { onRequestGet as homeworkLog } from '../functions/api/read2lead-homework-log.js';
import { onRequestGet as progress } from '../functions/api/read2lead-progress.js';
import { rewardStudent } from '../functions/api/admin/_classes.js';
import { loadProgressState } from '../functions/api/_read2lead-v2-state.js';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';

const CATALOGUE = {
  schema_version: 1,
  stories: [
    { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', video_key: 'osad/stories/L1_Apr_01.mp4' },
    { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', video_key: 'osad/stories/L1_Apr_02.mp4' },
  ],
};

function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    values,
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      const type = typeof options === 'string' ? options : options?.type;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) {
      if (typeof value !== 'string') throw new Error('account_string_value_required');
      values.set(key, value);
    },
    async delete(key) { values.delete(key); },
  };
}

function fakeR2() {
  const objects = new Map([[OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)]]);
  const bucket = {
    objects,
    deletes: [],
    async get(key) {
      const data = objects.get(key);
      if (data == null) return null;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      return { size: bytes.length, body: bytes, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } };
    },
    async put(key, value) { objects.set(key, value); },
    async delete(key) { bucket.deletes.push(key); objects.delete(key); },
  };
  return bucket;
}

const CODE_A = 'R2L-TESTA-0001';
const CODE_A2 = 'R2L-TESTA-0002';
const CODE_B = 'R2L-TESTB-0003';
const CODE_LONER = 'R2L-NOCLS-0004';
const T1 = 'ov_week1aaaa';
const T2 = 'ov_week2bbbb';
const task = (id, story_key = 'L1_Apr_01') => ({ id, type: 'osad_video', story_key, mode: 'retell' });
const hw = (tasks) => buildHomeworkRecord({ tasks, note_vi: '', photo: null }, null);

// R2L-OSAD-HOMEWORK-PATH: a kid's stories come only from the class assignment history. `seed` pre-loads T1 as a
// LEGACY entry (no week_start; assigned Tue 2026-12-01 VN, so its week is 30 Nov .. 6 Dec); the tests that save
// weeks through homework.js start from an empty history instead.
function world({ seed = true } = {}) {
  const bucket = fakeR2();
  const entry = (codes) => ({ task_id: T1, story_key: 'L1_Apr_01', mode: 'retell', assigned_at: '2026-12-01T03:00:00.000Z', codes });
  const kv = memoryKv({
    ...(seed ? {
      'osad_assign:class-a': { schema_version: 1, assignments: [entry([CODE_A, CODE_A2])] },
      'osad_assign:class-b': { schema_version: 1, assignments: [entry([CODE_B])] },
    } : {}),
    'admin:classes:v1': { classes: [
      { id: 'class-a', name: 'Class A', student_codes: [CODE_A, CODE_A2] },
      { id: 'class-b', name: 'Class B', student_codes: [CODE_B] },
    ] },
    [CODE_A]: { student_profile: { student_name: 'Testa' }, homework: hw([task(T1)]) },
    [CODE_A2]: { student_profile: { student_name: 'Testa Two' }, homework: hw([task(T1)]) },
    [CODE_B]: { student_profile: { student_name: 'Testb' }, homework: hw([task(T1)]) },
    [CODE_LONER]: { student_profile: { student_name: 'Loner' }, homework: hw([task(T1)]) },
  });
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket }, kv, bucket };
}

const at = (iso) => Date.parse(iso);
const NOW = at('2026-12-01T20:00:00Z');
const DEC5 = at('2026-12-05T03:00:00Z');
const NOV30 = at('2026-11-29T17:00:00Z');

const reqWith = (fields) => ({ headers: new Headers(), formData: async () => ({ get: (k) => fields[k] ?? null }) });
const videoFile = (size = 10) => new File([new Uint8Array(size)], 'a.bin', { type: 'video/mp4' });

async function submit(env, fields, now = NOW) {
  const res = await handleSubmit({ request: reqWith(fields), env, now });
  return { res, body: await res.json() };
}
async function gradeSub(env, classId, body, now = NOW) {
  const res = await grade({ request: { json: async () => body }, env, params: { id: classId }, now });
  return { res, body: await res.json() };
}
async function saveWeek(env, classId, tasks, codes, now) {
  const res = await saveHomework({ request: { json: async () => ({ tasks, codes }) }, env, params: { id: classId }, now });
  return { res, body: await res.json() };
}
const diamondsOf = async (env, code) => (await loadProgressState(env, code, await env.READ2LEAD_CODES.get(code, { type: 'json' }))).diamonds;
const DEC3 = at('2026-12-03T03:00:00Z'); // inside the week of Mon 30 Nov (the T1 week)
const DEC9 = at('2026-12-09T03:00:00Z'); // the week after
const getLog = async (env, code, now = DEC9) => {
  const res = await homeworkLog({ request: { url: `https://x.test/api/read2lead-homework-log?code=${code}`, headers: new Headers() }, env, now });
  return { res, body: await res.json() };
};
const recordOf = (kv, code) => JSON.parse(kv.values.get(`osad_hw:${code}`));
const doorsOf = async (env, code) => (await env.READ2LEAD_CODES.get(code, { type: 'json' }))?.christmas_2026?.doors || [];

async function firstSub(env, code = CODE_A, task_id = T1, now = NOW) {
  const { body } = await submit(env, { code, task_id, video: videoFile() }, now);
  return body.submission.id;
}

// ---- AC1: no pay on submit ------------------------------------------------

test('AC1: a first submit pays 0 and leaves the balance unchanged', async () => {
  const { env } = world();
  const start = await diamondsOf(env, CODE_A);
  const { res, body } = await submit(env, { code: CODE_A, task_id: T1, video: videoFile() });
  assert.equal(res.status, 201);
  assert.equal(body.diamonds_awarded, 0);
  assert.equal(body.diamonds, start);
  assert.equal(await diamondsOf(env, CODE_A), start);
});

test('AC1: no OSAD_HOMEWORK_DIAMONDS / payOsadHomework / +20 pay path remains in functions/', () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(js|mjs)$/.test(name)) files.push(full);
    }
  };
  walk(new URL('../functions', import.meta.url).pathname);
  assert.ok(files.length > 50);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /OSAD_HOMEWORK_DIAMONDS|payOsadHomework/, file);
  }
});

// ---- AC2: replace ---------------------------------------------------------

test('AC2: replace before the mark stores a new video, swaps the record, deletes the old object, opens no door', async () => {
  const { env, kv, bucket } = world();
  const first = await submit(env, { code: CODE_A, task_id: T1, video: videoFile() }, DEC5);
  assert.equal(first.body.door_opened, 1);
  const oldKey = recordOf(kv, CODE_A).submissions[0].video_key;
  const again = await submit(env, { code: CODE_A, task_id: T1, video: videoFile(33), replace: '1' }, DEC5);
  assert.equal(again.res.status, 200);
  assert.equal(again.body.replaced, true);
  assert.equal(again.body.diamonds_awarded, 0);
  assert.equal(again.body.door_opened, null);
  assert.notEqual(again.body.submission.id, first.body.submission.id);
  const record = recordOf(kv, CODE_A);
  assert.equal(record.submissions.length, 1);
  assert.equal(record.submissions[0].id, again.body.submission.id);
  assert.notEqual(record.submissions[0].video_key, oldKey);
  assert.equal(record.submissions[0].size, 33);
  assert.deepEqual(bucket.deletes, [oldKey]);
  assert.equal(bucket.objects.has(oldKey), false);
  assert.equal(bucket.objects.has(record.submissions[0].video_key), true);
  assert.deepEqual(await doorsOf(env, CODE_A), [1]);
});

test('AC2: replace after the mark -> 409 already_marked, nothing stored or deleted', async () => {
  const { env, kv, bucket } = world();
  const id = await firstSub(env);
  await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 20, note: '' });
  const before = JSON.stringify(recordOf(kv, CODE_A));
  const puts = bucket.objects.size;
  const { res, body } = await submit(env, { code: CODE_A, task_id: T1, video: videoFile(), replace: '1' });
  assert.equal(res.status, 409);
  assert.equal(body.error, 'already_marked');
  assert.match(body.message, /Thầy Felix đã chấm bài này rồi/);
  assert.equal(JSON.stringify(recordOf(kv, CODE_A)), before);
  assert.equal(bucket.objects.size, puts);
  assert.deepEqual(bucket.deletes, []);
});

test('AC2: a second submit without replace is the unchanged replay', async () => {
  const { env, kv, bucket } = world();
  const id = await firstSub(env);
  const objects = bucket.objects.size;
  const { res, body } = await submit(env, { code: CODE_A, task_id: T1, video: videoFile(77) });
  assert.equal(res.status, 200);
  assert.equal(body.already_submitted, true);
  assert.equal(body.submission.id, id);
  assert.equal(bucket.objects.size, objects);
  assert.equal(recordOf(kv, CODE_A).submissions.length, 1);
});

// ---- AC3: grade -----------------------------------------------------------

test('AC3: 20 -> 30 pays +10, same values twice pay 0, through the real rewardStudent', async () => {
  const { env, kv } = world();
  const id = await firstSub(env);
  const g20 = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 20, note: 'Giọng rõ lắm!' });
  assert.equal(g20.res.status, 200);
  assert.equal(g20.body.diamonds_applied, 20);
  assert.equal(g20.body.mark.paid, 20);
  assert.equal(g20.body.mark.note, 'Giọng rõ lắm!');
  assert.equal(await diamondsOf(env, CODE_A), 20);
  const g30 = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 30, note: '' });
  assert.equal(g30.body.diamonds_applied, 10);
  assert.equal(g30.body.mark.paid, 30);
  assert.equal(await diamondsOf(env, CODE_A), 30);
  const again = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 30, note: '' });
  assert.equal(again.body.diamonds_applied, 0);
  assert.equal(await diamondsOf(env, CODE_A), 30);
  assert.equal(again.body.read2lead_state.diamonds, 30);
  const stored = recordOf(kv, CODE_A).submissions[0].mark;
  assert.equal(stored.diamonds, 30);
  assert.equal(stored.paid, 30);
  assert.ok(stored.marked_at);
});

test('AC3: 30 -> 10 pays -20; with a spent balance the cut is floored and paid reflects what was applied', async () => {
  const { env, kv } = world();
  const id = await firstSub(env);
  await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 30 });
  const lowered = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 10 });
  assert.equal(lowered.body.diamonds_applied, -20);
  assert.equal(lowered.body.mark.paid, 10);
  assert.equal(await diamondsOf(env, CODE_A), 10);

  // Floored: the kid spends down to 5, then the mark drops 30 -> 10.
  const w2 = world();
  const id2 = await firstSub(w2.env);
  await gradeSub(w2.env, 'class-a', { code: CODE_A, sub_id: id2, diamonds: 30 });
  await rewardStudent(w2.env, CODE_A, { diamondDelta: -25, coinsDelta: 0, reason: 'spend', kind: 'positive' });
  assert.equal(await diamondsOf(w2.env, CODE_A), 5);
  const floored = await gradeSub(w2.env, 'class-a', { code: CODE_A, sub_id: id2, diamonds: 10 });
  assert.equal(floored.body.diamonds_applied, -5);
  assert.equal(floored.body.mark.paid, 25);
  assert.equal(await diamondsOf(w2.env, CODE_A), 0);
  assert.equal(recordOf(w2.kv, CODE_A).submissions[0].mark.paid, 25);
  void kv;
});

test('AC3: a legacy diamonds_paid:20 on the submission is ignored by mark math', async () => {
  const { env, kv } = world();
  const id = await firstSub(env);
  const rec = recordOf(kv, CODE_A);
  rec.submissions[0].diamonds_paid = 20;
  kv.values.set(`osad_hw:${CODE_A}`, JSON.stringify(rec));
  const g = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 20 });
  assert.equal(g.body.diamonds_applied, 20);
});

test('AC3: invalid diamonds and notes are refused (Vietnamese), nothing paid or saved', async () => {
  const { env, kv } = world();
  const id = await firstSub(env);
  for (const diamonds of [101, -1, 2.5, '20', null, undefined, NaN]) {
    const { res, body } = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds });
    assert.equal(res.status, 400, String(diamonds));
    assert.equal(body.error, 'invalid_diamonds');
    assert.match(body.error_vi, /kim cương/);
  }
  for (const note of ['xem tại https://evil.example/x', 'vào evil.app nhé', 'mail me@evil.com', 'a'.repeat(201), 42]) {
    const { res, body } = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 10, note });
    assert.equal(res.status, 400, String(note).slice(0, 20));
    assert.equal(body.error, 'invalid_note');
    assert.ok(body.error_vi);
  }
  // boundary values are accepted: 0, 100, a 200-char note, Vietnamese text with punctuation
  assert.equal((await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 100, note: 'a'.repeat(200) })).res.status, 200);
  assert.equal((await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 0, note: 'Nói to hơn nhé, con làm tốt lắm.' })).res.status, 200);
  assert.equal(recordOf(kv, CODE_A).submissions[0].mark.paid, 0);
  assert.equal(await diamondsOf(env, CODE_A), 0);
});

test('AC3: validation order - class 404, other-class kid 403, unknown sub 404, then diamonds, then note', async () => {
  const { env } = world();
  const id = await firstSub(env);
  const noClass = await gradeSub(env, 'nope', { code: CODE_A, sub_id: id, diamonds: 10 });
  assert.equal(noClass.res.status, 404);
  assert.equal(noClass.body.error, 'class_not_found');
  const other = await gradeSub(env, 'class-a', { code: CODE_B, sub_id: id, diamonds: 10 });
  assert.equal(other.res.status, 403);
  assert.equal(other.body.error, 'not_in_class');
  const unknown = await gradeSub(env, 'class-a', { code: CODE_A, sub_id: 'sub_nope', diamonds: 10 });
  assert.equal(unknown.res.status, 404);
  assert.equal(unknown.body.error, 'submission_not_found');
  // unknown sub beats a bad diamonds value; bad diamonds beats a bad note
  assert.equal((await gradeSub(env, 'class-a', { code: CODE_A, sub_id: 'sub_nope', diamonds: 999 })).body.error, 'submission_not_found');
  assert.equal((await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 999, note: 'http://x.io' })).body.error, 'invalid_diamonds');
  // a kid in the class but whose sub id belongs to someone else
  const idA2 = await firstSub(env, CODE_A2);
  assert.equal((await gradeSub(env, 'class-a', { code: CODE_A, sub_id: idA2, diamonds: 5 })).body.error, 'submission_not_found');
});

// ---- AC4: assignment history through the real homework.js ------------------

test('AC4: re-saving the same week merges codes, keeps assigned_at, does not duplicate', async () => {
  const { env, kv } = world({ seed: false });
  const t = task(T1);
  const first = await saveWeek(env, 'class-a', [t], [CODE_A], at('2026-12-01T01:00:00Z'));
  assert.equal(first.res.status, 200);
  await saveWeek(env, 'class-a', [t], [CODE_A2], at('2026-12-03T01:00:00Z'));
  await saveWeek(env, 'class-a', [t], [CODE_A, CODE_A2], at('2026-12-04T01:00:00Z'));
  const stored = JSON.parse(kv.values.get('osad_assign:class-a'));
  assert.equal(stored.schema_version, 1);
  assert.equal(stored.assignments.length, 1);
  assert.equal(stored.assignments[0].task_id, T1);
  assert.equal(stored.assignments[0].story_key, 'L1_Apr_01');
  assert.equal(stored.assignments[0].mode, 'retell');
  assert.equal(stored.assignments[0].assigned_at, '2026-12-01T01:00:00.000Z');
  assert.deepEqual([...stored.assignments[0].codes].sort(), [CODE_A, CODE_A2]);
});

test('AC4: a save without osad_video tasks, or with no updated codes, records nothing', async () => {
  const { env, kv } = world({ seed: false });
  await saveWeek(env, 'class-a', [{ type: 'read', id: 't1', sentences: ['Hello there.'] }], [CODE_A], NOW);
  assert.equal(kv.values.has('osad_assign:class-a'), false);
  await saveWeek(env, 'class-a', [task(T1)], ['R2L-GHOST-9999'], NOW); // not in the class -> no target codes
  assert.equal(kv.values.has('osad_assign:class-a'), false);
});

test('AC4: a new week makes the unsubmitted previous week missed; a submitted one stays submitted', async () => {
  const { env } = world({ seed: false });
  await saveWeek(env, 'class-a', [task(T1)], [CODE_A, CODE_A2], at('2026-12-01T01:00:00Z'));
  await firstSub(env, CODE_A2); // A2 submits week 1, A does not
  await saveWeek(env, 'class-a', [task(T2, 'L1_Apr_02')], [CODE_A, CODE_A2], at('2026-12-08T01:00:00Z'));
  const a = (await getLog(env, CODE_A)).body;
  assert.deepEqual(a.weeks.map((w) => [w.task_id, w.status]), [[T2, 'todo'], [T1, 'missed']]);
  assert.equal(a.weeks[0].title, 'The Purple Teapot');
  const a2 = (await getLog(env, CODE_A2)).body;
  assert.deepEqual(a2.weeks.map((w) => [w.task_id, w.status]), [[T2, 'todo'], [T1, 'submitted']]);
});

test('AC4: a kid added later never sees earlier weeks', async () => {
  const { env } = world({ seed: false });
  await saveWeek(env, 'class-a', [task(T1)], [CODE_A], at('2026-12-01T01:00:00Z'));
  await saveWeek(env, 'class-a', [task(T2, 'L1_Apr_02')], [CODE_A, CODE_A2], at('2026-12-08T01:00:00Z'));
  const late = (await getLog(env, CODE_A2)).body;
  assert.deepEqual(late.weeks.map((w) => w.task_id), [T2]);
  assert.equal(late.totals.weeks, 1);
  const none = (await getLog(env, CODE_B)).body;
  assert.deepEqual(none.weeks, []);
});

test('assignment history is newest first and capped at 200', async () => {
  const { kv } = world({ seed: false });
  for (let i = 0; i < 205; i += 1) {
    const stamp = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString();
    await recordOsadAssignments(kv, 'class-a', [task(`ov_cap${String(i).padStart(6, '0')}`)], [CODE_A], stamp);
  }
  const list = await loadOsadAssignments(kv, 'class-a');
  assert.equal(list.length, 200);
  assert.equal(list[0].task_id, 'ov_cap000204');
  assert.equal(list.at(-1).task_id, 'ov_cap000005');
});

// ---- homeworkLogFor (pure) -------------------------------------------------

test('homeworkLogFor: statuses, totals, title fallback to the story key', () => {
  const assignments = [
    { task_id: 'w3', story_key: 'L1_Apr_01', mode: 'dub', assigned_at: '2026-12-15T00:00:00Z', codes: [CODE_A] },
    { task_id: 'w2', story_key: 'L1_Apr_02', mode: 'retell', assigned_at: '2026-12-08T00:00:00Z', codes: [CODE_A] },
    { task_id: 'w1', story_key: 'L2_May_09', mode: 'retell', assigned_at: '2026-12-01T00:00:00Z', codes: [CODE_A] },
    { task_id: 'other', story_key: 'L1_Apr_01', mode: 'retell', assigned_at: '2026-12-20T00:00:00Z', codes: [CODE_B] },
  ];
  const submissions = [
    { id: 's2', task_id: 'w2', submitted_at: '2026-12-09T00:00:00Z', mark: { diamonds: 20, note: 'ok', marked_at: '2026-12-10T00:00:00Z', paid: 20 } },
    { id: 's1', task_id: 'w1', submitted_at: '2026-12-02T00:00:00Z' },
  ];
  const catalogue = { stories: new Map([['L1_Apr_01', { title: 'Zorp' }], ['L1_Apr_02', { title: 'Teapot' }]]) };
  const log = homeworkLogFor({ assignments, submissions, code: CODE_A.toLowerCase(), catalogue, today: '2026-12-16' });
  assert.deepEqual(log.weeks.map((w) => [w.task_id, w.status, w.title]), [
    ['w3', 'todo', 'Zorp'], ['w2', 'marked', 'Teapot'], ['w1', 'submitted', 'L2_May_09'],
  ]);
  // a week that has not started is hidden; todo only while today <= due_date, then missed
  assert.deepEqual(homeworkLogFor({ assignments, submissions: [], code: CODE_A, catalogue, today: '2026-12-09' }).weeks.map((w) => [w.task_id, w.status]), [['w2', 'todo'], ['w1', 'missed']]);
  assert.deepEqual(homeworkLogFor({ assignments, submissions: [], code: CODE_A, catalogue, today: '2026-12-13' }).weeks.map((w) => [w.task_id, w.status]), [['w2', 'todo'], ['w1', 'missed']], 'Sunday is still open');
  assert.deepEqual(homeworkLogFor({ assignments, submissions: [], code: CODE_A, catalogue, today: '2026-12-14' }).weeks.map((w) => [w.task_id, w.status]), [['w3', 'todo'], ['w2', 'missed'], ['w1', 'missed']], 'Monday: the new week opens, the old one is missed');
  assert.deepEqual(log.weeks[1].mark, { diamonds: 20, note: 'ok', marked_at: '2026-12-10T00:00:00Z' }, 'paid is never exposed');
  assert.deepEqual(log.totals, { weeks: 3, submitted: 2, marked: 1, diamonds: 20 });
  assert.deepEqual(homeworkLogFor({ assignments, submissions: [], code: CODE_B, catalogue: null, today: '2026-12-21' }).weeks.map((w) => w.task_id), ['other']);
  assert.deepEqual(homeworkLogFor({}).weeks, []);
});

// ---- AC5: the surfaces the kid / parent / home card would render -----------

test('AC5: log endpoint + homeworkWeekFor + progress card agree: todo -> submitted -> marked (status, diamonds, note)', async () => {
  const { env } = world({ seed: false });
  await saveWeek(env, 'class-a', [task(T1)], [CODE_A], at('2026-12-01T01:00:00Z'));
  const homeCard = async () => {
    const account = await loadHomeworkAccount(env, CODE_A, await env.READ2LEAD_CODES.get(CODE_A, { type: 'json' }));
    const week = homeworkWeekFor({ assignments: account.assignments, record: account.record, code: CODE_A, catalogue: account.catalogue, today: '2026-12-03' });
    return { ...week.stories[0].video, task_id: week.stories[0].task_id, week };
  };
  const logNow = (code) => getLog(env, code, DEC3);
  // todo
  let log = (await logNow(CODE_A)).body;
  assert.equal(log.ok, true);
  assert.equal(log.weeks[0].status, 'todo');
  assert.equal((await homeCard()).status, 'todo');
  // submitted
  const id = await firstSub(env);
  log = (await logNow(CODE_A)).body;
  assert.equal(log.weeks[0].status, 'submitted');
  assert.equal(log.weeks[0].sub_id, id);
  let card = await homeCard();
  assert.equal(card.status, 'submitted');
  assert.equal(card.sub_id, id);
  assert.equal('mark' in card, false);
  assert.equal(card.week.latest_mark, undefined);
  // marked
  await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 20, note: 'Kể đủ ý, giỏi!' });
  log = (await logNow(CODE_A)).body;
  assert.equal(log.weeks[0].status, 'marked');
  assert.equal(log.weeks[0].mark.diamonds, 20);
  assert.equal(log.weeks[0].mark.note, 'Kể đủ ý, giỏi!');
  assert.equal('paid' in log.weeks[0].mark, false);
  assert.deepEqual(log.totals, { weeks: 1, submitted: 1, marked: 1, diamonds: 20 });
  card = await homeCard();
  assert.equal(card.status, 'marked');
  assert.equal(card.sub_id, id);
  assert.equal(card.mark.diamonds, 20);
  assert.equal(card.mark.note, 'Kể đủ ý, giỏi!');
  assert.ok(card.mark.marked_at);
  assert.equal('paid' in card.mark, false);
  // the real progress endpoint hands the same week to the home page; the celebration keys on latest_mark
  const res = await progress({ request: { url: `https://x.test/api/read2lead-progress?code=${CODE_A}`, headers: new Headers() }, env, now: DEC3 });
  const body = await res.json();
  assert.equal(body.homework_today, undefined);
  assert.equal(body.homework_week.stories[0].video.status, 'marked');
  assert.equal(body.homework_week.stories[0].video.mark.diamonds, 20);
  assert.equal(body.homework_week.latest_mark.sub_id, id);
  assert.equal(body.homework_week.latest_mark.diamonds, 20);
  assert.equal(body.homework_week.latest_mark.note, 'Kể đủ ý, giỏi!');
  assert.equal(body.homework_week.latest_mark.title, 'Zorp Visits The Moon');
  // a changed mark changes marked_at so the celebration can show again
  await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 30, note: 'Kể đủ ý, giỏi!' }, NOW + 60000);
  assert.equal((await homeCard()).mark.diamonds, 30);
  assert.notEqual((await homeCard()).mark.marked_at, card.mark.marked_at);
});

test('AC5: log endpoint errors are calm: missing code 400, unknown code 404, a kid with no class gets an empty log', async () => {
  const { env } = world({ seed: false });
  const missing = await getLog(env, '');
  assert.equal(missing.res.status, 400);
  assert.equal((await getLog(env, 'R2L-NOPE-9999')).res.status, 404);
  const loner = await getLog(env, CODE_LONER);
  assert.equal(loner.res.status, 200);
  assert.deepEqual(loner.body.weeks, []);
});

test('AC5: admin osad-submissions shows mark, assignments (no codes) and students', async () => {
  const { env } = world({ seed: false });
  await saveWeek(env, 'class-a', [task(T1)], [CODE_A], at('2026-12-01T01:00:00Z'));
  const id = await firstSub(env);
  await gradeSub(env, 'class-a', { code: CODE_A, sub_id: id, diamonds: 10, note: 'Nói to hơn nhé' });
  const res = await adminSubmissions({ request: { url: 'https://x.test/api/admin/classes/class-a/osad-submissions', headers: new Headers() }, env, params: { id: 'class-a' } });
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.submissions.length, 1);
  assert.deepEqual(body.submissions[0].mark.diamonds, 10);
  assert.equal(body.submissions[0].mark.note, 'Nói to hơn nhé');
  assert.equal('paid' in body.submissions[0].mark, false);
  assert.equal(body.assignments.length, 1);
  assert.deepEqual(body.assignments[0].codes, [CODE_A]); // Addendum R1-a: codes are included
  assert.equal(body.assignments[0].task_id, T1);
  assert.deepEqual(body.students, [
    { code: CODE_A, student_name: 'Testa' },
    { code: CODE_A2, student_name: 'Testa Two' },
  ]);
  // an unmarked row has mark:null (A2 is added to the week first: only the history decides who may submit)
  await saveWeek(env, 'class-a', [task(T1)], [CODE_A2], at('2026-12-02T01:00:00Z'));
  await firstSub(env, CODE_A2);
  const again = await (await adminSubmissions({ request: { url: 'https://x.test/x', headers: new Headers() }, env, params: { id: 'class-a' } })).json();
  assert.equal(again.submissions.find((s) => s.code === CODE_A2).mark, null);
});

// ---- AC6: cross product (rule 30) ------------------------------------------

test('AC6: replace x already marked x Christmas door day x kid not in class', async () => {
  const { env, kv } = world();
  // door day: first submit opens door 1; replace opens none, even after a re-mark
  const id = await firstSub(env, CODE_A, T1, DEC5);
  assert.deepEqual(await doorsOf(env, CODE_A), [1]);
  assert.equal((await submit(env, { code: CODE_A, task_id: T1, video: videoFile(), replace: '1' }, DEC5)).body.replaced, true);
  assert.deepEqual(await doorsOf(env, CODE_A), [1]);
  // marked on a door day: replace is 409 and still no door / no pay
  await gradeSub(env, 'class-a', { code: CODE_A, sub_id: recordOf(kv, CODE_A).submissions[0].id, diamonds: 10 }, DEC5);
  const locked = await submit(env, { code: CODE_A, task_id: T1, video: videoFile(), replace: '1' }, DEC5);
  assert.equal(locked.res.status, 409);
  assert.deepEqual(await doorsOf(env, CODE_A), [1]);
  assert.equal(await diamondsOf(env, CODE_A), 10);
  void id;
  // not a door day (before the season): first submit and replace open nothing
  const out = world();
  const first = await submit(out.env, { code: CODE_A, task_id: T1, video: videoFile() }, NOV30);
  assert.equal(first.body.door_opened, null);
  const rep = await submit(out.env, { code: CODE_A, task_id: T1, video: videoFile(), replace: '1' }, NOV30);
  assert.equal(rep.res.status, 200);
  assert.equal(rep.body.christmas, null);
  // replace with nothing to replace is just a first submit (door opens on a door day)
  const fresh = world();
  const firstReplace = await submit(fresh.env, { code: CODE_A, task_id: T1, video: videoFile(), replace: '1' }, DEC5);
  assert.equal(firstReplace.res.status, 201);
  assert.equal(firstReplace.body.door_opened, 1);
  // kid not in a class: task_not_assigned, even with replace=1, nothing stored
  const loner = await submit(fresh.env, { code: CODE_LONER, task_id: T1, video: videoFile(), replace: '1' }, DEC5);
  assert.equal(loner.res.status, 403);
  assert.equal(loner.body.error, 'task_not_assigned');
  assert.equal(fresh.kv.values.has(`osad_hw:${CODE_LONER}`), false);
  // another class's kid cannot be graded or replaced into this class
  assert.equal((await gradeSub(env, 'class-a', { code: CODE_B, sub_id: 'x', diamonds: 5 })).res.status, 403);
});

test('AC6: a failing account write on replace keeps the old video, deletes only the new object', async () => {
  const { env, kv, bucket } = world();
  await firstSub(env);
  const oldKey = recordOf(kv, CODE_A).submissions[0].video_key;
  const realPut = kv.put;
  kv.put = async (key, value) => { if (key.startsWith('osad_hw:')) throw new Error('sql down'); return realPut(key, value); };
  const { res } = await submit(env, { code: CODE_A, task_id: 'ov_week1aaaa', video: videoFile(), replace: '1' });
  assert.equal(res.status, 502);
  assert.equal(bucket.objects.has(oldKey), true);
  assert.equal([...bucket.objects.keys()].filter((k) => k.startsWith('osad/subs/')).length, 1);
});

test('AC2/R1-a: a mark that lands between the pre-check and the save -> 409, no swap, new object deleted, mark intact', async () => {
  const { env, kv, bucket } = world();
  const id = await firstSub(env);
  const oldKey = recordOf(kv, CODE_A).submissions[0].video_key;
  const mark = { diamonds: 20, note: 'ok', marked_at: '2026-12-05T00:00:00.000Z', paid: 20 };
  // The first read of osad_hw after the pre-check already sees the mark (teacher saved meanwhile).
  const realGet = kv.get.bind(kv);
  let armed = false;
  kv.get = async (key, options) => {
    if (key === `osad_hw:${CODE_A}`) {
      if (armed) {
        const rec = recordOf(kv, CODE_A);
        rec.submissions[0].mark = mark;
        kv.values.set(key, JSON.stringify(rec));
      }
      armed = true; // the pre-check read passes unmarked, the second read is marked
    }
    return realGet(key, options);
  };
  const { res, body } = await submit(env, { code: CODE_A, task_id: T1, video: videoFile(), replace: '1' });
  assert.equal(res.status, 409);
  assert.equal(body.error, 'already_marked');
  const rec = recordOf(kv, CODE_A);
  assert.equal(rec.submissions.length, 1);
  assert.equal(rec.submissions[0].id, id);
  assert.equal(rec.submissions[0].video_key, oldKey);
  assert.deepEqual(rec.submissions[0].mark, mark);
  assert.equal(bucket.objects.has(oldKey), true);
  assert.equal([...bucket.objects.keys()].filter((k) => k.startsWith('osad/subs/')).length, 1);
});

// ---- routes ----------------------------------------------------------------

test('the two new routes are registered with the right state/execution', () => {
  const grade = ACCOUNT_ROUTES.find((r) => r.pattern === '/api/admin/classes/[id]/osad-grade');
  const log = ACCOUNT_ROUTES.find((r) => r.pattern === '/api/read2lead-homework-log');
  assert.equal(grade.state, 'transactional');
  assert.deepEqual([...grade.methods], ['POST']);
  assert.equal(typeof grade.handlers.onRequestPost, 'function');
  assert.equal(log.state, 'transactional');
  assert.deepEqual([...log.methods], ['GET']);
  assert.equal(typeof log.handlers.onRequestGet, 'function');
});
