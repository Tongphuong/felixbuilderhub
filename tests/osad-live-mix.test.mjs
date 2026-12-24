// R2L-LIVE-MIX: the pure rules (line-up + the 5 new rounds). Made-up sentences only (the repo is public).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MIDDLE, SPEAK, NEW_IDS, ROUND_INFO, LEGACY_LINEUP, isLegal, isPlayable, chooseLineup, swapSlot, middleDiff, allLineups, readLast, writeLast, roundText,
  orderLayout, orderInit, orderRight, orderWrong, orderSequence,
  battleInit, battleOptions, battleAnswer, battleNext, battlePay, BATTLE_HP, BATTLE_HEARTS, BATTLE_HEARTS_SOLO,
  ghostPlan, ghostSplit, VOICES, spinVoice, voicesTurns, voicesPlan, voicesTeam,
  lieSwap, lieLocate, lieWindow, liePlan, lieTurns, liveSoloAward,
} from '../src/lib/osad-games/live-mix.mjs';

const mk = (text, si, s) => { const w = text.split(' '); return { text, si, s, e: s + 1.2, words: w.map((x, k) => [x, +(s + k * 0.1).toFixed(2), +(s + k * 0.1 + 0.1).toFixed(2)]) }; };
const S = [
  mk('Pip is a little red fox.', 0, 0), mk('He lives in a green forest.', 0, 2), mk('Every morning he runs to the blue river.', 1, 4),
  mk('He drinks water and plays with a yellow frog.', 2, 6), mk('Then he finds a big orange pumpkin.', 2, 8), mk('The pumpkin is as round as the sun.', 3, 10),
  mk('Pip rolls it home with his nose.', 3, 12), mk('“What a strong fox!”', 4, 14), mk('says Mama Fox.', 4, 16),
];
const FIX = [
  [{ s: 0, word: 'red', fake: 'blue', opts: ['red', 'a', 'b'] }, { s: 2, word: 'blue', fake: 'pink', opts: ['blue', 'a', 'b'] }, { s: 5, word: 'round', fake: 'square', opts: ['round', 'a', 'b'] }],
  [{ s: 1, word: 'green', fake: 'purple', opts: ['green', 'a', 'b'] }, { s: 3, word: 'yellow', fake: 'brown', opts: ['yellow', 'a', 'b'] }, { s: 8, word: 'Mama', fake: 'Papa', opts: ['Mama', 'a', 'b'] }, { s: 99, word: 'x', fake: 'y', opts: [] }],
];

