// R2L-OSAD-SAY-SOLO packet C1: the machine scores "Wake the Story" speaking (spec SPEC_R2L_OSAD_SAY_SCORE.md 2, 3, 6 S1-S3, S6-S8).
// SYNTHETIC sentences only (the repo is public). The speech engine is always a fake; no network, no real clock waits.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequestPost as say } from '../functions/api/read2lead-homework-say.js';
import { onRequestPost as kidPlay } from '../functions/api/read2lead-homework-play.js';
import { onRequestGet as boardGet } from '../functions/api/admin/classes/[id]/osad-board.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import * as S from '../functions/lib/read2lead/homework-say.mjs';
import * as W from '../functions/lib/read2lead/osad-wake.mjs';
import { OSAD_CATALOGUE_KEY, addDays, loadOsadRecord } from '../functions/lib/read2lead/osad-homework.mjs';
import { gamePackKey } from '../functions/lib/read2lead/osad-games.mjs';
import { buildPictures } from '../src/lib/osad-games/wake.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';
import { createHash } from 'node:crypto';
import { createUnifiedAccountApp } from '../cloudflare/read2lead-private-preview/unified-account-app.mjs';
import { prepareAccountSnapshot, importAccountSnapshot, snapshotAccountStore, prepareAccountRollout, mergeAccountSnapshot } from '../functions/lib/read2lead/account-snapshot.mjs';
import { createAccountTransactionRunner } from '../functions/lib/read2lead/account-transactions.mjs';
import { fixturePackage } from './fixtures/read2lead-self-learn/publisher-test-tools.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const clone = (v) => JSON.parse(JSON.stringify(v));
const { scoreSay, spellNumbers, properWordsOf } = S;
const U = (...texts) => texts.map((text, i) => ({ i, text }));

// ---------- the pure scorer -----------------------------------------------------------------------------------------------
test('S2 rounds 1-2: the table (all green = 3 stars, at the pass mark = 2, under = 1)', () => {
  const units = U('The red fox runs home.'); // scored: red fox runs home = 4
  const all = scoreSay({ round: 1, units, unit: 0, transcript: 'the red fox runs home' });
  assert.deepEqual([all.pass, all.stars, all.correct, all.total, all.weak], [true, 3, 4, 4, '']);
  assert.deepEqual(all.words.map((w) => w.t), ['The', 'red', 'fox', 'runs', 'home.']);
  assert.ok(all.words.every((w) => w.s === 'ok'));
  const half = scoreSay({ round: 2, units, unit: 0, transcript: 'red fox' }); // 2/4 = 50 -> pass
  assert.deepEqual([half.pass, half.stars, half.correct, half.total], [true, 2, 2, 4]);
  assert.equal(half.weak, 'runs', 'the first MISSED word');
  const low = scoreSay({ round: 1, units, unit: 0, transcript: 'red' }); // 1/4 = 25
  assert.deepEqual([low.pass, low.stars, low.correct], [false, 1, 1]);
  assert.deepEqual(low.words.map((w) => w.s), ['ok', 'ok', 'none', 'none', 'none'], '"The" is lit by its neighbour "red"');
});

test('S2 rounds 1-2: a close word is yellow (near) and is the weak word when nothing is missed', () => {
  const closeOnly = scoreSay({ round: 1, units: U('abcdefgh'), unit: 0, transcript: 'abcdwxyz' }); // 0.5 -> near
  assert.equal(closeOnly.words[0].s, 'near');
  assert.equal(closeOnly.weak, 'abcdefgh', 'no missed word -> the first close word');
  assert.deepEqual([closeOnly.correct, closeOnly.pass], [0, true], 'a close word is half a point: 50 passes');
});

test('S2 rounds 1-2: weak word keeps letters, apostrophe and hyphen only; the tip is "" when nothing with a letter is left', () => {
  const r = scoreSay({ round: 1, units: U('Hello, "mother-in-law" isn\'t here!'), unit: 0, transcript: 'zzz' });
  assert.equal(r.weak, 'Hello');
  const two = scoreSay({ round: 1, units: U('Hello, "mother-in-law"'), unit: 0, transcript: 'hello' });
  assert.equal(two.weak, 'mother-in-law');
});

test('S2 a one-word sentence, an empty transcript, a sentence with no scored word', () => {
  const one = scoreSay({ round: 1, units: U('Run!'), unit: 0, transcript: 'run' });
  assert.deepEqual([one.pass, one.stars, one.correct, one.total], [true, 3, 1, 1]);
  const empty = scoreSay({ round: 1, units: U('Run fast now'), unit: 0, transcript: '' });
  assert.deepEqual([empty.pass, empty.stars, empty.correct, empty.total, empty.weak], [false, 1, 0, 3, 'Run']);
  assert.ok(empty.words.every((w) => w.s === 'none'));
  const none = scoreSay({ round: 1, units: U('The a.'), unit: 0, transcript: 'anything' });
  assert.deepEqual([none.pass, none.stars, none.correct, none.total], [true, 2, 0, 0], 'no scored word: passes when anything was heard');
  assert.equal(scoreSay({ round: 1, units: U('The a.'), unit: 0, transcript: '  ' }).pass, false);
});

test('S3 digits both ways: "three" vs "3", "twenty-five" vs "25"; the shown words keep the book spelling', () => {
  assert.equal(spellNumbers('I have 3 cats and 25 hats, 100 kites, 3.5 m, 10:30, 1,000, 3rd.'), 'I have three cats and twenty-five hats, 100 kites, 3.5 m, 10:30, 1,000, 3rd.');
  assert.equal(spellNumbers('0 7 19 20 99'), 'zero seven nineteen twenty ninety-nine');
  const a = scoreSay({ round: 1, units: U('Three cats ran'), unit: 0, transcript: '3 cats ran' });
  assert.deepEqual([a.correct, a.total], [3, 3]);
  const b = scoreSay({ round: 1, units: U('I saw 3 cats'), unit: 0, transcript: 'I saw three cats' });
  assert.deepEqual([b.correct, b.total, b.words[2].t, b.words[2].s], [4, 4, '3', 'ok']);
  // R2L-SPEAK-FAIR: "twenty-five" is now two words for matching (twenty + five), so 4 counted words, not 3; the shown word stays one.
  const c = scoreSay({ round: 1, units: U('There are 25 cats'), unit: 0, transcript: 'there are twenty-five cats' });
  assert.deepEqual([c.correct, c.total], [4, 4]);
  const d = scoreSay({ round: 1, units: U('There are twenty-five cats'), unit: 0, transcript: 'there are 25 cats' });
  assert.deepEqual([d.correct, d.total, d.words.length, d.words[2].s], [4, 4, 4, 'ok']);
});

