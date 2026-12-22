// R2L-SELF-PATH (spec 9.3, B3, B4): POST /api/read2lead-self-say, the twin of homework-say for library stories.
// SYNTHETIC sentences only (the repo is public). The speech engine is always a fake; no network, no real waits.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequestPost as selfSay } from '../functions/api/read2lead-self-say.js';
import { onRequestPost as homeworkSay } from '../functions/api/read2lead-homework-say.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { OSAD_CATALOGUE_KEY, addDays } from '../functions/lib/read2lead/osad-homework.mjs';
import { gamePackKey } from '../functions/lib/read2lead/osad-games.mjs';
import { buildPictures } from '../src/lib/osad-games/wake.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const clone = (v) => JSON.parse(JSON.stringify(v));
const ID = 'c1-b01-s05';
const KEY = 'L1_Jan_05';
const DRAFT_ID = 'c2-b02-s10';
const DRAFT_KEY = 'L2_Feb_10';
const packOf = (key) => {
  const built = buildSentences(key, JSON.parse(fx('orig.json')), { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key, title: 'Zork Fox', level: 1, month: 'Jan', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(JSON.parse(fx('games.json'))), status: 'approved', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', approved_at: '2026-12-09T01:00:00.000Z', checks: [] };
};
const PICS = buildPictures(packOf(KEY).sentences);
const PANEL = PICS.find((p) => !p.free && p.units.length >= 1).panel;
const UNITS = PICS[PANEL].units;
const PICTURE_TEXT = UNITS.map((u) => u.text).join(' ');
const FREE_PANEL = PICS.find((p) => p.free)?.panel;

const KID = 'R2L-SELFAA-0001';
const OTHER = 'R2L-SELFBB-0002';
const WED = Date.parse('2026-12-09T03:00:00Z');
const TODAY = '2026-12-09';

function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const writes = [];
  return {
    values, writes,
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      return (typeof options === 'string' ? options : options?.type) === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) { writes.push(key); values.set(key, value); },
    async delete(key) { values.delete(key); },
  };
}
function fakeR2(initial = {}) {
  const objects = new Map(Object.entries(initial));
  return {
    async get(key) { const v = objects.get(key); return v == null ? null : { size: 1, async json() { return JSON.parse(v); }, async text() { return v; } }; },
    async list({ prefix = '' } = {}) { return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const SEED = () => ({
  [KID]: { origin: 'self_serve', student_profile: { student_name: 'Self' }, progress: {} },
  [OTHER]: { origin: 'self_serve', student_profile: { student_name: 'Other' }, progress: {} },
});
const OBJECTS = () => ({
  [gamePackKey(KEY, 'data.json')]: JSON.stringify(packOf(KEY)),
  [gamePackKey(DRAFT_KEY, 'draft.json')]: JSON.stringify(packOf(DRAFT_KEY)),
});
function world(seed = {}) {
  const kv = memoryKv({ ...SEED(), ...seed });
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: fakeR2(OBJECTS()) }, kv };
}
const wav = (n = 4000) => { const b = new Uint8Array(n); b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]); return new Blob([b], { type: 'audio/wav' }); };
const fakeAI = (text) => { const ai = { calls: 0, async run() { ai.calls += 1; return { text }; } }; return ai; };
const fields = (over = {}) => ({ code: KID, story_id: ID, panel: String(PANEL), round: '1', unit: '0', audio: wav(), ...over });
function formRequest(f, url = 'https://x.test/api/read2lead-self-say') {
  const fd = new FormData();
  for (const [k, v] of Object.entries(f)) if (v !== undefined) fd.append(k, v);
  return new Request(url, { method: 'POST', body: fd });
}
async function call(env, f = fields(), { ai = fakeAI(UNITS[0].text), now = WED } = {}) {
  const res = await selfSay({ request: formRequest(f), env: { ...env, ...(ai === null ? {} : { AI: ai }) }, now });
  return { res, body: await res.json() };
}
const snap = (kv) => JSON.stringify([...kv.values.entries()]);
const own = (kv, code = KID) => JSON.parse(kv.values.get(`selfsay-rl:${code}`));
const total = (kv) => JSON.parse(kv.values.get('selfsay-day'));

