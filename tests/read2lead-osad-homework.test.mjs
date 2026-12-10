// R2L-XMAS-OSAD Lane H, phase 1: One Story a Day video homework (server side).
// SYNTHETIC fixture only: the repo is public, so every title/sentence below is
// invented. Handlers are called directly (their account-routes.mjs entries
// are phase 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  validateTask,
  validateHomeworkTasksInput,
  buildHomeworkRecord,
  normalizeHomeworkRecord,
} from '../functions/api/_homework.js';
import {
  OSAD_CATALOGUE_KEY,
  homeworkWeekFor,
  loadHomeworkAccount,
  loadOsadCatalogue,
  osadStoryKeysForTasks,
} from '../functions/lib/read2lead/osad-homework.mjs';
import { handleSubmit } from '../functions/api/read2lead-homework-submit.js';
import { onRequestGet as streamVideo } from '../functions/api/read2lead-osad-video.js';
import { onRequestGet as replayVideo } from '../functions/api/read2lead-homework-video.js';
import { onRequestGet as adminCatalogue } from '../functions/api/admin/osad-catalogue.js';
import { onRequestGet as adminSubmissions } from '../functions/api/admin/classes/[id]/osad-submissions.js';
import { loadProgressState, publicProgressState } from '../functions/api/_read2lead-v2-state.js';
import { MAX_VIDEO_BYTES } from '../functions/api/admin/portfolio/upload.js';
import {
  buildCatalogue,
  formatPlan,
  main as catalogueMain,
  planUpload,
  publishableCatalogue,
} from '../scripts/osad/build-osad-catalogue.mjs';

// ---- synthetic fixtures ---------------------------------------------------

const CATALOGUE = {
  schema_version: 1,
  stories: [
    { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'Invented sentence alpha.', beats: ['beta'], video_key: 'osad/stories/L1_Apr_01.mp4' },
    { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'Invented sentence gamma.', beats: [], video_key: 'osad/stories/L1_Apr_02.mp4' },
    { key: 'L2_May_03', level: 2, month: 'May', num: 3, title: 'Quibble And The Clock', text: 'Invented sentence delta.', beats: [], video_key: 'osad/stories/L2_May_03.mp4' },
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

function fakeR2(initial = {}) {
  const objects = new Map(Object.entries(initial));
  const bucket = {
    objects,
    puts: [],
    failPut: false,
    async get(key, options) {
      const data = objects.get(key);
      if (data == null) return null;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      const rangeHeader = options?.range?.get ? options.range.get('range') : null;
      const object = { size: bytes.length, httpEtag: '"etag"', writeHttpMetadata() {}, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } };
      if (rangeHeader) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
        return { ...object, range: { offset: start, length: end - start + 1 }, body: bytes.slice(start, end + 1) };
      }
      return { ...object, body: bytes };
    },
    async put(key, value) {
      if (bucket.failPut) throw new Error('r2 down');
      bucket.puts.push(key);
      objects.set(key, value);
    },
    async delete(key) { objects.delete(key); },
  };
  return bucket;
}

const CODE_A = 'R2L-TESTA-0001';
const CODE_B = 'R2L-TESTB-0002';
const CODE_LONER = 'R2L-NOCLS-0003';

function osadTask(id, story_key = 'L1_Apr_01', mode = 'retell') {
  return { id, type: 'osad_video', story_key, mode };
}

// R2L-OSAD-HOMEWORK-PATH: a kid's stories come ONLY from the class assignment history. These are LEGACY entries
// (no week_start): the week derives from assigned_at (VN Tuesday 2026-12-01 -> Monday 2026-11-30 .. Sunday 2026-12-06).
const assignedEntry = (task, codes) => ({ task_id: task.id, story_key: task.story_key, mode: task.mode, assigned_at: '2026-12-01T03:00:00.000Z', codes });

function world({ tasksA = [osadTask('ov_aaaaaa1')], tasksB = [osadTask('ov_bbbbbb2', 'L2_May_03', 'dub')], r2 } = {}) {
  const bucket = r2 || fakeR2({
    [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE),
    'osad/stories/L1_Apr_01.mp4': 'A'.repeat(100),
    'osad/stories/L2_May_03.mp4': 'B'.repeat(100),
    'osad/stories/L1_Apr_02.mp4': 'C'.repeat(100),
  });
  const kv = memoryKv({
    'admin:classes:v1': { classes: [
      { id: 'class-a', name: 'Class A', student_codes: [CODE_A] },
      { id: 'class-b', name: 'Class B', student_codes: [CODE_B] },
    ] },
    'osad_assign:class-a': { schema_version: 1, assignments: tasksA.map((t) => assignedEntry(t, [CODE_A])) },
    'osad_assign:class-b': { schema_version: 1, assignments: tasksB.map((t) => assignedEntry(t, [CODE_B])) },
    [CODE_A]: { student_profile: { student_name: 'Testa' }, homework: buildHomeworkRecord({ tasks: tasksA, note_vi: '', photo: null }, null) },
    [CODE_B]: { student_profile: { student_name: 'Testb' }, homework: buildHomeworkRecord({ tasks: tasksB, note_vi: '', photo: null }, null) },
    [CODE_LONER]: { student_profile: { student_name: 'Loner' }, homework: buildHomeworkRecord({ tasks: [osadTask('ov_cccccc3')], note_vi: '', photo: null }, null) },
  });
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket }, kv, bucket };
}

function reqWith(fields, headers = {}) {
  return { headers: new Headers(headers), formData: async () => ({ get: (k) => fields[k] ?? null }) };
}
const videoFile = (size = 10, type = 'video/mp4') => new File([new Uint8Array(size)], 'a.bin', { type });
const fakeBigVideo = (size, type = 'video/mp4') => ({ size, type, name: 'big' });
const NOW = Date.UTC(2026, 11, 1, 20, 0, 0); // 2026-12-01 20:00Z = 2 Dec in Vietnam

