// R2L-OSAD-GAMES lane U, AC5: the pure Live-mode engine + the Web Audio wrapper. Made-up sentences only (repo is public).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SURPRISES, buildUnits, unitIndexOf, panelCount, panelPosition, panelBackground, shuffleSeeded, answerOrder, tileBoard, nextTurn,
  applyAward, mixSeed, mix32, applySurprise, surpriseNote, fixTokens, fixModel, fixDisplayText, fixRender, fixMarkFound, fixErrIn, fixMissed, echoGap,
  podium, winnerTitle, missedList,
} from '../src/lib/osad-games/engine.mjs';
import { createAudio } from '../src/lib/osad-games/audio.mjs';

const mk = (text, si, s, e) => ({ text, si, s, e, words: text.split(' ').map((w, k) => [w, s + k * 0.1, s + k * 0.1 + 0.1]) });
const S = [
  mk('Pip is a little red fox.', 0, 0, 1.2),
  mk('He lives in a green forest.', 0, 1.5, 2.7),
  mk('Every morning he runs to the blue river.', 1, 3, 4.2),
  mk('“What a strong fox!”', 2, 4.5, 5.7),
  mk('says Mama Fox.', 2, 6, 7.2),
  mk('Pip rolls it home.', 3, 7.5, 8.7),
  mk('Then he sleeps.', 4, 9, 10.2),
];

test('units: a sentence starting with a small letter merges into the one before it', () => {
  const u = buildUnits(S);
  assert.equal(u.length, 6);
  assert.equal(u[3].text, '“What a strong fox!” says Mama Fox.');
  assert.equal(u[3].s, 4.5);
  assert.equal(u[3].e, 7.2, 'the unit runs to the end of the merged sentence');
  assert.equal(u[3].n, 2);
  assert.equal(unitIndexOf(u, 4), 3, 'sentence 4 lives in unit 3');
  assert.equal(unitIndexOf(u, 5), 4);
  assert.deepEqual(buildUnits([]), []);
  assert.equal(buildUnits([mk('says first.', 0, 0, 1)]).length, 1, 'a lower-case first sentence has nothing to merge into');
});

test('NP and panel position follow the template rules', () => {
  assert.equal(panelCount(S), 5);
  assert.equal(panelPosition(0, 5), 0);
  assert.equal(panelPosition(2, 5), 50);
  assert.equal(panelPosition(4, 5), 100);
  assert.equal(panelPosition(0, 1), 0, 'a single panel never divides by zero');
  assert.equal(panelBackground(1, 5), '25% 50%');
});

test('tileBoard: N+4 tiles with surprises, N without; numbered 1..total; same seed = same board', () => {
  const a = tileBoard(12, { surprises: true, seed: 42 });
  assert.equal(a.length, 16);
  assert.deepEqual(a.map(t => t.no), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.equal(a.filter(t => t.kind === 'sp').length, 4);
  assert.deepEqual(a.filter(t => t.kind === 'sp').map(t => t.sp).sort(), [...SURPRISES].sort(), 'each surprise appears once');
  assert.deepEqual(a.filter(t => t.kind === 'q').map(t => t.qi).sort((x, y) => x - y), Array.from({ length: 12 }, (_, i) => i), 'every question appears once');
  assert.deepEqual(tileBoard(12, { seed: 42 }), a, 'default surprises = on, and the seed is deterministic');
  assert.notDeepEqual(tileBoard(12, { seed: 43 }).map(t => t.qi ?? t.sp), a.map(t => t.qi ?? t.sp), 'another seed shuffles differently');
  const b = tileBoard(9, { surprises: false, seed: 7 });
  assert.equal(b.length, 9);
  assert.ok(b.every(t => t.kind === 'q'));
});

test('shuffleSeeded never mutates its input and keeps every item; answerOrder marks the correct one', () => {
  const src = [1, 2, 3, 4, 5, 6];
  const sh = shuffleSeeded(src, 9);
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...sh].sort(), src);
  assert.deepEqual(shuffleSeeded(src, 9), sh);
  assert.deepEqual(shuffleSeeded(src, 0).length, 6, 'seed 0 still works');
  const ans = answerOrder(['right', 'x', 'y', 'z'], 5);
  assert.equal(ans.length, 4);
  assert.equal(ans.filter(a => a.correct).length, 1);
  assert.equal(ans.find(a => a.correct).text, 'right');
});

