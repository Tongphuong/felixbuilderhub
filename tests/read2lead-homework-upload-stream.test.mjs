// R2L-OSAD-HOMEWORK-PATH VID-1: homework videos stream to R2 in the Pages gateway; the shared account object
// only ever sees two small JSON calls. SYNTHETIC data only (public repo): invented codes, ids and story keys.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { unifiedAccountGateway, UNIFIED_MODE, ACCOUNT_MODE_HEADER, ACCOUNT_PLAN_HEADER } from '../functions/lib/read2lead/account-unified-gateway.mjs';
import { EXISTING_TEST_OBJECT } from '../functions/lib/read2lead/account-gateway.mjs';
import { HOMEWORK_UPLOAD_HEADER } from '../functions/lib/read2lead/homework-upload-gateway.mjs';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { buildHomeworkRecord } from '../functions/api/_homework.js';
import { OSAD_CATALOGUE_KEY } from '../functions/lib/read2lead/osad-homework.mjs';
import { homeworkUploadUrl, uploadContentType } from '../src/lib/r2l-homework.mjs';

const MB = 1024 * 1024;
const PIN = 'c'.repeat(64);
const CODE_A = 'R2L-TESTA-0001';
const CODE_B = 'R2L-TESTB-0002';
const TASK = 'ov_aaaaaa1';
const ORIGIN = 'https://x.test';
const DEC5 = Date.parse('2026-12-05T03:00:00Z');
const CATALOGUE = { schema_version: 1, stories: [{ key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'Invented sentence.', beats: [], video_key: 'osad/stories/L1_Apr_01.mp4' }] };
const osadTask = (id) => ({ id, type: 'osad_video', story_key: 'L1_Apr_01', mode: 'retell' });
const assignedEntry = (task, codes) => ({ task_id: task.id, story_key: task.story_key, mode: task.mode, assigned_at: '2026-12-01T03:00:00.000Z', codes });

// ---- fakes ------------------------------------------------------------------

/** A body of `size` bytes that is produced chunk by chunk and counts how often it was pulled. */
function syntheticBody(size, chunk = 64 * 1024) {
  let sent = 0;
  const state = { pulls: 0 };
  const block = new Uint8Array(chunk);
  const stream = new ReadableStream({
    pull(controller) {
      state.pulls++;
      const n = Math.min(chunk, size - sent);
      if (n <= 0) return controller.close();
      sent += n;
      controller.enqueue(n === chunk ? block : block.subarray(0, n));
    },
  }, { highWaterMark: 0 });
  return { stream, state };
}

/** R2 stand-in whose put() consumes the stream in chunks and never holds more than one. */
function fakeBucket(initial = {}) {
  const objects = new Map(Object.entries(initial));
  const bucket = {
    objects, puts: [], deletes: [], maxChunk: 0, failPut: false, lie: 0,
    async get(key) {
      const data = objects.get(key);
      if (data == null) return null;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(0);
      return { size: bytes.length, httpEtag: '"e"', writeHttpMetadata() {}, body: bytes, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } };
    },
    async put(key, body, options) {
      if (bucket.failPut) throw new Error('r2 down');
      if (typeof body === 'string' || body instanceof Uint8Array || body instanceof Blob || body instanceof ArrayBuffer) { objects.set(key, body); bucket.puts.push(key); return { size: 0 }; }
      assert.ok(body instanceof ReadableStream, 'the gateway must hand the raw stream to R2');
      const reader = body.getReader();
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        bucket.maxChunk = Math.max(bucket.maxChunk, value.byteLength);
      }
      objects.set(key, { size: total, contentType: options?.httpMetadata?.contentType });
      bucket.puts.push(key);
      return { size: total + bucket.lie };
    },
    async delete(key) { bucket.deletes.push(key); objects.delete(key); },
  };
  return bucket;
}

function namespaceOf(fetchImpl) {
  return { idFromName: (name) => { assert.equal(name, EXISTING_TEST_OBJECT); return name; }, get: () => ({ fetch: fetchImpl }) };
}
const receipt = (extra = {}) => ({ 'X-R2L-Account-Host': EXISTING_TEST_OBJECT, [ACCOUNT_MODE_HEADER]: UNIFIED_MODE, [ACCOUNT_PLAN_HEADER]: PIN, ...extra });
const accountJson = (body, status = 200, headers = {}) => Response.json(body, { status, headers: receipt(headers) });
const gatewayEnv = (namespace, bucket) => ({ R2L_ACCOUNT_MODE: UNIFIED_MODE, R2L_ACCOUNT_ROLLOUT_SHA256: PIN, R2L_MAINTENANCE_STATE: namespace, ...(bucket ? { R2L_MEDIA: bucket } : {}) });

