// R2L-OSAD-WAKE lane U: the pure rules of Wake the Story, the capture wrapper, the audio addition and page wiring guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildPictures, playablePanels, vanish, hintText, takeLimitMs, spokeEnough, panelCrop, createWake, inAppBrowser, SKIP_AFTER_FAILS,
  LOW_TRIES, SAY_TIMEOUT_MS, SAY_URL, parseAnswer, askScorer, createGate, resultCard, endCard,
} from '../src/lib/osad-games/wake.mjs';
import { createSpeechEndDetector, micErrorKind, createWakeCapture } from '../src/lib/osad-games/wake-capture.mjs';
import { createAudio } from '../src/lib/osad-games/audio.mjs';
import { scoreSay } from '../functions/lib/read2lead/homework-say.mjs';

const S = (si, text, s = 0, e = 1) => ({ si, text, s, e });
const sents = [S(0, 'My dog runs.', 0, 1), S(0, 'He is fast.', 1, 2), S(1, 'We play.', 2, 3), S(2, 'Some birds eat seeds and nuts.', 3, 5)];

test('buildPictures groups units by the picture of their first sentence; a picture nobody owns is free', () => {
  const p = buildPictures([S(0, 'One.', 0, 1), S(2, 'Three.', 1, 2)]);
  assert.equal(p.length, 3);
  assert.deepEqual(p.map(x => x.units.length), [1, 1, 1].map((n, i) => (i === 1 ? 0 : n)));
  assert.equal(p[1].free, true);
  assert.equal(p[0].free, false);
  assert.deepEqual(playablePanels(p), [0, 2]);
  const q = buildPictures(sents);
  assert.deepEqual(q.map(x => x.units.length), [2, 1, 1]);
  assert.equal(q[2].units[0].text, 'Some birds eat seeds and nuts.');
});

test('a lower-case continuation joins the sentence before it; if that empties a picture the sentence stays its own unit', () => {
  const p = buildPictures([S(0, 'Hello there,', 0, 1), S(0, 'says my mom.', 1, 2), S(1, 'says the dog.', 2, 3)]);
  assert.equal(p[0].units.length, 1);
  assert.equal(p[0].units[0].text, 'Hello there, says my mom. says the dog.');
  assert.equal(p[1].free, false);
  assert.equal(p[1].units.length, 1);
  assert.equal(p[1].units[0].text, 'says the dog.');
  assert.deepEqual(buildPictures([]), []);
});

test('vanish hides content words from the end, keeps first letter and punctuation, is deterministic', () => {
  const t = vanish('Some birds eat seeds and nuts.');
  assert.deepEqual(t.filter(k => k.hidden).map(k => k.w), ['seeds', 'nuts']);
  const nuts = t.find(k => k.w === 'nuts');
  assert.equal(nuts.first, 'n'); assert.equal(nuts.trail, '.');
  assert.deepEqual(vanish('Some birds eat seeds and nuts.'), t);
  assert.deepEqual(vanish('He is not.').filter(k => k.hidden).map(k => k.w), ['not'], 'all stop words -> the last word');
  assert.equal(vanish('Hello').filter(k => k.hidden).length, 1, 'at least one');
  const long = vanish('Birds eat many different things but they do not have a lot of teeth at all sir');
  assert.ok(long.filter(k => k.hidden).length <= 4, 'at most 4');
  const half = vanish('Birds eat.');
  assert.equal(half.filter(k => k.hidden).length, 1);
  const stops = new Set(['a', 'the', 'and', 'to', 'of']);
  for (const k of vanish('The cat and the dog went to the park of fun')) if (stops.has(k.w.toLowerCase())) assert.equal(k.hidden, false);
});

test('hintText is the first two words and an ellipsis', () => {
  assert.equal(hintText([{ text: 'Some birds eat seeds.' }, { text: 'More.' }]), 'Some birds…');
});

test('takeLimitMs and spokeEnough follow the spec', () => {
  assert.equal(takeLimitMs(0, 1), 4000);
  assert.equal(takeLimitMs(3, 1), 10000);
  assert.equal(takeLimitMs(100, 2), 20000);
  assert.equal(takeLimitMs(0, 3), 8000);
  assert.equal(takeLimitMs(5, 3), 19000);
  assert.equal(takeLimitMs(100, 3), 45000);
  assert.equal(spokeEnough({ available: false, bytes: 19999 }), false);
  assert.equal(spokeEnough({ available: false, bytes: 20000 }), true);
  assert.equal(spokeEnough({ available: true, voicedMs: 399, bookMs: 1000 }), false);
  assert.equal(spokeEnough({ available: true, voicedMs: 900, bookMs: 3000, round: 1 }), true);
  assert.equal(spokeEnough({ available: true, voicedMs: 899, bookMs: 3000, round: 1 }), false);
  assert.equal(spokeEnough({ available: true, voicedMs: 600, bookMs: 3000, round: 3 }), true);
  assert.equal(spokeEnough({ available: true, voicedMs: 599, bookMs: 3000, round: 3 }), false);
});

test('panelCrop reproduces the drawing pan() maths for the 5-panel 1600x900 picture', () => {
  // the drawing: iw=w-6, ih=h-6, s=max(iw/302, ih/876), cx=320p+161, cy=450+fy*880
  const w = 198, h = 300, p = 2, fy = -0.06, iw = w - 6, ih = h - 6, s = Math.max(iw / 302, ih / 876), cx = 320 * p + 161, cy = 450 + fy * 880;
  let y = cy * s - ih / 2; y = Math.max(12 * s, Math.min(y, 888 * s - ih));
  const c = panelCrop({ p, np: 5, w, h, bw: 3, fy });
  assert.ok(Math.abs(parseFloat(c.size) - 1600 * s) < 1e-6);
  const [px, py] = c.pos.split(' ').map(parseFloat);
  assert.ok(Math.abs(px + (cx * s - iw / 2)) < 1e-6);
  assert.ok(Math.abs(py + y) < 1e-6);
  assert.ok(panelCrop({ p: 1, np: 4, w: 80, h: 200, imgW: 1280, imgH: 540 }).size.endsWith('px'));
});

