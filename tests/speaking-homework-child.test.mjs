// SPK-HW server tests: child API (A1, A2, A3, A4 submit races, A7). Fakes only: no network, no real R2.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as stateR from '../functions/api/speaking/state.js';
import * as submitR from '../functions/api/speaking/submit.js';
import * as mediaR from '../functions/api/speaking/media.js';
import * as rosterR from '../functions/api/admin/speaking/roster.js';
import * as planR from '../functions/api/admin/speaking/plan.js';
import * as markR from '../functions/api/admin/speaking/mark.js';
import * as slideR from '../functions/api/admin/speaking/slide.js';
import * as slidesR from '../functions/api/admin/speaking/slides.js';
import { expiryFor } from '../functions/lib/speaking/media.mjs';
import { ORIGIN, NOW, DOC_A, DOC_B, admin, asJson, audioBytes, buildWorld, childGet, ctx, drain, makeBucket, taskOf, uploadRequest, weekOf } from './speaking-homework-fakes.test.mjs';

const routes = { roster: rosterR, plan: planR };
const P = (name) => `/api/admin/speaking/${name}`;

async function world() {
  const w = await buildWorld(routes);
  const weeks = [weekOf('w01'), weekOf('w02'), weekOf('w03', { kind: 'mock' })];
  await w.post(planR, P('plan'), { action: 'import', class_id: 'talk-lab-a', weeks });
  await w.post(planR, P('plan'), { action: 'open', class_id: 'talk-lab-a', week_id: 'w01' });
  await w.post(planR, P('plan'), { action: 'open', class_id: 'talk-lab-a', week_id: 'w03' }); // mock: slides stay closed
  await w.post(planR, P('plan'), { action: 'import', class_id: 'ielts-b', weeks: [weekOf('w01', { task: taskOf({ media: 'audio', max_s: 150 }), decks: [{ title: 'IELTS deck', doc: DOC_B }] })] });
  await w.post(planR, P('plan'), { action: 'open', class_id: 'ielts-b', week_id: 'w01' });
  return w;
}
const state = async (w, token, extra) => asJson(await childGet(stateR, w.env, token, '/api/speaking/state', extra));
async function send(w, token, { week = 'w01', type = 'video/mp4', bytes = audioBytes(64), length = bytes?.length, d = 12, extra = {} } = {}) {
  const c = ctx(w.env, uploadRequest(`/api/speaking/submit?week=${week}&d=${d}`, { token, type, length, bytes }), extra);
  const r = await asJson(await submitR.onRequestPost(c));
  await drain(c);
  return r;
}
const mediaGet = (w, url, headers = {}, extra = {}) => mediaR.onRequestGet(ctx(w.env, new Request(ORIGIN + url, { headers }), extra));
const keyOf = (url) => new URL(ORIGIN + url).searchParams.get('k');

// ---------------- A1 ----------------
test('A1: wrong, missing, replaced and paused tokens', async () => {
  const w = await world();
  const none = await state(w, null);
  const wrongA = await state(w, 'A'.repeat(22));
  const wrongB = await state(w, 'totally-other-token');
  assert.equal(none.status, 401); assert.equal(none.json.error, 'link_invalid');
  assert.deepEqual(wrongA.json, wrongB.json, 'same answer for every unknown token');
  assert.equal(wrongA.status, 401);

  const fresh = await w.post(rosterR, P('roster'), { action: 'new_link', student_id: w.minh.id });
  assert.equal((await state(w, w.tokens.minh)).status, 401, 'the old link dies at once');
  assert.equal((await state(w, fresh.student.link_path.split('#')[1])).status, 200);

  await w.post(rosterR, P('roster'), { action: 'pause', student_id: w.an.id });
  const paused = await state(w, w.tokens.an);
  assert.equal(paused.status, 403); assert.equal(paused.json.error, 'link_paused');
  await w.post(rosterR, P('roster'), { action: 'resume', student_id: w.an.id });
  assert.equal((await state(w, w.tokens.an)).status, 200);
});