// ---------- M1: the line-up ----------
test('M1: 500 seeds give only legal line-ups, never equal to last, and at least 2 middle slots differ; every id appears', () => {
  const seen = new Set();
  let last = null;
  for (let seed = 1; seed <= 500; seed++) {
    const l = chooseLineup({ seed, last });
    assert.ok(isLegal(l), `legal: ${l}`);
    assert.equal(l[0], 'listen');
    assert.ok(SPEAK.includes(l[5]));
    assert.equal(new Set(l).size, 6, 'no id twice');
    assert.ok(!(l.includes('tiles') && l.includes('battle')), 'tiles and battle never together');
    assert.ok(!(l.includes('fix') && l.includes('lie')), 'fix and lie never together');
    if (last) { assert.notDeepEqual(l, last); assert.ok(middleDiff(l, last) >= 2, `>=2 differ: ${last} -> ${l}`); }
    l.forEach(id => seen.add(id));
    last = seed % 3 === 0 ? null : l; // sometimes no history
  }
  Object.keys(ROUND_INFO).filter(id => !NEW_IDS.includes(id)).forEach(id => assert.ok(seen.has(id), `${id} appears`)); // the 9 new ladder rounds are in tests/osad-live-ladder.test.mjs
});
test('M1: a fixed seed and last always give the same line-up; the same seed gives a different one with another last', () => {
  const prev = chooseLineup({ seed: 99 });
  assert.deepEqual(chooseLineup({ seed: 7, last: prev }), chooseLineup({ seed: 7, last: prev }));
  for (let seed = 1; seed <= 100; seed++) assert.ok(middleDiff(chooseLineup({ seed, last: prev }), prev) >= 2);
});
test('M1: every line-up the fallback knows is legal', () => {
  const all = allLineups();
  assert.ok(all.length > 50);
  all.forEach(l => assert.ok(isLegal(l)));
  assert.equal(new Set(all.map(l => l.join())).size, all.length);
});
test('M1: isLegal rejects broken line-ups', () => {
  assert.ok(!isLegal(LEGACY_LINEUP), 'the old fixed order has Echo in the middle: playable, not a new line-up');
  assert.ok(isPlayable(LEGACY_LINEUP)); assert.ok(!isPlayable(['listen', 'x', 'tiles', 'fix', 'echo', 'retell'])); assert.ok(!isPlayable(['listen', 'pic', 'pic', 'fix', 'echo', 'retell']));
  assert.ok(!isLegal(null)); assert.ok(!isLegal([]));
  assert.ok(!isLegal(['pic', 'tiles', 'fix', 'order', 'ghost', 'retell']), 'listen first');
  assert.ok(!isLegal(['listen', 'pic', 'tiles', 'fix', 'order', 'ghost']), 'speaking last');
  assert.ok(!isLegal(['listen', 'tiles', 'battle', 'order', 'ghost', 'retell']));
  assert.ok(!isLegal(['listen', 'fix', 'lie', 'order', 'ghost', 'retell']));
  assert.ok(!isLegal(['listen', 'pic', 'pic', 'order', 'ghost', 'retell']));
  assert.ok(!isLegal(['listen', 'pic', 'tiles', 'fix', 'echo', 'echo']));
  assert.ok(!isLegal(['listen', 'pic', 'tiles', 'retell', 'ghost', 'echo']), 'a speaking round is not a middle round');
});
test('M1: swapSlot keeps the line-up legal, changes only that slot, never repeats an id, locks slot 1', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const base = chooseLineup({ seed });
    for (let slot = 2; slot <= 6; slot++) {
      const out = swapSlot(base, slot, seed * 7 + slot);
      assert.ok(isLegal(out), `${base} slot ${slot} -> ${out}`);
      out.forEach((id, i) => { if (i !== slot - 1) assert.equal(id, base[i], 'only one slot changes'); });
      assert.equal(new Set(out).size, 6);
    }
    assert.deepEqual(swapSlot(base, 1, seed), base, 'slot 1 is locked');
    assert.deepEqual(swapSlot(base, 7, seed), base);
    assert.ok(SPEAK.includes(swapSlot(base, 6, seed)[5]), 'slot 6 stays in the speaking pool');
  }
  assert.deepEqual(swapSlot(['x'], 2, 1), ['x'], 'a broken line-up comes back as it is');
});
test('M1: last line-up is remembered per class and survives bad storage', () => {
  let raw = null;
  const L1 = chooseLineup({ seed: 12 });
  raw = writeLast(raw, 'c1', L1);
  raw = writeLast(raw, 'c2', chooseLineup({ seed: 3 }));
  assert.deepEqual(readLast(raw, 'c1'), L1);
  assert.equal(readLast(raw, 'c3'), null);
  assert.equal(readLast('not json', 'c1'), null);
  assert.equal(readLast('{"c1":["bad"]}', 'c1'), null);
  assert.deepEqual(readLast(writeLast('garbage', 'default', L1), 'default'), L1);
  assert.deepEqual(readLast(raw, ''), null);
});
test('M6: names are Vietnamese, no "cô", no English round names, and the help text fills in the picture count', () => {
  const names = { listen: 'Nghe truyện', pic: 'Chọn tranh', tiles: 'Ô bí ẩn', fix: 'Dừng lại! Sửa câu', echo: 'Nhắc lại', retell: 'Kể tiếp sức', order: 'Xếp tranh', battle: 'Đấu quái vật', ghost: 'Từ bóng ma', lie: 'Ai nói dối?', voices: 'Giọng ngộ nghĩnh' };
  Object.entries(names).forEach(([id, n]) => assert.equal(ROUND_INFO[id].name, n));
  const all = JSON.stringify(ROUND_INFO) + JSON.stringify(VOICES);
  assert.ok(!/\bcô\b|Thầy Coach/i.test(all));
  assert.equal(roundText('order', 'help', { np: 6 }), 'Xếp 6 bức tranh theo đúng thứ tự');
  assert.equal(roundText('order', 'head', { solo: true, np: 5 }), 'Con gọi thứ tự đúng của 5 bức tranh');
  assert.ok(MIDDLE.length === 7 && SPEAK.length === 3);
});