test('S2 a token without letters copies the word before it (the first one, the word after it)', () => {
  const r = scoreSay({ round: 1, units: U('— big & red'), unit: 0, transcript: 'big red' });
  assert.deepEqual(r.words, [{ t: '—', s: 'ok' }, { t: 'big', s: 'ok' }, { t: '&', s: 'ok' }, { t: 'red', s: 'ok' }]);
  const miss = scoreSay({ round: 1, units: U('big … red'), unit: 0, transcript: 'big' });
  assert.deepEqual(miss.words.map((w) => w.s), ['ok', 'ok', 'none']);
});

test('S2 round 3: goal = min(content words, 8); pass at said/goal >= 0.4; stars 3 = goal said, 2 = pass, 1 = low', () => {
  const units = U('Mia saw a big tree. The tree was near a red house.'); // content: mia saw big tree near red house = 7
  const all = scoreSay({ round: 3, units, transcript: 'mia saw big tree near red house' });
  assert.deepEqual([all.total, all.correct, all.stars, all.pass, all.weak], [7, 7, 3, true, '']);
  const three = scoreSay({ round: 3, units, transcript: 'big tree red' }); // 3/7 = 0.43 -> pass
  assert.deepEqual([three.correct, three.pass, three.stars], [3, true, 2]);
  const two = scoreSay({ round: 3, units, transcript: 'big tree' }); // 2/7 = 0.29
  assert.deepEqual([two.correct, two.pass, two.stars], [2, false, 1]);
  assert.equal(two.weak, 'mia', 'the first missing key in story order');
  const nothing = scoreSay({ round: 3, units, transcript: '' });
  assert.deepEqual([nothing.correct, nothing.pass, nothing.stars, nothing.total], [0, false, 1, 7]);
  assert.equal(nothing.keys.length, 7);
  const exactly = scoreSay({ round: 3, units: U('one two three four five'.replace(/\w+/g, (w) => `${w}x`)), transcript: 'onex twox' }); // 2/5 = 0.4
  assert.equal(exactly.pass, true, '0.4 exactly passes');
});

test('S2 round 3: keys are exactly `total` long, said words first, then the longest missing, shown in story order', () => {
  const words = ['alpha', 'bb', 'gamma', 'dd', 'epsilon', 'zz', 'etaeta', 'thetaa', 'iota', 'kappa11', 'lambda'];
  const units = U(words.join(' ')); // 11 content words, goal 8
  const r = scoreSay({ round: 3, units, transcript: 'bb zz' });
  assert.equal(r.total, 8);
  assert.equal(r.keys.length, 8);
  assert.equal(r.correct, 2);
  assert.deepEqual(r.keys.filter((k) => k.on).map((k) => k.t), ['bb', 'zz']);
  // 2 said + the 6 longest of the 9 missing (epsilon 7 letters, etaeta, thetaa, lambda 6, then alpha and gamma 5; digits are not letters, so kappa11 is only 5 and loses the tie by story order), shown in story order
  assert.deepEqual(r.keys.map((k) => k.t), ['alpha', 'bb', 'gamma', 'epsilon', 'zz', 'etaeta', 'thetaa', 'lambda']);
  assert.equal(r.correct, r.keys.filter((k) => k.on).length);
});

test('S2 round 3: a 35-content-word picture has goal 8; more said than the goal counts as the goal', () => {
  const list = Array.from({ length: 35 }, (_, i) => `k${String.fromCharCode(97 + (i % 26)).repeat(5)}${String.fromCharCode(97 + Math.floor(i / 26)).repeat(3)}`);
  const units = U(list.join(' '));
  const r = scoreSay({ round: 3, units, transcript: list.slice(0, 20).join(' ') });
  assert.deepEqual([r.total, r.correct, r.stars, r.pass, r.keys.length], [8, 8, 3, true, 8]);
  assert.ok(r.keys.every((k) => k.on));
  const low = scoreSay({ round: 3, units, transcript: list.slice(0, 3).join(' ') }); // 3/8 = 0.375
  assert.deepEqual([low.pass, low.stars, low.correct], [false, 1, 3]);
  assert.equal(scoreSay({ round: 3, units, transcript: list.slice(0, 4).join(' ') }).pass, true, '4 of 8 is a fair retell');
});

test('S3 round 3: "the" never counts as "tree" or as another content word; stop words of the transcript are removed first', () => {
  const units = U('A tree and them');
  const the = scoreSay({ round: 3, units, transcript: 'the the the' });
  assert.equal(the.correct, 0);
  assert.deepEqual(the.keys, [{ t: 'tree', on: false }, { t: 'them', on: false }]);
  const real = scoreSay({ round: 3, units, transcript: 'the tree' });
  assert.deepEqual(real.keys, [{ t: 'tree', on: true }, { t: 'them', on: false }], '"the" must not light "them" (0.75 apart)');
});

test('S2 round 3: content words: 2 letters or more, stop list out, different words only, digits spelled, names with a capital', () => {
  const units = U('I met Zed in a big hut. Zed ran to hut 3 and 3.');
  const names = properWordsOf([{ text: 'We met Zed today.' }, { text: 'Hello there!' }]);
  const r = scoreSay({ round: 3, units, transcript: '', properWords: names });
  assert.deepEqual(r.keys.map((k) => k.t), ['met', 'Zed', 'big', 'hut', 'ran', 'three']);
  const lower = scoreSay({ round: 3, units, transcript: '' });
  assert.equal(lower.keys[1].t, 'zed', 'shown lower-case unless written with a capital mid-sentence somewhere in the pack');
});

