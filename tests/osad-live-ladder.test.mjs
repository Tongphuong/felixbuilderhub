// R2L-LIVE-LADDER: the pure rules (the 6-step ladder + the 9 new rounds). Made-up sentences only (the repo is public).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUND_INFO, STEPS, STEP_ORDER, NEW_IDS, STEP_OF, CLASH, availIds, ladderLegal, chooseLadder, swapStep, withExtra, withoutExtra, ladderMinutes, ladderNo, ladderIds,
  readLadderLast, writeLadderLast, LADDER_LAST_KEY, stripStarter, payOnce, stopPlan, stopChoices, truefalseItems, pairsPlan, missingPlan, disTokens, disHidden,
  isPlayableLadder, liveSoloAward, lieLocate, LIVE_SOLO_POINTS, MAKE_IDS, qmakerTurn, qmakerTurns, nextAsker, endingVote, SEAT_MAX,
} from '../src/lib/osad-games/live-mix.mjs';
import { parseRetell } from '../src/lib/osad-games/retell.mjs';

const mk = (text, si, s) => ({ text, si, s, e: s + 1.2 });
const S = [mk('Pip is a little red fox.', 0, 0), mk('He lives in a green forest.', 0, 2), mk('Every morning he runs to the blue river.', 1, 4), mk('He drinks water and plays with a yellow frog.', 2, 6),
  mk('Then he finds a big orange pumpkin.', 2, 8), mk('The pumpkin is as round as the sun.', 3, 10), mk('Pip rolls it home with his nose.', 3, 12), mk('“What a strong fox!”', 4, 14), mk('says Mama Fox.', 4, 16)];
const FIX = [
  [{ s: 0, word: 'red', fake: 'blue' }, { s: 2, word: 'blue', fake: 'pink' }, { s: 5, word: 'round', fake: 'square' }],
  [{ s: 1, word: 'green', fake: 'purple' }, { s: 3, word: 'yellow', fake: 'brown' }, { s: 6, word: 'nose', fake: 'tail' }, { s: 4, word: 'big', fake: 'big' }, { s: 8, word: 'Papa', fake: 'Dad' }],
];
const RETELL = { v: 1, lines: [
  { say: 'First, Pip meets a frog.', keys: ['frog'] }, { say: 'Then, Pip runs to the river.', keys: ['river'] }, { say: 'After that, Pip finds a pumpkin.', keys: ['pumpkin'] },
  { say: 'Next, the pumpkin is as round as the sun.', keys: ['round', 'sun'] }, { say: 'In the end, Pip rolls it home.', keys: ['rolls', 'home'] }] };
const ALL = availIds({ np: 5, quizCount: 12, hasRetell: true, hasMap: true, tfCount: 6, yestQuiz: 5, hasTalk: true });
const NONE = availIds({ np: 5, quizCount: 12 });