// ---------- Xếp tranh ----------
test('order: layout is a permutation, never the story order; right/wrong rules', () => {
  for (let seed = 1; seed <= 200; seed++) for (const np of [3, 4, 5, 6]) {
    const l = orderLayout(np, seed);
    assert.deepEqual([...l].sort((a, b) => a - b), Array.from({ length: np }, (_, i) => i));
    assert.ok(!l.every((p, i) => p === i));
  }
  let st = orderInit(5, 9, 4);
  let r = orderRight(st, 2);
  assert.equal(r.pts, 10); assert.equal(r.st.k, 1); assert.equal(r.st.nums[0], 1, 'the first story panel gets number 1'); assert.equal(r.st.turn, 3);
  st = r.st;
  let w = orderWrong(st); assert.equal(w.over, false); assert.deepEqual(w.st.tried, [3]); assert.equal(w.st.turn, 0);
  assert.equal(orderRight(w.st, 3).pts, 0, 'a team that already tried cannot be paid');
  r = orderRight(w.st, 0); assert.equal(r.pts, 5, 'the next team that gets it right gets +5'); assert.equal(r.st.k, 2); assert.deepEqual(r.st.tried, []);
  // everyone wrong: shown with no points, nobody stuck
  let x = orderInit(5, 1, 2); x = orderWrong(x).st; const last = orderWrong(x);
  assert.equal(last.over, true); assert.equal(last.st.k, 1); assert.equal(last.st.nums[0], 1); assert.deepEqual(last.st.free, [0]);
  // all panels placed
  let y = orderInit(4, 1, 2); for (let i = 0; i < 4; i++) y = orderRight(y, y.turn).st;
  assert.equal(y.k, 4); assert.equal(orderRight(y, 0).pts, 0);
  assert.deepEqual(orderSequence([3, 1, 4, 0, 2]), ['D', 'B', 'E', 'A', 'C']);
});