async function submit(env, fields) {
  const res = await handleSubmit({ request: reqWith(fields), env }, { now: () => NOW });
  return { res, body: await res.json() };
}
const diamondsOf = async (env, code) => (await loadProgressState(env, code, await env.READ2LEAD_CODES.get(code, { type: 'json' }))).diamonds;

function streamReq(code, story, headers = {}) {
  const url = `https://x.test/api/read2lead-osad-video?code=${encodeURIComponent(code)}&story=${encodeURIComponent(story)}`;
  return { url, headers: new Headers(headers) };
}

// ---- task validation ------------------------------------------------------

test('osad_video task: accepts a valid key + mode, keeps a good id, adds optional due_date', () => {
  const ok = validateTask({ type: 'osad_video', story_key: 'L1_Apr_01', mode: 'dub', due_date: '2026-12-05', id: 'ov_abc123xyz' }, 0);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { id: 'ov_abc123xyz', type: 'osad_video', story_key: 'L1_Apr_01', mode: 'dub', due_date: '2026-12-05' });
});

test('osad_video task: generates an ov_ id when the supplied id is missing or positional (t1)', () => {
  const a = validateTask({ type: 'osad_video', story_key: 'L2_Dec_30', mode: 'retell' }, 0);
  const b = validateTask({ type: 'osad_video', story_key: 'L2_Dec_30', mode: 'retell', id: 't1' }, 0);
  for (const r of [a, b]) {
    assert.equal(r.ok, true);
    assert.match(r.value.id, /^ov_[a-z0-9]{10}$/);
  }
  assert.notEqual(a.value.id, b.value.id);
  assert.equal('due_date' in a.value, false);
});

test('osad_video task: refuses bad key formats, bad modes and bad dates (Vietnamese)', () => {
  for (const story_key of ['L3_Apr_01', 'l1_Apr_01', 'L1_apr_01', 'L1_April_01', 'L1_Apr_1', 'L1_Apr_01 ', '', undefined, '../L1_Apr_01']) {
    const r = validateTask({ type: 'osad_video', story_key, mode: 'dub' }, 0);
    assert.equal(r.ok, false, `key ${JSON.stringify(story_key)}`);
    assert.match(r.error_vi, /truyện/);
  }
  assert.equal(validateTask({ type: 'osad_video', story_key: 'L1_Apr_01', mode: 'sing' }, 0).ok, false);
  assert.equal(validateTask({ type: 'osad_video', story_key: 'L1_Apr_01' }, 0).ok, false);
  for (const due_date of ['2026-02-30', '05/12/2026', 'tomorrow', '2026-13-01']) {
    const r = validateTask({ type: 'osad_video', story_key: 'L1_Apr_01', mode: 'dub', due_date }, 0);
    assert.equal(r.ok, false, due_date);
    assert.match(r.error_vi, /hạn nộp/);
  }
});

test('osad_video task: a key missing from the catalogue is refused when the key set is supplied', () => {
  const keys = new Set(CATALOGUE.stories.map((s) => s.key));
  assert.equal(validateTask(osadTask('ov_aaaaaa1', 'L1_Apr_01'), 0, { osadStoryKeys: keys }).ok, true);
  const r = validateTask(osadTask('ov_aaaaaa1', 'L1_Apr_09'), 0, { osadStoryKeys: keys });
  assert.equal(r.ok, false);
  assert.match(r.error_vi, /không tìm thấy truyện/);
});

test('osad_video task flows through save validation and the stored v3 record, with no story text', () => {
  const v = validateHomeworkTasksInput({ tasks: [{ type: 'osad_video', story_key: 'L1_Apr_02', mode: 'retell' }, { type: 'read', items: ['I like cats.'] }], class_id: 'class-a' });
  assert.equal(v.ok, true);
  const record = buildHomeworkRecord(v.value, null);
  const normalized = normalizeHomeworkRecord(record);
  assert.equal(normalized.tasks[0].type, 'osad_video');
  assert.equal(normalized.tasks[1].type, 'read');
  assert.deepEqual(Object.keys(normalized.tasks[0]).sort(), ['id', 'mode', 'story_key', 'type']);
});

test('osadStoryKeysForTasks: fetches the catalogue only for osad tasks; missing catalogue refuses with Vietnamese', async () => {
  const { env } = world();
  assert.equal((await osadStoryKeysForTasks(env, [{ type: 'read' }])).keys, null);
  const got = await osadStoryKeysForTasks(env, [osadTask('x')]);
  assert.equal(got.ok, true);
  assert.equal(got.keys.has('L1_Apr_02'), true);
  const empty = await osadStoryKeysForTasks({ R2L_MEDIA: fakeR2() }, [osadTask('x')]);
  assert.equal(empty.ok, false);
  assert.match(empty.error_vi, /thư viện/);
});

// ---- homeworkWeekFor (the card the child reads) -------------------------------

const DAY = '2026-12-02';
const weekOf = async (env, code = CODE_A, opts) => {
  const account = await loadHomeworkAccount(env, code, await env.READ2LEAD_CODES.get(code, { type: 'json' }), opts);
  return homeworkWeekFor({ assignments: account.assignments, record: account.record, code, catalogue: account.catalogue, today: DAY });
};

test('homeworkWeekFor: todo, then submitted after a real submission (surface the child reads)', async () => {
  const { env } = world();
  const before = (await weekOf(env)).stories[0];
  assert.equal(before.task_id, 'ov_aaaaaa1');
  assert.equal(before.title, 'Zorp Visits The Moon');
  assert.equal(before.mode, 'retell');
  assert.deepEqual(before.video, { status: 'todo' });

  const { res } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  assert.equal(res.status, 201);

  const after = (await weekOf(env)).stories[0];
  assert.equal(after.video.status, 'submitted');
  assert.equal(after.video.submitted_at, new Date(NOW).toISOString());
  assert.equal(after.done, 1);
});