test('turn rotation wraps around the teams', () => {
  assert.equal(nextTurn(0, 4), 1);
  assert.equal(nextTurn(3, 4), 0);
  assert.equal(nextTurn(1, 2), 0);
  assert.equal(nextTurn(0, 0), 0);
});

test('applyAward adds points and never goes below 0', () => {
  assert.deepEqual(applyAward([0, 10], 1, 10), [0, 20]);
  assert.deepEqual(applyAward([3, 0], 0, -10), [0, 0]);
  assert.deepEqual(applyAward([1, 2], 5, 10), [1, 2], 'an unknown team changes nothing');
});

test('surprise maths: double', () => {
  assert.deepEqual(applySurprise([20, 5, 0, 0], 0, 'double'), [40, 5, 0, 0]);
  assert.deepEqual(applySurprise([0, 5], 0, 'double'), [5, 5], 'a score of 0 stays 0 when doubled, so it gives +5 instead');
});

test('surprise maths: steal 5 (up to what the target has)', () => {
  assert.deepEqual(applySurprise([10, 20, 0], 0, 'steal5', 1), [15, 15, 0]);
  assert.deepEqual(applySurprise([10, 3, 0], 0, 'steal5', 1), [13, 0, 0], 'never below 0');
  assert.deepEqual(applySurprise([10, 0], 0, 'steal5', 1), [10, 0]);
  assert.deepEqual(applySurprise([10, 20], 0, 'steal5', 0), [10, 20], 'cannot steal from yourself');
  assert.deepEqual(applySurprise([10, 20], 0, 'steal5'), [10, 20], 'no target: nothing happens');
});

test('surprise maths: give 5 (up to what the team has)', () => {
  assert.deepEqual(applySurprise([20, 0, 0], 0, 'give5', 2), [15, 0, 5]);
  assert.deepEqual(applySurprise([3, 10], 0, 'give5', 1), [0, 13]);
  assert.deepEqual(applySurprise([0, 10], 0, 'give5', 1), [0, 10], 'a team with 0 has nothing to give');
});

test('surprise maths: swap', () => {
  assert.deepEqual(applySurprise([5, 40, 7], 0, 'swap', 1), [40, 5, 7]);
  assert.deepEqual(applySurprise([5, 40], 0, 'swap', 0), [5, 40]);
  const before = [1, 2];
  applySurprise(before, 0, 'swap', 1);
  assert.deepEqual(before, [1, 2], 'inputs are never mutated');
});

test('surpriseNote speaks plain English', () => {
  const names = ['Sun', 'Sky', 'Leaf'];
  assert.equal(surpriseNote([10, 20, 0], [15, 15, 0], 0, 'steal5', 1, names), 'Sun steals 5 from Sky');
  assert.equal(surpriseNote([10, 0], [10, 0], 0, 'steal5', 1, names), 'Sky has nothing to steal');
  assert.equal(surpriseNote([0, 4], [0, 4], 0, 'give5', 1, names), 'Sun has nothing to give');
  assert.equal(surpriseNote([20, 0], [40, 0], 0, 'double', undefined, names), 'Sun: 20 → 40');
  assert.match(surpriseNote([1, 2], [2, 1], 0, 'swap', 1, names), /swap/);
});

test('fix: display text shows the fake words in place, keeping capitals and punctuation', () => {
  const set = [{ s: 0, word: 'red', fake: 'blue', opts: ['red', 'green', 'pink'] }, { s: 4, word: 'Mama', fake: 'Papa', opts: ['Mama', 'Baby', 'Uncle'] }];
  const shown = fixDisplayText(S, set);
  assert.equal(shown[0], 'Pip is a little blue fox.');
  assert.equal(shown[1], 'He lives in a green forest.', 'a sentence with no error is unchanged');
  assert.equal(shown[4], 'says Papa Fox.', 'a capital first letter stays a capital');
  const cap = fixDisplayText([mk('Red is nice.', 0, 0, 1)], [{ s: 0, word: 'red', fake: 'blue', opts: ['red', 'a', 'b'] }]);
  assert.equal(cap[0], 'Blue is nice.');
  assert.equal(fixDisplayText([mk('Look, a fox!', 0, 0, 1)], [{ s: 0, word: 'fox', fake: 'dog', opts: ['fox', 'a', 'b'] }])[0], 'Look, a dog!', 'punctuation around the word stays');
});

