import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { GAME_ASSETS, isGameAssetName } from '../functions/lib/read2lead/osad-games.mjs';
import { exampleFits, parseTalk, rowsToTalk, TALK_LIMITS } from '../src/lib/osad-games/talk.mjs';
import { loadSource, main, parseArgs } from '../scripts/osad/prep-talk.mjs';

// The spec §3 example.
const entry = () => ({
  metoo: [
    { frame: 'My ___ likes ___.', example: 'My mom likes cats.' },
    { frame: 'I like to eat ___.', example: 'I like to eat noodles.' },
  ],
  whatif: ['What if birds had teeth?', 'What if Grandpa had no seeds?'],
  seat: { who: 'Grandpa', vi: '', qs: ['Why do you like birds?', 'What do birds eat?', 'Do you feed the birds every day?'] },
});
const good = () => ({ v: 1, ...entry() });
const bad = (mut) => { const j = good(); mut(j); return parseTalk(j); };

test('parseTalk accepts the spec example, vi set, 1 and 2 gaps', () => {
  assert.deepEqual(parseTalk(good()), entry());
  const j = good();
  j.seat.vi = 'bạn nhỏ trong truyện';
  j.seat.who = 'the boy';
  assert.equal(parseTalk(j).seat.vi, 'bạn nhỏ trong truyện');
  assert.deepEqual(parseTalk(good()).metoo.map((m) => m.frame.split('___').length - 1), [2, 1]);
  assert.equal(TALK_LIMITS.metooCount, 2);
});

test('parseTalk trims, ignores extra keys, returns vi "" when missing', () => {
  const j = good();
  j.extra = 1;
  j.metoo[0].note = 'x';
  j.metoo[0].frame = `  ${j.metoo[0].frame}  `;
  delete j.seat.vi;
  j.seat.mood = 'happy';
  assert.deepEqual(parseTalk(j), entry());
});

// Both sides of every limit in spec §3. n = the trimmed length; every other field stays valid.
const frameOf = (n) => { const head = 'a'.repeat(n - 5); return { frame: `${head} ___.`, example: `${head} go.` }; };
const BOUNDS = [
  ['frame 8/7', (s) => (j) => { j.metoo[0] = s; }, { frame: 'I ___ a.', example: 'I run a.' }, { frame: 'We ___.', example: 'We run.' }],
  ['frame 60/61', (s) => (j) => { j.metoo[0] = s; }, frameOf(60), frameOf(61)],
  // 2 gaps is the only way to a 4-character example; 3 characters cannot fit any 8-character frame.
  ['example 4/3', (s) => (j) => { j.metoo[0] = { frame: '___ ___.', example: s }; }, 'a a.', 'aa.'],
  ['example 60/61', (s) => (j) => { j.metoo[0] = { frame: 'I like ___.', example: s }; }, `I like ${'a'.repeat(52)}.`, `I like ${'a'.repeat(53)}.`],
  ['whatif 10/9', (s) => (j) => { j.whatif[0] = s; }, 'What if x?', 'What if ?'],
  ['whatif 70/71', (s) => (j) => { j.whatif[0] = s; }, `What if ${'x'.repeat(61)}?`, `What if ${'x'.repeat(62)}?`],
  ['who 1/blank', (s) => (j) => { j.seat.who = s; }, 'x', ' '],
  ['who 30/31', (s) => (j) => { j.seat.who = s; }, 'x'.repeat(30), 'x'.repeat(31)],
  ['vi 40/41', (s) => (j) => { j.seat.vi = s; }, 'x'.repeat(40), 'x'.repeat(41)],
  ['q 6/5', (s) => (j) => { j.seat.qs[0] = s; }, 'xxxxx?', 'xxxx?'],
  ['q 60/61', (s) => (j) => { j.seat.qs[0] = s; }, `${'x'.repeat(59)}?`, `${'x'.repeat(60)}?`],
  ['gaps 1/0', (s) => (j) => { j.metoo[0] = s; }, { frame: 'I like ___.', example: 'I like cats.' }, { frame: 'I like cats.', example: 'I like cats.' }],
  ['gaps 2/3', (s) => (j) => { j.metoo[0] = s; }, { frame: 'My ___ likes ___.', example: 'My mom likes cats.' }, { frame: '___ likes ___ and ___.', example: 'Mom likes cats and dogs.' }],
  ['gap words 1/0', (s) => (j) => { j.metoo[0] = { frame: 'I like ___.', example: s }; }, 'I like cats.', 'I like .'],
  ['gap words 3/4', (s) => (j) => { j.metoo[0] = { frame: 'I like ___.', example: s }; }, 'I like big black cats.', 'I like very big black cats.'],
];