// ---------- Đấu quái vật ----------
test('battle: 7 health, 5 hearts (solo 3), 3 options with the right one, win / lose / out', () => {
  assert.equal(BATTLE_HP, 7); assert.equal(BATTLE_HEARTS, 5); assert.equal(BATTLE_HEARTS_SOLO, 3);
  const ans = ['right', 'w1', 'w2', 'w3'];
  for (let q = 0; q < 60; q++) {
    const o = battleOptions(ans, 5, q);
    assert.equal(o.length, 3); assert.equal(o.filter(a => a.correct).length, 1); assert.equal(o.find(a => a.correct).text, 'right');
    assert.equal(new Set(o.map(a => a.text)).size, 3);
  }
  let b = battleInit(12, 3, false);
  assert.deepEqual([...b.queue].sort((a, c) => a - c), Array.from({ length: 12 }, (_, i) => i));
  const o = battleOptions(ans, 3, 0), ri = o.findIndex(a => a.correct), wi = o.findIndex(a => !a.correct);
  let st = battleAnswer(b, o, wi); assert.equal(st.hearts, 4); assert.equal(st.hp, 7); assert.equal(st.res, 'wrong');
  assert.equal(battleAnswer(st, o, ri), st, 'one answer per question');
  st = battleNext(st); assert.equal(st.k, 1); assert.equal(st.res, '');
  let win = battleInit(12, 3, false); for (let i = 0; i < 7; i++) { win = battleAnswer(win, o, ri); if (i < 6) win = battleNext(win); }
  assert.equal(win.over, 'win'); assert.equal(win.hp, 0);
  let lose = battleInit(12, 3, true); for (let i = 0; i < 3; i++) { lose = battleAnswer(lose, o, wi); if (i < 2) lose = battleNext(lose); }
  assert.equal(lose.over, 'lose'); assert.equal(lose.hearts, 0);
  let out = battleInit(2, 3, false); out = battleNext(battleAnswer(out, o, ri)); out = battleNext(battleAnswer(out, o, ri));
  assert.equal(out.over, 'out');
  assert.deepEqual(battlePay([0, 5, 0, 10], false), [10, 15, 10, 20]); assert.deepEqual(battlePay([0, 5], true), [10, 5], 'solo: only the kid');
});

// ---------- Từ bóng ma ----------
test('ghost: up to 6 sentences, spread over the story, stop before the LAST content word (timed and untimed)', () => {
  const plan = ghostPlan(S, 6);
  assert.ok(plan.length >= 4 && plan.length <= 6);
  assert.deepEqual(plan.map(p => p.si), [...plan.map(p => p.si)].sort((a, b) => a - b), 'in story order');
  assert.equal(new Set(plan.map(p => p.si)).size, plan.length);
  const first = plan[0], s0 = S[first.si];
  assert.ok(first.stop > s0.s && first.stop < s0.e, 'the stop is inside the sentence');
  assert.equal(first.timed, true);
  assert.ok(Math.abs(first.stop - (s0.words[first.wi][1] - 0.04)) < 0.005 || first.stop === s0.s + 0.3, 'stops just before the word starts');
  assert.equal(S[plan.find(p => p.si === 0).si].text.split(' ')[plan.find(p => p.si === 0).wi], 'fox.', 'the last content word of sentence 0');
  // untimed: no words array -> even spread inside the sentence
  const bare = [{ text: 'Birds eat many different things', s: 10, e: 15 }];
  const [g] = ghostPlan(bare);
  assert.equal(g.word, 'things'); assert.equal(g.timed, false);
  assert.ok(Math.abs(g.stop - (10 + (4 / 5) * 5)) < 1e-9);
  assert.ok(g.stop < 15);
  assert.deepEqual(ghostPlan([{ text: 'Hi there', s: 0, e: 1 }]), [], 'a 2-word sentence is not used');
  assert.deepEqual(ghostPlan([]), []);
  const sp = ghostSplit(plan[0]);
  assert.equal(sp.word, 'fox'); assert.equal(sp.after, '.');
  assert.deepEqual(ghostSplit({ toks: ['Birds', 'have', 'teeth,', 'me.'], wi: 2 }), { before: 'Birds have', word: 'teeth', after: ', me.' }, 'the words after the gap are kept'); assert.equal(sp.before, 'Pip is a little red');
});

// ---------- Giọng ngộ nghĩnh ----------
test('voices: 5 voices, a respin never repeats, 2 turns per team (solo 6), real sentences only', () => {
  assert.deepEqual(VOICES.map(v => v.name), ['Robot', 'Khổng lồ', 'Chuột', 'Thì thầm', 'Opera']);
  VOICES.forEach(v => { assert.ok(v.hint.length > 5); assert.ok(v.icon); });
  let prev = -1; const seen = new Set();
  for (let i = 0; i < 300; i++) { const v = spinVoice(11, i, prev); assert.notEqual(v, prev); seen.add(v); prev = v; }
  assert.equal(seen.size, 5);
  assert.equal(voicesTurns(4, false), 8); assert.equal(voicesTurns(2, false), 4); assert.equal(voicesTurns(1, true), 6);
  const units = S.map((s, i) => ({ text: s.text, s: s.s, e: s.e, i }));
  const plan = voicesPlan(units, 8);
  assert.equal(plan.length, 8); plan.forEach(i => assert.ok(i >= 0 && i < units.length));
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(t => voicesTeam(t, 4)), [0, 1, 2, 3, 0, 1, 2, 3]);
  assert.equal(voicesPlan([], 4).length, 0);
  assert.equal(voicesPlan([units[2]], 3).length, 3, 'a short story repeats');
});