function videoRequest({ body, length, type = 'video/mp4', query = `code=${CODE_A}&task_id=${TASK}`, headers = {} }) {
  const all = { 'content-type': type, origin: ORIGIN, cookie: '__Host-r2l_account=synthetic', ...headers };
  if (length !== undefined) all['content-length'] = String(length);
  return new Request(`${ORIGIN}/api/read2lead-homework-submit?${query}`, { method: 'POST', headers: all, body, duplex: 'half' });
}
const run = (request, env) => unifiedAccountGateway({ request, env });

/** Scripted account: records each call; answers per phase. */
function scripted(answers) {
  const calls = [];
  const namespace = namespaceOf(async (request) => {
    const phase = request.headers.get(HOMEWORK_UPLOAD_HEADER);
    const text = await request.text();
    calls.push({ phase, text, headers: request.headers, url: request.url });
    const answer = answers[phase];
    const next = typeof answer === 'function' ? answer(calls.filter((c) => c.phase === phase).length) : answer;
    if (next instanceof Error) throw next;
    return next;
  });
  return { calls, namespace };
}
const GRANT = { ok: true, upload: { id: 'sub_abcdef123456', video_key: `osad/subs/${CODE_A}/2026-12-05-sub_abcdef123456.mp4`, content_type: 'video/mp4' } };
const CREATED = { ok: true, already_submitted: false, submission: { id: GRANT.upload.id }, diamonds_awarded: 0 };

// ---- a REAL account service + REAL handler behind the REAL gateway ----------

function realWorld() {
  const db = new DatabaseSync(':memory:');
  const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const bucket = fakeBucket({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE) });
  const forbidden = { async get() { throw Error('legacy KV must not be reached'); }, async put() { throw Error('legacy KV must not be reached'); } };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { READ2LEAD_CODES: forbidden, READ2LEAD_PROGRESS: forbidden, R2L_MEDIA: bucket } });
  const seen = []; // what the account side received
  const namespace = namespaceOf(async (request) => {
    seen.push({ phase: request.headers.get(HOMEWORK_UPLOAD_HEADER), text: await request.clone().text(), contentType: request.headers.get('content-type') });
    const response = await service(request);
    return new Response(response.body, { status: response.status, headers: new Headers([...response.headers, ...Object.entries(receipt())]) });
  });
  const world = { db, bucket, service, seen, env: gatewayEnv(namespace, bucket) };
  world.ready = async () => {
    await service(new Request(`${ORIGIN}/api/read2lead-osad-video?code=NONE&story=L1_Apr_01`)); // creates the tables
    const put = (ns, key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run(ns, key, JSON.stringify(value));
    put('codes', 'admin:classes:v1', { classes: [{ id: 'class-a', name: 'A', student_codes: [CODE_A, CODE_B] }] });
    put('codes', 'osad_assign:class-a', { schema_version: 1, assignments: [assignedEntry(osadTask(TASK), [CODE_A, CODE_B])] });
    for (const code of [CODE_A, CODE_B]) {
      put('codes', code, { student_profile: { student_name: 'Testa', level: 'L1' }, homework: buildHomeworkRecord({ tasks: [osadTask(TASK)], note_vi: '', photo: null }, null), progress: { current_level: 'L1' } });
    }
  };
  world.record = (code = CODE_A) => { const row = db.prepare('SELECT value FROM read2lead_account_kv WHERE key=?').get(`osad_hw:${code}`); return row ? JSON.parse(row.value) : null; };
  world.mark = (code = CODE_A) => {
    const record = world.record(code);
    record.submissions[0].mark = { diamonds: 1, note: 'ok', marked_at: '2026-12-05T04:00:00.000Z' };
    db.prepare('UPDATE read2lead_account_kv SET value=? WHERE key=?').run(JSON.stringify(record), `osad_hw:${code}`);
  };
  return world;
}
async function withWorld(work) {
  mock.timers.enable({ apis: ['Date'], now: DEC5 });
  const world = realWorld();
  try { await world.ready(); await work(world); } finally { mock.timers.reset(); world.db.close(); }
}