test('the step machine: 3 rounds, units, wake, resume, skip, redo', () => {
  const pics = buildPictures(sents);               // 3 pictures: 2 units, 1, 1
  const m = createWake(pics, { awake: [], voiced: [] });
  let v = m.view();
  assert.deepEqual([v.panel, v.round, v.ui, v.number, v.total], [0, 1, 0, 1, 3]);
  assert.equal(m.pass().type, 'step'); v = m.view(); assert.deepEqual([v.round, v.ui], [1, 1]);
  assert.equal(m.pass().type, 'round'); v = m.view(); assert.deepEqual([v.round, v.ui], [2, 0]);
  m.pass(); m.pass(); v = m.view(); assert.deepEqual([v.round, v.ui], [3, 0]);
  assert.equal(m.bookSeconds(), 2, 'round 3 = every unit of the picture');
  const ev = m.pass();
  assert.deepEqual([ev.type, ev.panel, ev.voiced, ev.next], ['awake', 0, true, 1]);
  assert.deepEqual(m.view().awake, [0]);
  // picture 2: two failed takes show the skip; skip = step done, picture not voiced
  assert.equal(m.view().skipVisible, false);
  m.fail(); assert.equal(m.view().skipVisible, false);
  m.fail(); assert.equal(m.view().skipVisible, true); assert.equal(SKIP_AFTER_FAILS, 2);
  assert.equal(m.skip().type, 'round');
  m.pass(); const ev2 = m.pass();
  assert.deepEqual([ev2.type, ev2.panel, ev2.voiced], ['awake', 1, false]);
  assert.deepEqual(m.unvoiced(), [1]);
  m.pass(); m.pass(); const last = m.pass();
  assert.deepEqual([last.type, last.last, last.finished], ['awake', true, true]);
  assert.equal(m.view().finished, true);
  assert.ok(m.redo(1)); assert.equal(m.view().panel, 1); assert.equal(m.view().finished, false);
  // resume: awake pictures are skipped
  const r = createWake(pics, { awake: [0, 1], voiced: [0] });
  assert.equal(r.view().panel, 2); assert.equal(r.view().number, 3);
  assert.equal(createWake(pics, { awake: [0, 1, 2] }).view().finished, true);
  // a free picture is never a level
  const free = createWake(buildPictures([S(0, 'One.'), S(2, 'Three.')]), {});
  assert.equal(free.view().total, 2);
  // forced skip (mic refused): visible at once
  const f = createWake(pics, {}); f.forceSkip(true); assert.equal(f.view().skipVisible, true);
});

// ---------- R2L-OSAD-SAY-SCORE: the machine scores the take ----------

const six = (...s) => ({ ok: true, pass: true, stars: 2, correct: 5, total: 6, weak: 'nuts', words: [{ t: 'Some', s: 'ok' }, { t: 'nuts.', s: 'near' }], ...s[0] });
const keys3 = o => ({ ok: true, pass: true, stars: 2, correct: 3, total: 4, weak: 'nuts', keys: [{ t: 'birds', on: true }, { t: 'nuts', on: false }], ...o });

test('step machine: low 1, 2, 3 -> goOn shows at the 3rd; goOn wakes the picture NOT voiced; lows reset on every step and on redo', () => {
  const pics = buildPictures(sents);
  const m = createWake(pics, {});
  assert.equal(LOW_TRIES, 3);
  assert.deepEqual([m.view().lows, m.view().goOnVisible], [0, false]);
  assert.equal(m.goOn(), null, 'no Đi tiếp before the 3rd low');
  assert.deepEqual(m.low(), { lows: 1, goOnVisible: false, earned: null });
  assert.deepEqual(m.low(), { lows: 2, goOnVisible: false, earned: null });
  assert.deepEqual(m.low(), { lows: 3, goOnVisible: true, earned: null });
  assert.equal(m.view().goOnVisible, true); assert.equal(m.view().lows, 3);
  assert.equal(m.goOn().type, 'step'); assert.equal(m.view().lows, 0, 'a new step starts at 0 lows');
  assert.equal(m.view().goOnVisible, false);
  m.pass({ scored: true });                        // round 1 of picture 0 is 2 units: this ends it
  let ev; for (let i = 0; i < 3; i++) ev = m.pass({ scored: true });
  assert.equal(ev.type, 'awake'); assert.equal(ev.voiced, false, 'one Đi tiếp = the picture wakes without a voice');
  assert.deepEqual([ev.said, ev.low, ev.off], [5, 1, 0]);
  assert.deepEqual(m.unvoiced(), [0]);
  // redo: lows and counters are 0, and a pass after lows is an ordinary pass
  assert.ok(m.redo(0)); m.low(); m.low();
  m.pass({ scored: true }); assert.equal(m.view().lows, 0);
  assert.ok(m.redo(0)); assert.deepEqual(m.view().stats, { said: 0, low: 0, off: 0 });
});

test('step machine: said / low / off counts per picture, the awake event carries them, then they reset', () => {
  const pics = buildPictures(sents);
  const m = createWake(pics, {});
  m.pass({ scored: true });               // p0 u0 r1 said
  m.low(); m.low(); m.low(); m.goOn();     // p0 u1 r1 low (+said)
  m.pass({ scored: false });              // r2 u0 off
  m.pass({ scored: false });              // r2 u1 off
  assert.deepEqual(m.view().stats, { said: 2, low: 1, off: 2 });
  const ev = m.pass();                    // r3 not counted when no `scored` is given
  assert.deepEqual([ev.type, ev.said, ev.low, ev.off, ev.voiced], ['awake', 2, 1, 2, false]);
  assert.deepEqual(m.view().stats, { said: 0, low: 0, off: 0 }, 'reset for the next picture');
  const sk = m.skip(); assert.equal(sk.type, 'round');
  assert.deepEqual(m.view().stats, { said: 0, low: 0, off: 0 }, 'the microphone skip is not counted');
});