test('S2 properWordsOf: sentence starts, quotes after a full stop and "I" are not names', () => {
  const names = properWordsOf([
    { text: 'Hello there. Today is fun! I am Zed. "Go now," said Tim.' },
    { text: 'We saw Mia and I\'m glad. Wow.' },
    { text: 'He said, "Look!" Then Pat came?' },
  ]);
  assert.deepEqual([...names].sort(), ['mia', 'pat', 'tim', 'zed']);
});

test('S2 an unknown unit or round 3 without units scores nothing and never throws', () => {
  assert.deepEqual(scoreSay({ round: 1, units: [], unit: 4, transcript: 'x' }).total, 0);
  assert.equal(scoreSay({ round: 3, units: [], transcript: 'x' }).total, 0);
});

test('S2 the STOP list is equal to the one in wake.mjs (Steve\'s file)', () => {
  const src = readFileSync(new URL('../src/lib/osad-games/wake.mjs', import.meta.url), 'utf8');
  const m = /const STOP = new Set\(\(('[^;]*)\)\.split\(' '\)\);/.exec(src);
  assert.ok(m, 'STOP not found in wake.mjs');
  const theirs = new Set(Function(`return (${m[1]})`)().split(' '));
  assert.deepEqual([...S.STOP].sort(), [...theirs].sort());
});

test('the pass marks are named constants', () => {
  assert.deepEqual([S.PASS_PERCENT, S.ROUND3_PASS_RATIO, S.ROUND3_GOAL_MAX], [50, 0.4, 8]);
});

// ---------- the route ---------------------------------------------------------------------------------------------------
const CATALOGUE = { schema_version: 1, stories: [{ key: 'L1_Zzz_01', level: 1, month: 'Zzz', num: 1, title: 'Zork Fox', text: 'x', beats: [] }] };
const PACK = (() => {
  const built = buildSentences('L1_Zzz_01', JSON.parse(fx('orig.json')), { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(JSON.parse(fx('games.json'))), status: 'approved', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', approved_at: '2026-12-09T01:00:00.000Z', checks: [] };
})();
const STORY = 'L1_Zzz_01';
const PICS = buildPictures(PACK.sentences);
const PANEL = PICS.find((p) => !p.free && p.units.length >= 1).panel;
const UNITS = PICS[PANEL].units;
const PICTURE_TEXT = UNITS.map((u) => u.text).join(' ');
const FREE_PANEL = PICS.find((p) => p.free)?.panel;

const KID = 'R2L-KIDAA-0001';
const OTHER = 'R2L-OTHER-0003';
const W1 = '2026-12-07';
const WED = Date.parse('2026-12-09T03:00:00Z');
const entry = (task_id, codes, story_key = STORY) => ({ task_id, story_key, mode: 'retell', assigned_at: `${W1}T03:00:00.000Z`, week_start: W1, due_date: addDays(W1, 6), codes });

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
    async put(key, value) { objects.set(key, value); },
    async delete(key) { objects.delete(key); },
  };
}
const ON = { stories: [STORY], classes: ['class-a'] };
const SEED = () => ({
  'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID, OTHER] }] },
  'osad_assign:class-a': { schema_version: 1, assignments: [entry('a', [KID]), entry('b', [OTHER])] },
  [KID]: { student_profile: { student_name: 'Kid A' } },
  [OTHER]: { student_profile: { student_name: 'Other' } },
});
function world({ wake = ON, pack = PACK } = {}) {
  const objects = { [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE) };
  if (pack) objects[gamePackKey(STORY, 'data.json')] = JSON.stringify(pack);
  if (wake !== null) objects['osad/config/wake.json'] = JSON.stringify(wake);
  const kv = memoryKv(SEED());
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: fakeR2(objects) }, kv };
}
const wav = (n = 4000) => { const b = new Uint8Array(n); b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]); return new Blob([b], { type: 'audio/wav' }); };
const fakeAI = (text) => { const ai = { calls: 0, async run() { ai.calls += 1; return { text }; } }; return ai; };
const fields = (over = {}) => ({ code: KID, task_id: 'a', panel: String(PANEL), round: '1', unit: '0', audio: wav(), ...over });
function formRequest(f, headers = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(f)) if (v !== undefined) fd.append(k, v);
  return new Request('https://x.test/api/read2lead-homework-say', { method: 'POST', body: fd, headers });
}
async function call(env, f = fields(), { ai = fakeAI(UNITS[0].text), now = WED, headers } = {}) {
  const res = await say({ request: formRequest(f, headers), env: { ...env, ...(ai === null ? {} : { AI: ai }) }, now });
  return { res, body: await res.json() };
}
const snap = (kv) => JSON.stringify([...kv.values.entries()]);

test('S1 a pass (round 1): the sentence comes from the pack; the answer has exactly the fixed keys and no transcript', async () => {
  const { env } = world();
  const { res, body } = await call(env);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(body), ['ok', 'pass', 'stars', 'correct', 'total', 'weak', 'words']);
  assert.deepEqual([body.ok, body.pass, body.stars, body.weak], [true, true, 3, '']);
  assert.deepEqual(body.words.map((w) => w.t), UNITS[0].text.split(/\s+/));
  assert.equal(JSON.stringify(body).includes('transcript'), false);
});

test('S1 a low answer (round 2, nothing right) and a round 3 answer', async () => {
  const { env } = world();
  const low = await call(env, fields({ round: '2' }), { ai: fakeAI('banana') });
  assert.deepEqual([low.body.pass, low.body.stars, low.body.correct], [false, 1, 0]);
  assert.ok(low.body.weak.length > 0);
  const r3 = await call(env, fields({ round: '3', unit: undefined }), { ai: fakeAI(PICTURE_TEXT) });
  assert.deepEqual(Object.keys(r3.body), ['ok', 'pass', 'stars', 'correct', 'total', 'weak', 'keys']);
  assert.deepEqual([r3.body.pass, r3.body.stars], [true, 3]);
  assert.equal(r3.body.keys.length, r3.body.total);
  assert.ok(r3.body.total <= 8);
});