// ---- V1 + V2 ------------------------------------------------------------------

test('V1: a 70 MB upload reaches the REAL account object only as two JSON bodies under 4 KB; R2 consumes it in chunks', async () => {
  await withWorld(async (world) => {
    const size = 70 * MB;
    const { stream, state } = syntheticBody(size);
    const response = await run(videoRequest({ body: stream, length: size }), world.env);
    const body = await response.json();
    assert.equal(response.status, 201, JSON.stringify(body));
    assert.equal(body.already_submitted, false);
    assert.equal(world.seen.length, 2, 'the account object is called exactly twice');
    assert.deepEqual(world.seen.map((c) => c.phase), ['begin', 'finish']);
    for (const call of world.seen) {
      assert.ok(call.text.length < 4096, `account body ${call.text.length} bytes`);
      assert.equal(call.contentType, 'application/json');
      assert.doesNotThrow(() => JSON.parse(call.text));
    }
    assert.equal(world.bucket.puts.length, 1);
    const stored = world.bucket.objects.get(world.bucket.puts[0]);
    assert.equal(stored.size, size);
    assert.ok(world.bucket.maxChunk <= 64 * 1024, 'consumed in chunks, never buffered whole');
    assert.ok(state.pulls > 1000);
    const record = world.record();
    assert.equal(record.submissions.length, 1);
    assert.equal(record.submissions[0].video_key, world.bucket.puts[0]);
    assert.equal(record.submissions[0].size, size);
    assert.match(record.submissions[0].video_key, new RegExp(`^osad/subs/${CODE_A}/2026-12-05-sub_[a-z0-9]{12}\\.mp4$`));
  });
});

test('V2: first submit 201, double tap 200 without reading the body, replace 200 deletes the old video after commit, marked 409 before any upload', async () => {
  await withWorld(async (world) => {
    const first = syntheticBody(MB);
    const r1 = await run(videoRequest({ body: first.stream, length: MB }), world.env);
    assert.equal(r1.status, 201);
    const oldKey = world.record().submissions[0].video_key;

    const again = syntheticBody(MB);
    const r2 = await run(videoRequest({ body: again.stream, length: MB }), world.env);
    assert.equal(r2.status, 200);
    assert.equal((await r2.json()).already_submitted, true);
    assert.equal(again.state.pulls, 0, 'the double tap never read the body');
    assert.equal(world.bucket.puts.length, 1);

    const swap = syntheticBody(2 * MB);
    const r3 = await run(videoRequest({ body: swap.stream, length: 2 * MB, query: `code=${CODE_A}&task_id=${TASK}&replace=1` }), world.env);
    const b3 = await r3.json();
    assert.equal(r3.status, 200, JSON.stringify(b3));
    assert.equal(b3.replaced, true);
    assert.equal(world.bucket.puts.length, 2);
    assert.ok(world.bucket.deletes.includes(oldKey), 'old video deleted after the commit');
    assert.equal(world.bucket.objects.has(oldKey), false);
    const newKey = world.record().submissions[0].video_key;
    assert.notEqual(newKey, oldKey);
    assert.ok(world.bucket.objects.has(newKey));

    world.mark();
    const late = syntheticBody(MB);
    const r4 = await run(videoRequest({ body: late.stream, length: MB, query: `code=${CODE_A}&task_id=${TASK}&replace=1` }), world.env);
    assert.equal(r4.status, 409);
    assert.equal((await r4.json()).error, 'already_marked');
    assert.equal(late.state.pulls, 0, 'refused before any upload');
    assert.equal(world.bucket.puts.length, 2);
  });
});

// ---- V3 -------------------------------------------------------------------------