// ---------- Ai nói dối? ----------
test('lie: only real sentences, s + 2 real neighbours, the word swapped, turns per team', () => {
  assert.deepEqual(lieWindow(4, 9), [3, 4, 5]); assert.deepEqual(lieWindow(0, 9), [0, 1, 2]); assert.deepEqual(lieWindow(8, 9), [6, 7, 8]);
  assert.equal(lieWindow(0, 2), null); assert.equal(lieWindow(9, 9), null);
  assert.equal(lieSwap('Pip is a little red fox.', 'red', 'blue'), 'Pip is a little blue fox.');
  assert.equal(lieSwap('Red is nice.', 'red', 'blue'), 'Blue is nice.');
  assert.equal(lieSwap('Pip likes that old hat.', 'hat', 'bag'), 'Pip likes that old bag.', 'a word inside another word is left alone');
  assert.equal(lieSwap('A hat is a hat.', 'hat', 'bag'), 'A bag is a hat.', 'the first whole-word match');
  assert.deepEqual(lieLocate('Pip likes that old hat.', 'hat'), { i: 19, len: 3 }); assert.equal(lieLocate('that', 'hat'), null);
  assert.equal(liePlan([{ text: 'Pip likes that.', si: 0 }, { text: 'a', si: 0 }, { text: 'b', si: 0 }], [[{ s: 0, word: 'hat', fake: 'bag', opts: [] }]], 3, 1).length, 0, 'a word that only sits inside another word is not a turn');
  assert.equal(lieTurns(4, false), 4); assert.equal(lieTurns(2, false), 3); assert.equal(lieTurns(1, true), 4);
  const plan = liePlan(S, FIX, 6, 5);
  assert.equal(plan.length, 6, 'the out-of-range item (s 99) is dropped; 6 real ones remain');
  assert.equal(new Set(plan.map(p => p.s)).size, plan.length, 'one turn per sentence');
  plan.forEach(p => {
    assert.equal(p.win.length, 3);
    p.win.forEach(i => assert.ok(S[i], 'every shown sentence is a real sentence of the pack'));
    assert.ok(p.win.includes(p.s)); assert.equal(p.win[p.pos], p.s);
    assert.ok(S[p.s].text.toLowerCase().includes(p.word.toLowerCase()), 'the word is really in the sentence');
    const shown = lieSwap(S[p.s].text, p.word, p.fake);
    assert.notEqual(shown, S[p.s].text); assert.ok(shown.toLowerCase().includes(p.fake.toLowerCase()));
  });
  assert.equal(liePlan(S, FIX, 3, 5).length, 3);
  assert.equal(liePlan(S.slice(0, 2), FIX, 4, 1).length, 0, 'a 2-sentence story has no 3-sentence window');
  assert.equal(liePlan(S, [[{ s: 0, word: 'zebra', fake: 'cow', opts: [] }]], 4, 1).length, 0, 'a word that is not in the sentence is skipped');
});