test('B3 a pass: the words come from the approved pack; the answer has exactly the twin\'s keys; no transcript', async () => {
  const { env } = world();
  const { res, body } = await call(env);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(body), ['ok', 'pass', 'stars', 'correct', 'total', 'weak', 'words']);
  assert.deepEqual([body.pass, body.stars], [true, 3]);
  assert.equal(JSON.stringify(body).includes('transcript'), false);
});

// A homework world for the SAME pack, to prove the shared scoring gives the same answers.
function homeworkWorld() {
  const W1 = '2026-12-07';
  const catalogue = { schema_version: 1, stories: [{ key: KEY, level: 1, month: 'Jan', num: 5, title: 'Zork Fox', text: 'x', beats: [] }] };
  const kv = memoryKv({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID] }] },
    'osad_assign:class-a': { schema_version: 1, assignments: [{ task_id: 'a', story_key: KEY, mode: 'retell', assigned_at: `${W1}T03:00:00.000Z`, week_start: W1, due_date: addDays(W1, 6), codes: [KID] }] },
    [KID]: { student_profile: { student_name: 'Kid' } },
  });
  const objects = { ...OBJECTS(), [OSAD_CATALOGUE_KEY]: JSON.stringify(catalogue), 'osad/config/wake.json': JSON.stringify({ stories: [KEY], classes: ['class-a'] }) };
  return { READ2LEAD_CODES: kv, R2L_MEDIA: fakeR2(objects) };
}
test('B3 rounds 1-3: the answers equal the homework route\'s for the same pack and transcript', async () => {
  const transcripts = [UNITS[0].text, 'zzz', '', PICTURE_TEXT, 'fox'];
  for (const round of ['1', '2', '3']) {
    for (const text of transcripts) {
      const hw = homeworkWorld();
      const homework = await homeworkSay({ request: formRequest({ code: KID, task_id: 'a', panel: String(PANEL), round, unit: '0', audio: wav() }, 'https://x.test/api/read2lead-homework-say'), env: { ...hw, AI: fakeAI(text) }, now: WED });
      const self = await call(world().env, fields({ round }), { ai: fakeAI(text) });
      assert.equal(homework.status, 200);
      assert.deepEqual(self.body, await homework.json(), `round ${round} "${text}"`);
    }
  }
});

test('B3 error rows match the twin: invalid_form, audio_invalid, panel_invalid, 413, 404 not ready, 503 engine', async () => {
  const { env } = world();
  const ERR = async (f, status, error, opts) => { const r = await call(env, f, opts); assert.deepEqual([r.res.status, r.body.error], [status, error], JSON.stringify([...Object.keys(f)])); return r; };
  await ERR(fields({ round: '9' }), 400, 'invalid_form');
  await ERR(fields({ story_id: undefined }), 400, 'invalid_form');
  await ERR(fields({ audio: 'x' }), 400, 'audio_invalid');
  await ERR(fields({ audio: wav(100) }), 400, 'audio_invalid');
  await ERR(fields({ audio: new Blob([new Uint8Array(4000)]) }), 400, 'audio_invalid');
  await ERR(fields({ audio: wav(1_700_000) }), 413, 'audio_too_large');
  await ERR(fields({ panel: '999' }), 400, 'panel_invalid');
  if (FREE_PANEL !== undefined) await ERR(fields({ panel: String(FREE_PANEL) }), 400, 'panel_invalid');
  await ERR(fields({ unit: '99' }), 400, 'panel_invalid');
  await ERR(fields({ story_id: 'c1-b01-s06' }), 404, 'game_not_ready'); // no pack at all
  await ERR(fields({ story_id: DRAFT_ID }), 404, 'game_not_ready'); // draft-only: serves nothing
  await ERR(fields({ story_id: 'c9-b01-s01' }), 400, 'invalid_story_id');
  await ERR(fields({ story_id: 'c1-b02-s30' }), 400, 'invalid_story_id');
  await ERR(fields({ code: 'R2L-NOPE-0000' }), 404, 'code_not_found');
  await ERR(fields(), 503, 'scorer_unavailable', { ai: null });
  await ERR(fields(), 503, 'scorer_unavailable', { ai: { async run() { throw Error('down'); } } });
});