test('S1 a sentence sent by the browser is ignored (extra text fields change nothing)', async () => {
  const { env } = world();
  const base = await call(env);
  const forged = await call(env, fields({ text: 'zzz yyy xxx', sentence: 'zzz yyy', transcript: 'zzz', words: 'zzz' }));
  assert.deepEqual(forged.body, base.body);
  assert.equal(forged.body.words.some((w) => /zzz|yyy/.test(w.t)), false);
});

test('S7 the engine gets no prompt, and nothing but the counter is written; no code or transcript in any answer or write', async () => {
  const { env, kv } = world();
  const seen = [];
  const ai = { async run(model, input) { seen.push(input); return { text: UNITS[0].text }; } };
  const before = snap(kv);
  const { body } = await call(env, fields(), { ai });
  assert.equal(seen.length, 1);
  assert.equal('initial_prompt' in seen[0] || 'prompt' in seen[0], false);
  assert.deepEqual(kv.writes, [`hwsay-rl:${KID}`]);
  const after = JSON.parse(snap(kv)).filter(([k]) => !k.startsWith('hwsay-rl:'));
  assert.equal(JSON.stringify(after), before);
  const stored = JSON.parse(kv.values.get(`hwsay-rl:${KID}`));
  assert.deepEqual(Object.keys(stored), ['m', 'd']);
  assert.deepEqual([stored.m.n, stored.d.n], [1, 1], 'the counter holds only counts and the minute / day it counts');
  assert.equal(JSON.stringify(body).includes(KID), false);
});

test('S7 nothing is logged: console is silent', async () => {
  const { env } = world();
  const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => mock.method(console, m, () => {}));
  try {
    await call(env);
    await call(env, fields(), { ai: { async run() { throw Error('boom'); } } });
  } finally { spies.forEach((s) => s.mock.restore()); }
  assert.deepEqual(spies.map((s) => s.mock.callCount()), [0, 0, 0, 0, 0]);
});

const ERR = async (env, f, expected, opts) => {
  const { res, body } = await call(env, f, opts);
  assert.equal(res.status, expected[0], JSON.stringify(body));
  assert.equal(body.ok, false);
  assert.equal(body.error, expected[1]);
  assert.ok(typeof body.message === 'string' && body.message.length > 0);
  return body;
};

test('S2 error rows of 3.1: 400 invalid_form | audio_invalid | panel_invalid | game_invalid', async () => {
  const { env } = world();
  for (const bad of [{ code: undefined }, { task_id: undefined }, { panel: 'x' }, { panel: '-1' }, { round: '4' }, { round: '0' }, { round: 'a' }, { unit: undefined }, { unit: '1.5' }]) {
    await ERR(env, fields(bad), [400, 'invalid_form']);
  }
  await ERR(env, { code: KID }, [400, 'invalid_form']);
  const notForm = await say({ request: new Request('https://x.test/x', { method: 'POST', body: '{"a":1}', headers: { 'content-type': 'application/json' } }), env: { ...env, AI: fakeAI('x') }, now: WED });
  assert.equal(notForm.status, 400);
  assert.equal((await notForm.json()).error, 'invalid_form');
  await ERR(env, fields({ audio: undefined }), [400, 'audio_invalid']);
  await ERR(env, fields({ audio: 'text' }), [400, 'audio_invalid']);
  await ERR(env, fields({ audio: new Blob([new Uint8Array(2999)]) }), [400, 'audio_invalid']);
  await ERR(env, fields({ audio: new Blob([new Uint8Array(4000)]) }), [400, 'audio_invalid']);
  const riffOnly = new Uint8Array(4000); riffOnly.set([0x52, 0x49, 0x46, 0x46]);
  await ERR(env, fields({ audio: new Blob([riffOnly]) }), [400, 'audio_invalid']);
  await ERR(env, fields({ panel: '99' }), [400, 'panel_invalid']);
  await ERR(env, fields({ unit: String(UNITS.length) }), [400, 'panel_invalid']);
  await ERR(env, fields({ round: '3', panel: '99' }), [400, 'panel_invalid']);
  if (FREE_PANEL !== undefined) await ERR(env, fields({ panel: String(FREE_PANEL) }), [400, 'panel_invalid']);
  await ERR(world({ wake: { stories: [STORY], classes: ['class-z'] } }).env, fields(), [400, 'game_invalid']);
  await ERR(world({ wake: null }).env, fields(), [400, 'game_invalid']);
});

test('S2 error rows: 403 wrong kid\'s task, 404 not ready / unknown code, 413 too large, 503 engine', async () => {
  const { env } = world();
  await ERR(env, fields({ task_id: 'b' }), [403, 'task_not_assigned']);
  await ERR(env, fields({ task_id: 'nope' }), [403, 'task_not_assigned']);
  await ERR(env, fields({ code: 'R2L-NOONE-0000' }), [404, 'code_not_found']);
  await ERR(world({ pack: null }).env, fields(), [404, 'game_not_ready']);
  const bad = world({ pack: { ...PACK, sentences: [] } });
  await ERR(bad.env, fields(), [404, 'game_not_ready']);
  await ERR(env, fields({ audio: new Blob([new Uint8Array(1_600_001)]) }), [413, 'audio_too_large']);
  await ERR(env, fields(), [413, 'audio_too_large'], { headers: { 'content-length': '1600001' } });
});

test('S4/S6 the switch off (this class or this story) is 400 game_invalid and the engine is never called', async () => {
  const ai = fakeAI('x');
  for (const wake of [null, { stories: [STORY], classes: ['class-z'] }, { stories: ['L1_Apr_02'], classes: 'all' }]) {
    await ERR(world({ wake }).env, fields(), [400, 'game_invalid'], { ai });
  }
  assert.equal(ai.calls, 0);
});

