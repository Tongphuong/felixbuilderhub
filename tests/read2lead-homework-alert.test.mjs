// R2L-HW-ALERT lane S: the teacher's Telegram alert for every homework video, and the "waiting" inbox.
// SYNTHETIC data only (public repo): invented names, codes, titles. No real Telegram call: a fake fetch.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { unifiedAccountGateway, UNIFIED_MODE, ACCOUNT_MODE_HEADER, ACCOUNT_PLAN_HEADER } from '../functions/lib/read2lead/account-unified-gateway.mjs';
import { EXISTING_TEST_OBJECT } from '../functions/lib/read2lead/account-gateway.mjs';
import { HOMEWORK_UPLOAD_HEADER, streamHomeworkVideo } from '../functions/lib/read2lead/homework-upload-gateway.mjs';
import { buildHomeworkAlert, lookupAndSendHomeworkAlert, sendHomeworkAlert } from '../functions/lib/read2lead/homework-alert.mjs';
import { countWaiting, listWaiting } from '../functions/lib/read2lead/homework-inbox.mjs';
import { onRequestGet as inboxGet } from '../functions/api/admin/osad-inbox.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { buildHomeworkRecord } from '../functions/api/_homework.js';
import { OSAD_CATALOGUE_KEY } from '../functions/lib/read2lead/osad-homework.mjs';

const MB = 1024 * 1024;
const PIN = 'd'.repeat(64);
const ORIGIN = 'https://x.test';
const DEC5 = Date.parse('2026-12-05T03:00:00Z');
const CODE_A = 'R2L-ALERTA-0001';
const CODE_B = 'R2L-ALERTB-0002';
const TOKEN = 'invented-bot-token-123';
const CHAT = '777000111';
const ADMIN_PASSWORD = 'invented-admin-password';
const TASK = 'ov_alert001';
const CATALOGUE = { schema_version: 1, stories: [{ key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'Invented sentence.', beats: [], video_key: 'osad/stories/L1_Apr_01.mp4' }] };
const osadTask = (id) => ({ id, type: 'osad_video', story_key: 'L1_Apr_01', mode: 'retell' });
const assignedEntry = (task, codes) => ({ task_id: task.id, story_key: task.story_key, mode: task.mode, assigned_at: '2026-12-01T03:00:00.000Z', codes });
const KEYS = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT };

// ---- fakes ------------------------------------------------------------------

function body(size) {
  let sent = 0;
  return new ReadableStream({ pull(c) { const n = Math.min(65536, size - sent); if (n <= 0) return c.close(); sent += n; c.enqueue(new Uint8Array(n)); } }, { highWaterMark: 0 });
}
function fakeBucket(initial = {}) {
  const objects = new Map(Object.entries(initial));
  return {
    objects, puts: [], deletes: [],
    async get(key) { const d = objects.get(key); if (d == null) return null; const bytes = new TextEncoder().encode(String(d)); return { size: bytes.length, async json() { return JSON.parse(String(d)); } }; },
    async put(key, stream) {
      if (typeof stream === 'string' || stream instanceof Blob) { objects.set(key, stream); this.puts.push(key); return { size: 0 }; }
      let total = 0; const reader = stream.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; }
      objects.set(key, { size: total }); this.puts.push(key); return { size: total };
    },
    async delete(key) { this.deletes.push(key); objects.delete(key); },
    async list({ prefix = '' } = {}) { return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const namespaceOf = (fetchImpl) => ({ idFromName: () => EXISTING_TEST_OBJECT, get: () => ({ fetch: fetchImpl }) });
const receipt = () => ({ 'X-R2L-Account-Host': EXISTING_TEST_OBJECT, [ACCOUNT_MODE_HEADER]: UNIFIED_MODE, [ACCOUNT_PLAN_HEADER]: PIN });
const accountJson = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...receipt(), ...headers } });
const gatewayEnv = (namespace, bucket, extra = {}) => ({ R2L_ACCOUNT_MODE: UNIFIED_MODE, R2L_ACCOUNT_ROLLOUT_SHA256: PIN, R2L_MAINTENANCE_STATE: namespace, R2L_MEDIA: bucket, ...extra });

function videoRequest({ size = MB, type = 'video/mp4', query, code = CODE_A, headers = {} } = {}) {
  return new Request(`${ORIGIN}/api/read2lead-homework-submit?${query ?? `code=${code}&task_id=${TASK}`}`, {
    method: 'POST', headers: { 'content-type': type, 'content-length': String(size), origin: ORIGIN, cookie: '__Host-r2l_account=synthetic', ...headers },
    body: body(size), duplex: 'half',
  });
}

/** Telegram stand-in. `behaviour(callNumber)` returns a Response, throws, or never settles. `gate` holds every answer. */
function telegram(behaviour = () => Response.json({ ok: true })) {
  const t = { calls: [], settled: 0, release: null };
  const gate = new Promise((resolve) => { t.release = resolve; });
  t.gateOpen = false;
  t.fetchImpl = async (url, init) => {
    t.calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    await gate;
    const out = await behaviour(t.calls.length);
    t.settled++;
    return out;
  };
  return t;
}