test('B3 expired code: 403 code_expired with nothing written', async () => {
  const { env, kv } = world({ [KID]: { origin: 'self_serve', expires_at: '2020-01-01', progress: {} } });
  const before = snap(kv);
  const r = await call(env);
  assert.deepEqual([r.res.status, r.body.error], [403, 'code_expired']);
  assert.equal(snap(kv), before);
});

test('B3 a hanging engine is cut at 7 s (mock clock); the shared cap', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { env } = world();
  const ai = { run: () => new Promise(() => {}) };
  const pending = call(env, fields(), { ai });
  for (let i = 0; i < 50; i += 1) await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(7000);
  const r = await pending;
  assert.deepEqual([r.res.status, r.body.error], [503, 'scorer_unavailable']);
});

test('B3 per-child counter: 30 a minute, the 31st is 429 and writes nothing, the next minute is free', async () => {
  const { env, kv } = world();
  for (let i = 0; i < 30; i += 1) assert.equal((await call(env)).res.status, 200, `call ${i + 1}`);
  assert.equal(total(kv).n, 30);
  const before = snap(kv); kv.writes.length = 0;
  const refused = await call(env);
  assert.deepEqual([refused.res.status, refused.body.error], [429, 'too_many']);
  assert.equal(snap(kv), before); assert.deepEqual(kv.writes, []);
  assert.equal((await call(env, fields(), { now: WED + 60_000 })).res.status, 200);
  assert.equal((await call(env, fields({ code: OTHER }))).res.status, 200, 'another child is not counted');
});

test('B3 per-child counter: 150 a Vietnam day, then 429; the next Vietnam day is free', async () => {
  const { env, kv } = world();
  const start = Date.parse('2026-12-09T17:30:00Z'); // 00:30 on 10 Dec in Vietnam
  for (let i = 0; i < 150; i += 1) assert.equal((await call(env, fields(), { now: start + i * 120_000 })).res.status, 200, `call ${i + 1}`);
  const late = start + 150 * 120_000;
  const before = snap(kv);
  const refused = await call(env, fields(), { now: late });
  assert.deepEqual([refused.res.status, refused.body.error], [429, 'too_many']);
  assert.equal(snap(kv), before);
  assert.equal((await call(env, fields(), { now: Date.parse('2026-12-10T17:30:00Z') })).res.status, 200);
});

test('B3 all-children counter: 5,000 a Vietnam day, then 503 scorer_unavailable with nothing written; a new day starts again', async () => {
  const { env, kv } = world({ 'selfsay-day': { date: TODAY, n: 4999 } });
  assert.equal((await call(env)).res.status, 200);
  assert.deepEqual(total(kv), { date: TODAY, n: 5000 });
  const before = snap(kv); kv.writes.length = 0;
  const ai = fakeAI(UNITS[0].text);
  const refused = await call(env, fields({ code: OTHER }), { ai });
  assert.deepEqual([refused.res.status, refused.body.error], [503, 'scorer_unavailable']);
  assert.equal(snap(kv), before); assert.deepEqual(kv.writes, []); assert.equal(ai.calls, 0, 'the engine was never called');
  assert.equal(kv.values.has(`selfsay-rl:${OTHER}`), false, 'the child counter is not written either');
  assert.equal((await call(env, fields(), { now: WED + 24 * 3600 * 1000 })).res.status, 200);
  assert.deepEqual(total(kv), { date: '2026-12-10', n: 1 });
});

