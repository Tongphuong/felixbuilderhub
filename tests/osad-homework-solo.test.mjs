// R2L-OSAD-HOMEWORK-PATH lane UA (AC9): the pure rules of the solo games.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../src/lib/osad-games/solo.mjs';
import { buildUnits, panelCount, rngFrom } from '../src/lib/osad-games/engine.mjs';

const NAMES = ['Apple','Brave','Cloud','Daisy','Eagle','Fox','Green','Happy','Igloo','Jolly','Koala','Lemon'];
const mkSents = (np, per = 2) => Array.from({ length: np * per }, (_, i) => {
  const text = `${NAMES[i % NAMES.length]} ${NAMES[(i * 3 + 1) % NAMES.length]} is here.`, w = text.split(' ');
  return { text, si: Math.floor(i / per), s: i * 2, e: i * 2 + 1.5, words: w.map((x, k) => [x, i * 2 + k * 0.3, i * 2 + k * 0.3 + 0.3]),
    chunks: [{ text: w.slice(0, 2).join(' '), s: i * 2, e: i * 2 + 0.6 }, { text: w.slice(2).join(' '), s: i * 2 + 0.6, e: i * 2 + 1.5 }] };
});
const quiz = Array.from({ length: 12 }, (_, i) => ({ q: `Question ${i}?`, a: [`right ${i}`, `x${i}`, `y${i}`, `z${i}`], s: i % 8 }));

test('every game id maps to a template mode and the server ids are exact', () => {
  assert.deepEqual(S.GAME_IDS.sort(), ['boss', 'boss_hard', 'fix_mem', 'ghost', 'order', 'pic', 'rain', 'say', 'train']);
  assert.deepEqual(S.PAID_IDS, ['pic', 'boss', 'fix_mem']);
  assert.match(S.GAME_INFO.pic.tpl, /mode 0/); assert.match(S.GAME_INFO.order.tpl, /mode 1/);
  assert.match(S.GAME_INFO.boss_hard.tpl, /mode 1/); assert.match(S.GAME_INFO.fix_mem.tpl, /mode 1/);
});

test('star rules: hearts (pic, order, boss, boss_hard, fix_mem)', () => {
  assert.deepEqual([3, 2, 1].map(S.heartStars), [3, 2, 1]);
  assert.equal(S.heartStars(0), 1, 'out of hearts is handled by the caller as 0 stars');
});
test('star rules: Word Rain (0 wrong 3, <=4 wrong 2, else 1)', () => {
  assert.deepEqual([0, 1, 4, 5, 20].map(S.rainStars), [3, 2, 2, 1, 1]);
});
test('star rules: Story Train (0 wrong 3, <=3 wrong 2, else 1)', () => {
  assert.deepEqual([0, 1, 3, 4].map(S.trainStars), [3, 2, 2, 1]);
});
test('star rules: Ghost Words (>=85% 3, >=60% 2, >=30% 1, else 0)', () => {
  assert.equal(S.ghostStars(85, 100), 3); assert.equal(S.ghostStars(84, 100), 2); assert.equal(S.ghostStars(60, 100), 2);
  assert.equal(S.ghostStars(59, 100), 1); assert.equal(S.ghostStars(30, 100), 1); assert.equal(S.ghostStars(29, 100), 0); assert.equal(S.ghostStars(0, 0), 0);
});
test('star rules: station 4 (average >=80 3, >=50 2, else 1; skipped = 0)', () => {
  assert.equal(S.sayStars([80, 80, 80]), 3); assert.equal(S.sayStars([100, 70]), 3);
  assert.equal(S.sayStars([79, 80]), 2); assert.equal(S.sayStars([50, 50]), 2); assert.equal(S.sayStars([49, 50]), 1);
  assert.equal(S.sayStars([0, 0, 0]), 1, 'all skipped still earns 1 star');
  assert.equal(S.sayStars([]), 1);
  assert.equal(S.sayScoreOf({ skipped: true, best: 90 }), 0); assert.equal(S.sayScoreOf({ skipped: false, best: 90 }), 90);
  assert.equal(S.sayCanAdvance({ tries: 0, skipped: false }), false); assert.equal(S.sayCanAdvance({ tries: 1 }), true); assert.equal(S.sayCanAdvance({ tries: 0, skipped: true }), true);
});