test('S2 engine missing, throwing, or answering late is 503 scorer_unavailable', async () => {
  const { env } = world();
  await ERR(env, fields(), [503, 'scorer_unavailable'], { ai: null });
  await ERR(env, fields(), [503, 'scorer_unavailable'], { ai: { async run() { throw Error('engine down'); } } });
});

test('S2 a hanging engine is cut at 7 s (mock clock, nothing real waited); a late answer is dropped', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { env } = world();
    let release;
    const ai = { run: () => new Promise((resolve) => { release = () => resolve({ text: UNITS[0].text }); }) };
    const pending = call(env, fields(), { ai });
    for (let i = 0; i < 40 && !release; i += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.ok(release, 'the engine was called');
    mock.timers.tick(6999);
    let settled = false;
    pending.then(() => { settled = true; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(settled, false, 'still waiting at 6.999 s');
    mock.timers.tick(1);
    const { res, body } = await pending;
    assert.equal(res.status, 503);
    assert.equal(body.error, 'scorer_unavailable');
    release(); // the engine finally answers: nothing happens, no unhandled rejection
    await new Promise((resolve) => setImmediate(resolve));
  } finally { mock.timers.reset(); }
});

test('S6 counter: call 31 in a minute is 429 and writes nothing; the next minute is free', async () => {
  const { env, kv } = world();
  for (let i = 0; i < 30; i += 1) assert.equal((await call(env)).res.status, 200, `call ${i + 1}`);
  const before = snap(kv);
  kv.writes.length = 0;
  const refused = await call(env);
  assert.equal(refused.res.status, 429);
  assert.equal(refused.body.error, 'too_many');
  assert.equal(snap(kv), before);
  assert.deepEqual(kv.writes, []);
  assert.equal((await call(env, fields(), { now: WED + 60_000 })).res.status, 200);
});

test('S6 counter: call 301 in a day is 429, the next day is free; another kid is not counted', async () => {
  const { env, kv } = world();
  const start = Date.parse('2026-12-09T17:30:00Z'); // 00:30 Vietnam, 10 Dec
  for (let i = 0; i < 300; i += 1) assert.equal((await call(env, fields(), { now: start + i * 120_000 })).res.status, 200, `call ${i + 1}`);
  const before = snap(kv);
  const late = start + 300 * 120_000; // still 10 Dec in Vietnam (10:30)
  const refused = await call(env, fields(), { now: late });
  assert.deepEqual([refused.res.status, refused.body.error], [429, 'too_many']);
  assert.equal(snap(kv), before, 'a refused call writes nothing');
  assert.equal((await call(env, fields(), { now: Date.parse('2026-12-10T17:30:00Z') })).res.status, 200, 'the next Vietnam day is free');
  assert.equal((await call(env, fields({ code: OTHER, task_id: 'b' }), { now: late })).res.status, 200);
});

test('S6 a refused call writes nothing: 400 form, 403, 404 pack, 413 leave the store untouched; the counter key is not a kid key', async () => {
  const { env, kv } = world();
  const before = snap(kv);
  for (const f of [fields({ round: '9' }), fields({ audio: 'x' }), fields({ task_id: 'b' })]) await call(env, f);
  assert.equal(snap(kv), before);
  await call(env);
  assert.ok([...kv.values.keys()].includes(`hwsay-rl:${KID}`));
  const { isAccessCodeKey } = await import('../functions/api/_read2lead-v2-state.js');
  assert.equal(isAccessCodeKey(`hwsay-rl:${KID}`), false);
});

// ---- S6: the engine never runs while the account queue is held ------------------------------------------------------------
function serviceWorld(ai) {
  const db = new DatabaseSync(':memory:');
  const transaction = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const objects = new Map([[OSAD_CATALOGUE_KEY, JSON.stringify(CATALOGUE)], [gamePackKey(STORY, 'data.json'), JSON.stringify(PACK)], ['osad/config/wake.json', JSON.stringify(ON)]]);
  const gets = [];
  const R2L_MEDIA = {
    async get(key) { gets.push(key); const v = objects.get(key); return v ? { async json() { return JSON.parse(v); }, async text() { return v; } } : null; },
    async list() { return { objects: [] }; },
    async put() { throw Error('read-only'); },
  };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { READ2LEAD_CODES: { async get() { throw Error('legacy KV must not be reached'); } }, R2L_MEDIA, AI: ai } });
  for (const [k, v] of Object.entries(SEED())) db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', k, JSON.stringify(v));
  return { db, service, gets };
}
const serviceCall = (service, f = fields()) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(f)) fd.append(k, v);
  return service(new Request('https://x.test/api/read2lead-homework-say', { method: 'POST', body: fd }));
};

test('S6 the engine runs OUTSIDE the account queue: with a hanging engine another account call still finishes', async () => {
  let release;
  const ai = { run: () => new Promise((resolve) => { release = () => resolve({ text: UNITS[0].text }); }) };
  const { db, service } = serviceWorld(ai);
  try {
    const pending = serviceCall(service);
    for (let i = 0; i < 200 && !release; i += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.ok(release, 'the engine was reached');
    const other = await Promise.race([
      service(new Request(`https://x.test/api/read2lead-homework-week?code=${KID}`)),
      new Promise((resolve) => setTimeout(() => resolve('STUCK'), 3000)),
    ]);
    assert.notEqual(other, 'STUCK', 'a second account call finished while the engine hangs');
    assert.equal(other.status, 200);
    release();
    const done = await pending;
    assert.equal(done.status, 200);
    assert.equal((await done.json()).stars, 3);
    const keys = db.prepare('SELECT key FROM read2lead_account_kv').all().map((r) => r.key);
    assert.ok(keys.includes(`hwsay-rl:${KID}`));
  } finally { db.close(); }
});

test('S6 through the account service: a refused call (403, 429) writes nothing and an engine failure is 503', async () => {
  const { db, service } = serviceWorld({ async run() { throw Error('down'); } });
  try {
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM read2lead_account_kv').get().n;
    const n0 = count();
    assert.equal((await serviceCall(service, fields({ task_id: 'b' }))).status, 403);
    assert.equal(count(), n0);
    const r = await serviceCall(service);
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error, 'scorer_unavailable');
  } finally { db.close(); }
});

