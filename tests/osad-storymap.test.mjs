import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { GAME_ASSETS, isGameAssetName } from '../functions/lib/read2lead/osad-games.mjs';
import { MAP_QUESTIONS, parseMap, rowsToMap } from '../src/lib/osad-games/storymap.mjs';
import { main } from '../scripts/osad/prep-map.mjs';

const three = () => ({ v: 1, boxes: [{ q: 'Who?', a: 'A boy and his dog' }, { q: 'What happens?', a: 'They lose the ball' }, { q: 'How does it end?', a: 'They find it' }] });
const four = () => ({ v: 1, boxes: [{ q: 'Who?', a: 'A boy' }, { q: 'Where?', a: 'At the park' }, { q: 'What happens?', a: 'He loses a ball' }, { q: 'How does it end?', a: 'He finds it' }] });

test('MAP_QUESTIONS', () => {
  assert.deepEqual([...MAP_QUESTIONS], ['Who?', 'Where?', 'What happens?', 'How does it end?']);
});

test('parseMap accepts 3 and 4 boxes, ignores extra keys', () => {
  assert.equal(parseMap(three()).boxes.length, 3);
  assert.equal(parseMap(four()).boxes[1].q, 'Where?');
  const j = four(); j.extra = 1; j.boxes[0].note = 'x';
  assert.deepEqual(parseMap(j).boxes[0], { q: 'Who?', a: 'A boy' });
  assert.ok(parseMap({ ...three(), boxes: three().boxes.map((b) => ({ ...b, a: 'x'.repeat(90) })) }), '90 chars ok');
});

test('parseMap rejects bad files', () => {
  const bad = (mut, base = three) => { const j = base(); mut(j); return parseMap(j); };
  assert.equal(bad((j) => { j.v = 2; }), null, 'v 2');
  assert.equal(bad((j) => j.boxes.pop()), null, '2 boxes');
  assert.equal(bad((j) => j.boxes.push({ q: 'Where?', a: 'x' }), four), null, '5 boxes');
  assert.equal(bad((j) => { j.boxes.reverse(); }), null, 'wrong order');
  assert.equal(bad((j) => { [j.boxes[1], j.boxes[2]] = [j.boxes[2], j.boxes[1]]; }, four), null, 'Where? out of place');
  assert.equal(bad((j) => { j.boxes[0].q = 'Why?'; }), null, 'unknown q');
  assert.equal(bad((j) => { j.boxes[0].a = '   '; }), null, 'blank a');
  assert.equal(bad((j) => { j.boxes[0].a = 'x'.repeat(91); }), null, '91 chars');
  assert.equal(bad((j) => { j.boxes[0].a = 5; }), null, 'a not a string');
  assert.equal(parseMap(null), null);
  assert.equal(parseMap([]), null);
  assert.equal(parseMap('x'), null);
});

test('rowsToMap', () => {
  assert.deepEqual(rowsToMap([['Who?', 'A'], ['What happens?', 'B']]), { v: 1, boxes: [{ q: 'Who?', a: 'A' }, { q: 'What happens?', a: 'B' }] });
  assert.equal(rowsToMap('nope'), null);
});

test('map.json is a served game asset', () => {
  assert.equal(GAME_ASSETS['map.json'], 'application/json');
  assert.equal(isGameAssetName('map.json'), true);
  assert.equal(isGameAssetName('map.JSON'), false);
  assert.equal(isGameAssetName('../map.json'), false);
});

const rows3 = [['Who?', 'A boy'], ['What happens?', 'He loses a ball'], ['How does it end?', 'He finds it']];
const rows4 = [['Who?', 'A girl'], ['Where?', 'At school'], ['What happens?', 'She reads'], ['How does it end?', 'She smiles']];
function setup(files) {
  const root = mkdtempSync(join(tmpdir(), 'storymap-'));
  mkdirSync(join(root, 'src'));
  for (const [name, data] of Object.entries(files)) writeFileSync(join(root, 'src', name), JSON.stringify(data));
  return { src: join(root, 'src'), out: join(root, 'out') };
}
const quiet = () => { const lines = []; return { lines, log: (l) => lines.push(l) }; };
const noRun = () => { throw new Error('wrangler used'); };

