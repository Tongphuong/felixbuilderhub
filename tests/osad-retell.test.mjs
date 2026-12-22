import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { GAME_ASSETS, isGameAssetName } from '../functions/lib/read2lead/osad-games.mjs';
import { audioName, keyRanges, parseRetell, starterChip, startersFor } from '../src/lib/osad-games/retell.mjs';
import { estimateUsd, main } from '../scripts/osad/prep-retell.mjs';

const five = () => ({
  v: 1,
  key: 'L1_Jan_29',
  lines: [
    { say: 'First, my grandpa tells me about birds.', keys: ['grandpa', 'birds'] },
    { say: 'Then, we go to the park.', keys: ['park'] },
    { say: 'After that, I see a big blue bird.', keys: ['big blue bird', 'see'] },
    { say: 'Next, the bird sings a song.', keys: ['sings'] },
    { say: 'In the end, I feel happy.', keys: ['happy'] },
  ],
});

test('starters by picture count', () => {
  assert.deepEqual(startersFor(1), ['First']);
  assert.deepEqual(startersFor(2), ['First', 'In the end']);
  assert.deepEqual(startersFor(3), ['First', 'Then', 'In the end']);
  assert.deepEqual(startersFor(4), ['First', 'Then', 'After that', 'In the end']);
  assert.deepEqual(startersFor(5), ['First', 'Then', 'After that', 'Next', 'In the end']);
  assert.deepEqual(startersFor(6), ['First', 'Then', 'After that', 'Next', 'Then', 'In the end']);
  assert.deepEqual(startersFor(7), ['First', 'Then', 'After that', 'Next', 'Then', 'After that', 'In the end']);
  assert.deepEqual(startersFor(0), []);
  assert.equal(starterChip(1, 5), 'Then, …');
  assert.equal(starterChip(4, 5), 'In the end, …');
  assert.equal(starterChip(0, 1), 'First, …');
  assert.equal(starterChip(5, 5), '');
});

test('audioName', () => {
  assert.equal(audioName(0), 'r1.mp3');
  assert.equal(audioName(11), 'r12.mp3');
});

test('parseRetell accepts a good file', () => {
  const r = parseRetell(five(), 5);
  assert.equal(r.lines.length, 5);
  assert.deepEqual(r.lines[0], { say: 'First, my grandpa tells me about birds.', keys: ['grandpa', 'birds'] });
  assert.ok(parseRetell({ v: 1, lines: [{ say: 'First, I go.', keys: ['go'] }, { say: 'In the end, I win.', keys: ['WIN'] }] }, 2), 'case-insensitive key');
  assert.ok(parseRetell({ v: 1, lines: [{ say: "First, we go to Grandma's house.", keys: ['Grandma'] }, { say: 'In the end, I win.', keys: ['win'] }] }, 2), 'possessive allowed');
});

test('parseRetell rejects bad files', () => {
  const bad = (mut, np = 5) => { const j = five(); mut(j); return parseRetell(j, np); };
  assert.equal(parseRetell(five(), 4), null, 'wrong count');
  assert.equal(bad((j) => j.lines.pop()), null, 'too few lines');
  assert.equal(bad((j) => { j.lines[1].keys = ['nowhere']; }), null, 'key not in sentence');
  assert.equal(bad((j) => { j.lines[1].keys = ['par']; }), null, 'key only part of a word');
  assert.equal(bad((j) => { j.lines[0].keys = ['my', 'grandpa', 'tells', 'birds']; }), null, '4 keys');
  assert.equal(bad((j) => { j.lines[0].keys = []; }), null, 'no keys');
  assert.equal(bad((j) => { j.lines[0].keys = ['x'.repeat(31)]; }), null, 'key too long');
  assert.equal(bad((j) => { j.lines[0].say = ''; }), null, 'empty say');
  assert.equal(bad((j) => { j.lines[0].say = `First, ${'a '.repeat(80)}`; j.lines[0].keys = ['a']; }), null, 'say too long');
  assert.equal(bad((j) => { j.lines[1].say = 'First, we go to the park.'; }), null, 'wrong starter');
  assert.equal(bad((j) => { j.v = 2; }), null, 'wrong version');
  assert.equal(bad((j) => { j.lines[2].keys = [5]; }), null, 'key not a string');
  for (const x of [null, undefined, 'x', 5, [], { v: 1 }, { v: 1, lines: 'no' }, { v: 1, lines: [null] }]) assert.equal(parseRetell(x, 5), null);
  assert.equal(parseRetell(five(), 0), null);
});