/** A REAL account service + REAL handler behind the REAL gateway, with a context that records waitUntil. */
function world({ nameB = 'Testb', apis = ['Date'], hangAlert = false, failGamesRead = false, damageAssignOnAlert = false } = {}) {
  mock.timers.enable({ apis, now: DEC5 });
  const db = new DatabaseSync(':memory:');
  const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const bucket = fakeBucket({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE) });
  // R2L-GAME-RESULTS: `failGamesRead` makes a REAL storage read throw (the games read of the assignment row), but only for an
  // `alert` phase without `basic`, so the kid's save is untouched. `damageAssignOnAlert` breaks that row's JSON instead.
  let armed = false;
  const serviceDb = new Proxy(db, {
    get(target, prop) {
      const value = target[prop];
      if (typeof value !== 'function') return value;
      if (prop !== 'prepare') return value.bind(target);
      return (sql) => new Proxy(target.prepare(sql), {
        get(statement, name) {
          const fn = statement[name];
          if (typeof fn !== 'function') return fn;
          return (...args) => { if (armed && JSON.stringify(args).includes('osad_assign:class-a')) throw new Error('synthetic storage read failure'); return fn.apply(statement, args); };
        },
      });
    },
  });
  const forbidden = { async get() { throw Error('legacy KV must not be reached'); }, async put() { throw Error('legacy KV must not be reached'); } };
  const service = createRead2LeadAccountService({ db: serviceDb, transaction, infrastructure: { ADMIN_PASSWORD, READ2LEAD_CODES: forbidden, READ2LEAD_PROGRESS: forbidden, R2L_MEDIA: bucket } });
  const alertBodies = [];
  const namespace = namespaceOf(async (request) => {
    if (hangAlert && request.headers.get(HOMEWORK_UPLOAD_HEADER) === 'alert') return new Promise(() => {});
    const isAlert = request.headers.get(HOMEWORK_UPLOAD_HEADER) === 'alert';
    let alertBody = null;
    if (isAlert) { alertBody = await request.clone().json().catch(() => null); alertBodies.push(alertBody); }
    if (isAlert && damageAssignOnAlert) db.prepare('UPDATE read2lead_account_kv SET value=? WHERE key=?').run('[broken', 'osad_assign:class-a');
    armed = failGamesRead && isAlert && alertBody?.basic !== true;
    let response;
    try { response = await service(request); } finally { armed = false; }
    return new Response(response.body, { status: response.status, headers: new Headers([...response.headers, ...Object.entries(receipt())]) });
  });
  const w = { db, bucket, service, alertBodies, pending: [], env: gatewayEnv(namespace, bucket, KEYS) };
  w.ready = async () => {
    await service(new Request(`${ORIGIN}/api/read2lead-osad-video?code=NONE&story=L1_Apr_01`));
    const put = (key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', key, JSON.stringify(value));
    w.put = put;
    put('admin:classes:v1', { classes: [{ id: 'class-a', name: 'Lớp Sao Mai', student_codes: [CODE_A, CODE_B] }] });
    put('osad_assign:class-a', { schema_version: 1, assignments: [assignedEntry(osadTask(TASK), [CODE_A, CODE_B])] });
    const kid = (name) => ({ student_profile: { ...(name ? { student_name: name } : {}), level: 'L1' }, homework: buildHomeworkRecord({ tasks: [osadTask(TASK)], note_vi: '', photo: null }, null), progress: { current_level: 'L1' } });
    put(CODE_A, kid('Testa'));
    put(CODE_B, kid(nameB));
  };
  w.record = (code = CODE_A) => { const row = db.prepare('SELECT value FROM read2lead_account_kv WHERE key=?').get(`osad_hw:${code}`); return row ? JSON.parse(row.value) : null; };
  w.mark = (code = CODE_A) => {
    const record = w.record(code);
    record.submissions[0].mark = { diamonds: 1, note: 'ok', marked_at: '2026-12-05T04:00:00.000Z' };
    db.prepare('UPDATE read2lead_account_kv SET value=? WHERE key=?').run(JSON.stringify(record), `osad_hw:${code}`);
  };
  /** Runs one request through the real gateway. Returns { response, text, data }. */
  w.run = async (request, tg) => {
    const response = await unifiedAccountGateway({ request, env: w.env, fetchImpl: tg?.fetchImpl, waitUntil: (p) => w.pending.push(p) });
    const text = await response.text();
    let data = null; try { data = JSON.parse(text); } catch { /* not json */ }
    return { response, text, data };
  };
  w.admin = (path) => w.service(new Request(`${ORIGIN}${path}`, { headers: { Authorization: 'Basic ' + btoa('founder:' + ADMIN_PASSWORD) } }));
  w.close = () => { mock.timers.reset(); db.close(); };
  return w;
}
async function inWorld(options, work) {
  if (typeof options === 'function') { work = options; options = {}; }
  const w = world(options);
  try { await w.ready(); await work(w); } finally { w.close(); }
}
const settleAlerts = (w) => Promise.all(w.pending);
const stable = (r) => ({ status: r.response.status, headers: [...r.response.headers].filter(([k]) => k !== 'content-length').sort(), data: JSON.parse(JSON.stringify(r.data, (k, v) => (k === 'id' && typeof v === 'string' && v.startsWith('sub_') ? 'sub_X' : v))) });

// ---- the message itself -------------------------------------------------------

const SAMPLE = { student_name: 'Testa', class_id: 'class-a', class_name: 'Lớp Sao Mai', title: 'Zorp Visits The Moon', sub_id: 'sub_abcdef123456', replaced: false, waiting: 3 };

test('builder: exact Telegram body for a new video and for a re-filmed one', () => {
  const body = buildHomeworkAlert({ alert: SAMPLE, chatId: CHAT, origin: ORIGIN });
  assert.deepEqual(body, {
    chat_id: CHAT,
    text: '🎬 Testa (Lớp Sao Mai) vừa nộp video\n“Zorp Visits The Moon” · Đang chờ chấm: 3 video',
    entities: [{ type: 'bold', offset: 3, length: 5 }],
    reply_markup: { inline_keyboard: [[{ text: '👉 Mở để chấm', url: 'https://x.test/admin/classes?class=class-a&mark=1&sub=sub_abcdef123456' }]] },
  });
  assert.equal('parse_mode' in body, false);
  assert.match(buildHomeworkAlert({ alert: { ...SAMPLE, replaced: true }, chatId: CHAT, origin: ORIGIN }).text, /^🎬 Testa \(Lớp Sao Mai\) vừa nộp lại video\n/);
  const none = buildHomeworkAlert({ alert: { ...SAMPLE, waiting: null }, chatId: CHAT, origin: ORIGIN });
  assert.equal(none.text.split('\n')[1], '“Zorp Visits The Moon”');
});

test('builder: bold covers exactly the name even with emoji; truncation never splits a surrogate pair; control chars become spaces', () => {
  const emojiName = '🌟Mia🌟';
  const b = buildHomeworkAlert({ alert: { ...SAMPLE, student_name: emojiName }, chatId: CHAT, origin: ORIGIN });
  const [e] = b.entities;
  assert.equal(b.text.slice(e.offset, e.offset + e.length), emojiName); // slice() counts UTF-16 units, like Telegram
  assert.equal(e.length, emojiName.length);
  assert.equal(e.offset, 3);

  const long = buildHomeworkAlert({ alert: { ...SAMPLE, student_name: '🌟'.repeat(80), class_name: 'C'.repeat(90), title: 'T'.repeat(300) }, chatId: CHAT, origin: ORIGIN });
  const [le] = long.entities;
  assert.equal(long.text.slice(le.offset, le.offset + le.length), '🌟'.repeat(60));
  assert.doesNotMatch(long.text, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/, 'no lone surrogate');
  assert.match(long.text, new RegExp(`\\(${'C'.repeat(60)}\\)`));
  assert.ok(long.text.includes('“' + 'T'.repeat(120) + '”'));

  const dirty = buildHomeworkAlert({ alert: { ...SAMPLE, student_name: '  Ann\nBo\u0007 ', title: 'A\r\nB' }, chatId: CHAT, origin: ORIGIN });
  assert.equal(dirty.text.split('\n').length, 2);
  assert.ok(dirty.text.startsWith('🎬 Ann Bo (Lớp Sao Mai)'));
  assert.ok(dirty.text.includes('“A  B”'));
  assert.equal(dirty.text.slice(dirty.entities[0].offset, dirty.entities[0].offset + dirty.entities[0].length), 'Ann Bo');
});

test('builder: the link is URL-encoded and the code never appears', () => {
  const b = buildHomeworkAlert({ alert: { ...SAMPLE, class_id: 'lop a&b', sub_id: 'sub_x y' }, chatId: CHAT, origin: ORIGIN + '/' });
  assert.equal(b.reply_markup.inline_keyboard[0][0].url, 'https://x.test/admin/classes?class=lop%20a%26b&mark=1&sub=sub_x%20y');
  assert.equal(JSON.stringify(b).includes(CODE_A), false);
});