test('step machine: skip (microphone) and goOn (3 lows) stay two different things; a pass after lows keeps the voice', () => {
  const pics = buildPictures([S(0, 'One cat.', 0, 1), S(1, 'Two dogs.', 1, 2)]);
  const a = createWake(pics, {});
  a.low(); a.low(); a.pass({ scored: true }); a.pass({ scored: true });
  const ev = a.pass({ scored: true }); assert.deepEqual([ev.type, ev.voiced, ev.said, ev.low], ['awake', true, 3, 0]);
  assert.equal(a.view().fails, 0);
  const b = createWake(pics, {}); b.forceSkip(true); b.skip(); b.pass(); const eb = b.pass();
  assert.deepEqual([eb.voiced, eb.said, eb.low], [false, 0, 0]);
});

// 4.2b: once a step showed a pass or a "not scored" answer it is earned until the next step; a later low is only a hint.
// Mirrors the page: pass/off cards call earn(), a low calls low() (which does nothing when earned), Tiếp calls pass() with no scored flag.
const one = () => createWake(buildPictures([S(0, 'One cat.', 0, 1)]), {});
const shown = (m, kind) => { if (kind === 'pass') m.earn('said'); else if (kind === 'off') m.earn('off'); else return m.low(); };

test('4.2b earned: pass -> low -> goOn is refused, the low is not counted, Tiếp keeps the voice', () => {
  const m = one(); shown(m, 'pass'); // one earned step = said 1 (the two later steps send no flag)
  assert.equal(m.view().earned, 'said'); assert.equal(m.view().lows, 0);
  assert.deepEqual(shown(m, 'low'), { lows: 0, goOnVisible: false, earned: 'said' });
  assert.equal(m.goOn(), null, 'no Đi tiếp on an earned step');
  assert.equal(m.view().goOnVisible, false);
  let ev; for (let i = 0; i < 3; i++) ev = m.pass();
  assert.deepEqual([ev.type, ev.voiced, ev.said, ev.low, ev.off], ['awake', true, 1, 0, 0]);
});

test('4.2b earned: low, low, pass, low (the reported bug) keeps the voice and says 1 time', () => {
  const m = one();
  shown(m, 'low'); shown(m, 'low'); shown(m, 'pass');
  assert.equal(m.view().lows, 0, 'the pass resets the low counter');
  const r = shown(m, 'low');
  assert.deepEqual([r.lows, r.goOnVisible, r.earned], [0, false, 'said']);
  assert.equal(m.goOn(), null);
  let ev; for (let i = 0; i < 3; i++) ev = m.pass();
  assert.deepEqual([ev.type, ev.voiced, ev.said, ev.low, ev.off], ['awake', true, 1, 0, 0]);
});

test('4.2b earned: low x3 only (no pass) still gets Đi tiếp and no voice; a pass first never does', () => {
  const m = one(); shown(m, 'low'); shown(m, 'low');
  assert.equal(shown(m, 'low').goOnVisible, true);
  assert.equal(m.goOn().type, 'round');
  let ev; for (let i = 0; i < 2; i++) ev = m.pass();
  assert.deepEqual([ev.type, ev.voiced], ['awake', false]);
});

test('4.2b earned: not scored -> low, low, low never offers Đi tiếp; Tiếp counts it as off and keeps the voice rule of an unscored step', () => {
  const m = one(); shown(m, 'off');
  assert.equal(m.view().earned, 'off');
  for (let i = 0; i < 3; i++) assert.deepEqual(shown(m, 'low'), { lows: 0, goOnVisible: false, earned: 'off' });
  assert.equal(m.goOn(), null);
  let ev; for (let i = 0; i < 3; i++) ev = m.pass();
  assert.deepEqual([ev.type, ev.said, ev.low, ev.off], ['awake', 0, 0, 1], 'one unscored step = one off');
});

test('4.2b earned: pass -> not scored stays "said"; not scored -> pass becomes "said"; pass -> low -> pass is one said', () => {
  let m = one(); shown(m, 'pass'); shown(m, 'off'); assert.equal(m.view().earned, 'said');
  let ev; for (let i = 0; i < 3; i++) ev = m.pass();
  assert.deepEqual([ev.said, ev.off, ev.low], [1, 0, 0]);
  m = one(); shown(m, 'off'); shown(m, 'pass'); assert.equal(m.view().earned, 'said');
  for (let i = 0; i < 3; i++) ev = m.pass();
  assert.deepEqual([ev.said, ev.off, ev.voiced], [1, 0, true]);
  m = one(); shown(m, 'pass'); shown(m, 'low'); shown(m, 'pass'); assert.equal(m.view().earned, 'said');
  for (let i = 0; i < 3; i++) ev = m.pass();
  assert.deepEqual([ev.said, ev.low, ev.off], [1, 0, 0]);
});

test('4.2b earned: the flag clears on the next step, the next picture and redo', () => {
  const pics = buildPictures([S(0, 'One cat.', 0, 1), S(1, 'Two dogs.', 1, 2)]);
  const m = createWake(pics, {});
  shown(m, 'pass'); assert.equal(m.view().earned, 'said');
  m.pass(); assert.equal(m.view().earned, null, 'next step: a low counts again');
  assert.equal(shown(m, 'low').lows, 1);
  shown(m, 'pass'); m.pass();                      // round 2 -> round 3 of the one-unit picture 0
  const ev = m.pass(); assert.equal(ev.type, 'awake');
  assert.equal(m.view().earned, null, 'next picture is fresh');
  assert.deepEqual(m.view().stats, { said: 0, low: 0, off: 0 });
  assert.ok(m.redo(0)); shown(m, 'pass'); assert.equal(m.view().earned, 'said');
  assert.ok(m.redo(0)); assert.equal(m.view().earned, null, 'redo clears it'); assert.equal(m.view().lows, 0);
});