test('parseTalk length limits, both sides', () => {
  for (const [name, set, ok, over] of BOUNDS) {
    assert.ok(bad(set(ok)), `${name}: accept`);
    assert.equal(bad(set(over)), null, `${name}: reject`);
  }
});

// Pins the two floors no talk.json can reach (example 3, 0 gaps): other rules refuse those first.
test('TALK_LIMITS floors for example and gaps', () => {
  assert.equal(TALK_LIMITS.example[0], 4);
  assert.equal(TALK_LIMITS.gaps[0], 1);
});

test('parseTalk rejects bad files', () => {
  const cases = {
    'v 2': (j) => { j.v = 2; },
    '1 metoo': (j) => { j.metoo.pop(); },
    '3 metoo': (j) => { j.metoo.push(j.metoo[0]); },
    '0 gaps': (j) => { j.metoo[0] = { frame: 'My mom likes cats.', example: 'My mom likes cats.' }; },
    '3 gaps': (j) => { j.metoo[0] = { frame: '___ likes ___ and ___.', example: 'Mom likes cats and dogs.' }; },
    'four underscores': (j) => { j.metoo[0] = { frame: 'My mom likes ____.', example: 'My mom likes cats.' }; },
    'short run beside a gap': (j) => { j.metoo[0] = { frame: 'My _ likes ___.', example: 'My _ likes cats.' }; },
    'no end mark': (j) => { j.metoo[0] = { frame: 'My mom likes ___', example: 'My mom likes cats' }; },
    'example does not fit': (j) => { j.metoo[0].example = 'My mom loves cats.'; },
    '4 words in a gap': (j) => { j.metoo[1].example = 'I like to eat very hot beef noodles.'; },
    'no "What if "': (j) => { j.whatif[0] = 'Birds had teeth, then?'; },
    'no "?"': (j) => { j.whatif[0] = 'What if birds had teeth.'; },
    '1 whatif': (j) => { j.whatif.pop(); },
    '3 whatifs': (j) => { j.whatif.push('What if it rained?'); },
    '2 qs': (j) => { j.seat.qs.pop(); },
    '4 qs': (j) => { j.seat.qs.push('Are you happy?'); },
    'q without "?"': (j) => { j.seat.qs[1] = 'What do birds eat.'; },
    'who blank': (j) => { j.seat.who = '   '; },
    'who 31': (j) => { j.seat.who = 'x'.repeat(31); },
    'null metoo item': (j) => { j.metoo[0] = null; },
    'null frame': (j) => { j.metoo[0].frame = null; },
    'array example': (j) => { j.metoo[0].example = ['My mom likes cats.']; },
    'whatif not a string': (j) => { j.whatif[1] = 7; },
    'seat is an array': (j) => { j.seat = []; },
    'who not a string': (j) => { j.seat.who = 5; },
    'vi not a string': (j) => { j.seat.vi = null; },
    'q not a string': (j) => { j.seat.qs[2] = {}; },
    'whatif not an array': (j) => { j.whatif = 'What if birds had teeth?'; },
  };
  for (const [name, mut] of Object.entries(cases)) assert.equal(bad(mut), null, name);
  assert.equal(parseTalk(null), null);
  assert.equal(parseTalk([]), null);
  assert.equal(parseTalk('x'), null);
});

test('exampleFits edge cases', () => {
  assert.equal(exampleFits('My ___ likes ___.', 'My mom likes cats.'), true);
  assert.equal(exampleFits('Oh, I see ___!', 'Oh, I see a big dog!'), true, 'punctuation kept, 3 words');
  assert.equal(exampleFits('Oh, I see ___!', 'Oh I see a dog!'), false, 'comma dropped');
  assert.equal(exampleFits('My mom likes ___.', 'My mom likes cats!'), false, 'end mark changed');
  assert.equal(exampleFits('My mom likes ___.', 'my mom likes cats.'), false, 'case outside the gap');
  assert.equal(exampleFits('My mom likes ___.', 'My mom likes Cats.'), true, 'case inside the gap is free');
  assert.equal(exampleFits('I play with ___.', "I play with Tom's ball."), true, 'apostrophe');
  assert.equal(exampleFits('I see a ___.', 'I see a T-shirt.'), true, 'hyphen');
  assert.equal(exampleFits('I like ___.', 'I like cats, dogs.'), false, 'comma inside a gap');
  assert.equal(exampleFits('I like ___.', 'I like .'), false, 'empty gap');
  assert.equal(exampleFits('I like ___.', 'I like catsx'), false, '"." is not a wildcard');
  assert.equal(exampleFits('I like cats.', 'I like cats.'), false, 'no gap');
  assert.equal(exampleFits(null, 'x'), false);
});