// ---------- 3.5 the wake record: tries --------------------------------------------------------------------------------------
async function play(env, extra = {}, panel = PANEL, now = WED) {
  const res = await kidPlay({ request: { json: async () => ({ code: KID, task_id: 'a', event: 'wake', panel, voiced: true, ...extra }), headers: new Headers() }, env, now });
  return { res, body: await res.json() };
}
const wakeOf = async (env) => (await loadOsadRecord(env.READ2LEAD_CODES, KID)).games[STORY].wake;
const OLD_KEYS = ['awake', 'first_at', 'last_at', 'np', 'paid', 'plays', 'secs', 'voiced'];

test('S8 a wake event WITHOUT said/low/off gives the same record keys and the same answer as before (no tries anywhere)', async () => {
  const { env } = world();
  const { res, body } = await play(env, { secs: 4 });
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(await wakeOf(env)).sort(), OLD_KEYS);
  assert.deepEqual(Object.keys(body).sort(), ['diamonds', 'diamonds_awarded', 'ok', 'story', 'wake']);
  assert.equal(JSON.stringify(body).includes('tries'), false);
  // ignored values never start tries and are never an error
  for (const junk of [{ said: -1 }, { said: 61 }, { low: 1.5 }, { off: '3' }, { said: null }, { low: {}, off: [] }, { said: NaN }]) {
    const r = await play(env, junk);
    assert.equal(r.res.status, 200, JSON.stringify(junk));
  }
  assert.deepEqual(Object.keys(await wakeOf(env)).sort(), OLD_KEYS);
});

test('S8 tries add up as running totals; bad values are ignored next to good ones; kids never see them', async () => {
  const { env } = world();
  let r = await play(env, { said: 2, low: 1, off: 0 });
  assert.deepEqual((await wakeOf(env)).tries, { said: 2, low: 1, off: 0 });
  r = await play(env, { said: 3, low: 'x', off: 61 });
  assert.deepEqual((await wakeOf(env)).tries, { said: 5, low: 1, off: 0 });
  r = await play(env, { off: 60 });
  assert.deepEqual((await wakeOf(env)).tries, { said: 5, low: 1, off: 60 });
  r = await play(env); // an old page after totals exist: totals stay, record keeps them
  assert.deepEqual((await wakeOf(env)).tries, { said: 5, low: 1, off: 60 });
  assert.equal(JSON.stringify(r.body).includes('tries'), false);
  assert.equal(JSON.stringify(r.body.story).includes('tries'), false);
});

test('S8 wake_tries is in the board only when stored, on the story cell, and never in a kid answer', async () => {
  const { env } = world();
  const board = async () => (await boardGet({ request: { url: 'https://x.test/api/admin/classes/class-a/osad-board', headers: new Headers() }, env, params: { id: 'class-a' }, now: WED })).json();
  let b = await board();
  assert.equal(JSON.stringify(b).includes('wake_tries'), false);
  await play(env);
  b = await board();
  assert.equal(JSON.stringify(b).includes('wake_tries'), false, 'a wake without tries stays out of the board');
  await play(env, { said: 4, low: 1, off: 2 });
  b = await board();
  const row = b.rows.find((x) => x.code === KID);
  assert.deepEqual(row.stories.a.wake_tries, { said: 4, low: 1, off: 2 });
  assert.equal(b.rows.find((x) => x.code === OTHER).stories.b?.wake_tries, undefined);
  const w = await play(env);
  assert.equal(JSON.stringify(w.body).includes('tries'), false);
});

test('S8 pure: cleanTries / storedTries / applyWake', () => {
  assert.equal(W.cleanTries({}), null);
  assert.equal(W.cleanTries(null), null);
  assert.deepEqual(W.cleanTries({ said: 0, low: 60, off: 61, x: 1 }), { said: 0, low: 60 });
  const a = W.applyWake({ games: {} }, { storyKey: 'K', panels: [0], panel: 0, voiced: true, nowIso: 'T' });
  assert.equal('tries' in a.games.K.wake, false);
  const b = W.applyWake(a, { storyKey: 'K', panels: [0], panel: 0, voiced: true, nowIso: 'T', tries: { said: 1 } });
  assert.deepEqual(b.games.K.wake.tries, { said: 1, low: 0, off: 0 });
  assert.equal(W.storedTries(a.games.K), null);
  assert.deepEqual(W.storedTries(b.games.K), { said: 1, low: 0, off: 0 });
  assert.equal(JSON.stringify(W.wakeEventView(b.games.K)).includes('tries'), false);
});

// ---------- review fixes (Buffet, 2026-12-15) -------------------------------------------------------------------------------
test('S6 no R2 read of the story catalogue: only the switch and the approved pack are read, and never inside the account run', async () => {
  const ai = { async run() { return { text: UNITS[0].text }; } };
  const { db, service, gets } = serviceWorld(ai);
  try {
    const res = await serviceCall(service);
    assert.equal(res.status, 200);
    assert.deepEqual(gets, ['osad/config/wake.json', gamePackKey(STORY, 'data.json')]);
    assert.equal(gets.includes(OSAD_CATALOGUE_KEY), false);
  } finally { db.close(); }
});

test('S6 a damaged counter row is "no counter": a kid is not locked out; the next accepted call writes a good row (real account service and plain store)', async () => {
  const { db, service } = serviceWorld(fakeAI(UNITS[0].text));
  try {
    db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', `hwsay-rl:${KID}`, 'not json');
    const res = await serviceCall(service);
    assert.equal(res.status, 200, await res.clone().text());
    const row = () => JSON.parse(db.prepare('SELECT value FROM read2lead_account_kv WHERE key=?').get(`hwsay-rl:${KID}`).value);
    assert.equal(row().d.n, 1);
    assert.equal((await serviceCall(service)).status, 200);
    assert.equal(row().d.n, 2);
  } finally { db.close(); }
  const { env, kv } = world();
  for (const bad of ['not json', '"text"', 'null', '[1]', '{"m":{"k":"x","n":"y"}}']) {
    kv.values.set(`hwsay-rl:${KID}`, bad);
    assert.equal((await call(env)).res.status, 200, bad);
  }
});