test('prep-map writes map.json for good stories', async () => {
  const { src, out } = setup({ 'a.json': { _about: 'x', L1_Jan_01: rows3, L1_Jan_02: rows4 } });
  const q = quiet();
  await main(['--src', src, '--out', out, '--all'], { log: q.log, run: noRun });
  const j = JSON.parse(readFileSync(join(out, 'L1_Jan_01', 'map.json'), 'utf8'));
  assert.equal(j.v, 1);
  assert.ok(parseMap(j));
  assert.equal(parseMap(JSON.parse(readFileSync(join(out, 'L1_Jan_02', 'map.json'), 'utf8'))).boxes.length, 4);
  assert.equal(existsSync(join(out, '_about')), false);
});

test('prep-map reports every problem with its key, writes nothing', async () => {
  const badOrder = [rows3[0], rows3[2], rows3[1]];
  const { src, out } = setup({ 'a.json': { L1_Jan_01: rows3, L1_Jan_02: badOrder, L1_Jan_03: rows3.slice(0, 2), nope: rows3, L1_Jan_04: [['Who?', ''], rows3[1], rows3[2]] } });
  const q = quiet();
  await assert.rejects(main(['--src', src, '--out', out, '--all'], { log: q.log, run: noRun }), (e) => e.problems.length === 4);
  const text = q.lines.join('\n');
  assert.match(text, /L1_Jan_02: box 2/);
  assert.match(text, /L1_Jan_03: needs 3 or 4 boxes/);
  assert.match(text, /L1_Jan_04: box 1 \(Who\?\)/);
  assert.match(text, /nope: not a story key/);
  assert.equal(existsSync(join(out, 'L1_Jan_01')), false);
});

test('prep-map --upload prints the right keys and runs nothing without --apply', async () => {
  const { src, out } = setup({ 'a.json': { L1_Jan_01: rows3, L1_Jan_02: rows4 } });
  const q = quiet();
  const r = await main(['--src', src, '--out', out, '--keys', 'L1_Jan_01', '--upload'], { log: q.log, run: noRun });
  assert.deepEqual(r.plans.map((p) => p.r2_key), ['osad/games/L1_Jan_01/map.json']);
  assert.match(q.lines.join('\n'), /wrangler r2 object put <bucket>\/osad\/games\/L1_Jan_01\/map\.json --file .*map\.json --content-type application\/json --remote/);
  assert.equal(existsSync(join(out, 'L1_Jan_02')), false);
});

test('prep-map --apply runs wrangler put for map.json only (fake runner)', async () => {
  const { src, out } = setup({ 'a.json': { L1_Jan_01: rows3 } });
  const calls = [];
  await main(['--src', src, '--out', out, '--all', '--upload', '--apply', '--bucket', 'b'], { log: () => {}, run: (cmd, args) => calls.push([cmd, args]) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1][4], 'b/osad/games/L1_Jan_01/map.json');
});

test('prep-map argument guards', async () => {
  const { src, out } = setup({ 'a.json': { L1_Jan_01: rows3 } });
  const q = quiet();
  await assert.rejects(main(['--src', src, '--out', out], { log: q.log }), /--all or --keys/);
  await assert.rejects(main(['--src', src, '--out', out, '--all', '--apply'], { log: q.log }), /--apply requires --upload/);
  await assert.rejects(main(['--src', src, '--out', out, '--all', '--upload', '--apply'], { log: q.log }), /--bucket/);
  await assert.rejects(main(['--src', src, '--out', join(process.cwd(), 'x-out'), '--all'], { log: q.log }), /outside the repo/);
});