test('resultCard 4.2b: an earned low = the usual low title and slow line, 1 star, NO dots and NO 💎 sentence, buttons Nói lại + Tiếp →', () => {
  const low = parseAnswer({ ok: true, pass: false, stars: 1, correct: 2, total: 6, weak: 'nuts', words: [{ t: 'Some', s: 'ok' }, { t: 'nuts.', s: 'none' }] }, 1);
  for (const lows of [0, 3, 5]) {
    const c = resultCard(low, { round: 1, lows, canEarn: true, earned: true });
    assert.deepEqual([c.kind, c.earned, c.title, c.stars, c.lows], ['low', true, 'Gần được rồi!', 1, 0]);
    assert.equal(c.line, 'Con nghe sách, rồi nói chậm cả câu nhé.'); assert.ok(!/💎|khó/.test(c.line + c.title));
    assert.deepEqual(c.buttons.map(b => [b.act, b.label, !!b.primary]), [['again', 'Nói lại', false], ['next', 'Tiếp →', true]]);
  }
  const zero = resultCard({ ...low, correct: 0 }, { earned: true });
  assert.equal(zero.title, 'Mình thử lại nhé!');
  const k = parseAnswer({ ok: true, pass: false, stars: 1, correct: 0, total: 4, weak: '', keys: [{ t: 'birds', on: false }] }, 3);
  assert.equal(resultCard(k, { round: 3, earned: true }).line, 'Con nghe sách, rồi kể lại chậm thôi nhé.');
  assert.equal(resultCard(low, { lows: 3 }).buttons[1].act, 'goon', 'not earned: the third low still offers Đi tiếp');
});

test('parseAnswer: the exact shapes of 3.1, anything odd is null', () => {
  const a = parseAnswer(six(), 1);
  assert.deepEqual([a.pass, a.stars, a.correct, a.total, a.weak, a.words.length], [true, 2, 5, 6, 'nuts', 2]);
  assert.equal(parseAnswer(keys3(), 3).keys[1].on, false);
  assert.equal(parseAnswer(keys3(), 1), null, 'round 1 needs words');
  assert.equal(parseAnswer(six(), 3), null, 'round 3 needs keys');
  for (const bad of [null, 'x', 5, {}, { ok: false }, six({ ok: 'yes' }), six({ pass: 1 }), six({ stars: 4 }), six({ stars: 0 }), six({ correct: 7 }), six({ total: -1 }),
    six({ words: [] }), six({ words: [{ t: 'a', s: 'maybe' }] }), six({ words: 'a b' }), six({ words: [{ t: '', s: 'ok' }] })]) assert.equal(parseAnswer(bad, 1), null, JSON.stringify(bad));
  assert.equal(parseAnswer(six({ weak: '<b>x</b>' }), 1).weak, '', 'a weak word that is not letters is dropped');
  assert.equal(parseAnswer(six({ weak: "don't" }), 1).weak, "don't");
  assert.equal(parseAnswer(six({ weak: undefined }), 1).weak, '');
  assert.equal(parseAnswer(six({ transcript: 'x' }), 1).transcript, undefined, 'never carries anything else');
});

const ans = (o = {}) => parseAnswer(six(o), 1);
const a3 = (o = {}) => parseAnswer(keys3(o), 3);
const labels = c => c.buttons.map(b => b.label);