test('rowsToTalk', () => {
  assert.deepEqual(rowsToTalk(entry()), good());
  assert.equal(rowsToTalk({ metoo: 1 }).v, 1);
  assert.equal(rowsToTalk(null), null);
  assert.equal(rowsToTalk([]), null);
});

test('talk.json is a served game asset', () => {
  assert.equal(GAME_ASSETS['talk.json'], 'application/json');
  assert.equal(isGameAssetName('talk.json'), true);
  assert.equal(isGameAssetName('talk.JSON'), false);
  assert.equal(isGameAssetName('../talk.json'), false);
});

function setup(files) {
  const root = mkdtempSync(join(tmpdir(), 'talk-'));
  mkdirSync(join(root, 'src'));
  for (const [name, data] of Object.entries(files)) writeFileSync(join(root, 'src', name), JSON.stringify(data));
  return { src: join(root, 'src'), out: join(root, 'out') };
}
const quiet = () => { const lines = []; return { lines, log: (l) => lines.push(l) }; };
const noRun = () => { throw new Error('wrangler used'); };
const script = fileURLToPath(new URL('../scripts/osad/prep-talk.mjs', import.meta.url));

test('prep-talk parseArgs and loadSource', () => {
  assert.deepEqual(parseArgs(['--src', 's', '--out', 'o', '--keys', 'A, B']).keys, ['A', 'B']);
  assert.throws(() => parseArgs(['--nope']), /unknown argument/);
  const { src } = setup({ 'a.json': { _about: 'x', L1_Jan_01: entry() }, 'b.json': { L1_Jan_01: entry() } });
  const r = loadSource(src);
  assert.deepEqual([...r.stories.keys()], ['L1_Jan_01']);
  assert.equal(r.problems.length, 1);
});

test('prep-talk writes talk.json for a good source', async () => {
  const { src, out } = setup({ 'a.json': { _about: 'x', L1_Jan_01: entry() } });
  await main(['--src', src, '--out', out, '--all'], { log: () => {}, run: noRun });
  assert.deepEqual(parseTalk(JSON.parse(readFileSync(join(out, 'L1_Jan_01', 'talk.json'), 'utf8'))), entry());
  assert.equal(existsSync(join(out, '_about')), false);
});

test('prep-talk exits non-zero on a bad source and names each key', () => {
  const short = entry(); short.seat.qs.pop();
  const { src, out } = setup({ 'a.json': { L1_Jan_01: entry(), L1_Jan_02: short, L1_Jan_03: 'text', nope: entry() } });
  const r = spawnSync(process.execPath, [script, '--src', src, '--out', out, '--all'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /PROBLEM  L1_Jan_02: seat \(needs/);
  assert.doesNotMatch(r.stdout, /L1_Jan_02: metoo/);
  assert.match(r.stdout, /L1_Jan_03: must be/);
  assert.match(r.stdout, /nope: not a story key/);
  assert.equal(existsSync(out), false);
});

test('prep-talk --upload prints the right object keys and runs nothing', () => {
  const { src, out } = setup({ 'a.json': { L1_Jan_01: entry(), L1_Jan_02: entry() } });
  const stdout = execFileSync(process.execPath, [script, '--src', src, '--out', out, '--all', '--upload'], { encoding: 'utf8' });
  for (const key of ['L1_Jan_01', 'L1_Jan_02']) {
    assert.match(stdout, new RegExp(`wrangler r2 object put <bucket>/osad/games/${key}/talk\\.json --file .*talk\\.json --content-type application/json --remote`));
  }
  assert.match(stdout, /Dry run/);
});

test('prep-talk --apply puts talk.json only (fake runner)', async () => {
  const { src, out } = setup({ 'a.json': { L1_Jan_01: entry() } });
  const calls = [];
  await main(['--src', src, '--out', out, '--all', '--upload', '--apply', '--bucket', 'b'], { log: () => {}, run: (cmd, args) => calls.push(args) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][4], 'b/osad/games/L1_Jan_01/talk.json');
});

test('prep-talk refuses an --out inside the repo', async () => {
  const { src } = setup({ 'a.json': { L1_Jan_01: entry() } });
  const inside = fileURLToPath(new URL('../x-talk-out', import.meta.url));
  await assert.rejects(main(['--src', src, '--out', inside, '--all'], { log: () => {}, run: noRun }), /outside the repo/);
  assert.equal(existsSync(inside), false);
});