test('queues are seeded: same seed same order, different seeds differ, nothing lost (NP 4, 5, 6)', () => {
  for (const np of [4, 5, 6]) {
    const sents = mkSents(np), units = buildUnits(sents);
    const a = S.detQueue(units, 11), b = S.detQueue(units, 11), c = S.detQueue(units, 12);
    assert.deepEqual(a, b); assert.notDeepEqual(a, c);
    assert.deepEqual([...a].sort((x, y) => x - y), units.map((_, i) => i));
    assert.equal(panelCount(sents), np);
    for (let k = 0; k < 3; k++) assert.deepEqual([...S.panelOrder(np, 5, k)].sort((x, y) => x - y), [...Array(np).keys()]);
    assert.notDeepEqual(S.panelOrder(np, 5, 0), S.panelOrder(np, 5, 1));
  }
});

test('fair shuffles: the right answer lands in every slot, also for consecutive seeds', () => {
  const slots = [0, 0, 0, 0];
  for (let seed = 1; seed <= 400; seed++) { const qs = S.bossQuestions(quiz, seed); slots[qs[0].opts.findIndex(o => o.correct)]++; }
  for (const n of slots) assert.ok(n > 60 && n < 140, 'slots ' + slots);
  const first = S.bossQuestions(quiz, 3).map(q => q.qi), again = S.bossQuestions(quiz, 3).map(q => q.qi);
  assert.deepEqual(first, again); assert.deepEqual([...first].sort((a, b) => a - b), quiz.map((_, i) => i));
  assert.equal(S.bossQuestions(quiz, 3)[0].opts.filter(o => o.correct).length, 1);
});

test('boss: missed questions come back once, reshuffled; wrong ids are quiz.N', () => {
  const qs = S.bossQuestions(quiz, 9);
  qs[0].left = true; qs[0].everWrong = true; qs[3].left = true; qs[3].everWrong = true;
  const more = S.bossRecycle(qs, 9, 0);
  assert.equal(more.length, qs.length + 2);
  assert.deepEqual(more.slice(qs.length).map(q => q.qi).sort(), [qs[0].qi, qs[3].qi].sort());
  assert.equal(more.slice(qs.length).every(q => q.left === false), true);
  assert.deepEqual(S.bossWrongIds(qs).sort(), [`quiz.${qs[0].qi}`, `quiz.${qs[3].qi}`].sort());
  assert.equal(S.bossRecycle(S.bossQuestions(quiz, 9), 9, 0).length, 12);
  assert.equal(S.BOSS_TIMER_MS.boss, 20000); assert.equal(S.BOSS_TIMER_MS.boss_hard, 10000);
});

test('fix_mem: item ids fix.1.J follow the set, a skipped entry shifts nothing', () => {
  const sents = mkSents(5);
  const set = [{ s: 0, word: 'Apple', fake: 'Sandwich', opts: ['Apple', 'Sandwich', 'Santa'] }, { s: 2, word: 'nowhere', fake: 'x', opts: ['nowhere', 'x'] }, { s: 4, word: 'here.', fake: 'hare.', opts: ['here.', 'hare.'] }];
  assert.deepEqual(S.fixItemIds(sents, set, 1), ['fix.1.0', 'fix.1.2']);
  const a = S.fixPickerOptions({ opts: ['a', 'b', 'c'] }, 4, 0), b = S.fixPickerOptions({ opts: ['a', 'b', 'c'] }, 4, 0);
  assert.deepEqual(a, b); assert.deepEqual([...a].sort(), ['a', 'b', 'c']);
});