test('A1: state shows opened weeks only, a mock keeps its slides closed, no deck ids or other children', async () => {
  const w = await world();
  const { status, json } = await state(w, w.tokens.minh);
  assert.equal(status, 200);
  assert.deepEqual(json.weeks.map((x) => x.id), ['w03', 'w01'], 'opened only, newest first (w02 stays hidden)');
  assert.equal(json.current, 'w03');
  assert.deepEqual(json.weeks.find((x) => x.id === 'w03').lessons, [], 'mock: no slides before the teacher opens them');
  assert.equal(json.weeks.find((x) => x.id === 'w01').lessons.length, 1, 'lesson week: slides open with the week');
  const text = JSON.stringify(json);
  assert.ok(!text.includes(DOC_A) && !text.includes(DOC_B), 'deck ids never appear');
  assert.ok(!text.includes(w.an.id) && !text.includes(w.vy.id) && !text.includes('"w02"'));
  assert.ok(!text.includes(w.tokens.minh) && !text.includes('token'));
  assert.deepEqual(json.student, { name: 'Minh' });
  assert.deepEqual(json.class, { name: 'Talk Lab A', kind: 'talk' });

  await w.post(planR, P('plan'), { action: 'open_slides', class_id: 'talk-lab-a', week_id: 'w03' });
  assert.equal((await state(w, w.tokens.minh)).json.weeks[0].lessons.length, 1, 'now the mock slides show');
});

test('A1: another child or class never sees a recording; a tampered record is "not sent"', async () => {
  const w = await world();
  const sent = await send(w, w.tokens.minh);
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  const minhKey = keyOf(sent.json.record.media_url);
  assert.ok(minhKey.startsWith(`work/${w.minh.id}/`));
  const anState = (await state(w, w.tokens.an)).json;
  assert.ok(anState.weeks.every((x) => x.record === null));
  assert.ok(!JSON.stringify(anState).includes(minhKey));
  // An's record.json is edited to point at Minh's file: it must count as not sent, never reveal Minh's media.
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  w.bucket.setJson(`work/${w.an.id}/w01/record.json`, rec);
  const after = (await state(w, w.tokens.an)).json;
  assert.equal(after.weeks.find((x) => x.id === 'w01').record, null);
  assert.ok(!JSON.stringify(after).includes(minhKey));
  // other class: Vy sees none of the talk class's slides or weeks
  const vy = JSON.stringify((await state(w, w.tokens.vy)).json);
  assert.ok(!vy.includes('Deck one') && !vy.includes(w.minh.id));
});