test('keyRanges marks whole words, first match, case-insensitive', () => {
  assert.deepEqual(keyRanges('First, my grandpa tells me about birds.', ['grandpa', 'birds']), [
    { t: 'First, my ', key: false }, { t: 'grandpa', key: true }, { t: ' tells me about ', key: false }, { t: 'birds', key: true }, { t: '.', key: false },
  ]);
  assert.deepEqual(keyRanges('The cat sat. A cat ran.', ['cat']), [
    { t: 'The ', key: false }, { t: 'cat', key: true }, { t: ' sat. A cat ran.', key: false },
  ]);
  assert.deepEqual(keyRanges('I like Birds', ['birds']).map((s) => s.t), ['I like ', 'Birds']);
  assert.deepEqual(keyRanges('cats and a cat', ['cat']), [{ t: 'cats and a ', key: false }, { t: 'cat', key: true }], 'whole word only');
  assert.deepEqual(keyRanges('blue sky here', ['blue sky']), [{ t: 'blue sky', key: true }, { t: ' here', key: false }]);
  assert.deepEqual(keyRanges('abc', ['zzz']), [{ t: 'abc', key: false }]);
  assert.deepEqual(keyRanges('a.b (c)', ['a.b', '(c)']).map((s) => s.t).join(''), 'a.b (c)', 'regex characters are plain text');
  assert.deepEqual(keyRanges('red big dog', ['red big', 'big dog']).map((s) => s.t).join(''), 'red big dog', 'overlap skipped, text kept');
  assert.deepEqual(keyRanges('', ['x']), []);
});

test('asset allow-list', () => {
  for (const n of ['retell.json', 'r1.mp3', 'r12.mp3', 'a100.mp3', 'pic.jpg']) assert.equal(isGameAssetName(n), true, n);
  for (const n of ['r0.mp3', 'r13.mp3', '../retell.json', 'retell.JSON', 'r01.mp3', 'r1.mp3/', 'data.json', 'draft.json', '']) assert.equal(isGameAssetName(n), false, n);
  assert.equal(GAME_ASSETS['retell.json'], 'application/json');
  assert.equal(GAME_ASSETS['r7.mp3'], 'audio/mpeg');
});

const storySrc = (key, lines) => ({ [key]: lines, _about: 'x' });
const goodRows = [['First, I go.', ['go']], ['Then, I run.', ['run']], ['After that, I sit.', ['sit']], ['Next, I eat.', ['eat']], ['In the end, I sleep.', ['sleep']]];

function setup(src) {
  const root = mkdtempSync(join(tmpdir(), 'retell-'));
  mkdirSync(join(root, 'src'));
  for (const [name, data] of Object.entries(src)) writeFileSync(join(root, 'src', name), JSON.stringify(data));
  return { src: join(root, 'src'), out: join(root, 'out') };
}
const quiet = () => { const lines = []; return { lines, log: (l) => lines.push(l) }; };
const noNet = () => { throw new Error('network used'); };

test('prep-retell validates and writes retell.json (no network)', async () => {
  const { src, out } = setup({ 'a.json': storySrc('L1_Jan_01', goodRows) });
  const q = quiet();
  await main(['--src', src, '--out', out, '--all'], { log: q.log, fetchFn: noNet });
  assert.match(q.lines[0], /1 fine, 0 problems/);
  const j = JSON.parse(readFileSync(join(out, 'L1_Jan_01', 'retell.json'), 'utf8'));
  assert.equal(j.v, 1);
  assert.equal(j.key, 'L1_Jan_01');
  assert.ok(parseRetell(j, 5));
});

test('prep-retell reports every problem, writes nothing, throws', async () => {
  const badKey = goodRows.map((r) => [...r]); badKey[1] = ['Then, I run.', ['fly']];
  const badStart = goodRows.map((r) => [...r]); badStart[0] = ['Then, I go.', ['go']];
  const { src, out } = setup({
    'a.json': { ...storySrc('L1_Jan_01', goodRows), L1_Jan_02: badKey, L1_Jan_03: goodRows.slice(0, 4), L1_Jan_04: badStart, nope: goodRows },
  });
  const q = quiet();
  await assert.rejects(main(['--src', src, '--out', out, '--all'], { log: q.log, fetchFn: noNet }), (e) => e.problems.length === 4);
  const text = q.lines.join('\n');
  assert.match(text, /L1_Jan_02: line 2: key "fly" is not a whole word/);
  assert.match(text, /L1_Jan_03: 4 lines, expected 5/);
  assert.match(text, /L1_Jan_04: line 1: must start with "First,"/);
  assert.match(text, /nope: not a story key/);
  assert.equal(existsSync(join(out, 'L1_Jan_01')), false, 'nothing written on problems');
});

test('prep-retell --np and --keys', async () => {
  const { src, out } = setup({ 'a.json': { ...storySrc('L1_Jan_01', goodRows.slice(0, 3).map((r, i) => (i === 2 ? ['In the end, I sit.', ['sit']] : r))), L1_Jan_02: goodRows } });
  const q = quiet();
  await main(['--src', src, '--out', out, '--keys', 'L1_Jan_01', '--np', '3'], { log: q.log });
  assert.ok(existsSync(join(out, 'L1_Jan_01', 'retell.json')));
  assert.equal(existsSync(join(out, 'L1_Jan_02')), false);
  await assert.rejects(main(['--src', src, '--out', out, '--keys', 'L1_Jan_99'], { log: q.log }), /1 problem/);
});