test('fix: tokens, model, found / missed tracking', () => {
  assert.equal(fixTokens(S).length, 6 + 6 + 8 + 4 + 3 + 4 + 3);
  const set = [
    { s: 0, word: 'red', fake: 'blue', opts: ['red', 'green', 'pink'] },
    { s: 2, word: 'blue', fake: 'pink', opts: ['blue', 'red', 'black'] },
    { s: 5, word: 'rolls', fake: 'kicks', opts: ['rolls', 'pushes', 'pulls'] },
  ];
  let m = fixModel(S, set);
  assert.equal(m.errs.length, 3);
  assert.equal(m.found, 0);
  assert.equal(fixErrIn(m, 2), 1, 'the wrong word of the stopped sentence');
  assert.equal(fixErrIn(m, 1), -1, 'a stop on a right sentence finds nothing');
  m = fixMarkFound(m, 1);
  assert.equal(m.found, 1);
  assert.equal(fixErrIn(m, 2), -1, 'a found word is no longer offered');
  assert.equal(fixMarkFound(m, 1).found, 1, 'finding twice counts once');
  assert.deepEqual(fixMissed(m).map(e => e.word), ['red', 'rolls']);
  const r = fixRender(m);
  assert.equal(r.find(t => t.err === 1).w, 'blue', 'a found word shows the right word again');
  assert.equal(r.find(t => t.err === 1).fixed, true);
  assert.equal(r.find(t => t.err === 0).w, 'blue', 'an open one shows the fake (here "blue" replaces "red")');
  assert.equal(r.find(t => t.err === 2).w, 'kicks');
  assert.equal(fixModel(S, [{ s: 0, word: 'banana', fake: 'x', opts: ['banana', 'a', 'b'] }]).skipped, 1, 'an item whose word is not in the sentence is skipped, not a crash');
  const dupe = fixModel([mk('red red fox', 0, 0, 1)], [{ s: 0, word: 'red', fake: 'a', opts: ['red', 'b', 'c'] }, { s: 0, word: 'red', fake: 'd', opts: ['red', 'e', 'f'] }]);
  assert.deepEqual(dupe.errs.map(e => e.k), [0, 1], 'two items for the same word land on different tokens');
});

test('echoGap = max(2, 1.5 x duration)', () => {
  assert.equal(echoGap(1), 2);
  assert.equal(echoGap(1.2), 2);
  assert.equal(echoGap(2), 3);
  assert.equal(echoGap(4), 6);
});

test('podium: sorted, ties share a place; winner title', () => {
  const p = podium([41, 48, 30, 33], ['Sun', 'Sky', 'Leaf', 'Berry']);
  assert.deepEqual(p.map(r => [r.name, r.place]), [['Sky', 1], ['Sun', 2], ['Berry', 3], ['Leaf', 4]]);
  assert.equal(winnerTitle(p), 'Team Sky wins!');
  const t = podium([20, 20, 5], ['Sun', 'Sky', 'Leaf']);
  assert.deepEqual(t.map(r => r.place), [1, 1, 3]);
  assert.equal(winnerTitle(t), 'Teams Sun and Sky win!');
  assert.equal(winnerTitle(podium([0, 0, 0], ['a', 'b', 'c'])), 'Teams a, b and c win!');
});

test('missedList: quiz misses (most first) then fix words nobody found', () => {
  const quiz = [{ q: 'Q0?', a: ['zero', 'x', 'y', 'z'] }, { q: 'Q1?', a: ['one', 'x', 'y', 'z'] }, { q: 'Q2?', a: ['two', 'x', 'y', 'z'] }];
  const m0 = fixMarkFound(fixModel(S, [{ s: 0, word: 'red', fake: 'blue', opts: ['red', 'a', 'b'] }, { s: 2, word: 'blue', fake: 'pink', opts: ['blue', 'a', 'b'] }]), 0);
  const list = missedList({ quiz, quizWrong: { 0: 1, 2: 2, 1: 0 }, fixModels: [m0, null], sentences: S });
  assert.deepEqual(list.map(x => [x.kind, x.n]), [['quiz', 2], ['quiz', 1], ['fix', 1]]);
  assert.equal(list[0].text, 'Q2?');
  assert.match(list[0].note, /answer: two/);
  assert.equal(list[2].word, 'blue');
  assert.equal(list[2].text, S[2].text);
  assert.deepEqual(missedList({}), [], 'nothing missed = empty list');
});