test('V3: every up-front refusal makes no account call and reads no body', async () => {
  const cases = [
    ['no content-length', { length: undefined }, 411, 'length_required'],
    ['non-numeric content-length', { length: 'abc' }, 411, 'length_required'],
    ['zero length', { length: 0 }, 400, 'video_empty'],
    ['over 80 MB', { length: 80 * MB + 1 }, 413, 'video_too_large'],
    ['type not allowed', { length: MB, type: 'video/x-flv' }, 415, 'video_type_invalid'],
  ];
  for (const [name, options, status, error] of cases) {
    const account = scripted({});
    const { stream, state } = syntheticBody(MB);
    const bucket = fakeBucket();
    const response = await run(videoRequest({ body: stream, ...options }), gatewayEnv(account.namespace, bucket));
    const body = await response.json();
    assert.equal(response.status, status, name);
    assert.equal(body.error, error, name);
    assert.match(body.message, /con|Con/, name + ' (Vietnamese, addressed to con)');
    assert.equal(account.calls.length, 0, name);
    assert.equal(state.pulls, 0, name);
    assert.equal(bucket.puts.length, 0, name);
  }
  const account = scripted({});
  const { stream, state } = syntheticBody(MB);
  const response = await run(videoRequest({ body: stream, length: MB }), gatewayEnv(account.namespace, null));
  assert.equal(response.status, 503, 'no R2L_MEDIA binding');
  assert.equal(account.calls.length, 0);
  assert.equal(state.pulls, 0);
});

test('V3: a refusal at begin (not assigned) comes back unchanged and the video is never uploaded', async () => {
  const refusal = { ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao cho lớp của con.' };
  const account = scripted({ begin: accountJson(refusal, 403) });
  const bucket = fakeBucket();
  const { stream, state } = syntheticBody(MB);
  const response = await run(videoRequest({ body: stream, length: MB }), gatewayEnv(account.namespace, bucket));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), refusal);
  assert.equal(account.calls.length, 1);
  assert.equal(state.pulls, 0);
  assert.equal(bucket.puts.length, 0);
});

// ---- V4 -------------------------------------------------------------------------

test('V4: a client-sent trusted header is stripped everywhere; only the gateway sets it, per phase', async () => {
  // an ordinary request carrying the header
  const plain = scripted({ undefined: accountJson({ ok: true }) });
  await run(new Request(`${ORIGIN}/api/read2lead-progress?code=${CODE_A}`, { headers: { [HOMEWORK_UPLOAD_HEADER]: 'finish' } }), gatewayEnv(plain.namespace, fakeBucket()));
  assert.equal(plain.calls.length, 1);
  assert.equal(plain.calls[0].phase, null);
  // a raw upload that claims to be "finish": the account still sees begin first
  const account = scripted({ begin: accountJson(GRANT), finish: accountJson(CREATED, 201) });
  const { stream } = syntheticBody(MB);
  await run(videoRequest({ body: stream, length: MB, headers: { [HOMEWORK_UPLOAD_HEADER]: 'finish' } }), gatewayEnv(account.namespace, fakeBucket()));
  assert.deepEqual(account.calls.map((c) => c.phase), ['begin', 'finish']);
  // forwarded identity headers kept, hop headers dropped, no query on the account call
  const begin = account.calls[0];
  assert.equal(begin.headers.get('origin'), ORIGIN);
  assert.equal(begin.headers.get('cookie'), '__Host-r2l_account=synthetic');
  assert.equal(begin.headers.get('content-type'), 'application/json');
  assert.equal(begin.headers.get('range'), null);
  assert.equal(new URL(begin.url).search, '');
  assert.deepEqual(JSON.parse(begin.text), { code: CODE_A, task_id: TASK, replace: false, size: MB, content_type: 'video/mp4' });
});

test('V4: the handler refuses another kid\'s key, a wrong pattern, JSON without the header and a raw video without the header', async () => {
  await withWorld(async (world) => {
    const call = (headers, body, type = 'application/json') => world.service(new Request(`${ORIGIN}/api/read2lead-homework-submit`, {
      method: 'POST', headers: { 'content-type': type, origin: ORIGIN, ...headers }, body,
    }));
    const finish = (video_key, extra = {}) => call({ [HOMEWORK_UPLOAD_HEADER]: 'finish' }, JSON.stringify({
      code: CODE_A, task_id: TASK, replace: false, video_key, id: 'sub_abcdef123456', size: 100, content_type: 'video/mp4', ...extra,
    }));
    const bad = [
      `osad/subs/${CODE_B}/2026-12-05-sub_abcdef123456.mp4`, // another kid's folder
      `osad/subs/${CODE_A}/2026-12-05-sub_zzzzzzzzzzzz.mp4`, // id does not match
      `osad/subs/${CODE_A}/2026-12-05-sub_abcdef123456.webm`, // extension does not match the type
      `osad/subs/${CODE_A}/../${CODE_B}/2026-12-05-sub_abcdef123456.mp4`,
      `osad/stories/L1_Apr_01.mp4`,
      `osad/subs/${CODE_A}/12-05-sub_abcdef123456.mp4`,
    ];
    for (const key of bad) {
      const res = await finish(key);
      assert.equal(res.status, 400, key);
    }
    assert.equal(world.record(), null, 'nothing was recorded');
    const noHeader = await call({}, JSON.stringify({ code: CODE_A, task_id: TASK, size: 100, content_type: 'video/mp4' }));
    assert.equal(noHeader.status, 400);
    assert.equal((await noHeader.json()).error, 'invalid_form');
    const rawVideo = await call({ 'content-length': '10' }, new Uint8Array(10), 'video/mp4');
    assert.equal(rawVideo.status, 503);
    assert.equal((await rawVideo.json()).error, 'upload_busy');
    // and the good key works
    const ok = await finish(`osad/subs/${CODE_A}/2026-12-05-sub_abcdef123456.mp4`);
    assert.equal(ok.status, 201);
  });
});