test('homeworkWeekFor: empty for a child with no class or no story; an uncatalogued story falls back to its key', async () => {
  const { env } = world();
  const get = (c) => env.READ2LEAD_CODES.get(c, { type: 'json' });
  assert.deepEqual((await weekOf(env, CODE_LONER)).stories, [], 'no class');

  env.READ2LEAD_CODES.values.set('R2L-NOHW-0004', JSON.stringify({ student_profile: {} }));
  const store = JSON.parse(env.READ2LEAD_CODES.values.get('admin:classes:v1'));
  store.classes[0].student_codes.push('R2L-NOHW-0004');
  env.READ2LEAD_CODES.values.set('admin:classes:v1', JSON.stringify(store));
  assert.deepEqual((await weekOf(env, 'R2L-NOHW-0004')).stories, [], 'in the class but not in any entry codes');

  assert.equal((await weekOf(env, CODE_A, { catalogue: null })).stories[0].title, 'L1_Apr_01', 'no catalogue: the key');
  void get;
});

test('homeworkWeekFor: the general homework record is NOT a source of stories any more', async () => {
  const { env } = world({ tasksA: [] });
  env.READ2LEAD_CODES.values.set(CODE_A, JSON.stringify({
    student_profile: {},
    homework: buildHomeworkRecord({ tasks: [osadTask('ov_stale001')], note_vi: '', photo: null }, null),
  }));
  assert.deepEqual((await weekOf(env)).stories, []);
});

test('homeworkWeekFor: two stories in one week; one submitted leaves the other todo', async () => {
  const { env } = world({ tasksA: [osadTask('ov_first01', 'L1_Apr_01'), osadTask('ov_second2', 'L1_Apr_02', 'dub')] });
  await submit(env, { code: CODE_A, task_id: 'ov_first01', video: videoFile() });
  const view = await weekOf(env);
  assert.deepEqual(view.stories.map((x) => [x.task_id, x.video.status]), [['ov_first01', 'submitted'], ['ov_second2', 'todo']]);
  assert.equal(view.listens.goal, 20);
});

// ---- video streaming ------------------------------------------------------

test('video: an assigned story streams (200 full, 206 with Range)', async () => {
  const { env } = world();
  const full = await streamVideo({ request: streamReq(CODE_A, 'L1_Apr_01'), env });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('Accept-Ranges'), 'bytes');
  assert.equal((await full.arrayBuffer()).byteLength, 100);

  const part = await streamVideo({ request: streamReq(CODE_A, 'L1_Apr_01', { Range: 'bytes=10-19' }), env });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 10-19/100');
  assert.equal((await part.arrayBuffer()).byteLength, 10);
});

test('video: an UNASSIGNED story is refused (403, Vietnamese) even though it exists in R2', async () => {
  const { env } = world();
  const res = await streamVideo({ request: streamReq(CODE_A, 'L1_Apr_02'), env });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, 'story_not_assigned');
  assert.match(body.message, /chưa được giao/);
});

test("video: another class's story is refused (403) in both directions", async () => {
  const { env } = world();
  assert.equal((await streamVideo({ request: streamReq(CODE_A, 'L2_May_03'), env })).status, 403);
  assert.equal((await streamVideo({ request: streamReq(CODE_B, 'L1_Apr_01'), env })).status, 403);
  assert.equal((await streamVideo({ request: streamReq(CODE_B, 'L2_May_03'), env })).status, 200);
});

test('video: a child who is in no class is refused even with a stale osad task on their record', async () => {
  const { env } = world();
  const res = await streamVideo({ request: streamReq(CODE_LONER, 'L1_Apr_01'), env });
  assert.equal(res.status, 403);
});

test('video: malformed key 400, unknown code 404, missing object 404 (all Vietnamese JSON)', async () => {
  const { env } = world();
  for (const bad of ['../secret', 'L3_Apr_01', 'osad/stories/L1_Apr_01']) {
    const res = await streamVideo({ request: streamReq(CODE_A, bad), env });
    assert.equal(res.status, 400);
    assert.match((await res.json()).message, /không hợp lệ/);
  }
  const unknown = await streamVideo({ request: streamReq('R2L-NOPE-9999', 'L1_Apr_01'), env });
  assert.equal(unknown.status, 404);
  const { env: env2, bucket } = world();
  bucket.objects.delete('osad/stories/L1_Apr_01.mp4');
  const missing = await streamVideo({ request: streamReq(CODE_A, 'L1_Apr_01'), env: env2 });
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).message, /Chưa có video/);
});

// ---- submission -----------------------------------------------------------

// R2L-HOMEWORK-V2 (SPEC_R2L_HOMEWORK_V2.md 3.2): the automatic 20 diamonds is gone; the
// teacher's mark pays. The assertions below that used to expect +20 now expect 0.
test('submit: stores video at osad/subs/{code}/{VN date}-{id}.{ext}, records it, pays nothing', async () => {
  const { env, bucket, kv } = world();
  const start = await diamondsOf(env, CODE_A);
  const { res, body } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(1234, 'video/webm') });
  assert.equal(res.status, 201);
  assert.equal(body.ok, true);
  assert.equal(body.already_submitted, false);
  assert.equal(body.diamonds_awarded, 0);
  assert.equal(body.diamonds, start);
  assert.equal(body.submission.story_key, 'L1_Apr_01');
  assert.equal(body.submission.mode, 'retell');
  assert.equal('video_key' in body.submission, false, 'the R2 key is not exposed to the child');

  assert.equal(bucket.puts.length, 1);
  assert.match(bucket.puts[0], new RegExp(`^osad/subs/${CODE_A}/2026-12-02-sub_[a-z0-9]{12}\\.webm$`));
  const record = JSON.parse(kv.values.get(`osad_hw:${CODE_A}`));
  assert.equal(record.submissions.length, 1);
  assert.equal(record.submissions[0].video_key, bucket.puts[0]);
  assert.equal(record.submissions[0].diamonds_paid, 0);
  assert.equal(await diamondsOf(env, CODE_A), start);
});