test('prep-retell argument guards', async () => {
  const { src, out } = setup({ 'a.json': storySrc('L1_Jan_01', goodRows) });
  const q = quiet();
  await assert.rejects(main(['--src', src, '--out', out], { log: q.log }), /--all or --keys/);
  await assert.rejects(main(['--src', src, '--out', out, '--all', '--apply'], { log: q.log }), /--apply requires --upload/);
  await assert.rejects(main(['--src', src, '--out', out, '--all', '--upload', '--apply'], { log: q.log }), /--bucket/);
  await assert.rejects(main(['--src', src, '--out', join(process.cwd(), 'x-out'), '--all'], { log: q.log }), /outside the repo/);
});

test('prep-retell --voice: estimate printed, cost cap, skips existing, no network in tests', async () => {
  const { src, out } = setup({ 'a.json': storySrc('L1_Jan_01', goodRows) });
  const q = quiet();
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, body: JSON.parse(init.body), auth: init.headers.authorization }); return new Response(Buffer.from('MP3'), { status: 200, headers: { 'content-type': 'audio/mpeg' } }); };
  const env = { CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'tok' };
  await main(['--src', src, '--out', out, '--all', '--voice'], { log: q.log, fetchFn, env });
  assert.equal(calls.length, 5);
  assert.match(calls[0].url, /accounts\/acct\/ai\/run\/@cf\/deepgram\/aura-2-en$/);
  assert.equal(calls[0].body.text, 'First, I go.');
  assert.equal(calls[0].auth, 'Bearer tok');
  assert.ok(q.lines.some((l) => /Voice: 5 clips, \d+ characters, about USD 0\.\d\d/.test(l)));
  assert.equal(readFileSync(join(out, 'L1_Jan_01', 'r5.mp3'), 'utf8'), 'MP3');
  // second run: everything exists, nothing fetched
  await main(['--src', src, '--out', out, '--all', '--voice'], { log: q.log, fetchFn, env });
  assert.equal(calls.length, 5);
  // --replace redoes them
  await main(['--src', src, '--out', out, '--all', '--voice', '--replace'], { log: q.log, fetchFn, env });
  assert.equal(calls.length, 10);
  // missing credentials
  const fresh = setup({ 'a.json': storySrc('L1_Jan_01', goodRows) });
  await assert.rejects(main(['--src', fresh.src, '--out', fresh.out, '--all', '--voice'], { log: q.log, fetchFn, env: {} }), /CLOUDFLARE_ACCOUNT_ID/);
  assert.equal(estimateUsd(1000), 0.03);
});

test('prep-retell --voice refuses above USD 5', async () => {
  // 160-char sentences, enough stories to pass USD 5 (> 166,667 chars)
  const long = (starter) => [`${starter}, ${'a '.repeat(Math.floor((150 - starter.length) / 2)).trim()}`, ['a']];
  const rows = [long('First'), long('Then'), long('After that'), long('Next'), long('In the end')];
  const src = {};
  for (const m of ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug']) for (let d = 1; d <= 28; d++) src[`L1_${m}_${String(d).padStart(2, '0')}`] = rows;
  const s = setup({ 'a.json': src });
  const q = quiet();
  await assert.rejects(main(['--src', s.src, '--out', s.out, '--all', '--voice'], { log: q.log, fetchFn: noNet, env: { CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't' } }), /above the USD 5 cap/);
});

test('prep-retell --upload prints puts, --apply runs them; only retell files', async () => {
  const { src, out } = setup({ 'a.json': storySrc('L1_Jan_01', goodRows) });
  mkdirSync(join(out, 'L1_Jan_01'), { recursive: true });
  writeFileSync(join(out, 'L1_Jan_01', 'r1.mp3'), 'x');
  writeFileSync(join(out, 'L1_Jan_01', 'data.json'), '{}');
  const q = quiet();
  const ran = [];
  const { plans } = await main(['--src', src, '--out', out, '--all', '--upload'], { log: q.log, run: (c, a) => ran.push([c, a]) });
  assert.deepEqual(plans.map((p) => p.r2_key), ['osad/games/L1_Jan_01/retell.json', 'osad/games/L1_Jan_01/r1.mp3']);
  assert.equal(ran.length, 0, 'dry run runs nothing');
  assert.ok(q.lines.some((l) => /Dry run/.test(l)));
  await main(['--src', src, '--out', out, '--all', '--upload', '--apply', '--bucket', 'b'], { log: q.log, run: (c, a) => ran.push([c, a]) });
  assert.equal(ran.length, 2);
  assert.deepEqual(ran[0][1].slice(0, 5), ['wrangler', 'r2', 'object', 'put', 'b/osad/games/L1_Jan_01/retell.json']);
  assert.ok(ran[0][1].includes('--remote'));
  assert.ok(!ran.some(([, a]) => a.join(' ').includes('data.json')));
});
