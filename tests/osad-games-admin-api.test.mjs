// R2L-OSAD-GAMES lane S: admin API for story game packs. Made-up fixtures only (public repo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequestGet as listPacks } from '../functions/api/admin/osad-games.js';
import { onRequestGet as getPack } from '../functions/api/admin/osad-games/[key].js';
import { onRequestPost as approve } from '../functions/api/admin/osad-games/[key]/approve.js';
import { onRequestGet as getAsset } from '../functions/api/admin/osad-games/[key]/asset/[name].js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';
import { createRead2LeadAccountService, mediaReadBinding } from '../functions/lib/read2lead/account-service.mjs';
import { OSAD_CATALOGUE_KEY } from '../functions/lib/read2lead/osad-homework.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const games = JSON.parse(fx('games.json'));
const orig = JSON.parse(fx('orig.json'));
const clone = (v) => JSON.parse(JSON.stringify(v));

const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Zzz_01', level: 1, month: 'Zzz', num: 1, title: 'Zork Fox', text: 'secret text', beats: [] },
  { key: 'L1_Zzz_02', level: 1, month: 'Zzz', num: 2, title: 'Made Up Two', text: 't', beats: [] },
  { key: 'L2_Yyy_03', level: 2, month: 'Yyy', num: 3, title: 'Made Up Three', text: 't', beats: [] },
] };