test('submit: twice -> one record, one R2 object, one payment', async () => {
  const { env, bucket, kv } = world();
  const start = await diamondsOf(env, CODE_A);
  const first = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  const second = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(55) });
  assert.equal(first.res.status, 201);
  assert.equal(second.res.status, 200);
  assert.equal(second.body.already_submitted, true);
  assert.equal(second.body.diamonds_awarded, 0);
  assert.equal(second.body.submission.id, first.body.submission.id);
  assert.equal(bucket.puts.length, 1);
  assert.equal(JSON.parse(kv.values.get(`osad_hw:${CODE_A}`)).submissions.length, 1);
  assert.equal(await diamondsOf(env, CODE_A), start);
});

test('submit: cross product (rule 30) - already submitted AND an oversize second file -> still the calm already_submitted answer, nothing paid', async () => {
  const { env } = world();
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  const bal = await diamondsOf(env, CODE_A);
  const { res, body } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: fakeBigVideo(MAX_VIDEO_BYTES + 1) });
  assert.equal(res.status, 200);
  assert.equal(body.already_submitted, true);
  assert.equal(await diamondsOf(env, CODE_A), bal);
});

test('submit: re-assigning the same story is a NEW assignment (second record); neither submit pays', async () => {
  const { env, kv } = world();
  const start = await diamondsOf(env, CODE_A);
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  // teacher re-assigns the same story: new task id
  const history = JSON.parse(kv.values.get('osad_assign:class-a'));
  history.assignments.unshift({ ...assignedEntry(osadTask('ov_again99'), [CODE_A]), assigned_at: '2026-12-08T03:00:00.000Z' });
  kv.values.set('osad_assign:class-a', JSON.stringify(history));
  const again = await submit(env, { code: CODE_A, task_id: 'ov_again99', video: videoFile() });
  assert.equal(again.res.status, 201);
  assert.equal(await diamondsOf(env, CODE_A), start);
  assert.equal(JSON.parse(kv.values.get(`osad_hw:${CODE_A}`)).submissions.length, 2);
});

test('submit: oversize (>80 MB) is refused 413 with a Vietnamese message; nothing stored or paid', async () => {
  const { env, bucket, kv } = world();
  const start = await diamondsOf(env, CODE_A);
  const { res, body } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: fakeBigVideo(MAX_VIDEO_BYTES + 1) });
  assert.equal(res.status, 413);
  assert.equal(body.error, 'video_too_large');
  assert.match(body.message, /80MB/);
  assert.equal(bucket.puts.length, 0);
  assert.equal(kv.values.has(`osad_hw:${CODE_A}`), false);
  assert.equal(await diamondsOf(env, CODE_A), start);
  // exactly at the limit is fine
  const ok = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: fakeBigVideo(MAX_VIDEO_BYTES) });
  assert.equal(ok.res.status, 201);
});

test('submit: wrong type 415, empty 400, missing 400 - all Vietnamese, none stored', async () => {
  const { env, bucket } = world();
  const cases = [
    [fakeBigVideo(100, 'image/png'), 415, 'video_type_invalid', /MP4, WebM hoặc MOV/],
    [fakeBigVideo(100, 'application/pdf'), 415, 'video_type_invalid', /MP4/],
    [fakeBigVideo(100, ''), 415, 'video_type_invalid', /MP4/],
    [fakeBigVideo(0, 'video/mp4'), 400, 'video_empty', /trống/],
    [null, 400, 'video_required', /chưa chọn video/],
    ['not-a-file', 400, 'video_required', /chưa chọn video/],
  ];
  for (const [video, status, error, message] of cases) {
    const { res, body } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video });
    assert.equal(res.status, status, error);
    assert.equal(body.error, error);
    assert.match(body.message, message);
  }
  assert.equal(bucket.puts.length, 0);
});

test('submit: a recorder type with codecs ("video/webm;codecs=vp9") and mov are accepted', async () => {
  const { env, bucket } = world();
  const a = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(10, 'video/webm;codecs=vp9') });
  assert.equal(a.res.status, 201);
  assert.match(bucket.puts[0], /\.webm$/);
  const b = await submit(env, { code: CODE_B, task_id: 'ov_bbbbbb2', video: videoFile(10, 'video/quicktime') });
  assert.equal(b.res.status, 201);
  assert.match(bucket.puts[1], /\.mov$/);
});

test("submit: another class's task id, an unknown task, a missing task, and a classless child are refused (403/400)", async () => {
  const { env, bucket } = world();
  const wrongClass = await submit(env, { code: CODE_A, task_id: 'ov_bbbbbb2', video: videoFile() });
  assert.equal(wrongClass.res.status, 403);
  assert.equal(wrongClass.body.error, 'task_not_assigned');
  assert.equal((await submit(env, { code: CODE_A, task_id: 'ov_nope000', video: videoFile() })).res.status, 403);
  assert.equal((await submit(env, { code: CODE_A, video: videoFile() })).res.status, 400);
  assert.equal((await submit(env, { code: CODE_LONER, task_id: 'ov_cccccc3', video: videoFile() })).res.status, 403);
  assert.equal(bucket.puts.length, 0);
});

test('submit: unknown code 404; path-like code refused before it can reach an R2 key', async () => {
  const { env, bucket, kv } = world();
  assert.equal((await submit(env, { code: 'R2L-NOPE-9999', task_id: 'x', video: videoFile() })).res.status, 404);
  assert.equal((await submit(env, { task_id: 'x', video: videoFile() })).res.status, 400);
  kv.values.set('../EVIL', JSON.stringify({ student_profile: {} }));
  const evil = await submit(env, { code: '../evil', task_id: 'x', video: videoFile() });
  assert.equal(evil.res.status, 400);
  assert.equal(evil.body.error, 'code_invalid');
  assert.equal(bucket.puts.length, 0);
});