// ---------- audio.mjs with a fake Web Audio ----------

function fakeAudioWindow(state = 'suspended') {
  const calls = [];
  class Ctx {
    constructor() { this.currentTime = 10; this.state = state; this.destination = {}; calls.push(['ctx']); }
    createGain() { const g = { gain: { value: 1 }, connect() {} }; calls.push(['gain', g]); this.last = g; return g; }
    createBufferSource() { const n = { connect() {}, start: (...a) => calls.push(['start', ...a]), stop: () => calls.push(['stop']) }; this.node = n; return n; }
    decodeAudioData(ab, ok) { ok({ tag: ab.tag }); }
    resume() { this.state = 'running'; calls.push(['resume']); return Promise.resolve(); }
    createOscillator() { return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
  }
  return { win: { AudioContext: Ctx, MUTE: false }, calls };
}

test('audio: playSeg plays [s/k, e/k] of the matching file, MUTE gives gain 0, stop silences it', async () => {
  const { win, calls } = fakeAudioWindow();
  const a = createAudio({ win, raf: () => 0, caf: () => {} });
  await a.load({ a100: { tag: 100 }, a85: { tag: 85 } }, 0.85);
  await a.unlock();
  assert.ok(calls.some(c => c[0] === 'resume'), 'unlock resumes the context');
  const seen = [];
  const d = a.playSeg(1.7, 3.4, false, t => seen.push(t), null);
  const start = calls.find(c => c[0] === 'start');
  assert.ok(Math.abs(start[2] - 1.7 / 0.85) < 1e-9, 'slow: offset s/0.85');
  assert.ok(Math.abs(start[3] - 1.7 / 0.85) < 1e-9, 'slow: length (e-s)/0.85');
  assert.ok(Math.abs(d - 2) < 1e-9);
  assert.equal(a.context.last.gain.value, 1);
  assert.ok(seen.length >= 1 && Math.abs(seen[0] - 1.7 + 0.05 * 0) < 0.2, 'onTime gets 100%-timeline seconds');
  win.MUTE = true;
  a.playSeg(1, 2, true, null, null);
  const fast = calls.filter(c => c[0] === 'start').pop();
  assert.deepEqual(fast.slice(2), [1, 1], 'normal speed: plain s and e-s');
  assert.equal(a.context.last.gain.value, 0, 'MUTE = gain 0');
  assert.equal(a.playing, true);
  a.stop();
  assert.equal(a.playing, false);
  assert.ok(calls.some(c => c[0] === 'stop'));
});

test('audio: onended fires onTime(-1) and done once; a stopped sound never calls done; no function is named vol', async () => {
  const { win } = fakeAudioWindow('running');
  const a = createAudio({ win, raf: () => 0, caf: () => {} });
  await a.load({ a100: {}, a85: {} });
  const log = [];
  a.playSeg(0, 1, true, t => log.push(t), () => log.push('done'));
  a.context.node.onended();
  assert.deepEqual(log.slice(-2), [-1, 'done']);
  const log2 = [];
  a.playSeg(0, 1, true, null, () => log2.push('done'));
  const node = a.context.node;
  a.stop();
  assert.equal(node.onended, null, 'stop() detaches the end handler');
  assert.deepEqual(log2, []);
  assert.equal(typeof a.vol, 'undefined');
});

test('audio: a missing Web Audio throws a clear error instead of hanging', async () => {
  const a = createAudio({ win: {} });
  await assert.rejects(() => a.unlock(), /no_audio/);
});

test('U-1: shuffles are fair: answer slots near-uniform, no repeat bias, no all-12-in-one-slot games', () => {
  const GAMES = 3000, Q = 12;
  const slots = [0, 0, 0, 0]; let same = 0, pairs = 0, allSame = 0;
  for (let g = 0; g < GAMES; g++) {
    const base = 1000 + g * 7 + (g % 3); // includes consecutive-ish seeds, like Date.now() % 900000 would give
    let prev = -1, firstSlot = -1, constant = true;
    for (let q = 0; q < Q; q++) {
      const slot = answerOrder(['c', 'a', 'b', 'd'], mixSeed(base, 'answers', q)).findIndex(x => x.correct);
      slots[slot]++;
      if (prev >= 0) { pairs++; if (slot === prev) same++; }
      if (firstSlot < 0) firstSlot = slot; else if (slot !== firstSlot) constant = false;
      prev = slot;
    }
    if (constant) allSame++;
  }
  slots.forEach(n => { const r = n / (GAMES * Q); assert.ok(r > 0.2 && r < 0.3, `slot share ${r}`); });
  const rep = same / pairs;
  assert.ok(rep > 0.2 && rep < 0.3, `consecutive same-slot ${rep}`);
  assert.ok(allSame / GAMES <= 0.005, `all-12-same ${allSame}`);
  assert.equal(answerOrder(['c', 'a', 'b', 'd'], mixSeed(1000, 'answers', 0)).findIndex(x => x.correct) >= 0, true);
});

test('U-1: mixSeed is deterministic, depends on every part, and raw consecutive seeds shuffle unrelatedly', () => {
  assert.equal(mixSeed(5, 'x', 1), mixSeed(5, 'x', 1));
  assert.notEqual(mixSeed(5, 'x', 1), mixSeed(5, 'x', 2));
  assert.notEqual(mixSeed(5, 'x', 1), mixSeed(5, 'y', 1));
  assert.notEqual(mixSeed(5, 'x', 1), mixSeed(6, 'x', 1));
  assert.ok(mix32(1) !== 1 && Number.isInteger(mix32(1)));
  let sameFirst = 0;
  for (let s = 1; s <= 2000; s++) if (shuffleSeeded([0, 1, 2, 3], s)[0] === shuffleSeeded([0, 1, 2, 3], s + 1)[0]) sameFirst++;
  assert.ok(sameFirst / 2000 > 0.2 && sameFirst / 2000 < 0.3, 'even `seed + 1` is no longer correlated');
});

test('U-1: boards with 4 and 6 panels, and with surprises off, stay consistent', () => {
  for (const np of [4, 6]) {
    const sents = Array.from({ length: np * 2 }, (_, i) => mk(`Sentence number ${i}.`, Math.floor(i / 2), i * 2, i * 2 + 1));
    assert.equal(panelCount(sents), np);
    assert.equal(panelPosition(np - 1, np), 100);
    assert.equal(buildUnits(sents).length, np * 2);
  }
  const off = tileBoard(12, { surprises: false, seed: 31 });
  assert.equal(off.length, 12);
  assert.deepEqual(off.map(t => t.qi).sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i));
});