test('S2 the tip never shows a fragment: a token with a digit is skipped, "3" is shown as the word "three"', () => {
  const weak = (text, transcript) => scoreSay({ round: 1, units: U(text), unit: 0, transcript }).weak;
  assert.equal(weak('Take 3rd dog', 'take'), 'dog', '"3rd" is skipped, the next missed word is used');
  assert.equal(weak('Take 3rd', 'take'), '', 'only a digit token missed: no tip');
  assert.equal(weak('Take A4 paper', 'take paper'), '');
  assert.equal(weak('I have 3 cats', 'i have cats'), 'three', 'a spelled number is a real word');
});

test('S2 an engine answer that is not a text string is 503 (our failure, never a low take); a real empty text is still low', async () => {
  const { env } = world();
  for (const answer of [null, undefined, 5, {}, { text: null }, { text: 7 }, { text: {} }, []]) {
    await ERR(env, fields(), [503, 'scorer_unavailable'], { ai: { async run() { return answer; } } });
  }
  const empty = await call(env, fields(), { ai: { async run() { return { text: '' }; } } });
  assert.deepEqual([empty.res.status, empty.body.pass, empty.body.stars, empty.body.correct], [200, false, 1, 0]);
});

// ---- through the real unified account app: the body must arrive whole after the identity check read the form ----------------
async function unifiedWorld(t, ai) {
  const origin = 'https://unified.test', QA = 'R2L-SYNTHETIC-QA';
  const digest = (v) => createHash('sha256').update(v).digest('hex');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const transaction = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const now = () => WED;
  createAccountTransactionRunner({ db, transaction, progressInCodes: true, now });
  const account = (code) => ({ is_test: code === QA, is_shared: false, uses_remaining: 50, student_profile: { student_name: 'Synthetic Reader', level: 'L1', age: 10, child_gender: 'boy' }, progress: { current_level: 'L1', review_history: [], current_pack: null } });
  const records = (codes) => codes.flatMap((code) => [
    { namespace: 'codes', key: code, value: JSON.stringify(account(code)), expires: null, metadata: null },
    { namespace: 'codes', key: 'progress:' + code, value: JSON.stringify({ schema_version: 2, level_reset_version: 20260606, current_level: 'L1', initial_level: 'L1', diamonds: 270, total_xp: 0, completed_packs: 0, unlocked_parts: [] }), expires: null, metadata: null },
  ]);
  const initial = await prepareAccountSnapshot({ sourceId: 'synthetic-founder', progressInCodes: true, records: records([QA]) });
  await importAccountSnapshot({ db, transaction, snapshot: initial, expectedSha256: initial.sha256, progressInCodes: true });
  const snapshot = await prepareAccountSnapshot({ sourceId: 'synthetic-ordinary', progressInCodes: true, records: records([KID, OTHER]) });
  const plan = await prepareAccountRollout({ sourceSnapshot: snapshot, targetSnapshot: await snapshotAccountStore({ db, progressInCodes: true }) });
  await mergeAccountSnapshot({ db, transaction, snapshot, plan, expectedPlanSha256: plan.sha256, progressInCodes: true });
  for (const key of ['admin:classes:v1', 'osad_assign:class-a']) {
    db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run('codes', key, JSON.stringify(SEED()[key]));
  }
  const packages = await Promise.all([0, 1].map(async (index) => {
    const assets = ['image', 'audio'].map((kind, i) => ({ id: 'synthetic-' + kind, kind, sha256: String(index * 2 + i + 1).repeat(64), bytes: 100, mime: kind === 'image' ? 'image/png' : 'audio/wav', object_key: String(index * 2 + i + 1).repeat(64) + (i ? '.wav' : '.png'), width: i ? 0 : 16, height: i ? 0 : 16, duration_seconds: i ? 8 : 0, provenance: 'synthetic_fixture', reference_hashes: [], character_ids: [], alt_en: 'Synthetic fixture' }));
    return fixturePackage(assets, { index });
  }));
  const manifest = JSON.stringify({ format: 'read2lead-private-cloud-preview-v1', existingSite: true, existingTestAccount: { code: QA, origin, snapshot: initial, snapshotSha256: initial.sha256 }, package: packages[0], packages, publicAssets: ['/scripts/reader.js'], scriptHashes: [], pages: { '/read2lead/': '/__private/site/home.html', '/read2lead/lesson/': '/__private/site/lesson.html' } });
  const assets = { async fetch(request) { const path = new URL(request.url).pathname; if (path === '/__private/package.json') return new Response(manifest); return new Response('missing', { status: 404 }); } };
  const objects = { [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE), [gamePackKey(STORY, 'data.json')]: JSON.stringify(PACK), 'osad/config/wake.json': JSON.stringify(ON) };
  const forbidden = { get() { throw Error('legacy read'); }, put() { throw Error('legacy write'); } };
  const app = createUnifiedAccountApp({ db, transaction, assets, packageSha256: digest(manifest), expectedRolloutSha256: plan.sha256, progressInCodes: true, origin, founderCode: QA, now,
    ordinaryStory: null, infrastructure: { ADMIN_PASSWORD: 'synthetic-admin', READ2LEAD_CODES: forbidden, R2L_PRIVATE_QA: 'adult-isolated', R2L_MEDIA: fakeR2(objects), AI: ai } });
  return { app, origin, db };
}

const multipart = (origin, headers = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields())) fd.append(k, v);
  return new Request(`${origin}/api/read2lead-homework-say`, { method: 'POST', headers: { Origin: origin, ...headers }, body: fd });
};