function draftPack() {
  const built = buildSentences('L1_Zzz_01', orig, { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(games), status: 'draft', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', checks: [] };
}

/** Fake R2: get (with Range via request headers), put, list (paged by `pageSize`). */
function fakeR2(initial = {}, { pageSize = 1000 } = {}) {
  const objects = new Map(Object.entries(initial));
  const bucket = {
    objects, puts: [], lists: 0,
    async get(key, options) {
      const data = objects.get(key);
      if (data == null) return null;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      const object = { size: bytes.length, httpEtag: '"e"', writeHttpMetadata() {}, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } };
      const header = options?.range?.get ? options.range.get('range') : null;
      if (header) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(header);
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
        return { ...object, range: { offset: start, length: end - start + 1 }, body: bytes.slice(start, end + 1) };
      }
      return { ...object, body: bytes };
    },
    async put(key, value, options) { bucket.puts.push({ key, options }); objects.set(key, value); },
    async list({ prefix, cursor } = {}) {
      bucket.lists++;
      const all = [...objects.keys()].filter((k) => k.startsWith(prefix || '')).sort();
      const from = cursor ? Number(cursor) : 0;
      const slice = all.slice(from, from + pageSize);
      const truncated = from + pageSize < all.length;
      return { objects: slice.map((key) => ({ key, uploaded: new Date('2026-12-09T03:00:00Z') })), truncated, cursor: truncated ? String(from + pageSize) : undefined };
    },
  };
  return bucket;
}
const withCatalogue = (extra = {}, opts) => fakeR2({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE), ...extra }, opts);
const req = (path, init) => new Request(`https://x.test${path}`, init);
const call = (handler, bucket, path, params, init) => handler({ request: req(path, init), env: { R2L_MEDIA: bucket }, params });
const post = (bucket, key, body) => call(approve, bucket, `/api/admin/osad-games/${key}/approve`, { key }, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

// ---- list -------------------------------------------------------------------
test('list: status none / draft / approved from the R2 listing', async () => {
  const bucket = withCatalogue({
    'osad/games/L1_Zzz_01/draft.json': '{}', 'osad/games/L1_Zzz_01/data.json': '{}', 'osad/games/L1_Zzz_01/a100.mp3': 'x',
    'osad/games/L1_Zzz_02/draft.json': '{}',
  });
  const body = await (await call(listPacks, bucket, '/api/admin/osad-games')).json();
  assert.equal(body.ok, true);
  const by = Object.fromEntries(body.stories.map((s) => [s.key, s]));
  assert.equal(by.L1_Zzz_01.status, 'approved');
  assert.equal(by.L1_Zzz_01.approved_at, '2026-12-09T03:00:00.000Z');
  assert.equal(by.L1_Zzz_02.status, 'draft');
  assert.equal(by.L2_Yyy_03.status, 'none');
  assert.equal(by.L1_Zzz_02.approved_at, undefined);
  assert.equal(by.L1_Zzz_01.text, undefined, 'never leaks story text');
});

test('list: follows a truncated listing to the last page', async () => {
  const many = {};
  for (let i = 0; i < 7; i++) many[`osad/games/L1_Zzz_0${i % 3 + 1}/pad${i}.bin`] = 'x';
  many['osad/games/L2_Yyy_03/draft.json'] = '{}';
  const bucket = withCatalogue(many, { pageSize: 2 });
  const body = await (await call(listPacks, bucket, '/api/admin/osad-games')).json();
  assert.ok(bucket.lists >= 4, `paged ${bucket.lists} times`);
  assert.equal(body.stories.find((s) => s.key === 'L2_Yyy_03').status, 'draft');
});

test('list: level and month filters; missing catalogue is a Vietnamese 404', async () => {
  const bucket = withCatalogue();
  assert.equal((await (await call(listPacks, bucket, '/api/admin/osad-games?level=2')).json()).stories.length, 1);
  assert.equal((await (await call(listPacks, bucket, '/api/admin/osad-games?level=1&month=Zzz')).json()).stories.length, 2);
  assert.equal((await (await call(listPacks, bucket, '/api/admin/osad-games?month=Nope')).json()).stories.length, 0);
  const none = await call(listPacks, fakeR2(), '/api/admin/osad-games');
  assert.equal(none.status, 404);
  const b = await none.json();
  assert.equal(b.error, 'catalogue_missing');
  assert.match(b.error_vi, /thư viện/);
});

// ---- detail -----------------------------------------------------------------
test('detail: draft only, approved wins, checks come from the approved pack', async () => {
  const draft = draftPack();
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': JSON.stringify(draft) });
  let body = await (await call(getPack, bucket, '/x', { key: 'L1_Zzz_01' })).json();
  assert.equal(body.status, 'draft');
  assert.equal(body.draft.key, 'L1_Zzz_01');
  assert.equal(body.approved, undefined);
  assert.deepEqual(body.checks, []);
  const approved = { ...draft, status: 'approved' };
  approved.extra.quiz = approved.extra.quiz.slice(0, 3); // an invalid approved pack: checks must come from it
  bucket.objects.set('osad/games/L1_Zzz_01/data.json', JSON.stringify(approved));
  body = await (await call(getPack, bucket, '/x', { key: 'L1_Zzz_01' })).json();
  assert.equal(body.status, 'approved');
  assert.ok(body.draft && body.approved);
  assert.equal(body.checks[0].level, 'error');
});

test('detail: bad key 400, no pack 404', async () => {
  const bucket = withCatalogue();
  for (const key of ['../x', 'L3_Feb_04', 'l1_feb_04', '']) assert.equal((await call(getPack, bucket, '/x', { key })).status, 400, key);
  const missing = await call(getPack, bucket, '/x', { key: 'L1_Zzz_01' });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'pack_missing');
});

// ---- approve ----------------------------------------------------------------
test('approve valid: writes ONLY data.json, stamped approved', async () => {
  const draft = draftPack();
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': JSON.stringify(draft), 'osad/games/L1_Zzz_01/a100.mp3': 'audio' });
  const edited = clone(games);
  edited.quiz[0].q = 'Where does the purple fox live?';
  const res = await post(bucket, 'L1_Zzz_01', edited);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.status, 'approved');
  assert.ok(body.approved_at);
  assert.deepEqual(bucket.puts.map((p) => p.key), ['osad/games/L1_Zzz_01/data.json']);
  const stored = JSON.parse(bucket.objects.get('osad/games/L1_Zzz_01/data.json'));
  assert.equal(stored.status, 'approved');
  assert.equal(stored.approved_at, body.approved_at);
  assert.equal(stored.extra.quiz[0].q, 'Where does the purple fox live?');
  assert.equal(JSON.parse(bucket.objects.get('osad/games/L1_Zzz_01/draft.json')).extra.quiz[0].q, games.quiz[0].q, 'draft untouched');
  assert.equal(bucket.objects.get('osad/games/L1_Zzz_01/a100.mp3'), 'audio');
});