test('L1: 500 seeds give only legal line-ups: right pools, no id twice, no clash, no echo/voices from the dice', () => {
  const seen = new Set();
  let last = null;
  for (let seed = 1; seed <= 500; seed++) {
    const extra = seed % 3 === 0;
    const l = chooseLadder({ seed, last, extra, avail: ALL });
    assert.ok(ladderLegal(l), JSON.stringify(l));
    assert.equal(l.length, extra ? 8 : 7);
    assert.equal(l[0].id, 'recall');
    l.forEach(e => { assert.ok(STEPS[e.step].pool.includes(e.id), `${e.id} from the pool of ${e.step}`); assert.ok(!['echo', 'voices'].includes(e.id)); seen.add(e.id); });
    CLASH.forEach(([a, b]) => assert.ok(!(l.some(e => e.id === a) && l.some(e => e.id === b)), `${a}/${b}`));
    if (last) { assert.notDeepEqual(ladderIds(l), ladderIds(last)); const u = x => x.find(e => e.step === 'understand').id; assert.notEqual(u(l), u(last), 'step 4 differs from last'); }
    last = seed % 7 === 0 ? null : l;
  }
  ['recall', 'walk', 'listen', 'stops', 'truefalse', 'beforeafter', 'disappear', 'map', 'missing', 'ghost', 'retell', 'silent', 'battle', 'order', 'lie', 'tiles', 'pic', 'fix'].forEach(id => assert.ok(seen.has(id), id + ' appears'));
  assert.ok(!seen.has('echo') && !seen.has('voices'));
});
test('L1: the extra 4b is a different game and obeys the clashes', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const l = chooseLadder({ seed, extra: true, avail: ALL }), u = l.filter(e => e.step === 'understand');
    assert.equal(u.length, 2); assert.notEqual(u[0].id, u[1].id);
    assert.deepEqual(l.map(e => e.step), ['recall', 'guess', 'listen', 'understand', 'understand', 'remember', 'tell', 'make']);
    assert.equal(ladderNo(l, 3), '4'); assert.equal(ladderNo(l, 4), '4b'); assert.equal(ladderNo(l, 5), '5'); assert.equal(ladderNo(l, 0), '1');
  }
  const l = chooseLadder({ seed: 5, avail: ALL }), w = withExtra(l, 9, ALL);
  assert.equal(w.length, 8); assert.ok(ladderLegal(w)); assert.deepEqual(withoutExtra(w), l); assert.equal(withExtra(w, 3, ALL), w);
});
test('L1: avail is respected, with the fallbacks; step 1 is skipped without a last story', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const l = chooseLadder({ seed, avail: NONE });
    assert.ok(ladderLegal(l)); assert.equal(l.length, 6, 'no yesterday: step 1 skipped');
    assert.deepEqual(l.map(e => e.step), ['guess', 'listen', 'understand', 'remember', 'tell', 'make']);
    assert.equal(l[0].id, 'walk'); assert.equal(l[1].id, 'listen'); assert.equal(l[4].id, 'retell');
    assert.ok(['battle', 'order', 'lie', 'tiles', 'pic', 'fix'].includes(l[2].id)); assert.equal(l[3].id, 'ghost');
    assert.ok(ladderNo(l, 0) === '2');
  }
  const only = new Set(['walk', 'listen', 'battle', 'ghost', 'retell', 'qmaker']);
  assert.deepEqual(ladderIds(chooseLadder({ seed: 1, avail: only })), ['walk', 'listen', 'battle', 'ghost', 'retell', 'qmaker']);
  const some = availIds({ np: 5, quizCount: 12, hasRetell: true });
  for (let seed = 1; seed <= 200; seed++) { const ids = ladderIds(chooseLadder({ seed, avail: some })); assert.ok(!ids.includes('map') && !ids.includes('recall') && !ids.includes('truefalse')); }
});
test('L1: availIds follows spec section 4', () => {
  assert.ok(NONE.has('walk') && NONE.has('listen') && NONE.has('ghost') && !NONE.has('stops') && !NONE.has('map') && !NONE.has('recall') && !NONE.has('truefalse') && !NONE.has('silent'));
  const a = availIds({ np: 2, hasRetell: true, tfCount: 3, yestQuiz: 2 });
  assert.ok(a.has('stops') && !a.has('beforeafter') && !a.has('truefalse') && !a.has('recall'));
  assert.ok(availIds({ np: 5, tfCount: 4, yestQuiz: 3 }).has('truefalse') && availIds({ yestQuiz: 3 }).has('recall'));
});
test('L1: swapStep stays legal, reaches echo/voices in step 6, never duplicates', () => {
  let l = chooseLadder({ seed: 2, extra: true, avail: ALL }), reached = new Set();
  for (let i = 0; i < 400; i++) {
    const idx = i % l.length, n = swapStep(l, idx, i, ALL);
    assert.ok(ladderLegal(n), JSON.stringify(n)); assert.equal(n.length, l.length);
    n.forEach((e, k) => { if (k !== idx) assert.deepEqual(e, l[k]); });
    n.forEach(e => reached.add(e.id));
    l = n;
  }
  assert.ok(reached.has('echo') && reached.has('voices'), 'the teacher can reach the manual-only games');
  const one = [{ step: 'guess', id: 'walk' }, { step: 'listen', id: 'listen' }, { step: 'understand', id: 'battle' }, { step: 'remember', id: 'ghost' }, { step: 'tell', id: 'retell' }, { step: 'make', id: 'qmaker' }];
  assert.deepEqual(swapStep(one, 0, 1, ALL), one, 'step 2 has one game: nothing changes');
  assert.equal(swapStep(one, 1, 1, NONE)[1].id, 'listen', 'stops is not available without retell');
  assert.deepEqual(swapStep(one, 9, 1, ALL), one);
});
test('L1: ladderMinutes sums the shown rows; the total fits the 60 minute class', () => {
  assert.equal(ladderMinutes(chooseLadder({ seed: 1, avail: ALL })), 49);
  assert.equal(ladderMinutes(chooseLadder({ seed: 1, avail: NONE })), 45);
  assert.equal(ladderMinutes(chooseLadder({ seed: 1, extra: true, avail: ALL })), 57);
  assert.deepEqual(STEP_ORDER.map(k => STEPS[k].min), [4, 5, 6, 8, 8, 10, 8]);
});
test('L1: the saved last lesson is read and written per class, with the story, and never throws', () => {
  const l = chooseLadder({ seed: 4, avail: ALL });
  const raw = writeLadderLast(null, 'c1', l, 'L1_Feb_04');
  assert.deepEqual(readLadderLast(raw, 'c1'), { lineup: l, story: 'L1_Feb_04' });
  assert.equal(readLadderLast(raw, 'c2'), null);
  const raw2 = writeLadderLast(raw, 'c2', l, 'L1_Jan_28');
  assert.equal(readLadderLast(raw2, 'c1').story, 'L1_Feb_04'); assert.equal(readLadderLast(raw2, 'c2').story, 'L1_Jan_28');
  assert.equal(readLadderLast('garbage', 'c1'), null); assert.equal(readLadderLast(null, 'c1'), null); assert.equal(readLadderLast('{"c1":{"story":"../x"}}', 'c1'), null);
  assert.deepEqual(readLadderLast('{"c1":{"story":"L1_Feb_04","lineup":[{"step":"x","id":"y"}]}}', 'c1'), { lineup: null, story: 'L1_Feb_04' });
  assert.equal(writeLadderLast('garbage', 'default', l, 'L1_Feb_04').includes('"default"'), true);
  assert.equal(LADDER_LAST_KEY, 'osad-live-ladder-last');
});
test('L1: the new rounds are named, in Vietnamese, as in the pictures; no "cô"', () => {
  const names = { recall: 'Nhớ truyện hôm trước', walk: 'Xem tranh đoán truyện', stops: 'Nghe và đoán', truefalse: 'Đúng thì đứng', beforeafter: 'Trước hay sau?', disappear: 'Truyện biến mất', map: 'Bản đồ truyện', missing: 'Tranh nào biến mất?', silent: 'Tranh không lời', metoo: 'Mình cũng vậy!', whatif: 'Nếu như…?', qmaker: 'Đặt câu hỏi', ending: 'Kết thúc mới', seat: 'Ghế nóng' };
  NEW_IDS.forEach(id => assert.equal(ROUND_INFO[id].name, names[id]));
  assert.ok(!/\bcô\b|Thầy Coach/i.test(JSON.stringify(ROUND_INFO)));
  NEW_IDS.forEach(id => assert.ok(STEP_OF[id]));
  assert.ok(isPlayableLadder(['recall', 'walk'], ['recall', 'guess']) && !isPlayableLadder(['recall', 'recall'], ['a', 'b']) && !isPlayableLadder(['nope'], ['a']));
});