test('B3 cross product: total limit x per-child limit. Each alone refuses with its own answer; both at once answers 429; neither writes', async () => {
  const minute = Math.floor(WED / 60_000);
  const full = { m: { k: minute, n: 30 }, d: { k: TODAY, n: 30 } };
  const totalFull = { date: TODAY, n: 5000 };
  // child at limit, total fine -> 429, the total is not counted
  let w = world({ [`selfsay-rl:${KID}`]: full, 'selfsay-day': { date: TODAY, n: 10 } });
  let before = snap(w.kv);
  let r = await call(w.env);
  assert.deepEqual([r.res.status, r.body.error], [429, 'too_many']); assert.equal(snap(w.kv), before);
  // total at limit, child fine -> 503, the child is not counted
  w = world({ 'selfsay-day': totalFull });
  before = snap(w.kv);
  r = await call(w.env);
  assert.deepEqual([r.res.status, r.body.error], [503, 'scorer_unavailable']); assert.equal(snap(w.kv), before);
  // both -> the child's own answer first
  w = world({ [`selfsay-rl:${KID}`]: full, 'selfsay-day': totalFull });
  before = snap(w.kv);
  r = await call(w.env);
  assert.deepEqual([r.res.status, r.body.error], [429, 'too_many']); assert.equal(snap(w.kv), before);
  // a different child with a free counter still meets the total limit
  r = await call(w.env, fields({ code: OTHER }));
  assert.deepEqual([r.res.status, r.body.error], [503, 'scorer_unavailable']); assert.equal(snap(w.kv), before);
});

test('B3 refused calls write nothing: bad form, bad id, expired, wrong code, 413', async () => {
  const { env, kv } = world();
  const before = snap(kv);
  for (const f of [fields({ round: '9' }), fields({ audio: 'x' }), fields({ story_id: 'zzz' }), fields({ audio: wav(1_700_000) })]) await call(env, f);
  assert.equal(snap(kv), before); assert.deepEqual(kv.writes, []);
});

test('B3/B4 only the two counters are written; homework counters and records are untouched; nothing about the voice is stored or logged', async () => {
  const { env, kv } = world();
  const logs = [];
  for (const m of ['log', 'warn', 'error', 'info', 'debug']) mock.method(console, m, (...a) => logs.push(a));
  try {
    const { body } = await call(env, fields({ round: '3' }), { ai: fakeAI(PICTURE_TEXT) });
    assert.equal(body.ok, true);
  } finally { mock.restoreAll(); }
  assert.deepEqual(logs, []);
  assert.deepEqual([...new Set(kv.writes)].sort(), [`selfsay-rl:${KID}`, 'selfsay-day'].sort());
  assert.equal([...kv.values.keys()].some((k) => k.startsWith('hwsay-rl:') || k.startsWith('osad_hw:') || k.startsWith('osad_self:')), false);
  const stored = snap(kv).toLowerCase();
  assert.equal(stored.includes('transcript'), false); assert.equal(stored.includes(PICTURE_TEXT.slice(0, 12).toLowerCase()), false);
  assert.equal(JSON.stringify(own(kv)).includes(KID), false, 'no code inside the value');
  assert.equal(['selfsay-rl:', 'selfsay-day'].some((k) => k.startsWith('R2L-')), false, 'the counter keys are not access-code keys');
});

test('B4 homework counters stay separate: a self-say call does not move hwsay-rl, and the limits are not shared', async () => {
  const { env, kv } = world({ [`hwsay-rl:${KID}`]: { m: { k: Math.floor(WED / 60_000), n: 30 }, d: { k: TODAY, n: 300 } } });
  assert.equal((await call(env)).res.status, 200);
  assert.deepEqual(JSON.parse(kv.values.get(`hwsay-rl:${KID}`)).d.n, 300);
});