test('rain: lanes, decoys never repeat the sentence, tricky level swaps a word, tap kinds', () => {
  assert.deepEqual([400, 600, 1000].map(S.rainLanes), [2, 3, 4]);
  const sents = mkSents(5), rng = () => S.rainRng(7, 0, 0);
  const lv = S.RAIN_LEVELS[0];
  const wave = S.rainWave({ sentences: sents, si: 0, need: 0, level: lv, lanes: 3, rng: rng() });
  assert.equal(wave.length, 3); assert.equal(wave.filter(w => w.ci === 0).length, 1);
  assert.deepEqual(wave.map(w => w.lane).sort(), [0, 1, 2]);
  const mine = new Set(sents[0].chunks.map(c => S.norm(c.text)));
  for (const w of wave.filter(x => x.ci === -1)) assert.equal(mine.has(S.norm(w.text)), false);
  const tricky = S.pickDecoys({ sentences: sents, si: 0, target: sents[0].chunks[1].text, n: 3, rng: rngFrom(1), tricky: true });
  assert.notEqual(S.norm(tricky[0]), S.norm(sents[0].chunks[1].text));
  assert.equal(S.rainTapKind({ dropText: sents[0].chunks[0].text, dropCi: 0, need: 0, sentence: sents[0] }), 'right');
  assert.equal(S.rainTapKind({ dropText: sents[0].chunks[1].text, dropCi: 1, need: 0, sentence: sents[0] }), 'early');
  assert.equal(S.rainTapKind({ dropText: 'nothing', dropCi: -1, need: 0, sentence: sents[0] }), 'wrong');
  const s = S.rainStream({ sentences: sents, si: 0, need: 0, level: S.RAIN_LEVELS[1], lanes: 2, onScreen: new Set(), usedLanes: new Set([0, 1]), rng: rngFrom(2) });
  assert.equal(s, null, 'no free lane, nothing spawns');
  const s2 = S.rainStream({ sentences: sents, si: 0, need: 0, level: S.RAIN_LEVELS[1], lanes: 2, onScreen: new Set(), usedLanes: new Set(), rng: rngFrom(2) });
  assert.ok(s2 && s2.lane >= 0 && s2.lane < 2);
  assert.deepEqual(S.RAIN_LEVELS.map(l => l.fall), [8.5, 7, 5]);
});

test('train: a right wagon leaves the yard, a wrong one does not; duplicate sentences keep order', () => {
  const sents = mkSents(2, 2); sents[3] = { ...sents[3], text: sents[0].text };
  const yard = S.trainYard(sents, 3);
  assert.deepEqual([...yard].sort(), [0, 1, 2, 3]);
  assert.equal(S.trainTap(sents, yard, 0, 1).ok, false);
  const r = S.trainTap(sents, yard, 0, 3);
  assert.equal(r.ok, true); assert.equal(r.yard.length, 3); assert.equal(r.yard.includes(3), true, 'the yard keeps the wagon that was tapped in the need slot');
});

test('ghost: content words first, rounds grow, tap and miss windows', () => {
  const sents = mkSents(5), words = S.ghostWords(sents), order = S.ghostOrder(words, 4);
  assert.deepEqual([...order].sort((a, b) => a - b), words.map((_, i) => i).filter(i => /[A-Za-z]/.test(words[i].w)));
  const sizes = [0, 1, 2, 3].map(r => S.ghostSet(order, r).size);
  assert.ok(sizes[0] < sizes[1] && sizes[1] < sizes[2] && sizes[2] < sizes[3]);
  const w = { a: 10, b: 11 };
  assert.equal(S.ghostCanTap(9.2, w), false); assert.equal(S.ghostCanTap(9.3, w), true);
  assert.equal(S.ghostMissed(12.8, w), false); assert.equal(S.ghostMissed(12.9, w), true); assert.equal(S.ghostMissed(-1, w), false);
});

test('say feedback is warm Vietnamese, never shaming', () => {
  const r = { score_percent: 75, exact_count: 3, total_count: 4, words_missed: [], words_close: ['worms.'] };
  const f = S.sayFeedback(r);
  assert.match(f.head, /Gần đúng rồi! 3\/4 từ/); assert.match(f.hint, /worms/);
  assert.equal(S.sayFeedback({ ...r, score_percent: 100 }).stars, 3);
  assert.match(S.sayFeedback(null, true).hint, /thử lại/);
  assert.doesNotMatch(JSON.stringify([f, S.sayFeedback({ ...r, score_percent: 10, words_missed: ['x'] })]), /sai|tệ|kém|dở/i);
});