// ---- V5 -------------------------------------------------------------------------

test('V5: an R2 failure or a short write deletes the object, records nothing and never calls finish', async () => {
  for (const mode of ['throws', 'size']) {
    const account = scripted({ begin: accountJson(GRANT), finish: accountJson(CREATED, 201) });
    const bucket = fakeBucket();
    if (mode === 'throws') bucket.failPut = true; else bucket.lie = -1;
    const { stream } = syntheticBody(MB);
    const response = await run(videoRequest({ body: stream, length: MB }), gatewayEnv(account.namespace, bucket));
    assert.equal(response.status, 502, mode);
    const body = await response.json();
    assert.equal(body.error, 'storage_error');
    assert.match(body.message, /Con /);
    assert.deepEqual(account.calls.map((c) => c.phase), ['begin'], mode);
    assert.deepEqual(bucket.deletes, [GRANT.upload.video_key], mode);
    assert.equal(JSON.stringify(body).includes(CODE_A), false, 'no code echoed');
    assert.equal(JSON.stringify(body).includes(GRANT.upload.video_key), false, 'no key echoed');
  }
});

test('V5: a definite finish refusal (or already_submitted) deletes the new object; an ambiguous one keeps it', async () => {
  const definite = [
    accountJson({ ok: false, error: 'already_marked' }, 409),
    accountJson({ ok: true, already_submitted: true }, 200),
    accountJson({ ok: false, error: 'storage_error' }, 502),
  ];
  for (const refusal of definite) {
    const account = scripted({ begin: accountJson(GRANT), finish: refusal });
    const bucket = fakeBucket();
    const { stream } = syntheticBody(MB);
    const response = await run(videoRequest({ body: stream, length: MB }), gatewayEnv(account.namespace, bucket));
    assert.equal(response.status, refusal.status);
    assert.deepEqual(bucket.deletes, [GRANT.upload.video_key]);
  }
  const ambiguous = [
    accountJson({ code: 'account_host_unavailable' }, 503), // post-commit failure with good receipts
    accountJson({ ok: false, error: 'account_transaction_unavailable' }, 503),
    new Response('upstream exploded', { status: 500, headers: receipt() }),
    new Error('network'),
    Response.json(CREATED, { status: 201, headers: receipt({ [ACCOUNT_PLAN_HEADER]: 'd'.repeat(64) }) }),
    Response.json(CREATED, { status: 201 }), // no receipt at all
  ];
  for (const outcome of ambiguous) {
    const account = scripted({ begin: accountJson(GRANT), finish: outcome });
    const bucket = fakeBucket();
    const { stream } = syntheticBody(MB);
    const response = await run(videoRequest({ body: stream, length: MB }), gatewayEnv(account.namespace, bucket));
    assert.ok(response.status >= 500);
    assert.deepEqual(bucket.deletes, [], 'the record may have been committed: keep the object');
    assert.ok(bucket.objects.has(GRANT.upload.video_key));
  }
});