test('submit: an R2 failure returns a Vietnamese 502 and records/pays nothing', async () => {
  const { env, bucket, kv } = world();
  bucket.failPut = true;
  const start = await diamondsOf(env, CODE_A);
  const { res, body } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  assert.equal(res.status, 502);
  assert.match(body.message, /thử lại/);
  assert.equal(kv.values.has(`osad_hw:${CODE_A}`), false);
  assert.equal(await diamondsOf(env, CODE_A), start);
});

test('submit: a failing account write rolls the R2 object back and returns 502', async () => {
  const { env, bucket, kv } = world();
  const realPut = kv.put;
  kv.put = async (key, value) => { if (key.startsWith('osad_hw:')) throw new Error('sql down'); return realPut(key, value); };
  const { res } = await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  assert.equal(res.status, 502);
  assert.equal([...bucket.objects.keys()].some((k) => k.startsWith('osad/subs/')), false);
});

test('submit: surface the child sees - the public progress state shows no diamonds change (V2: the mark pays)', async () => {
  const { env } = world();
  const codeData = await env.READ2LEAD_CODES.get(CODE_A, { type: 'json' });
  const before = publicProgressState(await loadProgressState(env, CODE_A, codeData)).diamonds;
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  const after = publicProgressState(await loadProgressState(env, CODE_A, codeData)).diamonds;
  assert.equal(after - before, 0);
});

test('submit never touches the fenced legacy KV: it only uses the account-store binding it is handed', async () => {
  // Handlers receive the account-store shim as READ2LEAD_CODES; nothing else
  // may be read. A throwing READ2LEAD_PROGRESS-less env proves no other store is used.
  const { env } = world();
  const guarded = { ...env, LEGACY_KV: new Proxy({}, { get() { throw new Error('legacy KV touched'); } }) };
  const { res } = await submit(guarded, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  assert.equal(res.status, 201);
});

// ---- catalogue + admin endpoints -----------------------------------------

test('loadOsadCatalogue: reads the private R2 object; missing/corrupt -> null', async () => {
  const { env } = world();
  const c = await loadOsadCatalogue(env);
  assert.equal(c.stories.size, 3);
  assert.equal(await loadOsadCatalogue({ R2L_MEDIA: fakeR2() }), null);
  assert.equal(await loadOsadCatalogue({ R2L_MEDIA: fakeR2({ [OSAD_CATALOGUE_KEY]: '{not json' }) }), null);
  assert.equal(await loadOsadCatalogue({}), null);
});

test('admin catalogue endpoint lists titles but NEVER story text or beats', async () => {
  const { env } = world();
  const res = await adminCatalogue({ env });
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.stories.length, 3);
  assert.deepEqual(Object.keys(body.stories[0]).sort(), ['key', 'level', 'month', 'num', 'title']);
  assert.equal(JSON.stringify(body).includes('Invented sentence'), false);
  const missing = await adminCatalogue({ env: { R2L_MEDIA: fakeR2() } });
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).error_vi, /thư viện/);
});

test('admin submissions: lists a class newest-first with titles, and streams one recording; other class is refused', async () => {
  const { env } = world();
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(40, 'video/webm') });
  const list = await (await adminSubmissions({ request: { url: 'https://x.test/api/admin/classes/class-a/osad-submissions' }, env, params: { id: 'class-a' } })).json();
  assert.equal(list.ok, true);
  assert.equal(list.submissions.length, 1);
  assert.equal(list.submissions[0].title, 'Zorp Visits The Moon');
  assert.equal(list.submissions[0].student_name, 'Testa');
  assert.equal('video_key' in list.submissions[0], false);

  const empty = await (await adminSubmissions({ request: { url: 'https://x.test/x' }, env, params: { id: 'class-b' } })).json();
  assert.deepEqual(empty.submissions, []);

  const sub = list.submissions[0];
  const playUrl = `https://x.test/api/admin/classes/class-a/osad-submissions?code=${CODE_A}&sub=${sub.id}`;
  const play = await adminSubmissions({ request: { url: playUrl, headers: new Headers({ Range: 'bytes=0-9' }) }, env, params: { id: 'class-a' } });
  assert.equal(play.status, 206);
  assert.equal(play.headers.get('Content-Type'), 'video/webm');
  // class-b may not reach class-a's recording
  const cross = await adminSubmissions({ request: { url: playUrl, headers: new Headers() }, env, params: { id: 'class-b' } });
  assert.equal(cross.status, 404);
  assert.equal((await adminSubmissions({ request: { url: 'https://x.test/x' }, env, params: { id: 'nope' } })).status, 404);
});

// ---- catalogue build script ----------------------------------------------

const RAW = [
  { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'Invented sentence alpha.', beats: ['beta'], video_file: 'L1 Apr Story 01 - Zorp.mp4', slides_url: 'https://example.invalid/x' },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'Invented sentence gamma.', beats: [], video_file: 'L1 Apr Story 02 - Teapot.mp4' },
  { key: 'L2_May_03', level: 2, month: 'May', num: 3, title: 'Quibble And The Clock', text: 'Invented sentence delta.', beats: [], video_file: 'L2 May Story 03 - Quibble.mp4' },
];

test('catalogue builder: shape, no slides_url leakage, local video_file stripped from the publishable object', () => {
  const c = buildCatalogue(RAW, { now: () => new Date('2026-11-28T00:00:00Z') });
  assert.equal(c.stories.length, 3);
  assert.deepEqual(Object.keys(publishableCatalogue(c).stories[0]).sort(), ['beats', 'key', 'level', 'month', 'num', 'text', 'title', 'video_key']);
  assert.equal(c.stories[0].video_key, 'osad/stories/L1_Apr_01.mp4');
  assert.equal(JSON.stringify(c).includes('example.invalid'), false);
});