// ---------- R2L-OSAD-LIVE-SOLO: one kid (side 0) against the Monster (side 1) ----------
import { SOLO_POINTS, soloAward, soloName, soloMissedIdx, soloResult, soloHeights, soloAnswer2, soloCloseSet } from '../src/lib/osad-games/engine.mjs';
import { monsterSvg } from '../src/lib/osad-games/monster.mjs';

test('solo: every row of the points table pays exactly what the spec says', () => {
  const rows = [
    [2, 'right', [10, 0]], [2, 'wrong', [0, 5]], [2, 'slow', [0, 5]], [2, 'skip', [0, 5]],
    [3, 'right', [10, 0]], [3, 'right2', [5, 0]], [3, 'wrong2', [0, 10]],
    [4, 'fixed', [10, 0]], [4, 'missed', [0, 5]],
    [5, 'echo', [5, 0]],
    [6, 'right', [10, 0]], [6, 'hint', [5, 0]], [6, 'skip', [0, 5]],
  ];
  for (const [round, result, [k, m]] of rows) assert.deepEqual(soloAward([20, 30], round, result), [20 + k, 30 + m], `round ${round} ${result}`);
  assert.equal(rows.length, Object.values(SOLO_POINTS).reduce((n, r) => n + Object.keys(r).length, 0), 'the table has no row the test does not know');
  assert.deepEqual(soloAward([0, 0], 4, 'missed', 3), [0, 15], 'the Monster gets 5 for each missed word');
  assert.deepEqual(soloAward([0, 0], 1, 'right'), [0, 0], 'round 1 pays nothing');
});