test('V5: finish retries account_changed_retry up to two more times, then passes the final response through (with its cookie)', async () => {
  const retry = () => accountJson({ ok: false, error: 'account_changed_retry' }, 409);
  const account = scripted({ begin: accountJson(GRANT), finish: (n) => (n < 3 ? retry() : accountJson(CREATED, 201, { 'Set-Cookie': '__Host-r2l_account=fresh; Path=/' })) });
  const bucket = fakeBucket();
  const { stream } = syntheticBody(MB);
  const response = await run(videoRequest({ body: stream, length: MB }), gatewayEnv(account.namespace, bucket));
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('set-cookie'), '__Host-r2l_account=fresh; Path=/');
  assert.equal(account.calls.filter((c) => c.phase === 'finish').length, 3);
  assert.deepEqual(bucket.deletes, []);
  // a fourth retry is not attempted
  const stuck = scripted({ begin: accountJson(GRANT), finish: retry });
  const { stream: again } = syntheticBody(MB);
  const refused = await run(videoRequest({ body: again, length: MB }), gatewayEnv(stuck.namespace, fakeBucket()));
  assert.equal(refused.status, 409);
  assert.equal(stuck.calls.filter((c) => c.phase === 'finish').length, 3);
});

// ---- V6 -------------------------------------------------------------------------

test('V6: multipart at or under 25 MB still works through the gateway; above 25 MB is a 413 with no account call', async () => {
  await withWorld(async (world) => {
    const form = new FormData();
    form.set('code', CODE_A); form.set('task_id', TASK);
    form.set('video', new File([new Uint8Array(64)], 'v.mp4', { type: 'video/mp4' }));
    const request = new Request(`${ORIGIN}/api/read2lead-homework-submit`, { method: 'POST', headers: { origin: ORIGIN }, body: form });
    const response = await run(request, world.env);
    assert.equal(response.status, 201, await response.clone().text());
    assert.equal(world.seen.length, 1);
    assert.equal(world.seen[0].phase, null);
  });
  const account = scripted({});
  const { stream, state } = syntheticBody(MB);
  const big = new Request(`${ORIGIN}/api/read2lead-homework-submit`, {
    method: 'POST', body: stream, duplex: 'half',
    headers: { 'content-type': 'multipart/form-data; boundary=zz', 'content-length': String(25 * MB + 1), origin: ORIGIN },
  });
  const response = await run(big, gatewayEnv(account.namespace, fakeBucket()));
  assert.equal(response.status, 413);
  assert.equal((await response.json()).message, 'Con tải lại trang rồi gửi lại nhé.');
  assert.equal(account.calls.length, 0);
  assert.equal(state.pulls, 0);
});

// ---- V7 -------------------------------------------------------------------------

test('V7: the client sends the raw Blob with the right type; odd or empty blob types fall back to the file extension', () => {
  assert.equal(uploadContentType({ type: 'video/webm;codecs=vp9' }, 'a.webm'), 'video/webm');
  assert.equal(uploadContentType({ type: 'video/quicktime' }, 'a.mov'), 'video/quicktime');
  assert.equal(uploadContentType({ type: '' }, 'IMG_1.MOV'), 'video/quicktime');
  assert.equal(uploadContentType({ type: '' }, 'clip.webm'), 'video/webm');
  assert.equal(uploadContentType({ type: 'application/octet-stream' }, 'clip.mp4'), 'video/mp4');
  assert.equal(uploadContentType({ type: '' }, 'noext'), 'video/mp4');
  const url = new URL(homeworkUploadUrl({ code: CODE_A, taskId: TASK, replace: true }), ORIGIN);
  assert.equal(url.pathname, '/api/read2lead-homework-submit');
  assert.equal(url.searchParams.get('code'), CODE_A);
  assert.equal(url.searchParams.get('task_id'), TASK);
  assert.equal(url.searchParams.get('replace'), '1');
  assert.equal(new URL(homeworkUploadUrl({ code: CODE_A, taskId: TASK }), ORIGIN).searchParams.has('replace'), false);

  const script = readFileSync(new URL('../src/scripts/read2lead-homework.ts', import.meta.url), 'utf8');
  const upload = script.slice(script.indexOf('function upload()'), script.indexOf('function setPct'));
  assert.match(upload, /homeworkUploadUrl\(/);
  assert.match(upload, /setRequestHeader\('Content-Type', uploadContentType\(blob, blobName\)\)/);
  assert.match(upload, /xhr\.send\(blob\)/);
  assert.doesNotMatch(upload, /FormData/);
  assert.match(upload, /xhr\.upload\.onprogress/); // progress bar kept
  assert.match(upload, /'Gửi lại'/); // retry keeps the video
});