test('resultCard 4.2: pass with a weak word', () => {
  const c = resultCard(ans(), { round: 1, lows: 0, canEarn: true });
  assert.deepEqual([c.kind, c.tone, c.title, c.line, c.stars], ['pass', 'good', 'Giỏi! 5/6 từ', 'Nghe lại chữ “nuts” rồi thử lần nữa nhé.', 2]);
  assert.deepEqual(labels(c), ['Nói lại', 'Tiếp →']); assert.deepEqual(c.buttons.map(b => b.act), ['again', 'next']); assert.equal(c.buttons[1].primary, true);
});
test('resultCard 4.2: pass, all green (3 stars)', () => {
  const c = resultCard(ans({ correct: 6, weak: '', stars: 3 }), { round: 1 });
  assert.deepEqual([c.title, c.line, c.stars], ['Giỏi! 6/6 từ', 'Con nói rất rõ!', 3]); assert.deepEqual(labels(c), ['Nói lại', 'Tiếp →']);
});
test('resultCard 4.2: pass in round 3 with a weak word, and a clean round 3', () => {
  const c = resultCard(a3(), { round: 3 });
  assert.deepEqual([c.title, c.line], ['Giỏi! 3/4 từ', 'Lần sau con thử nói thêm “nuts” nhé.']); assert.deepEqual(labels(c), ['Nói lại', 'Tiếp →']);
  assert.equal(resultCard(a3({ weak: '', correct: 4, stars: 3 }), { round: 3 }).line, 'Con nói rất rõ!');
});
test('resultCard 4.2: low, 1st and 2nd try = "Nói lại" only', () => {
  for (const lows of [1, 2]) {
    const c = resultCard(ans({ pass: false, stars: 1, correct: 1, weak: 'eat' }), { round: 1, lows });
    assert.deepEqual([c.kind, c.tone, c.title, c.line, c.stars], ['low', 'low', 'Gần được rồi!', 'Con nghe sách, rồi nói chậm cả câu nhé.', 1]);
    assert.deepEqual(labels(c), ['Nói lại']); assert.equal(c.buttons[0].primary, true);
  }
  const r3 = resultCard(a3({ pass: false, stars: 1, correct: 1 }), { round: 3, lows: 1 });
  assert.equal(r3.line, 'Con nghe sách, rồi kể lại chậm thôi nhé.'); assert.deepEqual(labels(r3), ['Nói lại']);
});
test('resultCard 4.2: low with 0 words right', () => {
  const c = resultCard(ans({ pass: false, stars: 1, correct: 0 }), { round: 2, lows: 1 });
  assert.deepEqual([c.title, c.line], ['Mình thử lại nhé!', 'Con nghe sách, rồi nói chậm cả câu nhé.']); assert.deepEqual(labels(c), ['Nói lại']);
  assert.equal(resultCard(a3({ pass: false, stars: 1, correct: 0 }), { round: 3, lows: 2 }).line, 'Con nghe sách, rồi kể lại chậm thôi nhé.');
});
test('resultCard 4.2: low, 3rd or later = Nói lại + Đi tiếp; the 💎 half only while 💎 can be had', () => {
  const low = ans({ pass: false, stars: 1, correct: 0 });
  for (const lows of [3, 4]) {
    const c = resultCard(low, { round: 1, lows, canEarn: true });
    assert.deepEqual([c.title, c.line], ['Con cố gắng lắm!', 'Câu này khó. Con đi tiếp, lát nữa quay lại để nhận 💎 nhé.']);
    assert.deepEqual(labels(c), ['Nói lại', 'Đi tiếp →']); assert.deepEqual(c.buttons.map(b => b.act), ['again', 'goon']); assert.equal(c.buttons[1].primary, true);
  }
  assert.equal(resultCard(low, { round: 2, lows: 3, canEarn: false }).line, 'Câu này khó. Con đi tiếp nhé.');
  assert.equal(resultCard(a3({ pass: false, stars: 1 }), { round: 3, lows: 3, canEarn: true }).line, 'Tranh này khó. Con đi tiếp, lát nữa quay lại để nhận 💎 nhé.');
  assert.equal(resultCard(a3({ pass: false, stars: 1 }), { round: 3, lows: 3, canEarn: false }).line, 'Tranh này khó. Con đi tiếp nhé.');
  assert.ok(!/💎/.test(resultCard(low, { lows: 3, canEarn: false }).line), 'no 💎 promised when it cannot be had');
});
test('resultCard 4.2: not scored (null answer)', () => {
  for (const round of [1, 2, 3]) {
    const c = resultCard(null, { round, lows: 2 });
    assert.deepEqual([c.kind, c.tone, c.title, c.line, c.stars], ['off', 'off', 'Minny chưa nghe được', 'Tại mạng chậm, không phải tại con. Con đi tiếp nhé!', 0]);
    assert.deepEqual(labels(c), ['Nói lại', 'Tiếp →']);
  }
});
test('resultCard: stars follow the pass mark whatever the server sends; a pass with nothing to score has no 0/0', () => {
  assert.equal(resultCard(ans({ stars: 1 }), {}).stars, 2); assert.equal(resultCard(ans({ pass: false, stars: 3 }), { lows: 1 }).stars, 1);
  assert.equal(resultCard(ans({ total: 0, correct: 0, weak: '' }), {}).title, 'Giỏi!');
});

const pics5 = buildPictures([0, 1, 2, 3, 4].map(i => S(i, 'Pic ' + i + '.', i, i + 1)));
test('endCard 4.4: 1, 2, 3+ missing and nothing missing', () => {
  assert.equal(endCard(pics5, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4], true), null);
  assert.equal(endCard(pics5, [0, 1], [0, 1], true), null, 'pictures still asleep are not "missing"');
  const one = endCard(pics5, [0, 1, 2, 3, 4], [0, 1, 3, 4], true);
  assert.deepEqual([one.title, one.line, one.button.label, one.button.p], ['Còn tranh 3 thôi!', 'Con nói lại tranh 3 cho rõ là nhận **10 kim cương**.', 'Nói lại tranh 3 · 10💎', 2]);
  const two = endCard(pics5, [0, 1, 2, 3, 4], [0, 2, 4], true);
  assert.deepEqual([two.title, two.line, two.button.label, two.button.p], ['Còn tranh 2 và 4 thôi!', 'Con nói lại hai tranh này cho rõ là nhận **10 kim cương**.', 'Nói lại tranh 2', 1]);
  const many = endCard(pics5, [0, 1, 2, 3, 4], [4], true);
  assert.deepEqual([many.title, many.line, many.button.label, many.button.p], ['Còn 4 tranh nữa!', 'Con nói lại các tranh này cho rõ là nhận **10 kim cương**.', 'Nói lại tranh 1', 0]);
});
test('endCard 4.4: 💎 can no longer be had -> same card, "cho rõ hơn nhé", no 💎 on the button', () => {
  const one = endCard(pics5, [0, 1, 2, 3, 4], [0, 1, 3, 4], false);
  assert.deepEqual([one.title, one.line, one.button.label], ['Còn tranh 3 thôi!', 'Con nói lại tranh 3 cho rõ hơn nhé.', 'Nói lại tranh 3']);
  assert.equal(endCard(pics5, [0, 1, 2, 3, 4], [0, 2, 4], false).line, 'Con nói lại hai tranh này cho rõ hơn nhé.');
  assert.equal(endCard(pics5, [0, 1, 2, 3, 4], [4], false).line, 'Con nói lại các tranh này cho rõ hơn nhé.');
  for (const c of [one, endCard(pics5, [0, 1, 2, 3, 4], [4], false)]) assert.ok(!/💎|kim cương/.test(c.line + c.button.label));
});