test('approve invalid: 400 with Vietnamese errors and nothing written', async () => {
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': JSON.stringify(draftPack()) });
  const bad = clone(games);
  bad.quiz = bad.quiz.slice(0, 5);
  const res = await post(bucket, 'L1_Zzz_01', bad);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, 'validation_failed');
  assert.ok(body.errors.length >= 1);
  assert.match(body.errors[0].msg_vi, /câu hỏi/);
  assert.equal(bucket.puts.length, 0);
});

test('approve: no draft 404, bad key 400, bad body 400, nothing written', async () => {
  const bucket = withCatalogue();
  const none = await post(bucket, 'L1_Zzz_01', games);
  assert.equal(none.status, 404);
  assert.equal((await none.json()).error, 'no_draft');
  assert.equal((await post(bucket, '..%2Fx', games)).status, 400);
  const withDraft = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': JSON.stringify(draftPack()) });
  for (const body of ['not json', '{}', JSON.stringify({ quiz: 1, fix: 2 })]) {
    const res = await post(withDraft, 'L1_Zzz_01', body);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'validation_failed');
  }
  assert.equal(bucket.puts.length + withDraft.puts.length, 0);
});

test('re-approve overwrites data.json using the approved pack as the base', async () => {
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': JSON.stringify(draftPack()) });
  await post(bucket, 'L1_Zzz_01', games);
  const first = JSON.parse(bucket.objects.get('osad/games/L1_Zzz_01/data.json'));
  bucket.objects.delete('osad/games/L1_Zzz_01/draft.json'); // base must now be data.json
  const again = clone(games);
  again.quiz[1].q = 'What does the purple fox bake?';
  const res = await post(bucket, 'L1_Zzz_01', again);
  assert.equal(res.status, 200);
  const second = JSON.parse(bucket.objects.get('osad/games/L1_Zzz_01/data.json'));
  assert.equal(second.extra.quiz[1].q, 'What does the purple fox bake?');
  assert.equal(second.title, first.title);
  assert.deepEqual(bucket.puts.map((p) => p.key), Array(2).fill('osad/games/L1_Zzz_01/data.json'));
});

test('approve: a failing R2 put is a Vietnamese 502', async () => {
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': JSON.stringify(draftPack()) });
  bucket.put = async () => { throw new Error('r2 down'); };
  const res = await post(bucket, 'L1_Zzz_01', games);
  assert.equal(res.status, 502);
  assert.match((await res.json()).error_vi, /Chưa lưu được/);
});

// ---- asset ------------------------------------------------------------------
const asset = (bucket, key, name, headers) => call(getAsset, bucket, `/api/admin/osad-games/${key}/asset/${name}`, { key, name }, { headers });

test('asset: allowlist and path traversal are 400', async () => {
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': '{}', 'osad/games/L1_Zzz_01/draft.json2': 'x' });
  for (const name of ['draft.json', 'data.json', '../draft.json', 'a100.mp3/../x', 'A100.MP3', '', 'constructor', '__proto__']) {
    assert.equal((await asset(bucket, 'L1_Zzz_01', name)).status, 400, name);
  }
  for (const key of ['../L1_Zzz_01', 'L1_Zzz_01/..', 'L9_Zzz_01']) assert.equal((await asset(bucket, key, 'a100.mp3')).status, 400, key);
});

test('asset: existence is checked with list(), never get() (S-2 follow-up 1); a pack with neither file is 404', async () => {
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': '{}', 'osad/games/L1_Zzz_01/pic.jpg': new Uint8Array(4), 'osad/games/L1_Zzz_02/pic.jpg': new Uint8Array(4) });
  const gets = [];
  const spy = { ...bucket, get: async (key, options) => { gets.push(key); return bucket.get(key, options); }, list: (o) => bucket.list(o) };
  assert.equal((await asset(spy, 'L1_Zzz_01', 'pic.jpg')).status, 200);
  assert.deepEqual(gets, ['osad/games/L1_Zzz_01/pic.jpg'], 'only the asset itself is fetched');
  gets.length = 0;
  const none = await asset(spy, 'L1_Zzz_02', 'pic.jpg');
  assert.equal(none.status, 404);
  assert.deepEqual(gets, [], 'no get() at all when list() says the pack is not there');
  const down = { ...bucket, list: async () => { throw new Error('r2 down'); } };
  assert.equal((await asset(down, 'L1_Zzz_01', 'pic.jpg')).status, 502);
});