// ---- through the real account service: the engine never runs while the queue is held ---------------------------------
function serviceWorld(ai) {
  const db = new DatabaseSync(':memory:');
  const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const objects = new Map(Object.entries(OBJECTS()));
  const R2L_MEDIA = {
    async get(key) { const v = objects.get(key); return v ? { async json() { return JSON.parse(v); }, async text() { return v; } } : null; },
    async list() { return { objects: [] }; },
    async put() { throw Error('read-only'); },
  };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { READ2LEAD_CODES: { async get() { throw Error('legacy KV must not be reached'); } }, R2L_MEDIA, AI: ai } });
  for (const [k, v] of Object.entries(SEED())) db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', k, JSON.stringify(v));
  return { db, service };
}
const serviceCall = (service, f = fields()) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(f)) fd.append(k, v);
  return service(new Request('https://x.test/api/read2lead-self-say', { method: 'POST', body: fd }));
};
const keysOf = (db) => db.prepare('SELECT key FROM read2lead_account_kv').all().map((r) => r.key);

test('B3 account service: the engine runs OUTSIDE the queue; another account call finishes while it hangs; counters are written', async () => {
  let release;
  const ai = { run: () => new Promise((resolve) => { release = () => resolve({ text: UNITS[0].text }); }) };
  const { db, service } = serviceWorld(ai);
  try {
    const pending = serviceCall(service);
    for (let i = 0; i < 200 && !release; i += 1) await new Promise((r) => setImmediate(r));
    assert.ok(release, 'the engine was reached');
    const other = await Promise.race([
      service(new Request(`https://x.test/api/read2lead-self-stories?code=${KID}`)),
      new Promise((resolve) => setTimeout(() => resolve('STUCK'), 3000)),
    ]);
    assert.notEqual(other, 'STUCK', 'a second account call finished while the engine hangs');
    assert.equal(other.status, 200);
    release();
    const done = await pending;
    assert.equal(done.status, 200); assert.equal((await done.json()).stars, 3);
    assert.ok(keysOf(db).includes(`selfsay-rl:${KID}`) && keysOf(db).includes('selfsay-day'));
  } finally { db.close(); }
});

test('B3 account service: refused calls (bad id, 413, engine down) write no counter except the engine-down accepted call', async () => {
  const { db, service } = serviceWorld({ async run() { throw Error('down'); } });
  try {
    const n0 = keysOf(db).length;
    assert.equal((await serviceCall(service, fields({ story_id: 'zzz' }))).status, 400);
    assert.equal((await serviceCall(service, fields({ audio: wav(1_700_000) }))).status, 413);
    assert.equal(keysOf(db).length, n0);
    const r = await serviceCall(service);
    assert.equal(r.status, 503);
    assert.equal(keysOf(db).length, n0 + 2, 'an accepted call counts even when the engine fails, like the twin');
  } finally { db.close(); }
});

// R2L-SPEAK-FAIR F6: the self-reading route goes through the same complete step, so the listener gets the story's NAMES (never text).
test('F6 self-say: the speech engine gets initial_prompt = the names only; a story without names sends no initial_prompt', async () => {
  const named = packOf(KEY);
  named.sentences[1].text = 'Every morning, he bakes bread and jam tarts for Lily and Tan.';
  const inputs = [];
  const recorder = { async run(_model, input) { inputs.push(input); return { text: 'x' }; } };
  const run = async (pack) => {
    const env = { READ2LEAD_CODES: memoryKv(SEED()), R2L_MEDIA: fakeR2({ [gamePackKey(KEY, 'data.json')]: JSON.stringify(pack) }), AI: recorder };
    return selfSay({ request: formRequest(fields()), env, now: WED });
  };
  const res = await run(named);
  assert.equal(res.status, 200);
  assert.equal(inputs[0].initial_prompt, 'Lily, Tan.');
  assert.equal(inputs[0].initial_prompt.includes('Every morning'), false, 'never sentence text');
  await run(packOf(KEY));
  assert.equal(inputs.length, 2);
  assert.equal('initial_prompt' in inputs[1], false, 'no names -> no initial_prompt field at all');
});