test('solo: unknown round or result leaves the scores unchanged; the input is never changed; nothing goes below 0', () => {
  const s = [7, 9];
  for (const [r, x] of [[0, 'right'], [7, 'right'], [2, 'nope'], [2, '__proto__'], [2, 'constructor'], ['2x', 'right'], [undefined, undefined], [null, 'right']]) assert.deepEqual(soloAward(s, r, x), [7, 9], `${r} ${x}`);
  assert.deepEqual(soloAward(s, 2, 'right', 0), [7, 9]); assert.deepEqual(soloAward(s, 2, 'right', -2), [7, 9]); assert.deepEqual(soloAward(s, 2, 'right', 'x'), [7, 9]);
  assert.deepEqual(soloAward([5], 2, 'right'), [5], 'a one-sided score list is left alone');
  const out = soloAward(s, 2, 'right'); assert.deepEqual(s, [7, 9]); assert.notEqual(out, s);
  for (const [round, row] of Object.entries(SOLO_POINTS)) for (const result of Object.keys(row)) for (const base of [[0, 0], [0, 3], [4, 0]]) assert.ok(soloAward(base, +round, result).every(n => n >= 0), `${round} ${result}`);
});

test('solo: the kid name is trimmed, cut at 12 letters, and empty gives Player; HTML-looking text is kept as text', () => {
  assert.equal(soloName('  Minh  '), 'Minh'); assert.equal(soloName(''), 'Player'); assert.equal(soloName('   '), 'Player'); assert.equal(soloName(undefined), 'Player');
  assert.equal(soloName('abcdefghijklmnop'), 'abcdefghijkl'); assert.equal(soloName('<b>x</b>'), '<b>x</b>');
  assert.equal(Array.from(soloName('Nguyễn Thị Hương Giang')).length, 12);
});

test('solo: one answer per sentence (round 2): the first result pays, a double tap or a tap after skip or time-out pays nothing', () => {
  let a = soloAnswer2([0, 0], '', 'right');
  assert.deepEqual([a.scores, a.res, a.paid], [[10, 0], 'right', true]);
  for (const again of ['right', 'wrong', 'skip', 'slow']) { const b = soloAnswer2(a.scores, a.res, again); assert.deepEqual(b.scores, [10, 0], again); assert.equal(b.paid, false); assert.equal(b.res, 'right'); }
  for (const first of ['wrong', 'slow', 'skip']) {
    const w = soloAnswer2([10, 0], '', first); assert.deepEqual(w.scores, [10, 5], first);
    assert.deepEqual(soloAnswer2(w.scores, w.res, 'right').scores, [10, 5], `a right tap after ${first} gives nothing`);
  }
});

test('solo: the Monster is paid once per set (round 4), only for words nobody found in sentences read to their end', () => {
  const sents = [mk('Pip is a little red fox.', 0, 0, 1.2), mk('He lives in a green forest.', 0, 1.5, 2.7), mk('Every morning he runs to the blue river.', 1, 3, 4.2), mk('Pip rolls it home.', 3, 7.5, 8.7)];
  const fix = [{ s: 0, word: 'red', fake: 'blue', opts: ['red', 'a', 'b'] }, { s: 1, word: 'green', fake: 'pink', opts: ['green', 'a', 'b'] }, { s: 2, word: 'blue', fake: 'pink', opts: ['blue', 'a', 'b'] }];
  const model = fixModel(sents, fix);
  assert.deepEqual(soloMissedIdx(model, 0), []); assert.deepEqual(soloMissedIdx(model, 2), [0, 1], 'only sentences 0 and 1 were read'); assert.deepEqual(soloMissedIdx(model, 4), [0, 1, 2]);
  assert.deepEqual(soloMissedIdx(fixMarkFound(model, 0), 2), [1], 'a found word is not missed'); assert.deepEqual(soloMissedIdx(null, 3), []);
  let c = soloCloseSet([40, 10], [null, null], 0, model, 2);
  assert.deepEqual([c.scores, c.done, c.n], [[40, 20], true, 2]); assert.deepEqual(c.paid[0], { n: 2, miss: [0, 1] }); assert.equal(c.paid[1], null);
  for (const again of [2, 3, 4]) { const d = soloCloseSet(c.scores, c.paid, 0, model, again); assert.deepEqual(d.scores, [40, 20], 'the same set is never paid twice'); assert.equal(d.done, false); }
  const other = soloCloseSet(c.scores, c.paid, 1, fixModel(sents, fix), 4);
  assert.deepEqual(other.scores, [40, 35], 'the other set has its own lock'); assert.equal(soloCloseSet(other.scores, other.paid, 1, model, 4).scores[1], 35);
  const none = soloCloseSet([1, 2], [null, null], 0, model, 0);
  assert.equal(none.done, false, 'nothing read and nothing found: the set stays open'); assert.equal(none.paid[0], null);
  const found = soloCloseSet([1, 2], [null, null], 0, fixMarkFound(model, 0), 0);
  assert.equal(found.done, true); assert.deepEqual(found.scores, [1, 2], 'closed with nothing to pay');
  assert.deepEqual(soloCloseSet([1, 2], [null, null], 0, null, 3).scores, [1, 2]);
});