test('win view: the diamond box shows the server value only; 0 = stars only', () => {
  const a = S.winView({ game: 'boss', stars: 2, hearts: 2, resp: { ok: true, diamonds_awarded: 10, game: { paid: 10 } } });
  assert.equal(a.gemBox, true); assert.equal(a.awarded, 10); assert.match(a.hint, /3★ lần sau/); assert.equal(a.next, 'fix_mem');
  const z = S.winView({ game: 'boss', stars: 3, resp: { ok: true, diamonds_awarded: 0, game: { paid: 15 } } });
  assert.equal(z.gemBox, false); assert.equal(z.hint, '');
  assert.equal(S.winView({ game: 'pic', stars: 3, resp: null }).gemBox, false, 'no response: never a client guess');
  assert.equal(S.winView({ game: 'rain', stars: 1, resp: { ok: true, diamonds_awarded: 10 } }).hint, '');
  assert.equal(S.winView({ game: 'say', stars: 3, resp: { ok: true } }).next, null);
  assert.equal(S.winView({ game: 'pic', stars: 3, resp: { ok: true, diamonds_awarded: 5, game: { paid: 15 } }, weekOpen: false }).hint, '');
});

test('play body: exact server fields, ids filtered, tap only for say', () => {
  const b = S.playBody({ code: 'C', taskId: 't', game: 'boss', stars: 5, wrong: ['quiz.1', 'quiz.1', 'bad', 'fix.1.2'], tap: 3 });
  assert.deepEqual(b, { code: 'C', task_id: 't', event: 'game', game: 'boss', stars: 3, wrong: ['quiz.1', 'fix.1.2'] });
  assert.equal(S.playBody({ code: 'C', taskId: 't', game: 'say', stars: 1, tap: 99 }).tap, 50);
});

test('view helpers: dates, listen bar, mini dots, station rows, game not ready', () => {
  assert.equal(S.weekdayDmy('2026-12-20'), 'Chủ nhật 20/12'); assert.equal(S.weekRangeText('2026-12-14', '2026-12-20'), 'Tuần 14/12 – 20/12 · hạn Chủ nhật');
  assert.equal(S.listenPct({ count: 12, goal: 20 }), 60); assert.equal(S.listenPct({ count: 30, goal: 20 }), 100); assert.equal(S.listenPct({}), 0);
  const story = { stations: { pic: { best: 3, plays: 2, paid: 15, state: 'passed' }, boss: { best: 2, plays: 1, paid: 10, state: 'passed' }, fix_mem: { best: 0, plays: 0, paid: 0, state: 'open' }, say: { best: 0, plays: 0, paid: 0, state: 'locked' } }, video: { status: 'todo' }, done: 2 };
  assert.deepEqual(S.miniDots(story).map(d => d.kind), ['ok', 'ok', 'now', 'idle', 'vid']);
  assert.equal(S.stationRow(story, 'pic').go, 'stars'); assert.equal(S.stationRow(story, 'fix_mem').go, 'play');
  assert.equal(S.stationRow(story, 'say').kind, 'lock'); assert.equal(S.stationRow(story, 'say').note, 'mở sau trạm 3');
  for (const id of S.STATION_IDS) { const r = S.stationRow(story, id, false); assert.equal(r.kind, 'off'); assert.equal(r.note, 'Game chưa sẵn sàng'); }
  assert.equal(S.videoRow({ video: { status: 'marked', mark: { diamonds: 20 } } }).gems, 20);
  assert.equal(S.videoRow({}).status, 'todo');
});

test('solo.mjs has no DOM, no Math.random and no book text', () => {
  const src = fs.readFileSync(new URL('../src/lib/osad-games/solo.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /document\.|window\.|Math\.random|localStorage/);
});