// ---------- 1 kid against the Monster ----------
test('solo points for the new rounds (kid first, Monster second); unknown results change nothing', () => {
  assert.deepEqual(liveSoloAward([0, 0], 'order', 'right'), [10, 0]);
  assert.deepEqual(liveSoloAward([0, 0], 'order', 'right2'), [5, 0]);
  assert.deepEqual(liveSoloAward([10, 0], 'order', 'wrong'), [10, 5]);
  assert.deepEqual(liveSoloAward([0, 0], 'ghost', 'shout'), [10, 0]);
  assert.deepEqual(liveSoloAward([0, 0], 'ghost', 'show'), [0, 5]);
  assert.deepEqual(liveSoloAward([0, 0], 'voices', 'help'), [5, 0]);
  assert.deepEqual(liveSoloAward([0, 0], 'lie', 'say'), [10, 0]);
  assert.deepEqual(liveSoloAward([1, 2], 'nope', 'say'), [1, 2]);
  assert.deepEqual(liveSoloAward([1, 2], 'lie', 'nope'), [1, 2]);
  assert.deepEqual(liveSoloAward([1, 2], 'constructor', 'say'), [1, 2]);
});

// ---------- the page uses all of it ----------
test('the Live page wires every round id, the 5 new files exist, and no teacher-facing "cô"', () => {
  const page = fs.readFileSync(new URL('../src/scripts/osad-live.ts', import.meta.url), 'utf8');
  ['createOrder', 'createBattle', 'createGhost', 'createVoices', 'createLie', 'swapStep', 'chooseLadder', 'LAST_KEY'].forEach(n => assert.ok(page.includes(n), n));
  for (const f of ['order', 'battle', 'ghost', 'voices', 'lie']) {
    const src = fs.readFileSync(new URL(`../src/scripts/live-games/${f}.ts`, import.meta.url), 'utf8');
    assert.ok(!/\bcô\b|Ouch!/.test(src), `${f}: no "cô", no "Ouch!"`);
  }
  assert.ok(fs.readFileSync(new URL('../src/scripts/live-games/battle.ts', import.meta.url), 'utf8').includes('Ui da!'));
});

// ---------- CSS hygiene: the new rules must not restyle things the old screens already use ----------
test('CSS: a new bare .class rule never reuses a class the old Live CSS already has; .ghost is only ever .btn.ghost', () => {
  const css = fs.readFileSync(new URL('../src/styles/osad-live.css', import.meta.url), 'utf8');
  const cut = css.indexOf('R2L-LIVE-MIX (built');
  assert.ok(cut > 0, 'the new block is marked');
  const classes = t => new Set([...t.replace(/\{[^}]*\}/g, '{}').matchAll(/\.([A-Za-z][\w-]*)/g)].map(m => m[1]));
  const oldC = classes(css.slice(0, cut));
  const bare = [...css.slice(cut).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].flatMap(m => m[1].split(',').map(x => x.trim())).filter(x => /^\.[A-Za-z][\w-]*$/.test(x)).map(x => x.slice(1));
  const clash = bare.filter(c => oldC.has(c));
  assert.deepEqual(clash, [], 'bare new rules that hit classes the old screens use');
  // every new rule that names an old class must also name a class that only the new rounds use (its scope)
  const sels = [...css.slice(cut).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].flatMap(m => m[1].split(',').map(x => x.trim())).filter(x => x && !/^[\d.]+%|^to$|^from$/.test(x));
  const unscoped = sels.filter(x => { const cs = [...x.matchAll(/\.([A-Za-z][\w-]*)/g)].map(m => m[1]); return cs.some(k => oldC.has(k)) && !cs.some(k => !oldC.has(k)); });
  assert.deepEqual(unscoped, [], 'new rules that restyle old classes without a new-round scope class');
  for (const sel of [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].flatMap(m => m[1].split(',').map(x => x.trim()))) {
    if (/\.ghost\b/.test(sel)) assert.match(sel, /\.btn\.ghost/, `".ghost" only as .btn.ghost: ${sel}`);
  }
  assert.ok(!/class="ghost"/.test(fs.readFileSync(new URL('../src/scripts/live-games/ghost.ts', import.meta.url), 'utf8')), 'the Ghost Words blank has its own class');
});