test('asset: served for a draft-only pack, with the right type and Range 206', async () => {
  const bytes = new Uint8Array(100).map((_, i) => i);
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/draft.json': '{}', 'osad/games/L1_Zzz_01/a100.mp3': bytes, 'osad/games/L1_Zzz_01/pic.jpg': new Uint8Array(10) });
  const full = await asset(bucket, 'L1_Zzz_01', 'a100.mp3');
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(full.headers.get('Accept-Ranges'), 'bytes');
  const part = await asset(bucket, 'L1_Zzz_01', 'a100.mp3', { range: 'bytes=10-19' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 10-19/100');
  assert.equal(new Uint8Array(await part.arrayBuffer())[0], 10);
  assert.equal((await asset(bucket, 'L1_Zzz_01', 'pic.jpg')).headers.get('Content-Type'), 'image/jpeg');
});

test('asset: approved-only pack is served too; missing pack or file is a Vietnamese 404', async () => {
  const bucket = withCatalogue({ 'osad/games/L1_Zzz_01/data.json': '{}', 'osad/games/L1_Zzz_01/a85.mp3': new Uint8Array(4) });
  assert.equal((await asset(bucket, 'L1_Zzz_01', 'a85.mp3')).status, 200);
  const noFile = await asset(bucket, 'L1_Zzz_01', 'a100.mp3');
  assert.equal(noFile.status, 404);
  assert.match((await noFile.json()).message, /Chưa có tệp/);
  const noPack = withCatalogue({ 'osad/games/L1_Zzz_02/a100.mp3': new Uint8Array(4) }); // audio but no draft/data: not served
  const res = await asset(noPack, 'L1_Zzz_02', 'a100.mp3');
  assert.equal(res.status, 404);
  assert.match((await res.json()).message, /Chưa có tệp/);
});

// ---- routes, middleware, gateway ---------------------------------------------
test('all 4 routes are registered with the right execution and methods; none pending', () => {
  const want = {
    '/api/admin/osad-games': ['media-read', ['GET']],
    '/api/admin/osad-games/[key]': ['media-read', ['GET']],
    '/api/admin/osad-games/[key]/approve': ['media-write', ['POST']],
    '/api/admin/osad-games/[key]/asset/[name]': ['media-read', ['GET']],
  };
  for (const [pattern, [execution, methods]] of Object.entries(want)) {
    const row = ACCOUNT_ROUTES.find((r) => r.pattern === pattern);
    assert.ok(row, pattern);
    assert.equal(row.state, 'transactional');
    assert.equal(row.execution, execution);
    assert.deepEqual([...row.methods], methods);
  }
  assert.equal(ACCOUNT_ROUTES.filter((r) => r.state === 'pending').length, 0);
});

test('middleware refuses unauthenticated requests to every game-pack route', async () => {
  for (const path of ['/api/admin/osad-games', '/api/admin/osad-games/L1_Zzz_01', '/api/admin/osad-games/L1_Zzz_01/approve', '/api/admin/osad-games/L1_Zzz_01/asset/a100.mp3', '/Api/Admin/OSAD-games']) {
    let next = 0;
    const response = await middleware({ env: { ADMIN_PASSWORD: 'pw' }, request: new Request(`https://x.test${path}`), next: async () => { next++; return new Response('hit'); } });
    assert.equal(response.status, 401, path);
    assert.equal(next, 0, path);
  }
});

function gateway(t, objects, { pageSize } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const transaction = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const events = [];
  const bucket = {
    async get(key, options) { events.push(`get:${key}`); return fakeR2(Object.fromEntries(objects)).get(key, options); },
    async put(key, value) { events.push(`put:${key}`); objects.set(key, value); },
    async delete(key) { events.push(`delete:${key}`); objects.delete(key); },
    list: (options) => fakeR2(Object.fromEntries(objects), { pageSize }).list(options),
  };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { ADMIN_PASSWORD: 'pw', R2L_MEDIA: bucket } });
  const call = (path, init = {}) => service(new Request(`https://ordinary.test${path}`, { ...init, headers: { Authorization: 'Basic ' + btoa('x:pw'), ...(init.headers || {}) } }));
  return { call, events, objects, service };
}