// ---- the sender ------------------------------------------------------------------

test('sender: missing keys -> false, no call; success -> true with one call', async () => {
  const calls = [];
  const fetchImpl = async (u, i) => { calls.push([u, i]); return Response.json({ ok: true }); };
  assert.equal(await sendHomeworkAlert({ env: {}, alert: SAMPLE, origin: ORIGIN, fetchImpl, log() {} }), false);
  assert.equal(await sendHomeworkAlert({ env: { TELEGRAM_BOT_TOKEN: TOKEN }, alert: SAMPLE, origin: ORIGIN, fetchImpl, log() {} }), false);
  assert.equal(calls.length, 0);
  assert.equal(await sendHomeworkAlert({ env: KEYS, alert: SAMPLE, origin: ORIGIN, fetchImpl, log() {} }), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], `https://api.telegram.org/bot${TOKEN}/sendMessage`);
});

test('sender: one retry on network error, 429 and 5xx; none on another 4xx; never rejects; logs a status only', async () => {
  const scenarios = [
    ['network error', () => { throw new Error(`boom ${TOKEN} Testa ${CODE_A}`); }, 2, false, 'network'],
    ['500 then 500', () => new Response('x', { status: 500 }), 2, false, 500],
    ['429 then ok', (n) => (n === 1 ? new Response('x', { status: 429 }) : Response.json({ ok: true })), 2, true, null],
    ['502 then ok', (n) => (n === 1 ? new Response('x', { status: 502 }) : Response.json({ ok: true })), 2, true, null],
    ['400 is final', () => new Response('x', { status: 400 }), 1, false, 400],
    ['403 is final', () => new Response('x', { status: 403 }), 1, false, 403],
  ];
  for (const [name, behave, expectCalls, expectResult, expectStatus] of scenarios) {
    let n = 0; const logs = [];
    const result = await sendHomeworkAlert({ env: KEYS, alert: SAMPLE, origin: ORIGIN, log: (...a) => logs.push(a), fetchImpl: async () => behave(++n) });
    assert.equal(n, expectCalls, name);
    assert.equal(result, expectResult, name);
    if (!expectResult) assert.deepEqual(logs, [['homework-alert', expectStatus]], name);
    else assert.deepEqual(logs, [], name);
    const logged = JSON.stringify(logs);
    for (const secret of [TOKEN, 'Testa', CODE_A, 'x.test', CHAT]) assert.equal(logged.includes(secret), false, `${name}: log must not hold ${secret}`);
  }
  // even a fetch that throws synchronously, or a log that throws, cannot reject
  assert.equal(await sendHomeworkAlert({ env: KEYS, alert: SAMPLE, origin: ORIGIN, fetchImpl: () => { throw Error('sync'); }, log() { throw Error('log'); } }), false);
});

test('sender: a hanging Telegram times out (injected short timeout), retries once, returns false', async () => {
  let n = 0;
  const started = Date.now();
  const result = await sendHomeworkAlert({ env: KEYS, alert: SAMPLE, origin: ORIGIN, timeoutMs: 15, log() {}, fetchImpl: () => { n++; return new Promise(() => {}); } });
  assert.equal(result, false);
  assert.equal(n, 2);
  assert.ok(Date.now() - started < 2000);
});

// ---- A1: one message, right content, through the real gateway + real service ---------