test('catalogue builder: bad rows throw loudly (bad key, duplicate, empty title/text)', () => {
  assert.throws(() => buildCatalogue([{ ...RAW[0], key: 'L3_Apr_01' }]), /bad key/);
  assert.throws(() => buildCatalogue([RAW[0], RAW[0]]), /duplicate/);
  assert.throws(() => buildCatalogue([{ ...RAW[0], title: ' ' }]), /empty title/);
  assert.throws(() => buildCatalogue([{ ...RAW[0], text: '' }]), /empty text/);
  assert.throws(() => buildCatalogue({}), /array/);
});

test('catalogue builder: upload plan for 3 sample keys lists the exact R2 objects; unknown/missing are flagged', () => {
  const c = buildCatalogue(RAW);
  const present = new Set(['/v/L1 Apr Story 01 - Zorp.mp4', '/v/L2 May Story 03 - Quibble.mp4']);
  const plan = planUpload(c, { catalogueFile: '/out/cat.json', keys: ['L1_Apr_01', 'L1_Apr_02', 'L2_May_03', 'L1_Apr_77'], videosDir: '/v', statSize: (p) => (p === '/out/cat.json' ? 5000 : present.has(p) ? 1048576 : null) });
  assert.deepEqual(plan.map((p) => [p.r2_key, p.status]), [
    ['osad/catalogue/stories.json', 'ok'],
    ['osad/stories/L1_Apr_01.mp4', 'ok'],
    ['osad/stories/L1_Apr_02.mp4', 'missing_video'],
    ['osad/stories/L2_May_03.mp4', 'ok'],
    ['osad/stories/L1_Apr_77.mp4', 'unknown_key'],
  ]);
  assert.match(formatPlan(plan, { apply: false }), /dry run: nothing is written/);
});

test('catalogue builder CLI: --upload without --apply writes only the local catalogue file and prints the plan', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'osad-cat-'));
  const input = join(dir, 'in.json');
  const out = join(dir, 'out.json');
  writeFileSync(input, JSON.stringify(RAW));
  const lines = [];
  const result = await catalogueMain([input, out, '--upload', '--keys', 'L1_Apr_01,L2_May_03', '--videos-dir', dir], { log: (l) => lines.push(l) });
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).stories.length, 3);
  assert.equal(result.plan.length, 3);
  const printed = lines.join('\n');
  assert.match(printed, /Dry run\. Nothing was written/);
  assert.match(printed, /osad\/catalogue\/stories\.json/);
  assert.match(printed, /MISSING_VIDEO\s+osad\/stories\/L1_Apr_01\.mp4/);
  // --apply is refused without --upload / --bucket and never reaches wrangler
  await assert.rejects(() => catalogueMain([input, out, '--apply']), /requires --upload/);
  await assert.rejects(() => catalogueMain([input, out, '--upload', '--apply', '--keys', 'L1_Apr_01', '--videos-dir', dir], { log() {} }), /requires --bucket/);
  await assert.rejects(() => catalogueMain([input, out, '--upload', '--apply', '--bucket', 'b', '--keys', 'L1_Apr_01', '--videos-dir', dir], { log() {} }), /refusing to apply/);
});

// ---- phase 2: door, progress, homework save, repo guard, concurrency ------

import { mock } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { onRequestGet as progressGet } from '../functions/api/read2lead-progress.js';
import { onRequestPost as saveHomework } from '../functions/api/admin/classes/[id]/homework.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { isInsideRepo } from '../scripts/osad/build-osad-catalogue.mjs';

const at = (iso) => Date.parse(iso);
// VN dates: 29 Nov 17:00Z = 30 Nov VN; 5 Dec 03:00Z = 5 Dec 10:00 VN; 2 Jan 2027 = out of season.
const NOV30 = at('2026-11-29T17:00:00Z');
const DEC5 = at('2026-12-05T03:00:00Z');
const JAN2 = at('2027-01-02T03:00:00Z');

async function submitAt(env, now, fields) {
  const res = await handleSubmit({ request: reqWith(fields), env, now });
  return { res, body: await res.json() };
}
const doorsOf = async (env, code) => (await env.READ2LEAD_CODES.get(code, { type: 'json' })).christmas_2026?.doors ?? [];

test('door: first paid submit on 5 Dec opens exactly one door and returns door_opened + christmas view; persisted', async () => {
  const { env } = world();
  const { res, body } = await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  assert.equal(res.status, 201);
  assert.equal(body.door_opened, 1);
  assert.equal(body.christmas.active, true);
  assert.deepEqual(body.christmas.doors_open, [1]);
  assert.equal(body.christmas.next_door, 2);
  assert.deepEqual(await doorsOf(env, CODE_A), [1]);
});

