// R2L-HW-ALERT lane S: the teacher's Telegram alert for every homework video, and the "waiting" inbox.
// SYNTHETIC data only (public repo): invented names, codes, titles. No real Telegram call: a fake fetch.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { unifiedAccountGateway, UNIFIED_MODE, ACCOUNT_MODE_HEADER, ACCOUNT_PLAN_HEADER } from '../functions/lib/read2lead/account-unified-gateway.mjs';
import { EXISTING_TEST_OBJECT } from '../functions/lib/read2lead/account-gateway.mjs';
import { HOMEWORK_UPLOAD_HEADER, streamHomeworkVideo } from '../functions/lib/read2lead/homework-upload-gateway.mjs';
import { buildHomeworkAlert, sendHomeworkAlert } from '../functions/lib/read2lead/homework-alert.mjs';
import { buildSavedAlert, countWaiting, listWaiting } from '../functions/lib/read2lead/homework-inbox.mjs';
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
function world({ nameB = 'Testb', apis = ['Date'] } = {}) {
  mock.timers.enable({ apis, now: DEC5 });
  const db = new DatabaseSync(':memory:');
  const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const bucket = fakeBucket({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE) });
  const forbidden = { async get() { throw Error('legacy KV must not be reached'); }, async put() { throw Error('legacy KV must not be reached'); } };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { ADMIN_PASSWORD, READ2LEAD_CODES: forbidden, READ2LEAD_PROGRESS: forbidden, R2L_MEDIA: bucket } });
  const namespace = namespaceOf(async (request) => {
    const response = await service(request);
    return new Response(response.body, { status: response.status, headers: new Headers([...response.headers, ...Object.entries(receipt())]) });
  });
  const w = { db, bucket, service, pending: [], env: gatewayEnv(namespace, bucket, KEYS) };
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

// ---- A4 / gateway contract: strip `alert`, keep everything else --------------------------

const GRANT = { ok: true, upload: { id: 'sub_abcdef123456', video_key: `osad/subs/${CODE_A}/2026-12-05-sub_abcdef123456.mp4`, content_type: 'video/mp4' } };
function scripted(finishes) {
  const calls = [];
  const callAccount = async (phase) => {
    calls.push(phase);
    if (phase === 'begin') return accountJson(GRANT);
    const next = finishes[Math.min(calls.filter((p) => p === 'finish').length - 1, finishes.length - 1)];
    return typeof next === 'function' ? next() : next;
  };
  return { calls, callAccount };
}
const streamWith = (account, extra = {}) => streamHomeworkVideo({
  request: videoRequest(), url: new URL(`${ORIGIN}/api/read2lead-homework-submit?code=${CODE_A}&task_id=${TASK}`),
  bucket: fakeBucket(), callAccount: account.callAccount, unavailable: () => new Response('x', { status: 503 }), ...extra,
});
const withAlertAnswer = (status = 201, extra = {}) => () => accountJson({ ok: true, already_submitted: false, submission: { id: GRANT.upload.id }, diamonds_awarded: 0, alert: SAMPLE, ...extra }, status, { 'X-Keep': 'yes', 'Content-Length': '999', 'Content-Encoding': 'identity' });

test('A4: the gateway hands `alert` to onSaved once and answers with the same status and headers, minus alert/content-length/-encoding', async () => {
  const seen = [];
  const response = await streamWith(scripted([withAlertAnswer(201)]), { onSaved: (a) => seen.push(a) });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('x-keep'), 'yes');
  assert.equal(response.headers.get('x-r2l-account-host'), EXISTING_TEST_OBJECT);
  assert.equal(response.headers.get('content-length'), null);
  assert.equal(response.headers.get('content-encoding'), null);
  assert.match(response.headers.get('content-type'), /json/);
  assert.deepEqual(await response.json(), { ok: true, already_submitted: false, submission: { id: GRANT.upload.id }, diamonds_awarded: 0 });
  assert.deepEqual(seen, [SAMPLE]);
});

test('A4: alert is stripped even with no onSaved, a throwing onSaved or a rejecting onSaved; a 200 replace too', async () => {
  for (const [name, onSaved] of [['missing', undefined], ['throws', () => { throw Error('x'); }], ['rejects', async () => { throw Error('x'); }]]) {
    const response = await streamWith(scripted([withAlertAnswer(200, { replaced: true })]), { onSaved });
    assert.equal(response.status, 200, name);
    const data = await response.json();
    assert.equal('alert' in data, false, name);
    assert.equal(data.replaced, true, name);
  }
});