test('A1: a new video sends exactly one message with name, class, story, count and the right button; the kid sees no alert', async () => {
  await inWorld(async (w) => {
    const tg = telegram();
    tg.release();
    const r = await w.run(videoRequest(), tg);
    await settleAlerts(w);
    assert.equal(r.response.status, 201, r.text);
    assert.equal('alert' in r.data, false);
    assert.equal(r.data.already_submitted, false);
    const subId = w.record().submissions[0].id;
    assert.equal(tg.calls.length, 1);
    assert.equal(tg.calls[0].url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
    assert.deepEqual(tg.calls[0].body, {
      chat_id: CHAT,
      text: '🎬 Testa (Lớp Sao Mai) vừa nộp video\n“Zorp Visits The Moon” · Đang chờ chấm: 1 video',
      entities: [{ type: 'bold', offset: 3, length: 5 }],
      reply_markup: { inline_keyboard: [[{ text: '👉 Mở để chấm', url: `https://x.test/admin/classes?class=class-a&mark=1&sub=${subId}` }]] },
    });
    // A5: the code and the R2 key (it contains the code) are nowhere in what was sent
    const sent = tg.calls[0].url + tg.calls[0].init.body;
    assert.equal(sent.includes(CODE_A), false);
    assert.equal(sent.includes(w.record().submissions[0].video_key), false);
    assert.equal(r.text.includes(CODE_A), false);

    // filming again (not marked) -> "vừa nộp lại video", still one message, waiting stays 1
    const again = await w.run(videoRequest({ query: `code=${CODE_A}&task_id=${TASK}&replace=1` }), tg);
    await settleAlerts(w);
    assert.equal(again.response.status, 200, again.text);
    assert.equal(again.data.replaced, true);
    assert.equal(tg.calls.length, 2);
    assert.equal(tg.calls[1].body.text, '🎬 Testa (Lớp Sao Mai) vừa nộp lại video\n“Zorp Visits The Moon” · Đang chờ chấm: 1 video');
    assert.equal('alert' in again.data, false);
    assert.ok(tg.calls[1].body.reply_markup.inline_keyboard[0][0].url.endsWith(`sub=${w.record().submissions[0].id}`));
  });
});

test('A1: the count includes the other kid; a kid without a name is "Một bạn"', async () => {
  await inWorld({ nameB: null }, async (w) => {
    const tg = telegram(); tg.release();
    await w.run(videoRequest(), tg);
    await w.run(videoRequest({ code: CODE_B, query: `code=${CODE_B}&task_id=${TASK}` }), tg);
    await settleAlerts(w);
    assert.equal(tg.calls.length, 2);
    assert.match(tg.calls[0].body.text, /Đang chờ chấm: 1 video$/);
    assert.equal(tg.calls[1].body.text.split('\n')[0], '🎬 Một bạn (Lớp Sao Mai) vừa nộp video');
    assert.match(tg.calls[1].body.text, /Đang chờ chấm: 2 video$/);
    for (const call of tg.calls) assert.equal((call.url + call.init.body).includes(CODE_B), false, 'A5: the code of a nameless kid never goes into the message');
  });
});

// ---- A2: Telegram trouble never changes the kid's answer ---------------------------------

test('A2: Telegram rejecting, 500, 429, hanging or missing keys -> the identical answer, returned before Telegram settles, homework saved', async () => {
  let reference;
  await inWorld(async (w) => { const tg = telegram(); tg.release(); const r = await w.run(videoRequest(), tg); await settleAlerts(w); reference = stable(r); });
  const variants = [
    ['rejects', () => { throw new Error('network down'); }],
    ['500', () => new Response('no', { status: 500 })],
    ['429', () => new Response('slow down', { status: 429 })],
    ['no keys', null],
    ['hangs', () => new Promise(() => {})],
  ];
  for (const [name, behave] of variants) {
    const errors = mock.method(console, 'error', () => {});
    try {
      await inWorld({ apis: name === 'hangs' ? ['Date', 'setTimeout'] : ['Date'] }, async (w) => {
        if (!behave) w.env = { ...w.env, TELEGRAM_BOT_TOKEN: undefined, TELEGRAM_CHAT_ID: undefined };
        const tg = telegram(behave ?? undefined);
        const r = await w.run(videoRequest(), tg);
        assert.equal(tg.settled, 0, `${name}: the kid's answer was ready before Telegram answered`);
        assert.deepEqual(stable(r), reference, name);
        assert.equal(Object.hasOwn(r.data, 'alert'), false, name);
        assert.equal(w.record().submissions.length, 1, `${name}: homework saved`);
        if (name !== 'hangs') tg.release();
        if (name === 'hangs') { for (let i = 0; i < 3; i++) { await new Promise((res) => setImmediate(res)); mock.timers.tick(5000); } }
        assert.equal((await settleAlerts(w)).length, 1, name);
        assert.equal(tg.calls.length, name === 'no keys' ? 0 : 2, name); // one try + one retry (network, 429, 5xx, timeout)
        const logged = JSON.stringify(errors.mock.calls.map((c) => c.arguments));
        for (const secret of [TOKEN, 'Testa', CODE_A, CHAT]) assert.equal(logged.includes(secret), false, `${name}: log holds ${secret}`);
      });
    } finally { errors.mock.restore(); }
  }
});

test('A2: a throwing fetchImpl at the gateway context and a missing waitUntil do not touch the answer', async () => {
  await inWorld(async (w) => {
    const response = await unifiedAccountGateway({ request: videoRequest(), env: w.env, fetchImpl: () => { throw Error('sync boom'); } }); // no waitUntil at all
    assert.equal(response.status, 201);
    assert.equal('alert' in (await response.json()), false);
  });
  await inWorld(async (w) => {
    const response = await unifiedAccountGateway({ request: videoRequest(), env: w.env, fetchImpl: telegram().fetchImpl, waitUntil() { throw Error('refused'); } });
    assert.equal(response.status, 201);
  });
});

// ---- A3: no message when nothing new was saved -------------------------------------------

test('A3: already_submitted, marked, refused upload and multipart send nothing and carry no alert', async () => {
  await inWorld(async (w) => {
    const tg = telegram(); tg.release();
    await w.run(videoRequest(), tg); await settleAlerts(w);
    assert.equal(tg.calls.length, 1);

    const dup = await w.run(videoRequest(), tg); // second submit, no replace
    assert.equal(dup.data.already_submitted, true);
    assert.equal('alert' in dup.data, false);

    w.mark();
    const late = await w.run(videoRequest({ query: `code=${CODE_A}&task_id=${TASK}&replace=1` }), tg);
    assert.equal(late.response.status, 409);

    const unassigned = await w.run(videoRequest({ query: `code=${CODE_A}&task_id=ov_nope` }), tg);
    assert.equal(unassigned.response.status, 403);
    const tooBig = await w.run(videoRequest({ size: 81 * MB }), tg);
    assert.equal(tooBig.response.status, 413);
    const wrongType = await w.run(videoRequest({ type: 'video/x-flv' }), tg);
    assert.equal(wrongType.response.status, 415);

    const form = new FormData();
    form.set('code', CODE_B); form.set('task_id', TASK);
    form.set('video', new Blob([new Uint8Array(1000)], { type: 'video/mp4' }), 'v.mp4');
    form.set('alert', JSON.stringify({ ...SAMPLE, student_name: 'Forged' }));
    const multi = await w.run(new Request(`${ORIGIN}/api/read2lead-homework-submit`, { method: 'POST', headers: { cookie: '__Host-r2l_account=synthetic' }, body: form }), tg);
    assert.equal(multi.response.status, 201, multi.text);
    assert.equal('alert' in multi.data, false);

    await settleAlerts(w);
    assert.equal(tg.calls.length, 1, 'still only the first message');
  });
});

test('A3: a browser sending the trusted header, or an alert in the query or body, makes no message and gets no alert', async () => {
  await inWorld(async (w) => {
    const tg = telegram(); tg.release();
    for (const phase of ['finish', 'begin']) {
      const forged = await w.run(new Request(`${ORIGIN}/api/read2lead-homework-submit?alert=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [HOMEWORK_UPLOAD_HEADER]: phase, cookie: '__Host-r2l_account=synthetic' },
        body: JSON.stringify({ code: CODE_A, task_id: TASK, video_key: `osad/subs/${CODE_A}/2026-12-05-sub_abcdef123456.mp4`, id: 'sub_abcdef123456', size: 10, content_type: 'video/mp4', alert: SAMPLE }),
      }), tg);
      assert.equal(forged.response.status, 400, phase); // the header was stripped: JSON without the trusted header is refused
      assert.equal('alert' in (forged.data ?? {}), false);
    }
    assert.equal(w.record(), null, 'nothing saved');
    // a real upload that ALSO carries a forged alert in the query: one message, built from the saved record, not the query
    const forgedQuery = `code=${CODE_A}&task_id=${TASK}&alert=${encodeURIComponent(JSON.stringify({ ...SAMPLE, student_name: 'Forged' }))}`;
    const real = await w.run(videoRequest({ query: forgedQuery }), tg);
    await settleAlerts(w);
    assert.equal(real.response.status, 201);
    assert.equal('alert' in real.data, false);
    assert.equal(tg.calls.length, 1);
    assert.match(tg.calls[0].body.text, /^🎬 Testa /);
    assert.equal(tg.calls[0].init.body.includes('Forged'), false);
  });
});

// ---- inbox (3.1) and endpoint (3.2) ---------------------------------------------------------------

function kvOf(entries) {
  return { async get(key) { const v = entries[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v)); }, async put() {}, async delete() {} };
}
const sub = (id, at, extra = {}) => ({ id, task_id: `t_${id}`, story_key: 'L1_Apr_01', mode: 'retell', submitted_at: at, video_key: `osad/subs/X/${id}.mp4`, ...extra });
const inboxEnv = (entries) => ({ READ2LEAD_CODES: kvOf(entries) });

test('inbox: unmarked only, every class, oldest first, a code in two classes counts once (first class), nameless kid shows the code', async () => {
  const entries = {
    'admin:classes:v1': { classes: [
      { id: 'c1', name: 'Lớp Một', student_codes: ['K-ONE', 'K-TWO'] },
      { id: 'c2', name: 'Lớp Hai', student_codes: ['K-TWO', 'K-NONAME'] },
    ] },
    'K-ONE': { student_profile: { student_name: 'Ann' } },
    'K-TWO': { progress: { student_name: 'Bo' } },
    'K-NONAME': {},
    'osad_hw:K-ONE': { submissions: [sub('s3', '2026-12-03T00:00:00Z'), sub('s_marked', '2026-12-01T00:00:00Z', { mark: { diamonds: 2, note: '', marked_at: '2026-12-02T00:00:00Z' } })] },
    'osad_hw:K-TWO': { submissions: [sub('s1', '2026-12-01T05:00:00Z')] },
    'osad_hw:K-NONAME': { submissions: [sub('s2', '2026-12-02T00:00:00Z')] },
  };
  const env = inboxEnv(entries);
  assert.equal(await countWaiting(env), 3);
  const catalogue = { stories: new Map([['L1_Apr_01', { title: 'Zorp Visits The Moon' }]]) };
  const rows = await listWaiting(env, { catalogue });
  assert.deepEqual(rows, [
    { class_id: 'c1', class_name: 'Lớp Một', student_name: 'Bo', sub_id: 's1', title: 'Zorp Visits The Moon', mode: 'retell', submitted_at: '2026-12-01T05:00:00Z' },
    { class_id: 'c2', class_name: 'Lớp Hai', student_name: 'K-NONAME', sub_id: 's2', title: 'Zorp Visits The Moon', mode: 'retell', submitted_at: '2026-12-02T00:00:00Z' },
    { class_id: 'c1', class_name: 'Lớp Một', student_name: 'Ann', sub_id: 's3', title: 'Zorp Visits The Moon', mode: 'retell', submitted_at: '2026-12-03T00:00:00Z' },
  ]);
  assert.equal((await listWaiting(env, { catalogue: null }))[0].title, 'L1_Apr_01', 'story key stands in when the catalogue is missing');
});

test('endpoint: over 200 waiting -> exact total, 200 rows, oldest first', async () => {
  const entries = { 'admin:classes:v1': { classes: [{ id: 'c1', name: 'Lớp Một', student_codes: ['K-A', 'K-B', 'K-C'] }] } };
  let n = 0;
  for (const code of ['K-A', 'K-B', 'K-C']) {
    entries[code] = { student_profile: { student_name: code } };
    entries[`osad_hw:${code}`] = { submissions: Array.from({ length: 90 }, () => sub(`s${String(++n).padStart(4, '0')}`, `2026-11-${String(1 + (n % 28)).padStart(2, '0')}T00:00:00Z`)) };
  }
  const response = await inboxGet({ env: inboxEnv(entries) });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.total, 270);
  assert.equal(data.waiting.length, 200);
  const dates = data.waiting.map((r) => r.submitted_at);
  assert.deepEqual(dates, [...dates].sort());
});

test('endpoint: a failure is a plain 500 with no internal message', async () => {
  const env = { READ2LEAD_CODES: { async get() { throw new Error('secret internal detail K-A'); } } };
  const response = await inboxGet({ env });
  const data = await response.json();
  assert.equal(response.status, 500);
  assert.deepEqual(Object.keys(data).sort(), ['error', 'error_vi', 'ok']);
  assert.equal(data.error, 'server_error');
  assert.equal(JSON.stringify(data).includes('secret'), false);
});

test('A6 + route: the real service refuses it without admin auth like its neighbours; with auth it lists, and a marked video is gone', async () => {
  await inWorld(async (w) => {
    const tg = telegram(); tg.release();
    await w.run(videoRequest(), tg); await settleAlerts(w);
    const neighbour = await w.service(new Request(`${ORIGIN}/api/admin/classes/class-a/osad-submissions`));
    const bare = await w.service(new Request(`${ORIGIN}/api/admin/osad-inbox`));
    assert.equal(bare.status, neighbour.status);
    assert.ok(bare.status === 401 || bare.status === 403 || bare.status === 503, `refused, got ${bare.status}`);
    assert.equal((await bare.text()).includes('waiting'), false);
    const wrong = await w.service(new Request(`${ORIGIN}/api/admin/osad-inbox`, { headers: { Authorization: 'Basic ' + btoa('founder:nope') } }));
    assert.equal(wrong.status, neighbour.status);

    const ok = await w.admin('/api/admin/osad-inbox');
    const data = await ok.json();
    assert.equal(ok.status, 200, JSON.stringify(data));
    assert.equal(data.total, 1);
    assert.deepEqual(data.waiting.map((r) => [r.class_id, r.class_name, r.student_name, r.title, r.sub_id]), [['class-a', 'Lớp Sao Mai', 'Testa', 'Zorp Visits The Moon', w.record().submissions[0].id]]);
    assert.equal(JSON.stringify(data).includes(CODE_A), false, 'A5: a named kid never shows the code');

    w.mark();
    const after = await (await w.admin('/api/admin/osad-inbox')).json();
    assert.equal(after.total, 0);
    assert.deepEqual(after.waiting, []);
  });
});

test('A5: in the inbox answer the code appears only for a kid without a name', async () => {
  await inWorld({ nameB: null }, async (w) => {
    const tg = telegram(); tg.release();
    await w.run(videoRequest(), tg);
    await w.run(videoRequest({ code: CODE_B, query: `code=${CODE_B}&task_id=${TASK}` }), tg);
    const data = await (await w.admin('/api/admin/osad-inbox')).json();
    assert.equal(data.total, 2);
    assert.deepEqual(data.waiting.map((r) => r.student_name).sort(), ['Testa', CODE_B].sort());
  });
});

// ---- Round 2: the kid's path is untouched; the teacher's details are looked up afterwards ---------

const SHORT_TEXT = '🎬 Có video bài tập mới\nChưa đọc được tên và lớp.';
const shortBody = { chat_id: CHAT, text: SHORT_TEXT, reply_markup: { inline_keyboard: [[{ text: '👉 Mở danh sách chờ chấm', url: `${ORIGIN}/admin/osad-inbox` }]] } };
const FINISH_KEYS = ['christmas', 'diamonds', 'diamonds_awarded', 'door_opened', 'already_submitted', 'ok', 'submission'].sort();

test('A4: the finish answer has no new key and carries no alert, for a new video and a replace', async () => {
  await inWorld(async (w) => {
    const tg = telegram(); tg.release();
    const first = await w.run(videoRequest(), tg);
    assert.deepEqual(Object.keys(first.data).sort(), FINISH_KEYS);
    const again = await w.run(videoRequest({ query: `code=${CODE_A}&task_id=${TASK}&replace=1` }), tg);
    assert.deepEqual(Object.keys(again.data).sort(), [...FINISH_KEYS, 'replaced'].sort());
    await settleAlerts(w);
  });
});

const GRANT = { ok: true, upload: { id: 'sub_abcdef123456', video_key: `osad/subs/${CODE_A}/2026-12-05-sub_abcdef123456.mp4`, content_type: 'video/mp4' } };
const streamWith = (finish, extra = {}) => streamHomeworkVideo({
  request: videoRequest(), url: new URL(`${ORIGIN}/api/read2lead-homework-submit?code=${CODE_A}&task_id=${TASK}&replace=1`),
  bucket: fakeBucket(), callAccount: async (phase) => (phase === 'begin' ? accountJson(GRANT) : finish()), unavailable: () => new Response('x', { status: 503 }), ...extra,
});

test('A4 gateway: the very same Response object comes back; onSaved gets { code, id, replaced } once, only after a real save', async () => {
  const seen = [];
  const saved = accountJson({ ok: true, already_submitted: false, replaced: true, submission: { id: GRANT.upload.id } }, 200, { 'X-Keep': 'yes' });
  const out = await streamWith(() => saved, { onSaved: (s) => seen.push(s) });
  assert.equal(out, saved);
  assert.deepEqual(seen, [{ code: CODE_A, id: GRANT.upload.id, replaced: true }]);
  assert.equal((await out.json()).ok, true);

  for (const answer of [
    accountJson({ ok: true, already_submitted: true }, 200),
    accountJson({ ok: false, error: 'already_marked' }, 409),
    accountJson({ ok: false, error: 'x' }, 503),
  ]) {
    const calls = [];
    const r = await streamWith(() => answer, { onSaved: (s) => calls.push(s) });
    assert.equal(r, answer);
    assert.deepEqual(calls, []);
  }
  for (const [name, onSaved] of [['missing', undefined], ['throws', () => { throw Error('x'); }], ['rejects', async () => { throw Error('x'); }]]) {
    const original = accountJson({ ok: true, already_submitted: false }, 201);
    assert.equal(await streamWith(() => original, { onSaved }), original, name);
  }
});

test('A1: account_changed_retry on finish -> exactly one message and one lookup per saved video', async () => {
  const phases = [];
  const namespace = namespaceOf(async (request) => {
    const phase = request.headers.get(HOMEWORK_UPLOAD_HEADER);
    phases.push(phase);
    if (phase === 'begin') return accountJson(GRANT);
    if (phase === 'alert') return accountJson({ ok: true, alert: SAMPLE });
    return phases.filter((p) => p === 'finish').length === 1 ? accountJson({ ok: false, error: 'account_changed_retry' }, 409) : accountJson({ ok: true, already_submitted: false, submission: { id: GRANT.upload.id } }, 201);
  });
  const tg = telegram(); tg.release();
  const pending = [];
  const response = await unifiedAccountGateway({ request: videoRequest(), env: gatewayEnv(namespace, fakeBucket(), KEYS), fetchImpl: tg.fetchImpl, waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  assert.equal(response.status, 201);
  assert.deepEqual(phases, ['begin', 'finish', 'finish', 'alert']);
  assert.equal(tg.calls.length, 1);
  assert.match(tg.calls[0].body.text, /^🎬 Testa \(Lớp Sao Mai\) vừa nộp video/);
});

// Round 3: the waiting count now skips a kid whose stored row is damaged (it reads the row as text and parses it
// itself), so the lookup no longer fails and the teacher gets the FULL message. (Round 2 expected the short one here.)
test('A4: another kid\'s damaged record never stops this homework from saving; the teacher still gets the FULL message', async () => {
  await inWorld(async (w) => {
    w.db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', `osad_hw:${CODE_B}`, '{not json');
    const tg = telegram(); tg.release();
    const r = await w.run(videoRequest(), tg); await settleAlerts(w);
    assert.equal(r.response.status, 201, r.text);
    assert.deepEqual(Object.keys(r.data).sort(), FINISH_KEYS);
    assert.equal(w.record().submissions.length, 1, 'saved');
    assert.equal(tg.calls.length, 1, 'exactly one message');
    assert.equal(tg.calls[0].body.text, '🎬 Testa (Lớp Sao Mai) vừa nộp video\n“Zorp Visits The Moon” · Đang chờ chấm: 1 video');
    const sent = tg.calls[0].url + tg.calls[0].init.body;
    for (const secret of [CODE_A, CODE_B, w.record().submissions[0].video_key]) assert.equal(sent.includes(secret), false, 'A5: message holds no ' + secret);
  });
});

test('inbox: one damaged row answers 200 for everyone else with unreadable:1; a real storage failure is still a 500', async () => {
  await inWorld(async (w) => {
    const tg = telegram(); tg.release();
    await w.run(videoRequest(), tg); await settleAlerts(w);
    w.db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', `osad_hw:${CODE_B}`, '{not json');
    const ok = await w.admin('/api/admin/osad-inbox');
    const data = await ok.json();
    assert.equal(ok.status, 200, JSON.stringify(data));
    assert.equal(data.total, 1);
    assert.equal(data.unreadable, 1);
    assert.deepEqual(data.waiting.map((r) => r.student_name), ['Testa']);
    assert.equal(JSON.stringify(data).includes(CODE_B), false);
    w.db.prepare('DELETE FROM read2lead_account_kv WHERE key=?').run(`osad_hw:${CODE_B}`);
    assert.equal((await (await w.admin('/api/admin/osad-inbox')).json()).unreadable, 0);
  });
  // a damaged kid record only costs the name; the code stands in
  const entries = {
    'admin:classes:v1': { classes: [{ id: 'c1', name: 'Lớp Một', student_codes: ['K-ONE'] }] },
    'osad_hw:K-ONE': { submissions: [sub('s1', '2026-12-01T00:00:00Z')] },
  };
  const textKv = { async get(key, o) { if (key === 'K-ONE') return '{broken'; const v = entries[key]; return v === undefined ? null : (o?.type === 'json' ? v : JSON.stringify(v)); } };
  const body = await (await inboxGet({ env: { READ2LEAD_CODES: textKv } })).json();
  assert.deepEqual(body.waiting.map((r) => r.student_name), ['K-ONE']);
  assert.equal(body.unreadable, 0);
  const throwing = { async get(key, o) { if (key.startsWith('osad_hw:')) throw new Error('storage down'); return entries[key] === undefined ? null : (o?.type === 'json' ? entries[key] : JSON.stringify(entries[key])); } };
  assert.equal((await inboxGet({ env: { READ2LEAD_CODES: throwing } })).status, 500);
});

// ---- the lookup + fallback on its own -------------------------------------------------------------

function lookupHarness(answers, { keys = KEYS, lookupTimeoutMs, timeoutMs } = {}) {
  const tg = telegram(); tg.release();
  const calls = [];
  const logs = [];
  const callAccount = async (phase, payload) => {
    calls.push([phase, payload]);
    const next = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (next instanceof Error) throw next;
    return next();
  };
  const run = () => lookupAndSendHomeworkAlert({ env: keys, callAccount, saved: { code: CODE_A, id: 'sub_abcdef123456', replaced: false }, origin: ORIGIN, fetchImpl: tg.fetchImpl, log: (...a) => logs.push(a), lookupTimeoutMs, timeoutMs });
  return { tg, calls, logs, run };
}
const okAlert = () => accountJson({ ok: true, alert: SAMPLE });
const retry409 = () => accountJson({ ok: false, error: 'account_changed_retry' }, 409);

test('lookup: 409 twice then ok -> one full message; 409 three times -> the short one', async () => {
  const a = lookupHarness([retry409, retry409, okAlert]);
  assert.equal(await a.run(), true);
  assert.equal(a.calls.length, 3);
  assert.deepEqual(a.calls[0], ['alert', { code: CODE_A, id: 'sub_abcdef123456' }]);
  assert.equal(a.tg.calls.length, 1);
  assert.match(a.tg.calls[0].body.text, /^🎬 Testa \(Lớp Sao Mai\) vừa nộp video\n“Zorp Visits The Moon” · Đang chờ chấm: 3 video$/);

  const b = lookupHarness([retry409]);
  assert.equal(await b.run(), true);
  assert.equal(b.calls.length, 3);
  assert.equal(b.tg.calls.length, 1);
  assert.deepEqual(b.tg.calls[0].body, shortBody);
});

test('lookup: replaced rides from the finish answer into the text', async () => {
  const tg = telegram(); tg.release();
  await lookupAndSendHomeworkAlert({ env: KEYS, callAccount: async () => okAlert(), saved: { code: CODE_A, id: 'sub_abcdef123456', replaced: true }, origin: ORIGIN, fetchImpl: tg.fetchImpl, log() {} });
  assert.match(tg.calls[0].body.text, /vừa nộp lại video/);
});

test('lookup: a throw, a 400 (older Worker), a 404, a 503, a bad receipt (null), a bad body -> one short message each', async () => {
  const cases = [
    ['throws', [new Error('network')]],
    ['400', [() => accountJson({ ok: false, error: 'invalid_form' }, 400)]],
    ['404', [() => accountJson({ ok: false, error: 'submission_not_found' }, 404)]],
    ['503', [() => accountJson({ ok: false, error: 'account_transaction_unavailable' }, 503)]],
    ['bad receipt', [() => null]],
    ['no alert in body', [() => accountJson({ ok: true })]],
    ['not json', [() => new Response('<html>', { status: 200 })]],
  ];
  for (const [name, answers] of cases) {
    const h = lookupHarness(answers);
    assert.equal(await h.run(), true, name);
    assert.equal(h.tg.calls.length, 1, name);
    assert.deepEqual(h.tg.calls[0].body, shortBody, name);
    assert.equal(h.logs.length, 0, name);
  }
});

test('lookup: a hanging lookup is capped (short message); missing keys -> no lookup, no call', async () => {
  const hang = lookupHarness([() => new Promise(() => {})], { lookupTimeoutMs: 15 });
  assert.equal(await hang.run(), true);
  assert.deepEqual(hang.tg.calls.map((c) => c.body), [shortBody]);

  const nokeys = lookupHarness([okAlert], { keys: {} });
  assert.equal(await nokeys.run(), false);
  assert.equal(nokeys.calls.length, 0);
  assert.equal(nokeys.tg.calls.length, 0);
});

test('A2: a hanging lookup or a hanging Telegram never delays the kid; the lookup is capped at 5 s and then the short message goes', async () => {
  await inWorld({ apis: ['Date', 'setTimeout'], hangAlert: true }, async (w) => {
    const tg = telegram(); tg.release();
    const r = await w.run(videoRequest(), tg);
    assert.equal(r.response.status, 201);
    assert.equal(tg.calls.length, 0, 'the kid answered while the lookup was still hanging');
    for (let i = 0; i < 3; i++) { await new Promise((res) => setImmediate(res)); mock.timers.tick(5000); }
    await settleAlerts(w);
    assert.deepEqual(tg.calls.map((c) => c.body), [shortBody]);
  });
  await inWorld({ apis: ['Date', 'setTimeout'] }, async (w) => {
    const tg = telegram(() => new Promise(() => {}));
    const r = await w.run(videoRequest(), tg);
    assert.equal(r.response.status, 201);
    assert.equal(tg.settled, 0);
    for (let i = 0; i < 4; i++) { await new Promise((res) => setImmediate(res)); mock.timers.tick(5000); }
    assert.deepEqual(await settleAlerts(w), [false]);
  });
});

// ---- the `alert` phase itself ---------------------------------------------------------------------------

test('phase alert: writes nothing (rows and revision unchanged), 404 for unknown code or another kid\'s id, a browser cannot reach it', async () => {
  await inWorld(async (w) => {
    const tg = telegram(); tg.release();
    await w.run(videoRequest(), tg); await w.run(videoRequest({ code: CODE_B, query: `code=${CODE_B}&task_id=${TASK}` }), tg);
    await settleAlerts(w);
    const idA = w.record().submissions[0].id, idB = w.record(CODE_B).submissions[0].id;
    const snapshot = () => JSON.stringify([w.db.prepare('SELECT * FROM read2lead_account_kv ORDER BY namespace,key').all(), w.db.prepare('SELECT * FROM read2lead_account_revision').all()]);
    const trusted = (payload) => w.service(new Request(`${ORIGIN}/api/read2lead-homework-submit`, { method: 'POST', headers: { 'content-type': 'application/json', [HOMEWORK_UPLOAD_HEADER]: 'alert' }, body: JSON.stringify(payload) }));
    const before = snapshot();

    const ok = await trusted({ code: CODE_A, id: idA });
    const data = await ok.json();
    assert.equal(ok.status, 200);
    assert.deepEqual(data, { ok: true, alert: { student_name: 'Testa', class_id: 'class-a', class_name: 'Lớp Sao Mai', title: 'Zorp Visits The Moon', sub_id: idA, waiting: 2 } });
    assert.equal(JSON.stringify(data).includes(CODE_A), false);
    for (const [payload, status, error] of [
      [{ code: 'R2L-NOBODY-9999', id: idA }, 404, 'submission_not_found'],
      [{ code: CODE_A, id: idB }, 404, 'submission_not_found'],
      [{ code: CODE_A, id: '' }, 404, 'submission_not_found'],
      [{ code: 'a b', id: idA }, 400, 'code_invalid'],
    ]) {
      const r = await trusted(payload);
      assert.equal(r.status, status, JSON.stringify(payload));
      assert.equal((await r.json()).error, error);
    }
    assert.equal(snapshot(), before, 'nothing written, revision unchanged');

    // through the real gateway a browser's header is stripped: the request is just a JSON post, refused, no alert
    const forged = await w.run(new Request(`${ORIGIN}/api/read2lead-homework-submit`, { method: 'POST', headers: { 'content-type': 'application/json', [HOMEWORK_UPLOAD_HEADER]: 'alert', cookie: '__Host-r2l_account=synthetic' }, body: JSON.stringify({ code: CODE_A, id: idA }) }), tg);
    assert.equal(forged.response.status, 400);
    assert.equal(Object.hasOwn(forged.data ?? {}, 'alert'), false);
    assert.equal(snapshot(), before);
    assert.equal(tg.calls.length, 2, 'the forged call sent nothing');
  });
});

test('inbox: a stored row that parses but is not an object (number, string, array, null) reads as an empty record; it breaks neither the list nor the count', async () => {
  for (const stored of ['5', '"text"', '[1,2]', 'null', 'true', '{"submissions":"nope"}']) {
    const entries = {
      'admin:classes:v1': { classes: [{ id: 'c1', name: 'Lớp Một', student_codes: ['K-ONE', 'K-TWO'] }] },
      'K-ONE': stored === 'null' ? JSON.parse(stored) : { student_profile: { student_name: 'Ann' } },
      'osad_hw:K-ONE': { submissions: [sub('s1', '2026-12-01T00:00:00Z')] },
    };
    const kv = { async get(key, o) { if (key === 'osad_hw:K-TWO') return stored; if (key === 'K-TWO') return stored; const v = entries[key]; return v === undefined ? null : (o?.type === 'json' ? v : JSON.stringify(v)); } };
    const env = { READ2LEAD_CODES: kv };
    const data = await (await inboxGet({ env })).json();
    assert.equal(data.ok, true, stored);
    assert.deepEqual(data.waiting.map((r) => r.sub_id), ['s1'], stored);
    assert.equal(data.total, 1, stored);
    assert.equal(await countWaiting(env), 1, stored);
  }
});

// ---- R2L-GAME-RESULTS: the games part of the message ----------------------------------------------------------

const TODAYS_TEXT = '🎬 Testa (Lớp Sao Mai) vừa nộp video\n“Zorp Visits The Moon” · Đang chờ chấm: 1 video';
const PACK_KEY = 'osad/games/L1_Apr_01/data.json';
/** The kid already played some games of the story (an input record; every state is computed by stationStates). */
const seedGames = (w) => {
  w.bucket.objects.set(PACK_KEY, '{}'); // the alert only asks whether the approved pack file exists
  w.put(`osad_hw:${CODE_A}`, { schema_version: 1, submissions: [], games: { L1_Apr_01: { pic: { best: 3, plays: 1, paid: 15 }, boss: { best: 2, plays: 1, paid: 0 }, fix_mem: { best: 0, plays: 1, paid: 0 } } } });
};

test('R1 through the real gateway and service: the games lines ride on the message, the code and the video key do not', async () => {
  await inWorld(async (w) => {
    seedGames(w);
    const tg = telegram(); tg.release();
    const r = await w.run(videoRequest(), tg); await settleAlerts(w);
    assert.equal(r.response.status, 201, r.text);
    assert.equal(tg.calls.length, 1);
    const sent = tg.calls[0].body;
    assert.equal(sent.text, `${TODAYS_TEXT}\n🎮 Zorp Visits The Moon\nWhich picture? ⭐⭐⭐\nBoss Battle ⭐⭐\nFix the Story: đã chơi, chưa có sao\nSay it like the book: chưa chơi`);
    assert.deepEqual(sent.entities.map((e) => sent.text.slice(e.offset, e.offset + e.length)), ['Testa', 'Zorp Visits The Moon']);
    assert.deepEqual(w.alertBodies, [{ code: CODE_A, id: w.record().submissions[0].id }], 'one lookup, the full one');
    const text = tg.calls[0].url + tg.calls[0].init.body;
    for (const secret of [CODE_A, CODE_B, w.record().submissions[0].video_key]) assert.equal(text.includes(secret), false, `R3: message holds ${secret}`);
  });
});

test('R2: a REAL storage read failure while reading games -> the second try (basic) gives today\'s full message; the kid\'s save is identical', async () => {
  let reference;
  await inWorld(async (w) => { seedGames(w); const tg = telegram(); tg.release(); reference = stable(await w.run(videoRequest(), tg)); await settleAlerts(w); });
  await inWorld({ failGamesRead: true }, async (w) => {
    seedGames(w);
    const tg = telegram(); tg.release();
    const r = await w.run(videoRequest(), tg); await settleAlerts(w);
    assert.deepEqual(stable(r), reference, 'the kid\'s answer does not change');
    assert.equal(w.record().submissions.length, 1, 'saved');
    assert.equal(tg.calls.length, 1, 'exactly one message');
    assert.equal(tg.calls[0].body.text, TODAYS_TEXT, 'the full message of today, not the short one');
    const id = w.record().submissions[0].id;
    assert.deepEqual(w.alertBodies, [{ code: CODE_A, id }, { code: CODE_A, id, basic: true }], 'the first try failed, the second asked for basic');
  });
});

test('R2: a damaged assignment row is read as text: no 503, no second try, the message of today', async () => {
  await inWorld({ damageAssignOnAlert: true }, async (w) => {
    seedGames(w);
    const tg = telegram(); tg.release();
    const r = await w.run(videoRequest(), tg); await settleAlerts(w);
    assert.equal(r.response.status, 201);
    assert.equal(tg.calls.length, 1);
    assert.equal(tg.calls[0].body.text, TODAYS_TEXT);
    assert.equal(w.alertBodies.length, 1, 'no storage error, so no retry');
  });
});

test('R2: the lookup asks again with basic only after a non-200 that is not a 409, and only once', async () => {
  const calls = [];
  const okAlertNow = () => Response.json({ ok: true, alert: SAMPLE });
  const run = async (answers) => {
    const tg = telegram(); tg.release();
    let i = 0;
    await lookupAndSendHomeworkAlert({ env: KEYS, callAccount: async (phase, payload) => { calls.push(payload); return answers[i++](); }, saved: { code: CODE_A, id: 'sub_abcdef123456', replaced: false }, origin: ORIGIN, fetchImpl: tg.fetchImpl, log() {} });
    return tg;
  };
  const down = () => Response.json({ ok: false }, { status: 503 });
  const full = await run([down, okAlertNow]);
  assert.deepEqual(calls.splice(0), [{ code: CODE_A, id: 'sub_abcdef123456' }, { code: CODE_A, id: 'sub_abcdef123456', basic: true }]);
  assert.match(full.calls[0].body.text, /Đang chờ chấm: 3 video$/);
  const twice = await run([down, down, okAlertNow]);
  assert.equal(calls.splice(0).length, 2, 'only one extra try');
  assert.match(twice.calls[0].body.text, /^🎬 Có video bài tập mới/);
  await run([() => Response.json({ ok: false, error: 'account_changed_retry' }, { status: 409 }), okAlertNow]);
  assert.deepEqual(calls.splice(0).map((p) => 'basic' in p), [false, false], 'a 409 retries the same call');
});

test('R2: a hanging R2 (pack list, or wake config) never stalls the account: the alert answers in about 1.5 s WITHOUT games, and another kid\'s save right behind it completes', async () => {
  for (const hang of ['list', 'wake']) {
    await inWorld(async (w) => {
      if (hang === 'list') w.bucket.list = () => new Promise(() => {});
      else { const real = w.bucket.get.bind(w.bucket); w.bucket.get = (key) => (key === 'osad/config/wake.json' ? new Promise(() => {}) : real(key)); }
      const tg = telegram(); tg.release();
      const started = Date.now();
      const a = await w.run(videoRequest(), tg); // the alert lookup is now running in the background
      const b = await w.run(videoRequest({ code: CODE_B, query: `code=${CODE_B}&task_id=${TASK}` }), tg); // queued behind it
      assert.equal(a.response.status, 201, a.text);
      assert.equal(b.response.status, 201, `${hang}: the other kid's save completes: ${b.text}`);
      await settleAlerts(w);
      const took = Date.now() - started;
      assert.ok(took < 3500, `${hang}: everything done within the deadline plus a little, took ${took} ms`);
      assert.equal(w.record(CODE_B).submissions.length, 1);
      assert.equal(tg.calls.length, 2);
      assert.equal(tg.calls[0].body.text, TODAYS_TEXT, `${hang}: the message without games`);
      assert.deepEqual(w.alertBodies.map((x) => 'basic' in x), [false, false], 'a deadline is not a failure: no second try');
    });
  }
});