test('door: 30 Nov (before season) and 2 Jan (after) pay but open no door; christmas is null', async () => {
  for (const when of [NOV30, JAN2]) {
    const { env } = world();
    const { res, body } = await submitAt(env, when, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
    assert.equal(res.status, 201);
    assert.equal(body.diamonds_awarded, 0);
    assert.equal(body.door_opened, null);
    assert.equal(body.christmas, null);
    assert.deepEqual(await doorsOf(env, CODE_A), []);
  }
});

test('door: a replay never opens a second door (and rule 30: replay x oversize x door -> calm replay, no door, no pay)', async () => {
  const { env } = world();
  await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  const bal = await diamondsOf(env, CODE_A);
  for (const video of [videoFile(), fakeBigVideo(MAX_VIDEO_BYTES + 1), fakeBigVideo(100, 'image/png')]) {
    const { res, body } = await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_aaaaaa1', video });
    assert.equal(res.status, 200);
    assert.equal(body.door_opened, null);
    assert.equal(body.already_submitted, true);
  }
  assert.deepEqual(await doorsOf(env, CODE_A), [1]);
  assert.equal(await diamondsOf(env, CODE_A), bal);
});

test('door: oversize on a FIRST submit opens no door and pays nothing', async () => {
  const { env } = world();
  const { res, body } = await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_aaaaaa1', video: fakeBigVideo(MAX_VIDEO_BYTES + 1) });
  assert.equal(res.status, 413);
  assert.equal(body.door_opened, undefined);
  assert.deepEqual(await doorsOf(env, CODE_A), []);
});

test('door: two different assignments open doors 1 then 2 (one per activity)', async () => {
  const { env } = world({ tasksA: [osadTask('ov_first01', 'L1_Apr_01'), osadTask('ov_second2', 'L1_Apr_02')] });
  const a = await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_first01', video: videoFile() });
  const b = await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_second2', video: videoFile() });
  assert.deepEqual([a.body.door_opened, b.body.door_opened], [1, 2]);
});

test('progress: homework_week todo -> submitted; titles fall back when the catalogue cannot load (never breaks progress)', async () => {
  const { env } = world();
  const progress = async (e) => {
    const res = await progressGet({ request: { url: `https://x.test/api/read2lead-progress?code=${CODE_A}`, headers: new Headers() }, env: e, now: DEC5 });
    return { res, body: await res.json() };
  };
  const first = await progress(env);
  assert.equal(first.res.status, 200);
  assert.equal(first.body.homework_today, undefined, 'replaced by homework_week');
  assert.equal(first.body.homework_week.stories[0].video.status, 'todo');
  assert.equal(first.body.homework_week.stories[0].title, 'Zorp Visits The Moon');
  await submitAt(env, DEC5, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile() });
  const second = await progress(env);
  assert.equal(second.body.homework_week.stories[0].video.status, 'submitted');
  assert.deepEqual(second.body.christmas.doors_open, [1]);

  env.R2L_MEDIA.objects.delete(OSAD_CATALOGUE_KEY);
  const broken = await progress(env);
  assert.equal(broken.res.status, 200);
  assert.equal(broken.body.homework_week.stories[0].title, 'L1_Apr_01');
  const throwing = await progress({ ...env, R2L_MEDIA: { get() { throw new Error('r2 down'); } } });
  assert.equal(throwing.res.status, 200);
  assert.equal(throwing.body.homework_week.stories[0].title, 'L1_Apr_01');
  const kidless = await progressGet({ request: { url: `https://x.test/api/read2lead-progress?code=${CODE_LONER}`, headers: new Headers() }, env, now: DEC5 });
  assert.equal((await kidless.json()).homework_week, null, 'no class -> null');
});

test('admin homework save: an unknown story_key is refused at save time; a catalogued one is saved', async () => {
  const { env, kv } = world();
  const save = async (story_key) => {
    const res = await saveHomework({ request: { json: async () => ({ tasks: [{ type: 'osad_video', story_key, mode: 'dub' }], note_vi: '', codes: [CODE_A] }) }, env, params: { id: 'class-a' } });
    return { res, body: await res.json() };
  };
  const bad = await save('L1_Apr_09');
  assert.equal(bad.res.status, 400);
  assert.match(bad.body.error_vi, /không tìm thấy truyện/);
  const good = await save('L1_Apr_02');
  assert.equal(good.res.status, 200);
  const stored = (await kv.get(CODE_A, { type: 'json' })).homework.tasks[0];
  assert.equal(stored.story_key, 'L1_Apr_02');
  assert.match(stored.id, /^ov_/);
  const noCat = await saveHomework({ request: { json: async () => ({ tasks: [{ type: 'osad_video', story_key: 'L1_Apr_02', mode: 'dub' }], codes: [CODE_A] }) }, env: { ...env, R2L_MEDIA: fakeR2() }, params: { id: 'class-a' } });
  assert.equal(noCat.status, 400);
});

test('catalogue builder refuses an output path inside the repo (full story text, public repo)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'osad-repo-'));
  const input = join(root, 'in.json');
  writeFileSync(input, JSON.stringify(RAW));
  assert.equal(isInsideRepo(join(root, 'sub', 'out.json'), root), true);
  assert.equal(isInsideRepo(join(root, '..', 'elsewhere.json'), root), false);
  await assert.rejects(() => catalogueMain([input, join(root, 'out.json')], { log() {}, repoRoot: root }), /inside the repo/);
  const outside = mkdtempSync(join(tmpdir(), 'osad-out-'));
  await catalogueMain([input, join(outside, 'out.json')], { log() {}, repoRoot: root });
  // and the real default root is this repo
  await assert.rejects(() => catalogueMain([input, 'scratch-catalogue.json'], { log() {} }), /inside the repo/);
});

// ---- own-video replay (Xem lại video của con) ------------------------------

function replayReq(code, task, headers = {}) {
  const url = `https://x.test/api/read2lead-homework-video?code=${encodeURIComponent(code)}&task=${encodeURIComponent(task)}`;
  return { url, headers: new Headers(headers) };
}