test('R: stripStarter drops the starter and capitalises', () => {
  assert.equal(stripStarter('After that, Grandpa gives the birds seeds.'), 'Grandpa gives the birds seeds.');
  assert.equal(stripStarter('In the end, I wonder.'), 'I wonder.'); assert.equal(stripStarter('First, my grandpa'), 'My grandpa'); assert.equal(stripStarter('Next, a'), 'A');
});
test('R: stops pause before the first sentence of picture floor(np/2) and np-1; one stop for np < 3', () => {
  assert.deepEqual(stopPlan(S, 5), [{ pic: 2, si: 3 }, { pic: 4, si: 7 }]);
  const s4 = S.slice(0, 8).map((s, i) => ({ ...s, si: Math.floor(i / 2) }));
  assert.deepEqual(stopPlan(s4, 4).map(x => x.pic), [2, 3]);
  const s2 = S.slice(0, 4).map((s, i) => ({ ...s, si: i < 2 ? 0 : 1 }));
  assert.deepEqual(stopPlan(s2, 2), [{ pic: 1, si: 2 }]);
  assert.deepEqual(stopPlan(S, 1), []);
  assert.deepEqual(stopPlan(S, 3).map(x => x.pic), [1, 2]);
  const lines = parseRetell(RETELL, 5).lines;
  for (let seed = 1; seed <= 200; seed++) for (const pic of [2, 4]) {
    const c = stopChoices(lines, pic, seed);
    assert.equal(c.length, 3); assert.equal(c.filter(x => x.correct).length, 1); assert.equal(new Set(c.map(x => x.text)).size, 3);
    assert.equal(c.find(x => x.correct).text, stripStarter(lines[pic].say));
    assert.deepEqual(c, stopChoices(lines, pic, seed));
  }
});
test('R: truefalse only uses sentences the fake word really changes, one per sentence, about half false', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const it = truefalseItems(S, FIX, seed);
    assert.ok(it.length >= 4 && it.length <= 8, 'enough usable items: ' + it.length);
    assert.equal(new Set(it.map(x => x.s)).size, it.length, 'one per sentence');
    it.forEach(x => {
      assert.ok(lieLocate(S[x.s].text, x.word), 'the word is a whole word of the sentence');
      assert.notEqual(x.swapped, S[x.s].text); assert.equal(x.shown, x.isFalse ? x.swapped : S[x.s].text);
      assert.ok(x.s !== 4, 'the item whose fake equals the word is never used');
    });
    assert.equal(it.filter(x => x.isFalse).length, Math.floor(it.length / 2));
    assert.deepEqual(it, truefalseItems(S, FIX, seed));
  }
  const bad = [[{ s: 0, word: 'red', fake: 'Red' }, { s: 1, word: 'gree', fake: 'x' }, { s: 99, word: 'a', fake: 'b' }]];
  assert.deepEqual(truefalseItems(S, bad, 1), [], 'a substring, a missing sentence and a no-change swap are never used');
  assert.equal(truefalseItems(S, [[{ s: 5, word: 'sun', fake: 'moon' }, { s: 6, word: 'nose', fake: 'tail' }]], 1).length, 2);
});
test('R: beforeafter gives different pairs i < j, shuffled A/B, fewer when np is small', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const p = pairsPlan(5, seed); assert.equal(p.length, 5);
    assert.equal(new Set(p.map(x => [x.a, x.b].sort().join())).size, 5);
    p.forEach(x => { assert.notEqual(x.a, x.b); assert.equal(x.first, Math.min(x.a, x.b)); });
    assert.deepEqual(p, pairsPlan(5, seed));
  }
  assert.equal(pairsPlan(3, 1).length, 3); assert.equal(pairsPlan(2, 1).length, 1);
  assert.ok(new Set(Array.from({ length: 100 }, (_, s) => pairsPlan(5, s + 1)[0].a > pairsPlan(5, s + 1)[0].b)).size === 2, 'A/B order varies');
});
test('R: missing hides a different picture each turn', () => {
  for (let seed = 1; seed <= 200; seed++) { const m = missingPlan(5, seed); assert.equal(m.length, 3); assert.equal(new Set(m).size, 3); m.forEach(x => assert.ok(x >= 0 && x < 5)); }
  assert.equal(missingPlan(2, 1).length, 2);
});
test('R: disappear goes through 5 stages, monotonic, same for the same seed', () => {
  const lines = parseRetell(RETELL, 5).lines;
  lines.forEach((ln, li) => {
    const t = disTokens(ln.say, ln.keys);
    assert.equal(t.map(x => x.w).join(' '), ln.say); assert.ok(t[0].starter);
    assert.ok(t.some(x => x.key), 'the key words are found');
    const h = [1, 2, 3, 4, 5].map(st => disHidden(t, st, 7, li));
    assert.ok(h[0].every(x => !x)); assert.deepEqual(h[1], t.map(x => x.key));
    assert.ok(h[3].every((x, i) => x === !t[i].starter)); assert.ok(h[4].every(x => x));
    for (let k = 1; k < 5; k++) h[k].forEach((x, i) => { if (h[k - 1][i]) assert.ok(x, 'once hidden, hidden later'); });
    assert.ok(h[2].filter(Boolean).length >= h[1].filter(Boolean).length);
    assert.deepEqual(h[2], disHidden(t, 3, 7, li)); assert.ok(h[2].every((x, i) => !t[i].starter || !x), 'the starter stays until stage 5');
  });
  const t = disTokens('In the end, Pip rolls it home.', ['rolls', 'home']);
  assert.deepEqual(t.filter(x => x.starter).map(x => x.w), ['In', 'the', 'end,']);
});
test('R: payOnce pays a team once per item; the solo table pays the kid and never hurts', () => {
  let p = []; let r = payOnce(p, 1); assert.ok(r.ok); p = r.paid; assert.ok(!payOnce(p, 1).ok); assert.ok(payOnce(p, 0).ok);
  for (const [round, result] of [['recall', 'right'], ['walk', 'say'], ['stops', 'right'], ['beforeafter', 'right'], ['disappear', 'done'], ['map', 'say'], ['missing', 'right'], ['silent', 'say']]) assert.deepEqual(liveSoloAward([0, 0], round, result), [10, 0], round);
  assert.deepEqual(liveSoloAward([0, 0], 'silent', 'help'), [5, 0]);
  assert.deepEqual(liveSoloAward([3, 4], 'recall', 'nope'), [3, 4]);
});
test('S3a: two fix sets sharing the same sentence give ONE true/false item for it', () => {
  const sets = [[{ s: 0, word: 'red', fake: 'blue' }], [{ s: 0, word: 'fox', fake: 'cat' }, { s: 1, word: 'green', fake: 'purple' }]];
  const it = truefalseItems(S, sets, 3);
  assert.equal(it.filter(x => x.s === 0).length, 1, 'one item for sentence 0');
  assert.equal(it.length, 2);
});
test('S3b: truefalse never sits with lie or fix, from chooseLadder, swapStep and withExtra (400 seeds)', () => {
  const bad = l => ['lie', 'fix'].some(x => l.some(e => e.id === 'truefalse') && l.some(e => e.id === x));
  let tf = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const l = chooseLadder({ seed, extra: seed % 2 === 0, avail: ALL });
    assert.ok(!bad(l), 'choose ' + seed + ' ' + ladderIds(l));
    const w = withExtra(chooseLadder({ seed, avail: ALL }), seed + 7, ALL);
    assert.ok(!bad(w), 'extra ' + seed + ' ' + ladderIds(w));
    for (let i = 1; i < l.length; i++) { const s = swapStep(l, i, seed * 3 + i, ALL); assert.ok(!bad(s), 'swap ' + seed + '/' + i + ' ' + ladderIds(s)); if (s.some(e => e.id === 'truefalse')) tf++; }
  }
  assert.ok(tf > 0, 'truefalse does appear, so the check is not empty');
});
test('S1: a key word right after a quote mark is a key word, and stage 2 hides it', () => {
  const t = disTokens('Next, the pups say, "Woof!" to Pip.', ['Woof']);
  const q = t.find(x => x.w === '"Woof!"');
  assert.ok(q.key, 'quoted key word found');
  assert.deepEqual(disHidden(t, 2, 5), t.map(x => x === q));
  assert.ok(disTokens('Pip asks "What is it?"', ['What']).find(x => x.w.startsWith('"What')).key);
});