test('A1: an unopened week refuses a recording', async () => {
  const w = await world();
  const r = await send(w, w.tokens.minh, { week: 'w02' });
  assert.equal(r.status, 404); assert.equal(r.json.error, 'task_not_found');
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/`), []);
});

// ---------------- A2 ----------------
test('A2: media URLs, tampering, expiry and Range', async () => {
  const w = await world();
  const url = (await send(w, w.tokens.minh, { bytes: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) })).json.record.media_url;
  const q = new URL(ORIGIN + url).searchParams;
  const k = q.get('k'), e = q.get('e'), s = q.get('s');
  assert.equal(Number(e), expiryFor(NOW));
  assert.equal(Number(e) % 21600, 0, 'expiry sits on a 6-hour mark');
  assert.ok(Number(e) * 1000 - NOW >= 6 * 3600 * 1000, 'at least 6 hours of life');
  const ok = await mediaGet(w, url);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-disposition'), 'inline');
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(ok.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal(ok.headers.get('cache-control'), 'private, max-age=3600');
  assert.equal(new Uint8Array(await ok.arrayBuffer()).length, 10);

  const at = (kk, ee, ss) => `/api/speaking/media?k=${encodeURIComponent(kk)}&e=${ee}&s=${ss}`;
  const otherKey = k.replace(/r_[a-z0-9]{12}/, 'r_aaaaaaaaaaaa');
  assert.equal((await mediaGet(w, at(otherKey, e, s))).status, 403, 'changed key');
  assert.equal((await mediaGet(w, at(k, Number(e) + 21600, s))).status, 403, 'changed expiry');
  assert.equal((await mediaGet(w, at(k, e, 'f'.repeat(64)))).status, 403, 'wrong signature');
  assert.equal((await mediaGet(w, at(k, e, s), {}, { now: () => Number(e) * 1000 + 1000 })).status, 403, 'expired');
  assert.equal((await mediaGet(w, `/api/speaking/media?k=${encodeURIComponent(k)}&e=${e}`)).status, 403, 'no signature');

  // A correctly signed URL for a key outside the allowed shapes is still refused.
  const keyHex = (await w.bucket.get('config/media-key')).etag && new TextDecoder().decode(w.bucket.store.get('config/media-key').bytes);
  const sign = async (kk, ee) => {
    const key = await crypto.subtle.importKey('raw', new Uint8Array(keyHex.match(/../g).map((h) => parseInt(h, 16))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${kk}\n${ee}`))), (b) => b.toString(16).padStart(2, '0')).join('');
  };
  assert.equal((await mediaGet(w, at(k, e, await sign(k, e)))).status, 200, 'the test signer matches the server');
  for (const bad of [`work/${w.minh.id}/w01/record.json`, 'config/roster.json', 'config/media-key', `work/${w.minh.id}/w01/../w02/x.mp4`,
    `work/${w.minh.id}/w01/%2e%2e/record.json`, k.replace('/w01/', '/w01%2F'), `${k}.json`, `/${k}`, k.replace('.mp4', '.mp4/'), `plan/talk-lab-a.json`]) {
    assert.equal((await mediaGet(w, at(bad, e, await sign(bad, e)))).status, 403, `refused: ${bad}`);
  }
  assert.equal((await mediaGet(w, `/api/speaking/media?k=work%2F${w.minh.id}%2Fw01%2F..%2F..%2Fconfig%2Froster.json&e=${e}&s=${s}`)).status, 403);

  const r1 = await mediaGet(w, url, { range: 'bytes=2-5' });
  assert.equal(r1.status, 206); assert.equal(r1.headers.get('content-range'), 'bytes 2-5/10');
  assert.deepEqual([...new Uint8Array(await r1.arrayBuffer())], [2, 3, 4, 5]);
  const r2 = await mediaGet(w, url, { range: 'bytes=7-' });
  assert.equal(r2.status, 206); assert.equal(r2.headers.get('content-range'), 'bytes 7-9/10');
  const r3 = await mediaGet(w, url, { range: 'bytes=-3' });
  assert.equal(r3.headers.get('content-range'), 'bytes 7-9/10');
  const r4 = await mediaGet(w, url, { range: 'bytes=50-60' });
  assert.equal(r4.status, 416); assert.equal(r4.headers.get('content-range'), 'bytes */10');
  assert.equal((await mediaGet(w, url, { range: 'bytes=5-2' })).status, 416);
  assert.equal((await mediaGet(w, url, { range: 'items=0-1' })).status, 416);
});

// ---------------- A3 ----------------
test('A3: refusals write nothing and never read the body', async () => {
  const w = await world();
  const cases = [
    ['no length', { length: null }, 411, 'length_required'],
    ['wrong type', { type: 'text/plain' }, 415, 'type_invalid'],
    ['audio on a video task', { type: 'audio/webm' }, 415, 'type_invalid'],
    ['too big', { length: 80 * 1024 * 1024 + 1 }, 413, 'too_large'],
    ['empty', { length: 0, bytes: null }, 400, 'empty'],
  ];
  for (const [name, over, status, error] of cases) {
    const r = await send(w, w.tokens.minh, { bytes: audioBytes(8), ...over });
    assert.equal(r.status, status, name); assert.equal(r.json.error, error, name);
  }
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/`), [], 'nothing stored, counter untouched');
  const ielts = await send(w, w.tokens.vy, { type: 'audio/webm', length: 15 * 1024 * 1024 + 1 });
  assert.equal(ielts.json.error, 'too_large', 'audio cap is 15 MB');
});

test('A3: the body goes to R2 as a stream, never buffered', async () => {
  const w = await world();
  const r = await send(w, w.tokens.minh);
  assert.equal(r.status, 200); // uploadRequest throws if arrayBuffer/text/blob/formData/json/clone is touched
  const put = w.bucket.stats.puts.find((p) => p.key.endsWith('.mp4'));
  assert.equal(put.kind, 'stream');
});

test('A3: audio tasks take audio/* and video/mp4 but not other video', async () => {
  const w = await world();
  for (const type of ['audio/webm', 'audio/x-m4a', 'video/mp4']) assert.equal((await send(w, w.tokens.vy, { type })).status, 200, type);
  assert.equal((await send(w, w.tokens.vy, { type: 'video/webm' })).status, 415);
});

test('A3: replace before marking keeps one recording, counts tries, deletes the old object', async () => {
  const w = await world();
  const first = await send(w, w.tokens.minh, { bytes: audioBytes(32, 1) });
  const second = await send(w, w.tokens.minh, { bytes: audioBytes(48, 2), type: 'video/webm' });
  assert.equal(second.status, 200);
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  assert.equal(rec.tries, 2);
  assert.equal(rec.size, 48);
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/w01/`).filter((k) => !k.endsWith('record.json')), [rec.key]);
  assert.notEqual(keyOf(first.json.record.media_url), rec.key);
  assert.equal(second.json.record.locked, false);
});