test('the REAL server scorer through parseAnswer + resultCard: pass / low / round 3 / empty transcript give the spec texts', () => {
  const pics = buildPictures([S(0, 'Some birds eat seeds and nuts.', 0, 2), S(0, 'They like sunflower seeds.', 2, 4)]);
  const units = pics[0].units;
  const ask = (round, transcript, unit = 0) => ({ ok: true, ...scoreSay({ round, units, unit, transcript, properWords: new Set() }) });
  // pass, all green
  const all = parseAnswer(ask(1, 'some birds eat seeds and nuts'), 1);
  assert.ok(all, 'the real shape is accepted'); assert.deepEqual(all.words.map(w => w.t), ['Some', 'birds', 'eat', 'seeds', 'and', 'nuts.']);
  let c = resultCard(all, { round: 1, lows: 0, canEarn: true });
  assert.deepEqual([c.kind, c.title, c.line, c.stars], ['pass', `Giỏi! ${all.correct}/${all.total} từ`, 'Con nói rất rõ!', 3]);
  // pass with one word missing: the tip names it
  const part = parseAnswer(ask(1, 'some birds eat seeds'), 1);
  c = resultCard(part, { round: 1 });
  assert.equal(part.weak, 'and', 'the real scorer names the FIRST missed word');
  assert.equal(c.kind, 'pass'); assert.equal(c.line, 'Nghe lại chữ “and” rồi thử lần nữa nhé.'); assert.equal(c.stars, 2);
  assert.ok(part.words.some(w => w.s === 'none') && part.words.some(w => w.s === 'ok'));
  // low: 1st/2nd try, then the 3rd
  const low = parseAnswer(ask(1, 'birds'), 1);
  assert.equal(low.pass, false);
  assert.deepEqual(['Gần được rồi!', 'Con nghe sách, rồi nói chậm cả câu nhé.'], (({ title, line }) => [title, line])(resultCard(low, { round: 1, lows: 1 })));
  c = resultCard(low, { round: 1, lows: 3, canEarn: true });
  assert.deepEqual([c.title, c.line, c.buttons.map(b => b.label)], ['Con cố gắng lắm!', 'Câu này khó. Con đi tiếp, lát nữa quay lại để nhận 💎 nhé.', ['Nói lại', 'Đi tiếp →']]);
  // empty transcript = low with nothing right
  const none = parseAnswer(ask(2, ''), 2);
  assert.equal(none.correct, 0); assert.equal(none.pass, false);
  c = resultCard(none, { round: 2, lows: 1 });
  assert.deepEqual([c.title, c.line], ['Mình thử lại nhé!', 'Con nghe sách, rồi nói chậm cả câu nhé.']);
  // round 3: keys, "said / goal" title, the round-3 lines
  const r3 = parseAnswer(ask(3, 'birds eat sunflower seeds'), 3);
  assert.ok(r3 && Array.isArray(r3.keys) && r3.keys.length === r3.total && r3.keys.filter(k => k.on).length === r3.correct, 'keys = total entries, correct = the ones on');
  c = resultCard(r3, { round: 3, lows: 0 });
  assert.equal(c.kind, 'pass'); assert.equal(c.title, `Giỏi! ${r3.correct}/${r3.total} từ`);
  if (r3.weak) assert.equal(c.line, `Lần sau con thử nói thêm “${r3.weak}” nhé.`); else assert.equal(c.line, 'Con nói rất rõ!');
  const r3low = parseAnswer(ask(3, ''), 3);
  assert.deepEqual([r3low.correct, r3low.pass], [0, false]);
  assert.equal(resultCard(r3low, { round: 3, lows: 1 }).line, 'Con nghe sách, rồi kể lại chậm thôi nhé.');
  assert.equal(resultCard(r3low, { round: 3, lows: 3, canEarn: false }).line, 'Tranh này khó. Con đi tiếp nhé.');
});

function fakeForm() { return { fake: true }; }
test('askScorer: 200 -> the answer; offline, 4xx, 5xx, broken JSON, odd shape, a throw, a hang -> null (and it never rejects)', async () => {
  const resp = (status, body, bad) => async () => ({ status, json: async () => { if (bad) throw new SyntaxError('x'); return body; } });
  const call = (f, o = {}) => askScorer({ fetchFn: f, form: fakeForm(), round: 1, timeoutMs: 40, ...o });
  assert.equal((await call(resp(200, six()))).correct, 5);
  assert.equal(await call(resp(200, six()), { online: false }), null);
  for (const st of [400, 403, 404, 413, 429, 500, 503]) assert.equal(await call(resp(st, { ok: false })), null, String(st));
  for (const st of [201, 204, 400, 429, 500, 503]) assert.equal(await call(resp(st, six())), null, `status ${st} with a valid ok:true body is still not an answer`);
  assert.equal(await call(resp(200, null, true)), null);
  assert.equal(await call(resp(200, { ok: true })), null);
  assert.equal(await call(async () => { throw new TypeError('offline'); }), null);
  const t0 = Date.now();
  assert.equal(await call(() => new Promise(() => {})), null, 'a hanging scorer ends at the limit');
  assert.ok(Date.now() - t0 < 400);
  let aborted = false;
  assert.equal(await call((u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => { aborted = true; no(new Error('abort')); }))), null); assert.ok(aborted, 'the upload is aborted');
  assert.equal(SAY_TIMEOUT_MS, 8000); assert.equal(SAY_URL, '/api/read2lead-homework-say');
  let seen; await call(async (u, o) => { seen = [u, o.method, o.body]; return resp(200, six())(); });
  assert.deepEqual([seen[0], seen[1], seen[2].fake], ['/api/read2lead-homework-say', 'POST', true]);
});

test('createGate: only the newest token is wanted (a late answer is dropped)', () => {
  const g = createGate(); const a = g.next();
  assert.equal(g.ok(a), true);
  const b = g.next(); assert.equal(g.ok(a), false, 'a new screen drops the old request'); assert.equal(g.ok(b), true);
  g.bump(); assert.equal(g.ok(b), false, 'leaving the game drops the request too');
});