test('solo: the end of the game (the Monster can win, draw and lose; the boundary is 20)', () => {
  assert.deepEqual(soloResult([120, 55], 'Minh'), { kind: 'kid', diff: 65, title: 'Minh beats the Monster!', line: '' });
  assert.deepEqual(soloResult([85, 90], 'Minh'), { kind: 'monster', diff: 5, title: 'The Monster wins… this time!', line: 'Quái vật thắng 5 điểm thôi. Đấu lại nhé!' });
  assert.equal(soloResult([70, 90], 'Minh').line, 'Quái vật thắng 20 điểm thôi. Đấu lại nhé!'); assert.equal(soloResult([69, 90], 'Minh').line, 'Quái vật thắng lần này. Đấu lại nhé!');
  assert.deepEqual(soloResult([60, 60], 'Minh'), { kind: 'draw', diff: 0, title: "It's a draw!", line: 'Bằng điểm rồi. Đấu lại để phân thắng bại nhé!' });
  assert.equal(soloResult([0, 0], 'Minh').kind, 'draw'); assert.equal(soloResult([1, 0], 'Minh').kind, 'kid'); assert.equal(soloResult([0, 1], 'Minh').kind, 'monster');
  for (const sc of [[120, 55], [85, 90], [60, 60], [10, 400], [400, 10]]) { const h = soloHeights(sc); assert.ok(h.kid >= 90 && h.mon >= 90 && h.kid <= 290 && h.mon <= 290, String(sc)); assert.equal(h.kid >= h.mon, sc[0] >= sc[1], String(sc)); }
  assert.deepEqual(soloHeights([60, 60]), { kid: 240, mon: 240 });
});

test('solo: surprises with 0 on either side, the other side being the Monster (steal, give and swap need no target choice)', () => {
  assert.deepEqual(applySurprise([0, 0], 0, 'double'), [5, 0], 'double at 0 gives 5');
  assert.deepEqual(applySurprise([30, 0], 0, 'double'), [60, 0]); assert.deepEqual(applySurprise([0, 20], 0, 'double'), [5, 20]);
  assert.deepEqual(applySurprise([0, 0], 0, 'steal5', 1), [0, 0]); assert.deepEqual(applySurprise([0, 3], 0, 'steal5', 1), [3, 0]); assert.deepEqual(applySurprise([0, 40], 0, 'steal5', 1), [5, 35]);
  assert.deepEqual(applySurprise([0, 20], 0, 'give5', 1), [0, 20], 'nothing to give'); assert.deepEqual(applySurprise([8, 0], 0, 'give5', 1), [3, 5]); assert.deepEqual(applySurprise([2, 0], 0, 'give5', 1), [0, 2]);
  assert.deepEqual(applySurprise([0, 20], 0, 'swap', 1), [20, 0]); assert.deepEqual(applySurprise([20, 0], 0, 'swap', 1), [0, 20]); assert.deepEqual(applySurprise([0, 0], 0, 'swap', 1), [0, 0]);
  assert.equal(surpriseNote([0, 20], [20, 0], 0, 'swap', 1, ['Minh', 'Monster']), 'Minh and Monster swap scores');
  assert.equal(surpriseNote([0, 0], [0, 0], 0, 'steal5', 1, ['Minh', 'Monster']), 'Monster has nothing to steal');
  for (const sc of [[0, 0], [0, 7], [7, 0], [3, 3]]) for (const k of ['double', 'steal5', 'give5', 'swap']) assert.ok(applySurprise(sc, 0, k, 1).every(n => n >= 0));
});