test('A3: already marked is refused and nothing is written', async () => {
  const w = await world();
  await send(w, w.tokens.minh);
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  await w.post(markR, P('mark'), { student_id: w.minh.id, week_id: 'w01', record_id: rec.id, fix: 'Slow down a little.' });
  const before = w.bucket.keys();
  const r = await send(w, w.tokens.minh);
  assert.equal(r.status, 409); assert.equal(r.json.error, 'already_marked');
  assert.deepEqual(w.bucket.keys(), before);
});

test('A3: a mark arriving during an upload wins; the new object is deleted', async () => {
  const w = await world();
  await send(w, w.tokens.minh, { bytes: audioBytes(20, 1) });
  const first = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  let marked = false;
  w.bucket.hooks.afterBody = async (key) => {
    if (marked || !key.endsWith('.mp4') || key === first.key) return;
    marked = true;
    await w.post(markR, P('mark'), { student_id: w.minh.id, week_id: 'w01', record_id: first.id, fix: 'Good, keep going.' });
  };
  const r = await send(w, w.tokens.minh, { bytes: audioBytes(30, 2) });
  assert.ok(marked, 'the mark really landed mid-upload');
  assert.equal(r.status, 409); assert.equal(r.json.error, 'already_marked');
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  assert.equal(rec.id, first.id); assert.ok(rec.mark);
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/w01/`).filter((k) => !k.endsWith('record.json')), [first.key], 'new object removed');
});

test('A3: stored size mismatch removes the object, answers 502 and does not use up a daily upload', async () => {
  const w = await world();
  const r = await send(w, w.tokens.minh, { bytes: audioBytes(8), length: 10 });
  assert.equal(r.status, 502); assert.equal(r.json.error, 'storage_error');
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/`).filter((k) => !k.includes('uploads-')), []);
  const n = w.bucket.json(`work/${w.minh.id}/uploads-2026-12-21.json`).n;
  assert.equal(n, 0, 'refunded');
});

test('A3: the 11th upload of a Vietnam day is refused, the next day is fresh', async () => {
  const w = await world();
  for (let i = 0; i < 10; i++) assert.equal((await send(w, w.tokens.minh)).status, 200, `upload ${i + 1}`);
  const eleventh = await send(w, w.tokens.minh);
  assert.equal(eleventh.status, 429); assert.equal(eleventh.json.error, 'too_many');
  assert.equal((await send(w, w.tokens.minh, { extra: { now: () => NOW + 24 * 3600 * 1000 } })).status, 200);
  // 23:30 and 00:30 Vietnam time fall on different days
  const late = Date.parse('2026-12-21T16:30:00Z'), next = Date.parse('2026-12-21T17:30:00Z');
  assert.equal((await send(w, w.tokens.an, { extra: { now: () => late } })).status, 200);
  assert.ok(w.bucket.store.has(`work/${w.an.id}/uploads-2026-12-21.json`));
  assert.equal((await send(w, w.tokens.an, { extra: { now: () => next } })).status, 200);
  assert.ok(w.bucket.store.has(`work/${w.an.id}/uploads-2026-12-22.json`));
});