test('S6 the real unified account app: a multipart POST reaches the route whole after the identity check read the form', async (t) => {
  const ai = fakeAI(UNITS[0].text);
  const { app, origin, db } = await unifiedWorld(t, ai);
  const res = await app(multipart(origin));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.deepEqual([body.ok, body.pass, body.stars], [true, true, 3]);
  assert.equal(ai.calls, 1, 'the audio arrived whole and was listened to');
  assert.ok(db.prepare('SELECT 1 FROM read2lead_account_kv WHERE key=?').get(`hwsay-rl:${KID}`));
  const clash = await app(multipart(origin, { 'X-Read2Lead-Code': OTHER }));
  assert.equal(clash.status, 400, 'a different code in the header and in the form is refused before anything is scored');
  assert.equal(ai.calls, 1);
});

// ---------- R2L-SPEAK-FAIR -----------------------------------------------------------------------------------------------
test('F6 listenHint: names as the book writes them, first occurrence, max 12, ending with a full stop; never sentence text', async () => {
  const { listenHint } = await import('../functions/api/read2lead-homework-say.js');
  assert.equal(listenHint([{ text: 'Today we meet Lily and Tan.' }, { text: 'Then Bo runs to Tan.' }]), 'Lily, Tan, Bo.');
  assert.equal(listenHint([{ text: 'the cat sat on the mat.' }]), '', 'no names -> empty (the caller sends no prompt)');
  assert.equal(listenHint([{ text: 'Then ' + Array.from({ length: 15 }, (_x, i) => 'Name' + String.fromCharCode(97 + i)).join(' and ') + '.' }]).split(', ').length, 12);
  assert.equal(listenHint([{ text: "I saw Tom's dog." }]), 'Tom.', 'a possessive shows the name only');
});

test('F6 the route: initial_prompt is the names only; a story without names sends no initial_prompt', async (t) => {
  const { listenHint } = await import('../functions/api/read2lead-homework-say.js');
  assert.equal(listenHint(PACK.sentences), '', 'the synthetic pack has no names');
  const inputs = [];
  const { env } = world();
  const recorder = { async run(_m, input) { inputs.push(input); return { text: UNITS[0].text }; } };
  const { res } = await call(env, fields(), { ai: recorder });
  assert.equal(res.status, 200);
  assert.equal('initial_prompt' in inputs[0], false);
  const named = clone(PACK);
  named.sentences[1].text = 'Every morning, he bakes bread and jam tarts for Lily and Tan.';
  const w2 = world({ pack: named });
  await call(w2.env, fields(), { ai: recorder });
  assert.equal(inputs[1].initial_prompt, 'Lily, Tan.');
  void t;
});

test('F2 numbers, contractions, hyphens: all score 100 both ways', () => {
  const cases = [
    ['I have 3 cats.', 'I have three cats'], ['I have three cats.', 'I have 3 cats'],
    ["I don't like it.", 'I do not like it'], ['I do not like it.', "I don't like it"],
    ["It's my ice-cream.", 'it is my ice cream'], ['Twenty-five birds.', '25 birds'], ['Twenty-five birds.', 'twenty five birds'],
  ];
  for (const [book, heard] of cases) {
    const r = scoreSay({ round: 1, units: U(book), unit: 0, transcript: heard });
    assert.deepEqual([r.pass, r.stars, r.correct === r.total], [true, 3, true], `${book} / ${heard}`);
  }
});

test('F2 one light per SHOWN word: "ice-cream" is one light (written first)', () => {
  const r = scoreSay({ round: 1, units: U("It's my ice-cream."), unit: 0, transcript: 'it is my ice cream' });
  assert.deepEqual(r.words.map((w) => [w.t, w.s]), [["It's", 'ok'], ['my', 'ok'], ['ice-cream.', 'ok']]);
  const half = scoreSay({ round: 1, units: U('I like ice-cream.'), unit: 0, transcript: 'i like ice' });
  assert.equal(half.words[2].s, 'near', 'one part heard -> near');
  const none = scoreSay({ round: 1, units: U('I like ice-cream.'), unit: 0, transcript: 'i like pizza' });
  assert.equal(none.words[2].s, 'none');
});

test('F3 names: "Lilly runs to Tam" for "Lily runs to Tan"; a name matches from 0.5', () => {
  const units = U('Lily runs to Tan.');
  const r = scoreSay({ round: 1, units, unit: 0, transcript: 'Lilly runs to Tam', properWords: new Set(['lily', 'tan']) });
  assert.deepEqual([r.pass, r.stars], [true, 3]);
  const book = U('Today Sophia runs.');
  const sofia = scoreSay({ round: 1, units: book, unit: 0, transcript: 'today sofia runs', properWords: new Set(['sophia']) });
  assert.equal(sofia.stars, 3, 'sophia/sofia = 0.67: matched only because it is a name');
  const noNames = scoreSay({ round: 1, units: book, unit: 0, transcript: 'today sofia runs' });
  assert.equal(noNames.stars, 2, 'without names it stays a close word');
});

test('F4/F5 short words and still strict', () => {
  const cat = scoreSay({ round: 1, units: U('The cat sat.'), unit: 0, transcript: 'the cat set' });
  assert.deepEqual([cat.stars, cat.correct, cat.total], [3, 2, 2]);
  const two = scoreSay({ round: 1, units: U('He is up.'), unit: 0, transcript: 'he is op' });
  assert.equal(two.stars < 3, true, '2-letter words are unchanged');
  for (const heard of ['I like pizza', '', 'the the the']) {
    const r = scoreSay({ round: 1, units: U('The dog ran to the park.'), unit: 0, transcript: heard });
    assert.equal(r.pass, false, `"${heard}" stays below the pass mark`);
  }
  const wrong = scoreSay({ round: 3, units: U('The red fox runs home.', 'It sees a big hen.'), transcript: 'a blue whale swims in the sea with a shark' });
  assert.equal(wrong.pass, false, 'a retell of a different picture stays under 0.4');
});