test('replay: a child streams their OWN submitted video (200 full, 206 Range, 416 past the end)', async () => {
  const { env, bucket } = world();
  assert.equal((await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(64) })).res.status, 201);
  const key = JSON.parse(env.READ2LEAD_CODES.values.get(`osad_hw:${CODE_A}`)).submissions[0].video_key;
  assert.ok(bucket.objects.has(key), 'the stored key points at the uploaded object');
  bucket.objects.set(key, 'V'.repeat(64)); // the fake bucket keeps the raw File; give it byte-addressable content

  const full = await replayVideo({ request: replayReq(CODE_A, 'ov_aaaaaa1'), env });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('Accept-Ranges'), 'bytes');
  assert.equal((await full.arrayBuffer()).byteLength, 64);

  const part = await replayVideo({ request: replayReq(CODE_A, 'ov_aaaaaa1', { Range: 'bytes=10-19' }), env });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 10-19/64');
  assert.equal((await part.arrayBuffer()).byteLength, 10);

  // open-ended and over-long ends are clamped to the object size
  const tail = await replayVideo({ request: replayReq(CODE_A, 'ov_aaaaaa1', { Range: 'bytes=60-999' }), env });
  assert.equal(tail.status, 206);
  assert.equal(tail.headers.get('Content-Range'), 'bytes 60-63/64');

  // real R2 rejects an unsatisfiable range; mirror that in the fake so the 416 branch is exercised
  const realGet = bucket.get.bind(bucket);
  bucket.get = async (k, o) => {
    const m = /^bytes=(\d+)-/.exec(o?.range?.get?.('range') || '');
    if (m && Number(m[1]) >= 64) throw new Error('range not satisfiable');
    return realGet(k, o);
  };
  const beyond = await replayVideo({ request: replayReq(CODE_A, 'ov_aaaaaa1', { Range: 'bytes=500-600' }), env });
  assert.equal(beyond.status, 416);
});

test("replay: another child's task id is refused 403 and never serves their bytes (both directions)", async () => {
  const { env } = world();
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(64) });
  await submit(env, { code: CODE_B, task_id: 'ov_bbbbbb2', video: videoFile(32) });
  for (const [code, task] of [[CODE_B, 'ov_aaaaaa1'], [CODE_A, 'ov_bbbbbb2']]) {
    const res = await replayVideo({ request: replayReq(code, task), env });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error, 'not_submitted');
    assert.equal(body.message, 'Con chưa nộp bài này.');
  }
  assert.equal((await replayVideo({ request: replayReq(CODE_B, 'ov_bbbbbb2'), env })).status, 200);
});

test('replay: an assigned task with NO submission yet is refused 403 (Vietnamese)', async () => {
  const { env } = world();
  const res = await replayVideo({ request: replayReq(CODE_A, 'ov_aaaaaa1'), env });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).message, 'Con chưa nộp bài này.');
});

test('replay: path-like or empty task ids are 400, unknown code 404, missing object 404', async () => {
  const { env, bucket } = world();
  await submit(env, { code: CODE_A, task_id: 'ov_aaaaaa1', video: videoFile(64) });
  for (const bad of ['../x', 'osad/stories/L1_Apr_01', 'a/b', '..', '', 'x'.repeat(65), 'a b']) {
    const res = await replayVideo({ request: replayReq(CODE_A, bad), env });
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.match((await res.json()).message, /không hợp lệ/);
  }
  assert.equal((await replayVideo({ request: replayReq('R2L-NOPE-9999', 'ov_aaaaaa1'), env })).status, 404);
  const key = JSON.parse(env.READ2LEAD_CODES.values.get(`osad_hw:${CODE_A}`)).submissions[0].video_key;
  bucket.objects.delete(key);
  assert.equal((await replayVideo({ request: replayReq(CODE_A, 'ov_aaaaaa1'), env })).status, 404);
});

test('concurrency through the REAL account transaction runner: 3 simultaneous submits -> one record, one payment, one door', async () => {
  mock.timers.enable({ apis: ['Date'], now: DEC5 });
  const db = new DatabaseSync(':memory:');
  try {
    const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
    const bucket = fakeR2({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE), 'osad/stories/L1_Apr_01.mp4': 'A'.repeat(100) });
    const forbidden = { async get() { throw Error('legacy KV must not be reached'); }, async put() { throw Error('legacy KV must not be reached'); } };
    const service = createRead2LeadAccountService({ db, transaction, infrastructure: { READ2LEAD_CODES: forbidden, READ2LEAD_PROGRESS: forbidden, R2L_MEDIA: bucket } });
    const hw = buildHomeworkRecord({ tasks: [osadTask('ov_aaaaaa1')], note_vi: '', photo: null }, null);
    const put = (ns, key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run(ns, key, JSON.stringify(value));
    // the runner creates its tables on first use; touch it with a harmless request
    await service(new Request('https://x.test/api/read2lead-osad-video?code=NONE&story=L1_Apr_01'));
    put('codes', 'admin:classes:v1', { classes: [{ id: 'class-a', name: 'A', student_codes: [CODE_A] }] });
    put('codes', 'osad_assign:class-a', { schema_version: 1, assignments: [assignedEntry(osadTask('ov_aaaaaa1'), [CODE_A])] });
    put('codes', CODE_A, { student_profile: { student_name: 'Testa', level: 'L1' }, homework: hw, progress: { current_level: 'L1' } });

    const send = () => {
      const fd = new FormData();
      fd.set('code', CODE_A); fd.set('task_id', 'ov_aaaaaa1');
      fd.set('video', new File([new Uint8Array(64)], 'v.mp4', { type: 'video/mp4' }));
      return service(new Request('https://x.test/api/read2lead-homework-submit', { method: 'POST', body: fd }));
    };
    const responses = await Promise.all([send(), send(), send()]);
    const bodies = await Promise.all(responses.map((r) => r.json()));
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 200, 201], JSON.stringify(bodies));
    assert.equal(bodies.filter((b) => b.door_opened === 1).length, 1);
    assert.equal(bodies.filter((b) => b.diamonds_awarded === 0).length, 3); // V2: nobody is paid on submit

    const get = (key) => JSON.parse(db.prepare("SELECT value FROM read2lead_account_kv WHERE key=?").get(key).value);
    assert.equal(get(`osad_hw:${CODE_A}`).submissions.length, 1);
    // V2: no pay on submit, so no progress row is even written
    assert.equal(db.prepare("SELECT value FROM read2lead_account_kv WHERE key=?").get(`progress:${CODE_A}`), undefined);
    assert.deepEqual(get(CODE_A).christmas_2026.doors, [1]);
    assert.equal([...bucket.objects.keys()].filter((k) => k.startsWith('osad/subs/')).length, 1);
  } finally {
    mock.timers.reset();
    db.close();
  }
});