// ---------------- A4 ----------------
test('A4: two children sending at once both survive, and share one media key', async () => {
  const w = await world();
  assert.ok(!w.bucket.store.has('config/media-key'));
  let arrived = 0, release;
  const both = new Promise((r) => { release = r; });
  w.bucket.hooks.afterBody = async (key) => { // hold the first creator until the second is also about to create
    if (key !== 'config/media-key') return;
    if (++arrived === 2) release();
    await both;
  };
  const [a, b] = await Promise.all([send(w, w.tokens.minh, { bytes: audioBytes(16, 1) }), send(w, w.tokens.an, { bytes: audioBytes(24, 2) })]);
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.ok(w.bucket.stats.conflicts >= 1, 'the media-key race really happened');
  assert.equal((await mediaGet(w, a.json.record.media_url)).status, 200, 'both URLs verify against the one stored key');
  assert.equal((await mediaGet(w, b.json.record.media_url)).status, 200);
  assert.equal(w.bucket.json(`work/${w.minh.id}/w01/record.json`).size, 16);
  assert.equal(w.bucket.json(`work/${w.an.id}/w01/record.json`).size, 24);
});

test('A4: one child sending twice at once keeps one record and a right count', async () => {
  const w = await world();
  const [a, b] = await Promise.all([send(w, w.tokens.minh, { bytes: audioBytes(16, 1) }), send(w, w.tokens.minh, { bytes: audioBytes(24, 2) })]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.equal(w.bucket.json(`work/${w.minh.id}/uploads-2026-12-21.json`).n, 2);
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  assert.equal(rec.tries, 2);
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/w01/`).filter((k) => !k.endsWith('record.json')), [rec.key], 'the loser was cleaned up');
});

// ---------------- A5 (child side of slides) ----------------
test('A5: a half-finished copy never shows, a new version swaps in one step, from/to cut the deck', async () => {
  const w = await world();
  await w.post(planR, P('plan'), { action: 'set_deck', class_id: 'talk-lab-a', week_id: 'w01', index: 0, doc: DOC_A, title: 'Cut deck', from: 2, to: 3 });
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]);
  const put = async (version, n) => {
    const request = new Request(`${ORIGIN}/api/admin/speaking/slide?doc=${DOC_A}&version=${version}&n=${n}`, { method: 'PUT', headers: { origin: ORIGIN, 'content-type': 'image/webp', 'content-length': String(webp.length) }, body: webp });
    return asJson(await slideR.onRequestPut(ctx(w.env, request)));
  };
  const finish = (version, count) => admin(slidesR, w.env, P('slides'), { body: { doc: DOC_A, version, count, w: 1600, h: 900 } });
  const lesson = async () => (await state(w, w.tokens.minh)).json.weeks.find((x) => x.id === 'w01').lessons[0];
  const V1 = '1700000000001', V2 = '1700000000002', V3 = '1700000000003';

  for (const n of [1, 2, 3]) assert.equal((await put(V1, n)).status, 200);
  assert.equal((await lesson()).ready, false, 'pages uploaded but no manifest yet: nothing shows');
  const missing = await finish(V1, 4);
  assert.equal(missing.status, 409); assert.deepEqual(missing.json.missing, [4]);
  assert.equal((await lesson()).ready, false, 'a failed finish shows nothing');
  await put(V1, 4);
  assert.equal((await finish(V1, 4)).status, 200);
  const one = await lesson();
  assert.equal(one.ready, true);
  assert.equal(one.pages.length, 2, 'from 2 to 3 of 4 pages');
  assert.deepEqual(one.pages.map((u) => keyOf(u).split('/').pop()), ['2.webp', '3.webp']);
  assert.ok(one.pages.every((u) => keyOf(u).includes(`/${V1}/`)));
  assert.equal(one.w, 1600);
  assert.ok(!JSON.stringify(one).includes(DOC_A));
  assert.equal((await mediaGet(w, one.pages[0])).status, 200, 'a page URL from state really serves');

  for (const n of [1, 2, 3, 4]) await put(V2, n); // a new copy in progress
  assert.ok((await lesson()).pages.every((u) => keyOf(u).includes(`/${V1}/`)), 'half of V2 is invisible');
  assert.equal((await finish(V2, 4)).status, 200);
  assert.ok((await lesson()).pages.every((u) => keyOf(u).includes(`/${V2}/`)), 'V2 swaps in at once');

  for (const n of [1, 2, 3, 4]) await put(V3, n);
  await finish(V3, 4);
  const versions = new Set(w.bucket.keys('slides/').filter((k) => !k.endsWith('manifest.json')).map((k) => k.split('/')[2]));
  assert.deepEqual([...versions].sort(), [V2, V3], 'only the new copy and the one before it stay');
});

// ---------------- A7 ----------------
test('A7: Telegram down or unconfigured, the child still gets "sent"', async () => {
  const calls = [];
  const down = async (url) => { calls.push(url); throw new Error('network down'); };
  const w = await world();
  w.env.TELEGRAM_BOT_TOKEN = 'tg-test-token'; w.env.TELEGRAM_CHAT_ID = '42';
  const a = await send(w, w.tokens.minh, { extra: { fetchImpl: down } });
  assert.equal(a.status, 200); assert.equal(a.json.ok, true);
  assert.ok(calls.length >= 1 && calls.every((u) => u.startsWith('https://api.telegram.org/')));
  const five = await send(w, w.tokens.an, { extra: { fetchImpl: async () => new Response('x', { status: 500 }) } });
  assert.equal(five.status, 200);
  delete w.env.TELEGRAM_BOT_TOKEN; delete w.env.TELEGRAM_CHAT_ID;
  const c = await send(w, w.tokens.vy, { type: 'audio/webm', extra: { fetchImpl: down } });
  assert.equal(c.status, 200);
  const noWait = ctx(w.env, uploadRequest('/api/speaking/submit?week=w01&d=3', { token: w.tokens.minh, type: 'video/mp4', length: 4, bytes: audioBytes(4) }));
  delete noWait.waitUntil;
  assert.equal((await submitR.onRequestPost(noWait)).status, 200, 'no waitUntil: still fine');
});

test('A7: the alert text has name, class, week, m:ss, the admin button and no secrets', async () => {
  const w = await world();
  w.env.TELEGRAM_BOT_TOKEN = 'tg-test-token'; w.env.TELEGRAM_CHAT_ID = '42';
  const sent = [];
  await send(w, w.tokens.minh, { d: 75, extra: { fetchImpl: async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); } } });
  await send(w, w.tokens.minh, { d: 75, extra: { fetchImpl: async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); } } });
  assert.equal(sent.length, 2);
  const [first, again] = sent.map((s) => s.body);
  assert.match(first.text, /^🎙️ Minh \(Talk Lab A\) vừa nộp bài nói\nWeek w01 · Minh’s trip · 1:15$/);
  assert.match(again.text, /vừa nộp lại bài nói/);
  assert.equal(first.entities[0].length, 4); assert.equal(first.text.slice(first.entities[0].offset, first.entities[0].offset + 4), 'Minh');
  assert.equal(first.reply_markup.inline_keyboard[0][0].url, `${ORIGIN}/admin/speaking?student=${w.minh.id}&week=w01`);
  const all = JSON.stringify(first);
  assert.ok(!all.includes(w.tokens.minh) && !all.includes('/api/speaking/media') && !all.includes('work/'));
});

// ---------------- state details ----------------
test('state: last_fix, last_seconds, damaged records, mark shape', async () => {
  const w = await world();
  await w.post(planR, P('plan'), { action: 'open', class_id: 'talk-lab-a', week_id: 'w02' });
  await send(w, w.tokens.minh, { week: 'w01', d: 33 });
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  await w.post(markR, P('mark'), { student_id: w.minh.id, week_id: 'w01', record_id: rec.id, good: 'Clear voice', fix: 'Use more time words', level: 'with_help', correct10: 7, weakest: 'flow', band: '6.0' });
  const s = (await state(w, w.tokens.minh)).json;
  assert.equal(s.current, 'w03');
  assert.deepEqual(s.last_fix, { text: 'Use more time words', week_title: 'Week w01 · Minh’s trip' });
  assert.equal(s.last_seconds, 33);
  const r1 = s.weeks.find((x) => x.id === 'w01').record;
  assert.equal(r1.locked, true);
  assert.deepEqual(r1.mark, { good: 'Clear voice', fix: 'Use more time words', level: 'with_help', correct10: 7, weakest: 'flow', band: '6.0' });
  w.bucket.store.set(`work/${w.minh.id}/w01/record.json`, { bytes: new TextEncoder().encode('{not json'), etag: 'zz' });
  const broken = (await state(w, w.tokens.minh)).json;
  assert.equal(broken.weeks.find((x) => x.id === 'w01').record, null, 'a damaged record counts as not sent, the page still works');
  assert.equal(broken.weeks.length, 3);
});