// ---------- R2L-LIVE-MAKE: step 7 "Tự nói" ----------
const talkAll = availIds({ np: 5, quizCount: 12, hasRetell: true, hasMap: true, tfCount: 6, yestQuiz: 5, hasTalk: true });
test('K1: over 500 seeds step 7 is last, from its pool, never repeats the last lesson and respects avail', () => {
  const seen = new Set();
  let last = null;
  for (let seed = 1; seed <= 500; seed++) {
    const extra = seed % 3 === 0, avail = seed % 5 === 0 ? NONE : talkAll;
    const l = chooseLadder({ seed, extra, last, avail });
    assert.ok(ladderLegal(l), JSON.stringify(l));
    assert.ok(l.length >= 6 && l.length <= 8);
    assert.equal(l[l.length - 1].step, 'make');
    assert.ok(MAKE_IDS.includes(l[l.length - 1].id));
    if (avail === NONE) assert.ok(['qmaker', 'ending'].includes(l[l.length - 1].id), 'no talk.json: ' + l[l.length - 1].id);
    else seen.add(l[l.length - 1].id);
    if (last) assert.notDeepEqual(ladderIds(l), ladderIds(last));
    last = l;
  }
  assert.deepEqual([...seen].sort(), [...MAKE_IDS].sort(), 'every step 7 game comes up');
  const nothing = new Set(['walk', 'listen', 'battle', 'ghost', 'retell']);
  assert.equal(chooseLadder({ seed: 3, avail: nothing }).at(-1).id, 'qmaker', 'the fallback');
});
test('K1: swapStep on step 7 cycles its pool and stays legal; without talk.json only qmaker and ending', () => {
  let l = chooseLadder({ seed: 7, avail: talkAll });
  const i = l.length - 1, reached = new Set([l[i].id]);
  for (let k = 0; k < 10; k++) { l = swapStep(l, i, k, talkAll); assert.ok(ladderLegal(l)); reached.add(l[i].id); }
  assert.deepEqual([...reached].sort(), [...MAKE_IDS].sort());
  let n = chooseLadder({ seed: 7, avail: NONE });
  for (let k = 0; k < 6; k++) { n = swapStep(n, n.length - 1, k, NONE); assert.ok(['qmaker', 'ending'].includes(n.at(-1).id)); }
});
test('K1: availIds for step 7', () => {
  assert.ok(NONE.has('qmaker') && NONE.has('ending') && !NONE.has('metoo') && !NONE.has('whatif') && !NONE.has('seat'));
  assert.ok(!availIds({ np: 1 }).has('ending'));
  MAKE_IDS.forEach(id => assert.ok(talkAll.has(id), id));
});
test('K4: a last lesson saved before step 7 (no make row) still counts', () => {
  const old = [{ step: 'recall', id: 'recall' }, { step: 'guess', id: 'walk' }, { step: 'listen', id: 'listen' }, { step: 'understand', id: 'battle' }, { step: 'remember', id: 'ghost' }, { step: 'tell', id: 'retell' }];
  assert.ok(!ladderLegal(old));
  assert.deepEqual(readLadderLast(JSON.stringify({ c1: { story: 'L1_Jan_28', lineup: old } }), 'c1'), { lineup: old, story: 'L1_Jan_28' });
  for (let seed = 1; seed <= 200; seed++) assert.notEqual(chooseLadder({ seed, last: old, avail: talkAll })[3].id, 'battle', 'step 4 differs from the old last lesson');
});
test('K3: who asks and who answers; one vote; the kid-only points', () => {
  assert.equal(qmakerTurns(4, false), 8); assert.equal(qmakerTurns(2, false), 4); assert.equal(qmakerTurns(2, true), 4);
  assert.deepEqual([0, 1, 2, 3].map(k => qmakerTurn(k, 4)), [{ asker: 0, answerer: 1 }, { asker: 1, answerer: 2 }, { asker: 2, answerer: 3 }, { asker: 3, answerer: 0 }]);
  for (const n of [2, 3, 4]) for (let seated = 0; seated < n; seated++) {
    let a = nextAsker(seated, seated, n);
    for (let k = 0; k < 6; k++) { assert.notEqual(a, seated); a = nextAsker(a, seated, n); }
  }
  assert.equal(SEAT_MAX, 3);
  assert.deepEqual(endingVote(-1, 2, 4), { ok: true, win: 2 }); assert.deepEqual(endingVote(2, 1, 4), { ok: false, win: 2 }); assert.equal(endingVote(-1, 4, 4).ok, false);
  for (const id of MAKE_IDS) for (const [result, pts] of Object.entries(LIVE_SOLO_POINTS[id])) { assert.equal(pts[1], 0, id); assert.deepEqual(liveSoloAward([0, 0], id, result), [10, 0]); }
});