test('A4: without `alert` the very same Response object is returned (untouched)', async () => {
  const original = accountJson({ ok: true, already_submitted: false, submission: { id: GRANT.upload.id } }, 201);
  const seen = [];
  const response = await streamWith(scripted([() => original]), { onSaved: (a) => seen.push(a) });
  assert.equal(response, original);
  assert.deepEqual(seen, []);
  assert.equal((await response.json()).ok, true, 'body still readable');
});

test('A4: a non-saving answer that somehow carries alert is stripped and never handed on; discard rules stay', async () => {
  const bucket = fakeBucket();
  const seen = [];
  const dup = () => accountJson({ ok: true, already_submitted: true, alert: SAMPLE }, 200);
  const response = await streamHomeworkVideo({
    request: videoRequest(), url: new URL(`${ORIGIN}/x?code=${CODE_A}&task_id=${TASK}`), bucket,
    callAccount: async (phase) => (phase === 'begin' ? accountJson(GRANT) : dup()), unavailable: () => new Response('x', { status: 503 }), onSaved: (a) => seen.push(a),
  });
  assert.equal('alert' in (await response.json()), false);
  assert.deepEqual(seen, []);
  assert.deepEqual(bucket.deletes, [GRANT.upload.video_key], 'already_submitted still deletes the uploaded object');
});

test('A1/A4: account_changed_retry on finish -> exactly one message, and the kid gets one clean answer', async () => {
  const account = { calls: [] };
  const namespace = namespaceOf(async (request) => {
    const phase = request.headers.get(HOMEWORK_UPLOAD_HEADER);
    account.calls.push(phase);
    if (phase === 'begin') return accountJson(GRANT);
    const finishes = account.calls.filter((p) => p === 'finish').length;
    return finishes === 1 ? accountJson({ ok: false, error: 'account_changed_retry' }, 409) : withAlertAnswer(201)();
  });
  const tg = telegram(); tg.release();
  const pending = [];
  const response = await unifiedAccountGateway({ request: videoRequest(), env: gatewayEnv(namespace, fakeBucket(), KEYS), fetchImpl: tg.fetchImpl, waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  assert.equal(response.status, 201);
  assert.equal('alert' in (await response.json()), false);
  assert.deepEqual(account.calls, ['begin', 'finish', 'finish']);
  assert.equal(tg.calls.length, 1);
});

// ---- the alert is built safely ----------------------------------------------------------------

test('a story catalogue that cannot be read still saves the homework; the title falls back to the story key', async () => {
  await inWorld(async (w) => {
    w.bucket.objects.set(OSAD_CATALOGUE_KEY, '{not json'); // catalogue unreadable
    const tg = telegram(); tg.release();
    const r = await w.run(videoRequest(), tg); await settleAlerts(w);
    assert.equal(r.response.status, 201, r.text);
    assert.equal(w.record().submissions.length, 1);
    assert.match(tg.calls[0].body.text, /\n“L1_Apr_01” · Đang chờ chấm: 1 video$/);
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
    assert.deepEqual(data.waiting.map((r) => r.student_name), ['Testa', CODE_B]);
  });
});

test('countWaiting throwing: the alert is still built, with waiting null; class gone -> no alert, no throw', async () => {
  const entries = {
    'admin:classes:v1': { classes: [{ id: 'c1', name: 'Lớp Một', student_codes: ['K-ONE', 'K-TWO'] }] },
    'K-ONE': { student_profile: { student_name: 'Ann' } },
  };
  const kv = kvOf(entries);
  const flaky = { async get(key, options) { if (key.startsWith('osad_hw:')) throw new Error('storage down'); return kv.get(key, options); } };
  const input = { code: 'K-ONE', codeRecord: entries['K-ONE'], submission: { id: 'sub_aaaaaaaaaaaa', story_key: 'L1_Apr_01' }, replaced: false };
  assert.deepEqual(await buildSavedAlert({ READ2LEAD_CODES: flaky }, input), {
    student_name: 'Ann', class_id: 'c1', class_name: 'Lớp Một', title: 'L1_Apr_01', sub_id: 'sub_aaaaaaaaaaaa', replaced: false, waiting: null,
  });
  assert.equal(await buildSavedAlert({ READ2LEAD_CODES: flaky }, { ...input, code: 'K-GONE' }), null);
  assert.equal(await buildSavedAlert({ READ2LEAD_CODES: { async get() { throw new Error('all down'); } } }, input), null);
  assert.equal(await buildSavedAlert({}, input), null);
  assert.equal((await buildSavedAlert({ READ2LEAD_CODES: kv }, { ...input, codeRecord: {} })).student_name, 'Một bạn');
});