test('monster: three moods, anything else is calm, markup only', () => {
  const calm = monsterSvg('calm', 'mon'), yum = monsterSvg('yum'), ouch = monsterSvg('ouch');
  assert.match(calm, /^<svg class="mon" viewBox="0 0 200 190"/); assert.notEqual(calm, yum); assert.notEqual(yum, ouch); assert.notEqual(calm, ouch);
  for (const bad of ['', 'angry', undefined, '__proto__', 'toString']) assert.equal(monsterSvg(bad).replace(/class=""/, ''), monsterSvg('calm').replace(/class=""/, ''), String(bad));
  for (const s of [calm, yum, ouch]) { assert.doesNotMatch(s, /<script|onload|href=/i); assert.equal((s.match(/<svg/g) || []).length, 1); assert.match(s, /#7a4fd0/); }
});

import { SOLO_SURPRISE_INFO, SURPRISE_INFO, soloSetTap, soloBumpSide } from '../src/lib/osad-games/engine.mjs';

test('solo: the surprise card never speaks of a team, and the team card is unchanged', () => {
  const want = { double: 'Nhân đôi điểm của con', steal5: 'Lấy 5 điểm của quái vật', give5: 'Tặng quái vật 5 điểm', swap: 'Đổi điểm với quái vật' };
  for (const k of SURPRISES) {
    assert.equal(SOLO_SURPRISE_INFO[k].vi, want[k], k);
    assert.doesNotMatch(JSON.stringify(SOLO_SURPRISE_INFO[k]), /đội|team|các con|cả lớp/i, k);
    assert.equal(SOLO_SURPRISE_INFO[k].needsTarget, SURPRISE_INFO[k].needsTarget, k);
    assert.equal(SOLO_SURPRISE_INFO[k].icon, SURPRISE_INFO[k].icon, k);
  }
  assert.equal(SURPRISE_INFO.double.vi, 'Nhân đôi điểm của đội'); assert.equal(SURPRISE_INFO.swap.vi, 'Đổi điểm với đội khác');
  for (const k of SURPRISES) assert.doesNotMatch(surpriseNote([5, 9], applySurprise([5, 9], 0, k, 1), 0, k, 1, ['Minh', 'Monster']), /team/i, k);
});

test('solo round 4: tapping the open set does nothing; teams switch exactly as before', () => {
  assert.equal(soloSetTap(true, 1, 1), -1); assert.equal(soloSetTap(true, 1, 0), 0); assert.equal(soloSetTap(true, 0, 2), 2);
  assert.equal(soloSetTap(false, 1, 1), 1); assert.equal(soloSetTap(false, 1, 0), 0); assert.equal(soloSetTap(undefined, 0, 0), 0);
});

test('solo: the bump goes to the side that gained', () => {
  assert.equal(soloBumpSide([10, 0], [5, 5]), 1); assert.equal(soloBumpSide([0, 8], [5, 3]), 0); assert.equal(soloBumpSide([10, 0], [20, 0]), 0); assert.equal(soloBumpSide([4, 4], [4, 4]), 0);
});

test('soloName: invisible-only is empty; the cut is on visible characters', () => {
  for (const bad of ['​', '​​​', '  ㅤ ', 'ﾠ', 'ᅟᅠ', '‍', '\u0007']) assert.equal(soloName(bad), 'Player', JSON.stringify(bad));
  assert.match(soloName('​Minh'), /Minh/);
  const e = 'é'; // e + combining acute = one visible letter
  assert.equal(soloName(e.repeat(12) + 'xx'), e.repeat(12), 'twelve letters, no accent cut off');
  const fam = '👨‍👩‍👧'; assert.equal(soloName(fam.repeat(13)), fam.repeat(12), 'an emoji family is never split');
  assert.equal(soloName('A' + e.repeat(20)).startsWith('Aé'), true);
});

test('soloName fallback (no Intl.Segmenter): a decomposed Vietnamese name keeps its accents', () => {
  const dec = 'Nguyễn Thại Hương'; // decomposed letters
  const out = soloName(dec, false);
  assert.equal(out, dec.normalize('NFC').slice(0, 12).trim(), 'cut on composed letters, nothing split');
  assert.equal(out, 'Nguyễn Thại'.normalize('NFC'));
  assert.equal(soloName('é'.repeat(14), false), 'é'.repeat(12));
  assert.equal(soloName('​', false), 'Player');
});