test('gateway: approve (media-write) fits one JSON overwrite, including re-approval; no cleanup deletes it', async (t) => {
  const objects = new Map([['osad/games/L1_Zzz_01/draft.json', JSON.stringify(draftPack())]]);
  const g = gateway(t, objects);
  const first = await g.call('/api/admin/osad-games/L1_Zzz_01/approve', { method: 'POST', body: JSON.stringify(games) });
  assert.equal(first.status, 200);
  const again = await g.call('/api/admin/osad-games/L1_Zzz_01/approve', { method: 'POST', body: JSON.stringify(games) });
  assert.equal(again.status, 200);
  assert.equal(JSON.parse(objects.get('osad/games/L1_Zzz_01/data.json')).status, 'approved');
  assert.deepEqual(g.events.filter((e) => e.startsWith('put:') || e.startsWith('delete:')), ['put:osad/games/L1_Zzz_01/data.json', 'put:osad/games/L1_Zzz_01/data.json']);
});

test('gateway: unauthenticated approve is refused and writes nothing', async (t) => {
  const objects = new Map([['osad/games/L1_Zzz_01/draft.json', JSON.stringify(draftPack())]]);
  const g = gateway(t, objects);
  const res = await g.service(new Request('https://ordinary.test/api/admin/osad-games/L1_Zzz_01/approve', { method: 'POST', body: JSON.stringify(games) }));
  assert.equal(res.status, 401);
  assert.ok(!g.events.some((e) => e.startsWith('put:')));
});

test('gateway: detail and asset (media-read) work through the account gateway', async (t) => {
  const objects = new Map([['osad/games/L1_Zzz_01/draft.json', JSON.stringify(draftPack())], ['osad/games/L1_Zzz_01/pic.jpg', new Uint8Array(8)]]);
  const g = gateway(t, objects);
  assert.equal((await g.call('/api/admin/osad-games/L1_Zzz_01')).status, 200);
  assert.equal((await g.call('/api/admin/osad-games/L1_Zzz_01/asset/pic.jpg')).status, 200);
});

test('gateway: the LIST route lists statuses through the real gateway, following truncated pages', async (t) => {
  const objects = new Map([
    [OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)],
    ['osad/games/L1_Zzz_01/draft.json', '{}'], ['osad/games/L1_Zzz_01/data.json', '{}'], ['osad/games/L1_Zzz_01/a100.mp3', 'x'],
    ['osad/games/L1_Zzz_02/draft.json', '{}'], ['osad/games/L2_Yyy_03/pic.jpg', 'x'],
  ]);
  const g = gateway(t, objects, { pageSize: 2 });
  const res = await g.call('/api/admin/osad-games');
  assert.equal(res.status, 200);
  const by = Object.fromEntries((await res.json()).stories.map((s) => [s.key, s.status]));
  assert.deepEqual(by, { L1_Zzz_01: 'approved', L1_Zzz_02: 'draft', L2_Yyy_03: 'none' });
});

test('gateway: the media-read wrapper exposes get and list only (put and delete are not there)', async () => {
  const calls = [];
  const bucket = {
    async get(key, options) { calls.push(['get', key, options]); return { key }; },
    async list(options) { calls.push(['list', options]); return { objects: [] }; },
    async put() { throw new Error('put must not be reachable'); },
    async delete() { throw new Error('delete must not be reachable'); },
  };
  const wrapped = mediaReadBinding(bucket);
  assert.deepEqual(Object.keys(wrapped).sort(), ['get', 'list']);
  assert.equal(wrapped.put, undefined);
  assert.equal(wrapped.delete, undefined);
  assert.throws(() => { 'use strict'; wrapped.put = () => {}; }, TypeError, 'the wrapper is frozen');
  assert.deepEqual(await wrapped.get('osad/x', { range: 1 }), { key: 'osad/x' });
  assert.deepEqual(await wrapped.list({ prefix: 'osad/' }), { objects: [] });
  assert.deepEqual(calls, [['get', 'osad/x', { range: 1 }], ['list', { prefix: 'osad/' }]]);
});