test('in-app browsers are recognised', () => {
  assert.equal(inAppBrowser('Mozilla/5.0 (iPhone) Zalo/23.1'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/400]'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 Instagram 300'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 Line/12.0'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 (iPhone) Safari/604'), false);
});

test('speech-end detector: ends after quiet following enough speech, never before', () => {
  let ended = 0;
  const d = createSpeechEndDetector({ threshold: 4, minimumVoicedMs: 300, silenceMs: 1200, onEnd: () => ended++ });
  let t = 0;
  for (let i = 0; i < 20; i++) d(0, t += 100);          // silence only: no end
  assert.equal(ended, 0);
  for (let i = 0; i < 5; i++) d(30, t += 100);          // 500 ms of speech
  for (let i = 0; i < 11; i++) d(0, t += 100);          // 1.1 s quiet
  assert.equal(ended, 0);
  d(0, t += 200); assert.equal(ended, 1); d(0, t += 2000); assert.equal(ended, 1);
});

test('micErrorKind classifies the browser errors', () => {
  assert.equal(micErrorKind({ name: 'NotAllowedError' }), 'denied');
  assert.equal(micErrorKind({ name: 'NotFoundError' }), 'no_mic');
  assert.equal(micErrorKind({ kind: 'no_recorder' }), 'no_recorder');
  assert.equal(micErrorKind(new Error('x')), 'failed');
});

function fakeWin() {
  const calls = { gum: 0, stops: 0 };
  const track = { enabled: true, readyState: 'live', stop() { this.readyState = 'ended'; calls.stops++; } };
  const stream = { getTracks: () => [track] };
  const events = {};
  const win = {
    navigator: { mediaDevices: { getUserMedia: () => {} } },
    document: { hidden: false, addEventListener(n, f) { events[n] = f; }, removeEventListener() {} },
    addEventListener(n, f) { events[n] = f; }, removeEventListener() {},
    R2LRecorder: {
      SILENT_LEVEL: 4,
      getStream: async () => { calls.gum++; return stream; },
      createRecorder: () => ({ engine: 'wav', start() {}, stop: async () => new Blob([new Uint8Array(30000)], { type: 'audio/wav' }) }),
      startMonitor: async (s, o) => { win.level = o.onLevel; return { available: true, voicedMs: () => 1234, stop() {} }; },
    },
  };
  return { win, calls, track, events };
}

test('capture: one getUserMedia, tracks off between takes, a take returns blob + voicedMs, release switches the mic off', async () => {
  const { win, calls, track, events } = fakeWin();
  const cap = createWakeCapture({ win });
  await cap.open();
  assert.equal(track.enabled, false, 'parked after the permission');
  for (let i = 0; i < 3; i++) {
    const h = await cap.start({ limitMs: 5000 });
    assert.equal(track.enabled, true);
    const done = h.stop('tap');
    const r = await h.done; await done;
    assert.equal(r.blob.size, 30000); assert.equal(r.voicedMs, 1234); assert.equal(r.available, true); assert.equal(r.reason, 'tap');
    assert.equal(track.enabled, false, 'off BEFORE anything plays back');
  }
  assert.equal(calls.gum, 1, 'one getUserMedia for the whole visit');
  cap.watch(); events.pagehide();
  assert.equal(track.readyState, 'ended'); assert.equal(cap.warm, false);
});

test('capture: the take limit ends a take; a missing engine / mic is a typed error', async () => {
  const { win } = fakeWin();
  const cap = createWakeCapture({ win });
  const h = await cap.start({ limitMs: 30 });
  assert.equal((await h.done).reason, 'limit');
  const bare = createWakeCapture({ win: { navigator: {}, document: null, addEventListener() {} }, scriptSrc: '' });
  await assert.rejects(bare.open(), e => micErrorKind(e) === 'no_recorder');
  const nomic = fakeWin(); nomic.win.navigator = {};
  await assert.rejects(createWakeCapture({ win: nomic.win }).open(), e => micErrorKind(e) === 'no_mic');
});

test('audio.playBlob decodes the take and plays it through the shared context (Live mode methods unchanged)', async () => {
  let started = 0, decoded = 0, created = 0;
  class Ctx {
    constructor() { created++; this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    decodeAudioData(ab, ok) { decoded++; ok({ duration: 1.5 }); }
    createBufferSource() { const n = { connect() {}, start() { started++; setTimeout(() => n.onended && n.onended(), 5); } }; return n; }
  }
  const audio = createAudio({ win: { AudioContext: Ctx } });
  for (const k of ['init', 'load', 'unlock', 'stop', 'playSeg', 'ding', 'bonk', 'tada', 'toot', 'playBlob']) assert.equal(typeof audio[k], 'function', k);
  audio.init();
  let ended = 0;
  const dur = await audio.playBlob(new Blob([new Uint8Array(10)]), () => ended++);
  assert.equal(dur, 1.5);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([created, decoded, started, ended], [1, 1, 1, 1], 'ONE context: no fresh one for the take');
  const bad = createAudio({ win: { AudioContext: class { constructor() { this.destination = {}; } createGain() { return { gain: {}, connect() {} }; } decodeAudioData(a, ok, no) { no(new Error('bad')); } } } });
  let done = 0; assert.equal(await bad.playBlob(new Blob([1]), () => done++), 0); assert.equal(done, 1, 'a failed decode never strands the child');
});

test('B2 capture: two taps racing through start() - the second is refused at once, one recorder, one take', async () => {
  const { win } = fakeWin();
  let made = 0; const mk = win.R2LRecorder.createRecorder;
  win.R2LRecorder.createRecorder = (...a) => { made++; return mk(...a); };
  const cap = createWakeCapture({ win });
  const a = cap.start({ limitMs: 5000 }), b = cap.start({ limitMs: 5000 });
  await assert.rejects(b, e => e.kind === 'busy' && micErrorKind(e) === 'busy');
  const h = await a; assert.equal(made, 1, 'the second tap never reaches the recorder');
  await assert.rejects(cap.start({ limitMs: 5000 }), e => e.kind === 'busy', 'still busy while the take runs');
  await h.stop('tap'); await h.done;
  const again = await cap.start({ limitMs: 5000 }); await again.stop('tap'); await again.done; // and free again afterwards
});

test('B4 audio.playBlob: a stop() (or a newer play) while the take is still decoding means it never starts', async () => {
  let started = 0; const pend = [];
  class Ctx {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    decodeAudioData(ab, ok) { pend.push(() => ok({ duration: 1 })); }
    createBufferSource() { return { connect() {}, start() { started++; }, stop() {} }; }
  }
  const audio = createAudio({ win: { AudioContext: Ctx } });
  audio.init();
  const p1 = audio.playBlob(new Blob([new Uint8Array(10)]), () => {});
  await new Promise(r => setTimeout(r, 5)); audio.stop(); pend.shift()();
  assert.equal(await p1, 0); assert.equal(started, 0, 'stopped while decoding: silent');
  const p2 = audio.playBlob(new Blob([new Uint8Array(10)]), () => {});
  await new Promise(r => setTimeout(r, 5));
  const p3 = audio.playBlob(new Blob([new Uint8Array(10)]), () => {});
  await new Promise(r => setTimeout(r, 5)); pend.shift()(); pend.shift()();
  assert.equal(await p2, 0); assert.equal(await p3, 1); assert.equal(started, 1, 'only the newest play starts');
});

test('B1/B3 page wiring: compare does not capture a stale generation; listen screen has a mic tap, a watchdog and a resume', () => {
  const ts = fs.readFileSync(new URL('../src/scripts/osad-homework-wake.ts', import.meta.url), 'utf8');
  assert.ok(!/const gen = W\.gen; W\.playing = 'book'/.test(ts), 'compareBook must not read W.gen before playBook bumps it');
  assert.match(ts, /W\.screen === 'listen' && !W\.starting/, 'the mic tap on the listen screen starts the take');
  assert.match(ts, /watchTimer = window\.setTimeout/, 'watchdog');
  assert.match(ts, /document\.hidden\) return; audio\.ding/, 'no mic while the page is hidden');
});

test('R2L-OSAD-SAY-SCORE page wiring: self-judging is gone everywhere; the scorer is the only audio endpoint; a late answer is dropped', () => {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['src/lib/osad-games/wake.mjs', 'src/scripts/osad-homework-wake.ts', 'src/styles/osad-wake.css']) {
    const src = read(f);
    assert.ok(!/Giống rồi|giống chưa|compare|wk-wave|WAVE_|sayAgainLine|data-act="same"/i.test(src), f + ': no compare step, waves or "Giống rồi"');
  }
  const ts = read('src/scripts/osad-homework-wake.ts');
  assert.ok(!/NOTHING is uploaded/.test(ts), 'the header no longer says nothing is uploaded');
  assert.match(ts, /sent to .*read2lead-homework-say|\/api\/read2lead-homework-say/, 'the header says the take is sent to be scored');
  assert.match(ts, /if \(!gate\.ok\(t\) \|\| W\.screen !== 'think'\) return;/, 'a late answer never lands on another screen');
  assert.match(ts, /function show\(screen: string\) \{ gate\.bump\(\)/, 'every new screen drops the requests of the old one');
  assert.match(ts, /ONCE = new Set\(\[[^\]]*'next'[^\]]*'goon'/, 'two taps on Tiếp / Đi tiếp never pass two steps');
  assert.match(ts, /navigator\.onLine === false\) \{ W\.blob = blob; return showResult\(null/, 'offline = the "not scored" screen at once');
  assert.match(ts, /X\.story\.open !== false && \(W\.paidBefore \+ W\.awarded\) === 0/, '💎 is promised only while it can be had');
  assert.match(ts, /card\.kind === 'pass' && !document\.hidden\) audio\.ding/, 'a pass dings, never while the page is hidden');
  assert.equal(SAY_TIMEOUT_MS, 8000);
});

test('page wiring: strict-CSP safe, no Math.random, 44px targets, Live/other games untouched', () => {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['src/lib/osad-games/wake.mjs', 'src/lib/osad-games/wake-capture.mjs', 'src/scripts/osad-homework-wake.ts']) {
    const src = read(f);
    assert.ok(!/Math\.random/.test(src), f + ' has no Math.random');
    assert.ok(!/\beval\(|new Function\(|\sonclick=|\sonerror=/.test(src), f + ' has no eval / inline handlers');
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(src.replace(/X\.postPlay/g, '')), f + ' sends nothing by itself (postPlay of the wake event, and askScorer to the one scoring endpoint)');
  }
  const ts = read('src/scripts/osad-homework-wake.ts');
  assert.ok(!/url\(['"]?blob:|createObjectURL/.test(ts), 'pictures come from the same-origin asset URL, never a blob');
  const page = read('src/pages/read2lead/homework.astro');
  assert.match(page, /id="wk"[^>]*data-recorder-src/);
  assert.ok(!/<script[^>]*r2l-recorder/.test(page), 'r2l-recorder.js is injected only for play=wake');
  const css = read('src/styles/osad-wake.css');
  assert.match(css, /\.wk-btn\s*\{[^}]*min-height:\s*56px/);
  assert.match(css, /\.wk-mic\s*\{[^}]*width:\s*104px/);
  const hw = read('src/scripts/read2lead-homework.ts');
  assert.match(hw, /focus\?\.wake\?\.enabled === true/, 'switched off unless the server says enabled:true');
});
